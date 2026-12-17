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
    """Choose the parameters for one product's sale pattern."""
    if pattern == "active_genuine":
        return {
            "depth": random.uniform(0.10, 0.30),
            "length": random.randint(3, 14),
        }

    if pattern == "ended_genuine":
        duration = random.randint(3, 7)
        end_days_ago = random.randint(5, 40)
        return {
            "depth": random.uniform(0.10, 0.30),
            "start_days_ago": end_days_ago + duration - 1,
            "end_days_ago": end_days_ago,
        }

    # Fake sales always have a recent 1-4 day return-to-base period. The
    # returned window is the older raised-price period immediately before it.
    raised_duration = random.randint(14, 21)
    base_duration = random.randint(1, 4)
    raised_end_days_ago = base_duration + 1
    return {
        "start_days_ago": raised_end_days_ago + raised_duration - 1,
        "end_days_ago": raised_end_days_ago,
    }


def choose_pattern():
    """Assign active, ended, fake, and noise patterns in the requested mix."""
    roll = random.random()
    if roll < 0.15:
        return "active_genuine"
    if roll < 0.40:
        return "ended_genuine"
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
            # The latest real price is today's price and is never overwritten.
            real_price = base_prices[product.id]
            pattern = choose_pattern()
            pattern_data = sale_window(pattern) if pattern != "noise" else {}

            # For an active genuine sale, older history shows the regular price
            # that would make today's real sale price a 10-30% discount.
            regular_price = real_price
            if pattern == "active_genuine":
                regular_price = real_price / (1 - pattern_data["depth"])

            # Generate exactly one row for each of the previous 90 days,
            # excluding today, with the timestamp fixed at UTC noon.
            for days_ago in range(HISTORY_DAYS, 0, -1):
                price = regular_price * random.uniform(0.97, 1.03)

                if pattern == "active_genuine" and days_ago <= pattern_data["length"]:
                    # The active sale is at today's real-price level through
                    # yesterday; today's real row itself remains untouched.
                    price = real_price * random.uniform(0.97, 1.03)
                elif pattern == "ended_genuine":
                    if pattern_data["end_days_ago"] <= days_ago <= pattern_data[
                        "start_days_ago"
                    ]:
                        price *= 1 - pattern_data["depth"]
                elif pattern == "fake":
                    if pattern_data["end_days_ago"] <= days_ago <= pattern_data[
                        "start_days_ago"
                    ]:
                        # The recent 1-4 days are already back at base price;
                        # only the preceding 14-21 days show the fake spike.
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
