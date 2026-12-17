// Base URL for the FastAPI backend. Change this one constant if the server moves.
const API_BASE_URL = 'http://localhost:8000';

/**
 * Fetch JSON from an API path and throw a clear error if the request fails.
 */
async function fetchJson(path, signal) {
  const response = await fetch(`${API_BASE_URL}${path}`, { signal });

  if (!response.ok) {
    let message = `Request failed with status ${response.status}`;
    try {
      const data = await response.json();
      if (data && data.detail) {
        message = data.detail;
      }
    } catch {
      // Ignore JSON parsing errors when the error body is not JSON.
    }
    throw new Error(message);
  }

  return response.json();
}

/**
 * Fetch overall database and deal-detection statistics.
 */
export function fetchStats(signal) {
  return fetchJson('/stats', signal);
}

/**
 * Fetch all product categories with their product counts.
 */
export function fetchCategories(signal) {
  return fetchJson('/categories', signal);
}

/**
 * Fetch the top deals, optionally filtered by category.
 */
export function fetchDeals({ limit = 20, category = '' } = {}, signal) {
  const params = new URLSearchParams({ limit: String(limit) });
  if (category) {
    params.set('category', category);
  }
  return fetchJson(`/deals?${params.toString()}`, signal);
}

/**
 * Fetch a paginated list of all products, with optional search and category filters.
 */
export function fetchProducts(
  { search = '', category = '', page = 1, pageSize = 24 } = {},
  signal
) {
  const params = new URLSearchParams({
    page: String(page),
    page_size: String(pageSize),
  });
  if (search) {
    params.set('search', search);
  }
  if (category) {
    params.set('category', category);
  }
  return fetchJson(`/products?${params.toString()}`, signal);
}

/**
 * Fetch full details and 90-day price statistics for a single product.
 */
export function fetchProductDetail(productId, signal) {
  return fetchJson(`/products/${productId}`, signal);
}

/**
 * Fetch daily price history for a single product over the last N days.
 */
export function fetchProductHistory(productId, days = 90, signal) {
  return fetchJson(`/products/${productId}/history?days=${days}`, signal);
}

/**
 * Fetch the short-term price forecast for a single product.
 */
export function fetchProductForecast(productId, signal) {
  return fetchJson(`/products/${productId}/forecast`, signal);
}
