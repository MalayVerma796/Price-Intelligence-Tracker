import logging

from app.database import SessionLocal
from app.models import Product, PricePoint
from app.scrapers.books_toscrape import BooksToScrapeScraper

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
logger = logging.getLogger(__name__)


def ingest(scraper):
    items = scraper.fetch_products()
    db = SessionLocal()
    new_products = 0
    try:
        for item in items:
            # Do we already know this product? Look it up by URL.
            product = db.query(Product).filter_by(url=item.url).first()

            if product is None:
                product = Product(
                    name=item.name,
                    url=item.url,
                    source=item.source,
                    category=item.category,
                    image_url=item.image_url,
                )
                db.add(product)
                db.flush()  # sends it to the DB so product.id gets assigned
                new_products += 1

            # Always add a NEW price row (this builds the history)
            db.add(PricePoint(product_id=product.id, price=item.price, currency=item.currency))

        db.commit()  # save everything at once
        logger.info("Done. Scraped %d items, %d were new products.", len(items), new_products)
    except Exception:
        db.rollback()  # undo everything if something went wrong
        raise
    finally:
        db.close()


if __name__ == "__main__":
    # Test with just 2 categories first!
    ingest(BooksToScrapeScraper(delay=0.3))
