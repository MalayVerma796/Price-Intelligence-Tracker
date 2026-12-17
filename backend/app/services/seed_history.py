"""Create synthetic price history for the products already in the database.

Run this module from the ``backend`` directory with:

    python -m app.services.seed_history
"""

import random
from datetime import datetime, time, timedelta, timezone

from app.database import SessionLocal
from app.models import PricePoint, Product


BATCH_SIZE = 5000
HISTORY_DAYS = 90


def utc_noon(day):
    """Return UTC noon as a naive datetime, matching the project's DB columns."""
    return datetime.combine(day, time(12), tzinfo=timezone.utc).replace(tzinfo=None)


def delete_old_data(session):
    """Remove generated rows and old real rows before rebuilding the history."""
    # Synthetic rows are safe to remove because this script can recreate them.
    session.query(PricePoint).filter(PricePoint.is_synthetic.is_(True)).delete(
        synchronize_session=False
    )

    # Keep exactly one real price point per product: the newest one wins.
    real_points = (
        session.query(PricePoint)
        .filter(PricePoint.is_synthetic.is_(False))
        .order_by(
            PricePoint.product_id,
            PricePoint.scraped_at.desc(),
            PricePoint.id.desc(),
        )
        .all()
    )

    newest_ids = set()
    duplicate_ids = []
    for point in real_points:
        if point.product_id in newest_ids:
            duplicate_ids.append(point.id)
        else:
            newest_ids.add(point.product_id)

    # Delete duplicates in chunks so a large number of products does not create
    # an unnecessarily large SQL IN clause.
    for start in range(0, len(duplicate_ids), BATCH_SIZE):
        session.query(PricePoint).filter(
            PricePoint.id.in_(duplicate_ids[start : start + BATCH_SIZE])
        ).delete(synchronize_session=False)

    session.commit()


def sale_window(pattern):
    """Choose the day range for a product's optional sale pattern.

    The returned values are offsets in days ago, inclusive.  For example,
    ``(10, 6)`` means the sale covers dates 10 through 6 days ago.
    """
    duration = random.randint(3, 7) if pattern == "genuine" else random.randint(14, 21)

    if pattern == "genuine":
        # The sale ends at least five days ago.
        end_days_ago = random.randint(5, 84)
    else:
        # The fake sale ends within the last 30 days.
        end_days_ago = random.randint(1, 30)

    return end_days_ago + duration - 1, end_days_ago


def choose_pattern():
    """Assign the requested 40% genuine / 20% fake / 40% noise split."""
    roll = random.random()
    if roll < 0.40:
        return "genuine"
    if roll < 0.60:
        return "fake"
    return "noise"


def seed_history():
    random.seed(42)
    session = SessionLocal()
    inserted = 0

    try:
        delete_old_data(session)

        # A product's latest remaining real price is the anchor for all noise
        # and sale calculations. Products without a real price are skipped.
        latest_real_points = (
            session.query(PricePoint)
            .filter(PricePoint.is_synthetic.is_(False))
            .order_by(
                PricePoint.product_id,
                PricePoint.scraped_at.desc(),
                PricePoint.id.desc(),
            )
            .all()
        )

        base_prices = {}
        for point in latest_real_points:
            base_prices.setdefault(point.product_id, point.price)

        products = (
            session.query(Product)
            .filter(Product.id.in_(base_prices))
            .order_by(Product.id)
            .all()
        )

        today = datetime.now(timezone.utc).date()
        rows = []

        for product in products:
            base_price = base_prices[product.id]
            pattern = choose_pattern()
            sale_start, sale_end = (None, None)
            if pattern != "noise":
                sale_start, sale_end = sale_window(pattern)

            # Generate exactly one row for each of the previous 90 days,
            # excluding today, with the timestamp fixed at UTC noon.
            for days_ago in range(HISTORY_DAYS, 0, -1):
                price = base_price * random.uniform(0.97, 1.03)

                if sale_start is not None and sale_end >= days_ago >= sale_start:
                    if pattern == "genuine":
                        price *= random.uniform(0.70, 0.90)
                    else:
                        # Keep the fake sale close to 25% above the base price.
                        price *= random.uniform(1.23, 1.27)

                rows.append(
                    PricePoint(
                        product_id=product.id,
                        price=round(price, 2),
                        currency="GBP",
                        scraped_at=utc_noon(today - timedelta(days=days_ago)),
                        is_synthetic=True,
                    )
                )

                if len(rows) >= BATCH_SIZE:
                    session.add_all(rows)
                    session.commit()
                    inserted += len(rows)
                    rows.clear()

        if rows:
            session.add_all(rows)
            session.commit()
            inserted += len(rows)

        print(f"Inserted {inserted} synthetic price points.")
    except Exception:
        session.rollback()
        raise
    finally:
        session.close()


if __name__ == "__main__":
    seed_history()
