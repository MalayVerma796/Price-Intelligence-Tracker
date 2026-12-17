import { useEffect, useRef, useState } from 'react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { fetchProductDetail, fetchProductHistory } from '../api';
import { formatGBP, formatPercent, getScoreTier } from '../format';

/**
 * Format an ISO date string ("2026-10-05") as a short label like "5 Oct".
 */
function formatShortDate(isoDate) {
  const parsed = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return parsed.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

/**
 * Modal dialog displaying a product's 90-day price history chart and statistics.
 */
export function ProductModal({ productId, onClose }) {
  const dialogRef = useRef(null);
  const pressedOutsideRef = useRef(false);

  const [detail, setDetail] = useState(null);
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  // Sync the native <dialog> top-layer modal with the selected productId prop.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (productId !== null) {
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [productId]);

  // Fetch product details and 90-day price history whenever productId changes.
  useEffect(() => {
    if (productId === null) {
      return;
    }

    const controller = new AbortController();

    async function loadProduct() {
      setLoading(true);
      setError('');
      setDetail(null);
      setHistory([]);

      try {
        const [productData, historyData] = await Promise.all([
          fetchProductDetail(productId, controller.signal),
          fetchProductHistory(productId, 90, controller.signal),
        ]);
        setDetail(productData);
        setHistory(historyData);
      } catch (err) {
        if (err.name !== 'AbortError') {
          setError(err.message || 'Could not load product details.');
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    loadProduct();

    return () => controller.abort();
  }, [productId, reloadKey]);

  // Fallback light-dismiss for browsers (e.g. Safari) without <dialog closedby="any">.
  function isOutsideDialog(event, dialog) {
    const rect = dialog.getBoundingClientRect();
    return (
      event.clientX < rect.left ||
      event.clientX > rect.right ||
      event.clientY < rect.top ||
      event.clientY > rect.bottom
    );
  }

  function handlePointerDown(event) {
    const dialog = dialogRef.current;
    if (!dialog) return;
    pressedOutsideRef.current = isOutsideDialog(event, dialog);
  }

  function handlePointerUp(event) {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (pressedOutsideRef.current && isOutsideDialog(event, dialog)) {
      dialog.close();
    }
    pressedOutsideRef.current = false;
  }

  function handleNativeClose() {
    const dialog = dialogRef.current;
    if (dialog) {
      dialog.returnValue = '';
    }
    onClose();
  }

  const stats = detail?.stats;

  return (
    <dialog
      ref={dialogRef}
      className="product-modal"
      closedby="any"
      aria-labelledby="modal-product-title"
      onClose={handleNativeClose}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
    >
      <div className="modal-content">
        <header className="modal-header">
          <div className="modal-title-wrap">
            {detail?.category && (
              <span className="modal-category">{detail.category}</span>
            )}
            <h1 id="modal-product-title" className="modal-title">
              {detail ? detail.name : 'Price History'}
            </h1>
          </div>

          <button
            type="button"
            className="modal-close-btn"
            onClick={() => dialogRef.current?.close()}
            aria-label="Close modal"
            autoFocus
          >
            ✕
          </button>
        </header>

        {loading && (
          <div className="modal-status" role="status">
            Loading 90-day price history…
          </div>
        )}

        {error && !loading && (
          <div className="modal-error" role="alert">
            <p>{error}</p>
            <button
              type="button"
              className="retry-btn"
              onClick={() => setReloadKey((prev) => prev + 1)}
            >
              Try again
            </button>
          </div>
        )}

        {!loading && !error && detail && stats && (
          <>
            {detail.fake_sale && (
              <div className="fake-sale-alert" role="alert">
                <strong>Fake Sale Warning:</strong> This product&apos;s price
                was artificially spiked for 10+ days before dropping back to its
                normal level, making the apparent discount misleading.
              </div>
            )}

            <div className="modal-stats-grid">
              <div className="modal-stat">
                <span className="modal-stat-label">Current Price</span>
                <strong className="modal-stat-value">
                  {formatGBP(stats.current_price)}
                </strong>
              </div>
              <div className="modal-stat">
                <span className="modal-stat-label">90-Day Average</span>
                <strong className="modal-stat-value">
                  {formatGBP(stats.avg_90d)}
                </strong>
              </div>
              <div className="modal-stat">
                <span className="modal-stat-label">90-Day Minimum</span>
                <strong className="modal-stat-value">
                  {formatGBP(stats.min_90d)}
                </strong>
              </div>
              <div className="modal-stat">
                <span className="modal-stat-label">Discount vs Avg</span>
                <strong
                  className={`modal-stat-value modal-stat-value--${getScoreTier(
                    stats.discount_pct >= 15 ? 75 : stats.discount_pct > 0 ? 50 : 20
                  )}`}
                >
                  {stats.discount_pct > 0
                    ? `${formatPercent(stats.discount_pct)} off`
                    : `${formatPercent(Math.abs(stats.discount_pct))} above avg`}
                </strong>
              </div>
            </div>

            <div className="modal-chart-card">
              <div className="modal-chart-header">
                <h2>90-Day Price Trend</h2>
                <span className="chart-legend-note">
                  Dashed orange line = 90-day average ({formatGBP(stats.avg_90d)})
                </span>
              </div>

              {history.length === 0 ? (
                <p className="modal-status">No historical price points found.</p>
              ) : (
                <div className="modal-chart-box">
                  <ResponsiveContainer width="100%" height={280}>
                    <LineChart
                      data={history}
                      margin={{ top: 12, right: 20, bottom: 8, left: 4 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis
                        dataKey="date"
                        tickFormatter={formatShortDate}
                        tick={{ fontSize: 12, fill: '#64748b' }}
                        minTickGap={24}
                      />
                      <YAxis
                        domain={['auto', 'auto']}
                        tickFormatter={(value) => `£${Number(value).toFixed(0)}`}
                        tick={{ fontSize: 12, fill: '#64748b' }}
                        width={54}
                      />
                      <Tooltip
                        labelFormatter={(label) => formatShortDate(label)}
                        formatter={(value, _name, item) => [
                          `${formatGBP(value)}${
                            item?.payload?.is_synthetic ? ' (synthetic)' : ' (real)'
                          }`,
                          'Price',
                        ]}
                        contentStyle={{
                          borderRadius: '8px',
                          border: '1px solid #e2e8f0',
                          boxShadow: '0 4px 12px rgba(15, 23, 42, 0.08)',
                        }}
                      />
                      <ReferenceLine
                        y={stats.avg_90d}
                        stroke="#f59e0b"
                        strokeDasharray="6 4"
                        strokeWidth={2}
                        label={{
                          value: `90d Avg ${formatGBP(stats.avg_90d)}`,
                          position: 'insideTopRight',
                          fill: '#b45309',
                          fontSize: 12,
                        }}
                      />
                      <Line
                        type="monotone"
                        dataKey="price"
                        stroke="#2563eb"
                        strokeWidth={2.5}
                        dot={false}
                        activeDot={{ r: 5 }}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            {detail.url && (
              <div className="modal-footer">
                <a
                  href={detail.url}
                  target="_blank"
                  rel="noreferrer"
                  className="modal-source-link"
                >
                  View original listing ↗
                </a>
              </div>
            )}
          </>
        )}
      </div>
    </dialog>
  );
}
