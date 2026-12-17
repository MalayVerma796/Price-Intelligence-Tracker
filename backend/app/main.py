"""FastAPI application for browsing products, price history, and deals."""

from datetime import date, datetime, timedelta, timezone
from typing import Generator

from fastapi import Depends, FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.database import SessionLocal
from app.models import PricePoint, Product
from app.services.deals import get_price_stats, get_top_deals, is_fake_sale
from app.services.forecast import forecast_price


app = FastAPI(title="Price Tracker API")

# The frontend runs on one of these local development origins.
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://localhost:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class ProductListItem(BaseModel):
    id: int
    name: str
    category: str | None
    image_url: str | None
    current_price: float | None


class ProductListResponse(BaseModel):
    products: list[ProductListItem]
    total: int


class PriceStats(BaseModel):
    current_price: float
    avg_90d: float
    min_90d: float
    max_90d: float
    median_90d: float
    discount_pct: float
    pct_above_min: float


class ProductDetail(BaseModel):
    id: int
    name: str
    category: str | None
    image_url: str | None
    url: str
    source: str | None
    stats: PriceStats
    fake_sale: bool


class HistoryItem(BaseModel):
    date: date
    price: float
    is_synthetic: bool


class ForecastItem(BaseModel):
    date: date
    price: float


class ForecastResponse(BaseModel):
    forecast: list[ForecastItem]
    trend: str
    expected_change_pct: float
    confidence: str
    message: str


class DealItem(BaseModel):
    product_id: int
    name: str
    category: str | None
    image_url: str | None
    current_price: float
    avg_90d: float
    discount_pct: float
    deal_score: int
    fake_sale: bool


class CategoryItem(BaseModel):
    name: str
    count: int


class StatsResponse(BaseModel):
    total_products: int
    total_price_points: int
    real_price_points: int
    synthetic_price_points: int
    average_deal_score: float
    detected_fake_sales: int


def get_db() -> Generator[Session, None, None]:
    """Provide one database session per request and always close it."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def utc_cutoff(days: int) -> datetime:
    """Return a naive UTC cutoff for the project's naive DateTime columns."""
    return (datetime.now(timezone.utc) - timedelta(days=days)).replace(tzinfo=None)


def latest_prices(db: Session, product_ids: list[int]) -> dict[int, float]:
    """Get each requested product's newest price in one query."""
    if not product_ids:
        return {}

    points = db.scalars(
        select(PricePoint)
        .where(PricePoint.product_id.in_(product_ids))
        .order_by(PricePoint.product_id, PricePoint.scraped_at.desc(), PricePoint.id.desc())
    ).all()

    prices = {}
    for point in points:
        # The query is newest-first within each product, so the first wins.
        prices.setdefault(point.product_id, point.price)
    return prices


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/products", response_model=ProductListResponse)
def list_products(
    search: str | None = None,
    category: str | None = None,
    page: int = Query(1, ge=1),
    page_size: int = Query(24, ge=1, le=100),
    db: Session = Depends(get_db),
):
    """Return a searchable, paginated product list with current prices."""
    query = select(Product)
    count_query = select(func.count(Product.id))

    if search:
        search_filter = Product.name.ilike(f"%{search}%")
        query = query.where(search_filter)
        count_query = count_query.where(search_filter)
    if category:
        category_filter = Product.category == category
        query = query.where(category_filter)
        count_query = count_query.where(category_filter)

    total = db.scalar(count_query) or 0
    products = db.scalars(
        query.order_by(Product.id).offset((page - 1) * page_size).limit(page_size)
    ).all()
    prices = latest_prices(db, [product.id for product in products])

    return {
        "products": [
            {
                "id": product.id,
                "name": product.name,
                "category": product.category,
                "image_url": product.image_url,
                "current_price": prices.get(product.id),
            }
            for product in products
        ],
        "total": total,
    }


