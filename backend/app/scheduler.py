"""Run the product scraper on a repeating schedule.

Run from the ``backend`` directory with:

    python -m app.scheduler
    python -m app.scheduler --now
"""

import argparse
import logging
import time

from apscheduler.schedulers.blocking import BlockingScheduler

from app.scrapers.books_toscrape import BooksToScrapeScraper
from app.services.ingest import ingest


logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s %(name)s: %(message)s",
)
logger = logging.getLogger(__name__)


def run_ingestion():
    """Run one scrape without allowing an error to stop future runs."""
    started_at = time.perf_counter()
    logger.info("Scheduled ingestion run started.")

    try:
        # Create a fresh scraper for each run so a previous run cannot leave
        # scraper state behind for the next scheduled run.
        ingest(BooksToScrapeScraper(delay=0.3))
    except Exception:
        # logger.exception includes the traceback, which makes failures easier
        # to diagnose while the scheduler continues running.
        logger.exception("Ingestion run failed.")
    else:
        elapsed = time.perf_counter() - started_at
        logger.info("Ingestion run finished in %.2f seconds.", elapsed)
        return

    elapsed = time.perf_counter() - started_at
    logger.info("Ingestion run finished with errors in %.2f seconds.", elapsed)


def main():
    parser = argparse.ArgumentParser(description="Run the product scraper every 6 hours.")
    parser.add_argument(
        "--now",
        action="store_true",
        help="run one ingestion immediately before starting the schedule",
    )
    args = parser.parse_args()

    scheduler = BlockingScheduler()
    scheduler.add_job(
        run_ingestion,
        trigger="interval",
        hours=6,
        id="books-to-scrape-ingestion",
        replace_existing=True,
    )

    if args.now:
        run_ingestion()

    logger.info("Starting scheduler; ingestion will run every 6 hours.")
    try:
        scheduler.start()
    except (KeyboardInterrupt, SystemExit):
        logger.info("Scheduler stopped.")


if __name__ == "__main__":
    main()
