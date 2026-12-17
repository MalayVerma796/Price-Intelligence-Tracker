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

function App() {
  // Summary stats and category options loaded once on startup
  const [stats, setStats] = useState(null);
  const [categories, setCategories] = useState([]);
  const [overviewLoading, setOverviewLoading] = useState(true);
  const [overviewError, setOverviewError] = useState('');

  // Active grid tab ("top", "fake", or "all") and pagination
  const [activeTab, setActiveTab] = useState('top');
  const [page, setPage] = useState(1);

  // Loaded items for the active tab (deals or paginated catalog products)
  const [items, setItems] = useState([]);
  const [totalProducts, setTotalProducts] = useState(0);
  const [listLoading, setListLoading] = useState(true);
  const [listError, setListError] = useState('');

  // Filter bar state
  const [selectedCategory, setSelectedCategory] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [showFakeSales, setShowFakeSales] = useState(true);

  // Selected product ID for the price history modal (null = closed)
  const [selectedProductId, setSelectedProductId] = useState(null);

  // Incrementing counters allow clean retry actions for failed requests
  const [overviewReloadKey, setOverviewReloadKey] = useState(0);
  const [listReloadKey, setListReloadKey] = useState(0);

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
      setListError('');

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

  // Load paginated catalog items for the "All" tab
  useEffect(() => {
    if (activeTab !== 'all') {
      return;
    }

    const controller = new AbortController();

    async function loadAllProducts() {
      setListLoading(true);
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
        setItems(data.products || []);
        setTotalProducts(data.total || 0);
      } catch (err) {
        if (err.name !== 'AbortError') {
          setListError(err.message || 'Could not load products.');
        }
      } finally {
        if (!controller.signal.aborted) {
          setListLoading(false);
        }
      }
    }

    loadAllProducts();

    return () => controller.abort();
  }, [activeTab, selectedCategory, debouncedSearch, page, listReloadKey]);

  // Reset pagination whenever the user switches tabs, category, or search text
  function handleTabChange(nextTab) {
    if (nextTab === activeTab) return;
    setItems([]);
    setPage(1);
    setActiveTab(nextTab);
  }

  function handleCategoryChange(nextCategory) {
    setPage(1);
    setSelectedCategory(nextCategory);
  }

  function handleSearchChange(nextSearch) {
    setPage(1);
    setSearchQuery(nextSearch);
  }

  // Compute the visible slice and pagination metadata for the active tab
  const { displayedItems, totalMatching, totalPages, safePage } = useMemo(() => {
    const normalizedQuery = searchQuery.trim().toLowerCase();

    if (activeTab === 'all') {
      const pages = Math.max(1, Math.ceil(totalProducts / PAGE_SIZE));
      return {
        displayedItems: items,
        totalMatching: totalProducts,
        totalPages: pages,
        safePage: Math.min(page, pages),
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
      const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
      const currentPage = Math.min(page, pages);
      const start = (currentPage - 1) * PAGE_SIZE;
      return {
        displayedItems: filtered.slice(start, start + PAGE_SIZE),
        totalMatching: filtered.length,
        totalPages: pages,
        safePage: currentPage,
      };
    }

    return {
      displayedItems: filtered,
      totalMatching: items.length,
      totalPages: 1,
      safePage: 1,
    };
  }, [activeTab, items, totalProducts, page, searchQuery, showFakeSales]);

  const activeTabLabel =
    VIEW_TABS.find((tab) => tab.id === activeTab)?.label || 'Top deals';

  const countLabel = useMemo(() => {
    if (activeTab === 'top') {
      return `Showing ${displayedItems.length} of ${totalMatching} loaded`;
    }
    if (totalMatching === 0) {
      return '0 products';
    }
    const start = (safePage - 1) * PAGE_SIZE + 1;
    const end = start + displayedItems.length - 1;
    return `Showing ${start}–${end} of ${totalMatching}`;
  }, [activeTab, displayedItems.length, totalMatching, safePage]);

  return (
    <div className="dashboard">
      <header className="dashboard-header">
        <div>
          <h1 className="dashboard-title">Price Intelligence Tracker</h1>
          <p className="dashboard-subtitle">
            Monitor 90-day price history, real discounts, and flagged fake sales.
          </p>
        </div>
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
            <div className="state-box" role="status">
              Loading {activeTabLabel.toLowerCase()}…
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
            <div className="state-box">
              No products match your current filters. Try clearing the search box
              or switching categories.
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

              {totalPages > 1 && (
                <nav className="pagination" aria-label="Product pagination">
                  <button
                    type="button"
                    className="pagination-btn"
                    disabled={safePage <= 1}
                    onClick={() => setPage((prev) => Math.max(1, prev - 1))}
                  >
                    Previous
                  </button>
                  <span className="pagination-info">
                    Page {safePage} of {totalPages}
                  </span>
                  <button
                    type="button"
                    className="pagination-btn"
                    disabled={safePage >= totalPages}
                    onClick={() =>
                      setPage((prev) => Math.min(totalPages, prev + 1))
                    }
                  >
                    Next
                  </button>
                </nav>
              )}
            </>
          )}
        </section>
      </main>

      <ProductModal
        productId={selectedProductId}
        onClose={() => setSelectedProductId(null)}
      />
    </div>
  );
}

export default App;