@app.get("/products/{product_id}", response_model=ProductDetail)
def product_detail(product_id: int, db: Session = Depends(get_db)):
    """Return product information, price statistics, and fake-sale status."""
    product = db.get(Product, product_id)
    if product is None:
        raise HTTPException(status_code=404, detail="Product not found")

    try:
        stats = get_price_stats(db, product_id)
    except ValueError:
        raise HTTPException(status_code=404, detail="No price history found")

    points = db.scalars(
        select(PricePoint)
        .where(
            PricePoint.product_id == product_id,
            PricePoint.scraped_at >= utc_cutoff(90),
        )
        .order_by(PricePoint.scraped_at)
    ).all()
    prices = [(point.scraped_at, point.price) for point in points]

    return {
        "id": product.id,
        "name": product.name,
        "category": product.category,
        "image_url": product.image_url,
        "url": product.url,
        "source": product.source,
        "stats": stats,
        "fake_sale": is_fake_sale(prices),
    }


@app.get("/products/{product_id}/history", response_model=list[HistoryItem])
def product_history(
    product_id: int,
    days: int = Query(90, ge=1, le=3650),
    db: Session = Depends(get_db),
):
    """Return a product's recent history, oldest observation first."""
    if db.get(Product, product_id) is None:
        raise HTTPException(status_code=404, detail="Product not found")

    points = db.scalars(
        select(PricePoint)
        .where(
            PricePoint.product_id == product_id,
            PricePoint.scraped_at >= utc_cutoff(days),
        )
        .order_by(PricePoint.scraped_at, PricePoint.id)
    ).all()

    return [
        {
            "date": point.scraped_at.date(),
            "price": point.price,
            "is_synthetic": point.is_synthetic,
        }
        for point in points
    ]


@app.get("/products/{product_id}/forecast", response_model=ForecastResponse)
def product_forecast(
    product_id: int,
    horizon_days: int = Query(7, ge=1, le=30),
    db: Session = Depends(get_db),
):
    """Return a short, explainable trend estimate for a product."""
    if db.get(Product, product_id) is None:
        raise HTTPException(status_code=404, detail="Product not found")

    try:
        return forecast_price(db, product_id, horizon_days=horizon_days)
    except ValueError as error:
        raise HTTPException(status_code=404, detail=str(error)) from error


@app.get("/deals", response_model=list[DealItem])
def deals(
    limit: int = Query(20, ge=1, le=1000),
    category: str | None = None,
    db: Session = Depends(get_db),
):
    return get_top_deals(db, limit=limit, category=category)


def display_category(category: str | None) -> str:
    """Use friendly names for the two legacy category labels."""
    if category is None or category == "Default":
        return "Uncategorized"
    if category == "Add a comment":
        return "Other"
    return category


@app.get("/categories", response_model=list[CategoryItem])
def categories(db: Session = Depends(get_db)):
    """Return category names and product counts, with friendly labels."""
    rows = db.execute(
        select(Product.category, func.count(Product.id)).group_by(Product.category)
    ).all()

    # Combine categories if multiple stored labels map to the same display name.
    counts: dict[str, int] = {}
    for category, count in rows:
        name = display_category(category)
        counts[name] = counts.get(name, 0) + count

    return [
        {"name": name, "count": count}
        for name, count in sorted(counts.items(), key=lambda item: item[0].lower())
    ]


@app.get("/stats", response_model=StatsResponse)
def stats(db: Session = Depends(get_db)):
    """Return database totals and aggregate deal-detection metrics."""
    total_products = db.scalar(select(func.count(Product.id))) or 0
    total_price_points = db.scalar(select(func.count(PricePoint.id))) or 0
    real_price_points = db.scalar(
        select(func.count(PricePoint.id)).where(PricePoint.is_synthetic.is_(False))
    ) or 0
    synthetic_price_points = db.scalar(
        select(func.count(PricePoint.id)).where(PricePoint.is_synthetic.is_(True))
    ) or 0

    # The deal service already performs the grouping and fake-sale detection.
    all_deals = get_top_deals(db, limit=max(total_products, 1))
    average_deal_score = (
        sum(deal["deal_score"] for deal in all_deals) / len(all_deals)
        if all_deals
        else 0.0
    )
    detected_fake_sales = sum(1 for deal in all_deals if deal["fake_sale"])

    return {
        "total_products": total_products,
        "total_price_points": total_price_points,
        "real_price_points": real_price_points,
        "synthetic_price_points": synthetic_price_points,
        "average_deal_score": average_deal_score,
        "detected_fake_sales": detected_fake_sales,
    }
