import { useEffect, useRef, useState } from 'react';

/**
 * Smoothly count up from 0 to `target` on first load using requestAnimationFrame.
 */
function useCountUp(target, duration = 700) {
  const [animatedValue, setAnimatedValue] = useState(0);
  const hasAnimatedRef = useRef(false);

  const prefersReducedMotion =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  useEffect(() => {
    if (target === null || target === undefined || prefersReducedMotion) {
      return;
    }

    // If already animated once, snap to any updated target asynchronously.
    if (hasAnimatedRef.current) {
      const id = requestAnimationFrame(() => setAnimatedValue(target));
      return () => cancelAnimationFrame(id);
    }

    let frameId;
    const startTime = performance.now();

    function step(now) {
      const elapsed = now - startTime;
      const progress = Math.min(elapsed / duration, 1);
      // Ease-out cubic for a gentle deceleration at the end
      const eased = 1 - (1 - progress) ** 3;
      setAnimatedValue(target * eased);

      if (progress < 1) {
        frameId = requestAnimationFrame(step);
      } else {
        hasAnimatedRef.current = true;
        setAnimatedValue(target);
      }
    }

    frameId = requestAnimationFrame(step);

    return () => cancelAnimationFrame(frameId);
  }, [target, duration, prefersReducedMotion]);

  if (target === null || target === undefined) {
    return 0;
  }
  if (prefersReducedMotion) {
    return target;
  }
  return animatedValue;
}

/**
 * Displays the top row of 4 summary statistic cards (or skeleton cards while loading).
 */
export function StatsRow({ stats, loading }) {
  const animatedProducts = useCountUp(stats ? stats.total_products : null);
  const animatedPricePoints = useCountUp(
    stats ? stats.total_price_points : null
  );
  const animatedAvgScore = useCountUp(stats ? stats.average_deal_score : null);
  const animatedFakeSales = useCountUp(
    stats ? stats.detected_fake_sales : null
  );

  const cards = [
    {
      icon: '📦',
      label: 'Total Products',
      value: stats ? Math.round(animatedProducts).toLocaleString() : '—',
      hint: 'Tracked in catalog',
      tone: 'default',
    },
    {
      icon: '📈',
      label: 'Price Points Tracked',
      value: stats ? Math.round(animatedPricePoints).toLocaleString() : '—',
      hint: stats
        ? `${stats.real_price_points.toLocaleString()} real · ${stats.synthetic_price_points.toLocaleString()} synthetic`
        : '90-day observations',
      tone: 'default',
    },
    {
      icon: '🏷️',
      label: 'Average Deal Score',
      value: stats ? `${animatedAvgScore.toFixed(1)} / 100` : '—',
      hint: 'Across all scored items',
      tone: 'accent',
    },
    {
      icon: '🚨',
      label: 'Fake Sales Detected',
      value: stats ? Math.round(animatedFakeSales).toLocaleString() : '—',
      hint: 'Pre-sale price spikes',
      tone: stats && stats.detected_fake_sales > 0 ? 'danger' : 'default',
    },
  ];

  if (loading) {
    return (
      <section
        className="stats-grid"
        aria-label="Loading summary statistics"
        aria-busy="true"
      >
        {cards.map((card) => (
          <div key={card.label} className="stat-card stat-card--skeleton">
            <div className="skeleton skeleton-line skeleton-line--sm" />
            <div className="skeleton skeleton-line skeleton-line--lg" />
            <div className="skeleton skeleton-line skeleton-line--md" />
          </div>
        ))}
      </section>
    );
  }

  return (
    <section className="stats-grid" aria-label="Dashboard summary statistics">
      {cards.map((card) => (
        <div key={card.label} className={`stat-card stat-card--${card.tone}`}>
          <div className="stat-header">
            <span className="stat-icon" aria-hidden="true">
              {card.icon}
            </span>
            <span className="stat-label">{card.label}</span>
          </div>
          <strong className="stat-value">{card.value}</strong>
          <span className="stat-hint">{card.hint}</span>
        </div>
      ))}
    </section>
  );
}
