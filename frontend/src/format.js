const gbpFormatter = new Intl.NumberFormat('en-GB', {
  style: 'currency',
  currency: 'GBP',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/**
 * Format a numeric price in British Pounds (e.g. "£12.99").
 */
export function formatGBP(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) {
    return '—';
  }
  return gbpFormatter.format(Number(value));
}

/**
 * Format a percentage value with one decimal place (e.g. "14.5%").
 */
export function formatPercent(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) {
    return '0.0%';
  }
  return `${Number(value).toFixed(1)}%`;
}

/**
 * Return a CSS modifier name based on the 0-100 deal score thresholds.
 */
export function getScoreTier(score) {
  if (score >= 70) return 'high';
  if (score >= 40) return 'medium';
  return 'low';
}

/**
 * Map raw legacy category labels to user-friendly display names.
 */
export function formatCategory(category) {
  if (!category || category === 'Default') return 'Uncategorized';
  if (category === 'Add a comment') return 'Other';
  return category;
}
