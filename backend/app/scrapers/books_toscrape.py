import logging
import re
import time
from urllib.parse import urljoin

import requests
from bs4 import BeautifulSoup

from app.scrapers.base import BaseScraper, ProductData

logger = logging.getLogger(__name__)

BASE_URL = "https://books.toscrape.com/"
HEADERS = {"User-Agent": "PriceTrackerBot/1.0 (student project)"}


class BooksToScrapeScraper(BaseScraper):
    def __init__(self, max_categories=None, delay=1.0):
        self.max_categories = max_categories  # small number while testing
        self.delay = delay                    # seconds to wait between requests

    def _get_soup(self, url):
        """Download a page and return it as a searchable BeautifulSoup object."""
        response = requests.get(url, headers=HEADERS, timeout=10)
        response.raise_for_status()           # raise an error if the page failed
        response.encoding = "utf-8"
        time.sleep(self.delay)                # be polite to the server
        return BeautifulSoup(response.text, "html.parser")

    def _get_categories(self):
        """Read the category list from the sidebar of the home page."""
        soup = self._get_soup(BASE_URL)
        links = soup.select("div.side_categories ul li ul li a")
        return [(a.text.strip(), urljoin(BASE_URL, a["href"])) for a in links]

    def fetch_products(self):
        products = []
        categories = self._get_categories()
        if self.max_categories:
            categories = categories[: self.max_categories]

        for category_name, category_url in categories:
            page_url = category_url
            while page_url:  # keep going until there is no "next" page
                try:
                    soup = self._get_soup(page_url)
                except Exception as e:
                    logger.error("Failed to fetch %s: %s", page_url, e)
                    break  # skip the rest of this category, continue with others

                for card in soup.select("article.product_pod"):
                    link = card.select_one("h3 a")
                    price_text = card.select_one("p.price_color").text
                    price = float(re.sub(r"[^\d.]", "", price_text))  # "£51.77" -> 51.77
                    image = card.select_one("img")["src"]

                    products.append(ProductData(
                        name=link["title"],
                        price=price,
                        url=urljoin(page_url, link["href"]),
                        category=category_name,
                        image_url=urljoin(page_url, image),
                        source="books.toscrape.com",
                    ))

                next_btn = soup.select_one("li.next a")
                page_url = urljoin(page_url, next_btn["href"]) if next_btn else None

            logger.info("Finished category %s (total so far: %d)", category_name, len(products))

        return products
