import { formatCategory } from '../format';

/**
 * Filter bar with name search, category dropdown, and fake-sale visibility toggle.
 */
export function FilterBar({
  searchQuery,
  onSearchChange,
  categories,
  selectedCategory,
  onCategoryChange,
  showFakeSales,
  onShowFakeSalesChange,
  showFakeSalesDisabled = false,
}) {
  return (
    <section className="filter-bar" aria-label="Deal filters">
      <div className="filter-field filter-field--search">
        <label htmlFor="deal-search" className="filter-label">
          Search products
        </label>
        <input
          id="deal-search"
          type="search"
          className="filter-input"
          placeholder="Filter by product name..."
          value={searchQuery}
          onChange={(event) => onSearchChange(event.target.value)}
        />
      </div>

      <div className="filter-field filter-field--category">
        <label htmlFor="category-select" className="filter-label">
          Category
        </label>
        <select
          id="category-select"
          className="filter-select"
          value={selectedCategory}
          onChange={(event) => onCategoryChange(event.target.value)}
        >
          <option value="">All categories</option>
          {categories.map((cat) => (
            <option key={cat.name} value={cat.name}>
              {formatCategory(cat.name)} ({cat.count})
            </option>
          ))}
        </select>
      </div>

      <div className="filter-toggle-wrap">
        <label
          className={`toggle-label${showFakeSalesDisabled ? ' is-disabled' : ''}`}
          htmlFor="show-fake-sales"
          title={
            showFakeSalesDisabled
              ? 'Applies to the Top deals tab'
              : 'Show or hide products flagged as fake sales'
          }
        >
          <input
            id="show-fake-sales"
            type="checkbox"
            className="toggle-checkbox"
            checked={showFakeSales}
            disabled={showFakeSalesDisabled}
            onChange={(event) => onShowFakeSalesChange(event.target.checked)}
          />
          <span className="toggle-switch" aria-hidden="true" />
          <span>Show fake sales</span>
        </label>
      </div>
    </section>
  );
}
