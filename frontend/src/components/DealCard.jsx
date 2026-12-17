import { useState } from 'react';
import { formatGBP, formatPercent, getScoreTier } from '../format';

/**
 * Product card shown in the grid.
 * Supports both deal items (from /deals) and catalog items (from /products).
 */
export function DealCard({ deal, onSelect }) {
  const [imgFailed, setImgFailed] = useState(false);

  const productId = deal.product_id ?? deal.id;
  const hasDealMetrics = typeof deal.deal_score === 'number';
  const scoreTier = hasDealMetrics ? getScoreTier(deal.deal_score) : 'neutral';
  const hasDiscount = hasDealMetrics && deal.discount_pct > 0;

  return (
    <button
      type="button"
      className="deal-card"
      onClick={() => onSelect(productId)}
      aria-label={`View price history for ${deal.name}`}
    >
      <div className="deal-card-media">
        {deal.image_url && !imgFailed ? (
          <img
            src={deal.image_url}
            alt={deal.name}
            loading="lazy"
            className="deal-card-image"
            onError={() => setImgFailed(true)}
          />
        ) : (
          <div className="deal-card-placeholder" aria-hidden="true">
            No image
          </div>
        )}

        {/* Deal score badge in the top-right corner when deal metrics are available */}
        {hasDealMetrics && (
          <span className={`score-badge score-badge--${scoreTier}`}>
            Score {deal.deal_score}
          </span>
        )}

        {/* Red warning badge when the backend flags a fake sale */}
        {deal.fake_sale && (
          <span className="fake-sale-badge">Fake sale</span>
        )}
      </div>

      <div className="deal-card-body">
        {deal.category && (
          <span className="deal-category">{deal.category}</span>
        )}

        <h3 className="deal-name" title={deal.name}>
          {deal.name}
        </h3>

        <div className="deal-pricing">
          <div className="deal-price-group">
            <span className="deal-price">{formatGBP(deal.current_price)}</span>
            {hasDealMetrics && (
              <span className="deal-avg">90d avg {formatGBP(deal.avg_90d)}</span>
            )}
          </div>

          {hasDealMetrics ? (
            <span
              className={`discount-pill ${
                hasDiscount ? 'discount-pill--positive' : 'discount-pill--neutral'
              }`}
            >
              {hasDiscount
                ? `${formatPercent(deal.discount_pct)} off`
                : `${formatPercent(Math.abs(deal.discount_pct))} above avg`}
            </span>
          ) : (
            <span className="discount-pill discount-pill--neutral">
              View history
            </span>
          )}
        </div>
      </div>
    </button>
  );
}
