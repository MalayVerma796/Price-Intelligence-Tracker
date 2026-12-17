"""Read-only helpers for finding and scoring product deals."""

from datetime import datetime, timedelta, timezone
from statistics import median

from app.database import SessionLocal
from app.models import PricePoint, Product


HISTORY_DAYS = 90


def _stats_from_prices(prices):
    """Calculate price statistics from ``(date, price)`` pairs.

    Keeping this calculation separate makes the arithmetic easy to test without
    needing a database session.
    """
    if not prices:
        raise ValueError("At least one price is required")

    values = [price for _date, price in prices]
    current_price = prices[-1][1]
    avg_90d = sum(values) / len(values)
    min_90d = min(values)
    max_90d = max(values)
    median_90d = median(values)

    # A zero price is not expected, but avoiding division by zero makes this
    # helper safe for imperfect fixture data as well.
    discount_pct = ((avg_90d - current_price) / avg_90d * 100) if avg_90d else 0.0
    pct_above_min = (
        ((current_price - min_90d) / min_90d * 100) if min_90d else 0.0
    )

    return {
        "current_price": current_price,
        "avg_90d": avg_90d,
        "min_90d": min_90d,
        "max_90d": max_90d,
        "median_90d": median_90d,
        "discount_pct": discount_pct,
        "pct_above_min": pct_above_min,
    }


def get_price_stats(db, product_id):
    """Return the requested 90-day price statistics for one product."""
    cutoff = (datetime.now(timezone.utc) - timedelta(days=HISTORY_DAYS)).replace(
        tzinfo=None
    )
    points = (
        db.query(PricePoint)
        .filter(
            PricePoint.product_id == product_id,
            PricePoint.scraped_at >= cutoff,
        )
        .order_by(PricePoint.scraped_at)
        .all()
    )

    if not points:
        raise ValueError(f"No price history found for product {product_id}")

    prices = [(point.scraped_at, point.price) for point in points]
    return _stats_from_prices(prices)


def is_fake_sale(prices):
    """Return whether a recent apparent discount follows an artificial spike.

    A fake sale needs ten or more consecutive daily prices at least 15% above
    the 90-day median, with that spike occurring during the latest 45 days.
    The current price must also be no more than 5% below the median; otherwise
    the product may simply be genuinely cheap now.
    """
    if not prices:
        return False

    ordered_prices = sorted(prices, key=lambda item: item[0])
    values = [price for _date, price in ordered_prices]
    median_price = median(values)
    current_price = ordered_prices[-1][1]

    # Five percent is the tolerance for calling the current price meaningfully
    # below the median rather than merely a little lower due to normal noise.
    if current_price < median_price * 0.95:
        return False

    cutoff_date = ordered_prices[-1][0] - timedelta(days=45)
    spike_threshold = median_price * 1.15
    consecutive_days = 0
    previous_date = None

    for point_date, price in ordered_prices:
        if point_date < cutoff_date or price < spike_threshold:
            consecutive_days = 0
            previous_date = point_date
            continue

        # A gap means the observations do not represent one continuous period.
        if previous_date is not None and point_date - previous_date != timedelta(days=1):
            consecutive_days = 0

        consecutive_days += 1
        if consecutive_days >= 10:
            return True
        previous_date = point_date

    return False


def deal_score(stats, fake_sale):
    """Return a 0-100 score from discount and distance above the minimum."""
    # Discount points rise linearly from 0 at no discount to 60 at 30% off.
    discount_points = min(max(stats["discount_pct"], 0), 30) / 30 * 60

    # Minimum-price points fall linearly from 40 at the minimum to 0 at 20%
    # above the minimum (or more).
    min_price_points = max(0, 1 - max(stats["pct_above_min"], 0) / 20) * 40
    score = int(round(discount_points + min_price_points))

    if fake_sale:
        score = min(score, 20)
    return max(0, min(score, 100))


def get_top_deals(db, limit=20, category=None):
    """Return the best deals, using one query for all recent price points."""
    cutoff = (datetime.now(timezone.utc) - timedelta(days=HISTORY_DAYS)).replace(
        tzinfo=None
    )
    product_query = db.query(Product)
    if category is not None:
        product_query = product_query.filter(Product.category == category)
    products = product_query.order_by(Product.id).all()

    if not products:
        return []

    product_ids = [product.id for product in products]

    # Fetch every product's recent history at once; grouping happens below in
    # Python so this function never performs one price query per product.
    points = (
        db.query(PricePoint)
        .filter(
            PricePoint.product_id.in_(product_ids),
            PricePoint.scraped_at >= cutoff,
        )
        .order_by(PricePoint.product_id, PricePoint.scraped_at)
        .all()
    )

    prices_by_product = {product_id: [] for product_id in product_ids}
    for point in points:
        prices_by_product[point.product_id].append((point.scraped_at, point.price))

    deals = []
    for product in products:
        prices = prices_by_product[product.id]
        if not prices:
            continue

        stats = _stats_from_prices(prices)
        fake_sale = is_fake_sale(prices)
        deals.append(
            {
                "product_id": product.id,
                "name": product.name,
                "category": product.category,
                "image_url": product.image_url,
                "current_price": stats["current_price"],
                "avg_90d": stats["avg_90d"],
                "discount_pct": stats["discount_pct"],
                "deal_score": deal_score(stats, fake_sale),
                "fake_sale": fake_sale,
            }
        )

    deals.sort(key=lambda deal: deal["deal_score"], reverse=True)
    return deals[:limit]


if __name__ == "__main__":
    db = SessionLocal()
    try:
        for deal in get_top_deals(db, limit=10):
            print(deal)
    finally:
        db.close()
