import { useEffect, useMemo, useState } from 'react';
import {
  fetchCategories,
  fetchDeals,
  fetchProducts,
  fetchStats,
} from './api';
import { DealCard } from './components/DealCard';
import { FilterBar } from './components/FilterBar';
import { ProductModal } from './components/ProductModal';
import { StatsRow } from './components/StatsRow';
import './App.css';

const VIEW_TABS = [
  { id: 'top', label: 'Top deals' },
  { id: 'fake', label: 'Flagged fake sales' },
  { id: 'all', label: 'All' },
];

const PAGE_SIZE = 24;
const SKELETON_CARD_COUNT = 8;

function App() {
  // Summary stats and category options loaded once on startup
  const [stats, setStats] = useState(null);
  const [categories, setCategories] = useState([]);
  const [overviewLoading, setOverviewLoading] = useState(true);
  const [overviewError, setOverviewError] = useState('');

  // Active grid tab ("top", "fake", or "all") and incremental "Load more" state
  const [activeTab, setActiveTab] = useState('top');
  const [page, setPage] = useState(1);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  // Loaded items for the active tab (deals or catalog products)
  const [items, setItems] = useState([]);
  const [totalProducts, setTotalProducts] = useState(0);
  const [listLoading, setListLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [listError, setListError] = useState('');

  // Filter bar state
  const [selectedCategory, setSelectedCategory] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [showFakeSales, setShowFakeSales] = useState(true);

  // Selected product ID for the price history modal (null = closed)
  const [selectedProductId, setSelectedProductId] = useState(null);

  // Theme choice stored in React state only (no localStorage)
  const [darkMode, setDarkMode] = useState(false);

  // Incrementing counters allow clean retry actions for failed requests
  const [overviewReloadKey, setOverviewReloadKey] = useState(0);
  const [listReloadKey, setListReloadKey] = useState(0);

  // Apply the active theme attribute to <html> so CSS variables update everywhere
  useEffect(() => {
    document.documentElement.dataset.theme = darkMode ? 'dark' : 'light';
  }, [darkMode]);

  // Debounce search text slightly before querying /products on the "All" tab
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchQuery);
    }, 250);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  // Load summary stats and category dropdown options
  useEffect(() => {
    const controller = new AbortController();

    async function loadOverview() {
      setOverviewLoading(true);
      setOverviewError('');

      try {
        const [statsData, categoriesData] = await Promise.all([
          fetchStats(controller.signal),
          fetchCategories(controller.signal),
        ]);
        setStats(statsData);
        setCategories(categoriesData);
      } catch (err) {
        if (err.name !== 'AbortError') {
          setOverviewError(
            err.message || 'Could not load dashboard summary from the server.'
          );
        }
      } finally {
        if (!controller.signal.aborted) {
          setOverviewLoading(false);
        }
      }
    }

    loadOverview();

    return () => controller.abort();
  }, [overviewReloadKey]);

  // Load deals for the "Top deals" (limit=20) and "Flagged fake sales" (limit=1000) tabs
  useEffect(() => {
    if (activeTab === 'all') {
      return;
    }

    const controller = new AbortController();
    const limit = activeTab === 'fake' ? 1000 : 20;

    async function loadDeals() {
      setListLoading(true);
      setLoadingMore(false);
      setListError('');
      setItems([]);

      try {
        const data = await fetchDeals(
          { limit, category: selectedCategory },
          controller.signal
        );
        setItems(data);
      } catch (err) {
        if (err.name !== 'AbortError') {
          setListError(err.message || 'Could not load deals.');
        }
      } finally {
        if (!controller.signal.aborted) {
          setListLoading(false);
        }
      }
    }

    loadDeals();

    return () => controller.abort();
  }, [activeTab, selectedCategory, listReloadKey]);

  // Load catalog items for the "All" tab (24 per page, appending on "Load more")
  useEffect(() => {
    if (activeTab !== 'all') {
      return;
    }

    const controller = new AbortController();
    const isFirstPage = page === 1;

    async function loadAllProducts() {
      if (isFirstPage) {
        setListLoading(true);
        setItems([]);
      } else {
        setLoadingMore(true);
      }
      setListError('');

      try {
        const data = await fetchProducts(
          {
            search: debouncedSearch.trim(),
            category: selectedCategory,
            page,
            pageSize: PAGE_SIZE,
          },
          controller.signal
        );
        const batch = data.products || [];
        setTotalProducts(data.total || 0);
        setItems((prev) => {
          if (isFirstPage) return batch;
          const seen = new Set(prev.map((product) => product.id));
          return [...prev, ...batch.filter((product) => !seen.has(product.id))];
        });
      } catch (err) {
        if (err.name !== 'AbortError') {
          setListError(err.message || 'Could not load products.');
        }
      } finally {
        if (!controller.signal.aborted) {
          setListLoading(false);
          setLoadingMore(false);
        }
      }
    }

    loadAllProducts();

    return () => controller.abort();
  }, [activeTab, selectedCategory, debouncedSearch, page, listReloadKey]);

  // Reset incremental counts when the user switches tabs, category, or search text
  function handleTabChange(nextTab) {
    if (nextTab === activeTab) return;
    setItems([]);
    setPage(1);
    setVisibleCount(PAGE_SIZE);
    setActiveTab(nextTab);
  }

  function handleCategoryChange(nextCategory) {
    setPage(1);
    setVisibleCount(PAGE_SIZE);
    setSelectedCategory(nextCategory);
  }

  function handleSearchChange(nextSearch) {
    setPage(1);
    setVisibleCount(PAGE_SIZE);
    setSearchQuery(nextSearch);
  }

  function handleClearFilters() {
    setSearchQuery('');
    setDebouncedSearch('');
    setSelectedCategory('');
    setShowFakeSales(true);
    setPage(1);
    setVisibleCount(PAGE_SIZE);
  }

  // Compute the visible slice and total matching count for the active tab
  const { displayedItems, totalMatching } = useMemo(() => {
    const normalizedQuery = searchQuery.trim().toLowerCase();

    if (activeTab === 'all') {
      return {
        displayedItems: items,
        totalMatching: totalProducts,
      };
    }

    const filtered = items.filter((deal) => {
      if (activeTab === 'fake') {
        if (!deal.fake_sale) return false;
      } else if (!showFakeSales && deal.fake_sale) {
        return false;
      }

      if (normalizedQuery && !deal.name.toLowerCase().includes(normalizedQuery)) {
        return false;
      }
      return true;
    });

    if (activeTab === 'fake') {
      return {
        displayedItems: filtered.slice(0, visibleCount),
        totalMatching: filtered.length,
      };
    }

    return {
      displayedItems: filtered,
      totalMatching: items.length,
    };
  }, [activeTab, items, totalProducts, visibleCount, searchQuery, showFakeSales]);

  const activeTabLabel =
    VIEW_TABS.find((tab) => tab.id === activeTab)?.label || 'Top deals';

  const countLabel = `Showing ${displayedItems.length} of ${totalMatching}`;
  const hasMoreItems =
    activeTab !== 'top' &&
    totalMatching > PAGE_SIZE &&
    displayedItems.length < totalMatching;

  function handleLoadMore() {
    if (activeTab === 'fake') {
      setVisibleCount((prev) => prev + PAGE_SIZE);
    } else if (activeTab === 'all') {
      setPage((prev) => prev + 1);
    }
  }

  const liveProductCount = stats?.total_products
    ? stats.total_products.toLocaleString()
    : '1,000';

  return (
    <div className="dashboard">
      <header className="dashboard-header">
        <div className="header-top">
          <h1 className="dashboard-title">Price Intelligence Tracker</h1>
          <div className="header-actions">
            <span className="live-pill">
              <span className="live-pill-dot" aria-hidden="true" />
              Live data: {liveProductCount} products
            </span>
            <button
              type="button"
              className="theme-toggle-btn"
              aria-pressed={darkMode}
              aria-label={
                darkMode ? 'Switch to light mode' : 'Switch to dark mode'
              }
              onClick={() => setDarkMode((prev) => !prev)}
            >
              <span aria-hidden="true">{darkMode ? '☀️' : '🌙'}</span>
              <span>{darkMode ? 'Light' : 'Dark'}</span>
            </button>
          </div>
        </div>
        <p className="dashboard-subtitle">
          Monitor 90-day price history, real discounts, and flagged fake sales.
        </p>
        <p className="dashboard-explainer">
          We separate real discounts from fake sales.
        </p>
      </header>

      <main className="dashboard-main">
        {overviewError ? (
          <div className="error-banner" role="alert">
            <span>Unable to load stats: {overviewError}</span>
            <button
              type="button"
              className="retry-btn"
              onClick={() => setOverviewReloadKey((prev) => prev + 1)}
            >
              Retry
            </button>
          </div>
        ) : (
          <StatsRow stats={stats} loading={overviewLoading} />
        )}

        <FilterBar
          searchQuery={searchQuery}
          onSearchChange={handleSearchChange}
          categories={categories}
          selectedCategory={selectedCategory}
          onCategoryChange={handleCategoryChange}
          showFakeSales={showFakeSales}
          onShowFakeSalesChange={setShowFakeSales}
          showFakeSalesDisabled={activeTab !== 'top'}
        />

        <section className="deals-section" aria-labelledby="grid-section-heading">
          <div className="section-header">
            <div className="section-title-group">
              <h2 id="grid-section-heading" className="section-title">
                {activeTabLabel}
              </h2>
              {!listLoading && !listError && (
                <span className="section-count">{countLabel}</span>
              )}
            </div>

            <div className="view-tabs" role="tablist" aria-label="Product view">
              {VIEW_TABS.map((tab) => {
                const isSelected = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    className={`view-tab${isSelected ? ' is-active' : ''}`}
                    onClick={() => handleTabChange(tab.id)}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>

          {listLoading && (
            <div
              className="deals-grid"
              aria-label={`Loading ${activeTabLabel.toLowerCase()}`}
              aria-busy="true"
            >
              {Array.from({ length: SKELETON_CARD_COUNT }, (_, idx) => (
                <div key={idx} className="skeleton-card">
                  <div className="skeleton skeleton-media" />
                  <div className="skeleton-card-body">
                    <div className="skeleton skeleton-line skeleton-line--xs" />
                    <div className="skeleton skeleton-line skeleton-line--full" />
                    <div className="skeleton skeleton-line skeleton-line--md" />
                    <div className="skeleton-card-row">
                      <div className="skeleton skeleton-line skeleton-line--sm" />
                      <div className="skeleton skeleton-pill" />
                    </div>
                    <div className="skeleton skeleton-bar" />
                  </div>
                </div>
              ))}
            </div>
          )}

          {listError && !listLoading && (
            <div className="error-banner" role="alert">
              <span>Unable to load products: {listError}</span>
              <button
                type="button"
                className="retry-btn"
                onClick={() => setListReloadKey((prev) => prev + 1)}
              >
                Retry
              </button>
            </div>
          )}

          {!listLoading && !listError && displayedItems.length === 0 && (
            <div className="empty-state">
              <span className="empty-state-icon" aria-hidden="true">
                🔍
              </span>
              <h3 className="empty-state-title">No matching products</h3>
              <p className="empty-state-text">
                No deals match your current search or category selection.
              </p>
              <button
                type="button"
                className="clear-filters-btn"
                onClick={handleClearFilters}
              >
                Clear filters
              </button>
            </div>
          )}

          {!listLoading && !listError && displayedItems.length > 0 && (
            <>
              <div className="deals-grid">
                {displayedItems.map((item) => (
                  <DealCard
                    key={item.product_id ?? item.id}
                    deal={item}
                    onSelect={setSelectedProductId}
                  />
                ))}
              </div>

              {hasMoreItems && (
                <div className="load-more-wrap">
                  <span className="load-more-status">{countLabel}</span>
                  <button
                    type="button"
                    className="load-more-btn"
                    disabled={loadingMore}
                    onClick={handleLoadMore}
                  >
                    {loadingMore ? 'Loading more…' : 'Load more'}
                  </button>
                </div>
              )}
            </>
          )}
        </section>
      </main>

      <footer className="dashboard-footer">
        <p className="footer-text">
          Built with Python, FastAPI, PostgreSQL, React. Price history is partly
          simulated; real prices come from scheduled scraping.
        </p>
        <a
          href="https://github.com"
          target="_blank"
          rel="noreferrer"
          className="footer-link"
        >
          GitHub ↗
        </a>
      </footer>

      <ProductModal
        productId={selectedProductId}
        onClose={() => setSelectedProductId(null)}
      />
    </div>
  );
}

export default App;
