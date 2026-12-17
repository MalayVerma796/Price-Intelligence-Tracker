from datetime import date, timedelta

from app.services.deals import deal_score, is_fake_sale


def make_daily_prices(values):
    """Pair each hand-made price with a consecutive calendar date."""
    first_day = date(2026, 1, 1)
    return [
        (first_day + timedelta(days=offset), price)
        for offset, price in enumerate(values)
    ]


def test_deal_score_is_bounded_and_fake_sales_are_capped():
    stats = {"discount_pct": 100, "pct_above_min": -10}

    assert 0 <= deal_score(stats, fake_sale=False) <= 100
    assert deal_score(stats, fake_sale=True) == 20


def test_large_discount_near_minimum_scores_at_least_90():
    stats = {"discount_pct": 30, "pct_above_min": 0}

    assert deal_score(stats, fake_sale=False) >= 90


def test_flat_price_without_discount_scores_low():
    stats = {"discount_pct": 0, "pct_above_min": 0}

    assert deal_score(stats, fake_sale=False) <= 40


def test_fake_sale_detects_recent_fourteen_day_spike_and_drop():
    # The spike is inside the latest 45 days, and the final prices return to
    # normal so the apparent discount should be identified as suspicious.
    values = [100] * 55 + [125] * 14 + [100] * 21

    assert is_fake_sale(make_daily_prices(values)) is True


def test_fake_sale_ignores_flat_prices_with_small_noise():
    values = [100 + ((offset % 3) - 1) for offset in range(90)]

    assert is_fake_sale(make_daily_prices(values)) is False


def test_fake_sale_ignores_a_genuine_drop_below_the_median():
    values = [100] * 89 + [70]

    assert is_fake_sale(make_daily_prices(values)) is False
