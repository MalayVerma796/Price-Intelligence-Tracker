/**
 * Displays the top row of 4 summary statistic cards fetched from /stats.
 */
export function StatsRow({ stats, loading }) {
  const cards = [
    {
      label: 'Total Products',
      value: stats ? stats.total_products.toLocaleString() : '—',
      hint: 'Tracked in catalog',
      tone: 'default',
    },
    {
      label: 'Price Points Tracked',
      value: stats ? stats.total_price_points.toLocaleString() : '—',
      hint: stats
        ? `${stats.real_price_points.toLocaleString()} real · ${stats.synthetic_price_points.toLocaleString()} synthetic`
        : '90-day observations',
      tone: 'default',
    },
    {
      label: 'Average Deal Score',
      value: stats ? `${stats.average_deal_score.toFixed(1)} / 100` : '—',
      hint: 'Across all scored items',
      tone: 'accent',
    },
    {
      label: 'Fake Sales Detected',
      value: stats ? stats.detected_fake_sales.toLocaleString() : '—',
      hint: 'Pre-sale price spikes',
      tone: stats && stats.detected_fake_sales > 0 ? 'danger' : 'default',
    },
  ];

  return (
    <section className="stats-grid" aria-label="Dashboard summary statistics">
      {cards.map((card) => (
        <div
          key={card.label}
          className={`stat-card stat-card--${card.tone}${loading ? ' is-loading' : ''}`}
        >
          <span className="stat-label">{card.label}</span>
          <strong className="stat-value">{loading ? '…' : card.value}</strong>
          <span className="stat-hint">{card.hint}</span>
        </div>
      ))}
    </section>
  );
}
