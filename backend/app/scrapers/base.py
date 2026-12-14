from abc import ABC, abstractmethod
from dataclasses import dataclass


@dataclass
class ProductData:
    """A simple container holding the details of ONE scraped product."""
    name: str
    price: float
    url: str
    category: str
    image_url: str
    source: str
    currency: str = "GBP"


class BaseScraper(ABC):
    """The rulebook: every scraper MUST have a fetch_products() method."""

    @abstractmethod
    def fetch_products(self) -> list[ProductData]:
        ...
