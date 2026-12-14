from datetime import datetime
from sqlalchemy import Column, Integer, String, Float, DateTime, Boolean, ForeignKey, Index
from sqlalchemy.orm import relationship
from app.database import Base


class Product(Base):
    __tablename__ = "products"

    id = Column(Integer, primary_key=True)
    name = Column(String, nullable=False)
    url = Column(String, unique=True, nullable=False)
    source = Column(String)
    category = Column(String)
    image_url = Column(String)
    created_at = Column(DateTime, default=datetime.utcnow)

    prices = relationship("PricePoint", back_populates="product")


class PricePoint(Base):
    __tablename__ = "price_points"

    id = Column(Integer, primary_key=True)
    product_id = Column(Integer, ForeignKey("products.id"), nullable=False)
    price = Column(Float, nullable=False)
    currency = Column(String, default="GBP")
    scraped_at = Column(DateTime, default=datetime.utcnow)
    is_synthetic = Column(Boolean, default=False)

    product = relationship("Product", back_populates="prices")

    __table_args__ = (Index("ix_price_product_time", "product_id", "scraped_at"),)
