"""Simple, explainable price trend estimates for products."""

from datetime import datetime, timedelta, timezone

import numpy as np
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import PricePoint


def _next_forecast_dates(horizon_days):
    """Return calendar dates starting tomorrow in UTC."""
    today = datetime.now(timezone.utc).date()
    return [today + timedelta(days=offset) for offset in range(1, horizon_days + 1)]


def forecast_price(db: Session, product_id: int, horizon_days: int = 7) -> dict:
    """Estimate the next prices from a straight-line fit to recent history.

    This is a trend estimate, not a guarantee. It deliberately uses a small,
    transparent model so the result is easy for beginners to understand.
    """
    if horizon_days < 1:
        raise ValueError("horizon_days must be at least 1")

    cutoff = (datetime.now(timezone.utc) - timedelta(days=30)).replace(tzinfo=None)
    points = db.scalars(
        select(PricePoint)
        .where(
            PricePoint.product_id == product_id,
            PricePoint.scraped_at >= cutoff,
        )
        .order_by(PricePoint.scraped_at, PricePoint.id)
    ).all()

    # Keep the newest observation for each calendar day. This prevents a real
    # and synthetic row on the same day from counting as two daily prices.
    daily_prices = {}
    for point in points:
        daily_prices[point.scraped_at.date()] = point.price

    ordered_prices = sorted(daily_prices.items())
    values = np.array([price for _day, price in ordered_prices], dtype=float)
    dates = _next_forecast_dates(horizon_days)

    if len(values) == 0:
        raise ValueError(f"No price history found for product {product_id}")

    latest_price = float(values[-1])

    # Short histories are not reliable enough for a slope, so return a flat
    # estimate and explicitly mark confidence as low.
    if len(values) < 14:
        forecast_values = np.repeat(latest_price, horizon_days)
        trend = "flat"
        confidence = "low"
    else:
        # x is one point per day, and degree 1 gives us a straight trend line.
        x_values = np.arange(len(values), dtype=float)
        slope, intercept = np.polyfit(x_values, values, 1)
        future_x = np.arange(len(values), len(values) + horizon_days, dtype=float)
        forecast_values = np.polyval([slope, intercept], future_x)
        forecast_values = np.maximum(forecast_values, 0)

        expected_change = (
            (float(forecast_values[-1]) - latest_price) / latest_price * 100
            if latest_price
            else 0.0
        )
        if expected_change >= 1:
            trend = "up"
        elif expected_change <= -1:
            trend = "down"
        else:
            trend = "flat"

        # Large residuals compared with the typical price mean the recent
        # history is noisy, so confidence is intentionally conservative.
        fitted_values = slope * x_values + intercept
        noise_ratio = float(np.std(values - fitted_values)) / max(
            float(np.mean(np.abs(values))), 1e-9
        )
        confidence = "medium" if noise_ratio <= 0.05 else "low"

    expected_change_pct = (
        (float(forecast_values[-1]) - latest_price) / latest_price * 100
        if latest_price
        else 0.0
    )

    return {
        "forecast": [
            {"date": forecast_date, "price": round(float(price), 2)}
            for forecast_date, price in zip(dates, forecast_values)
        ],
        "trend": trend,
        "expected_change_pct": round(expected_change_pct, 2),
        "confidence": confidence,
        "message": f"Price likely to stay {trend} over the next {horizon_days} days",
    }
