import React from 'react';

/**
 * Generic skeleton placeholder block.
 */
export function Skeleton({
  width,
  height,
  radius,
  className = '',
  style = {},
}) {
  const mergedStyle = {
    ...(width !== undefined ? { width } : {}),
    ...(height !== undefined ? { height } : {}),
    ...(radius !== undefined ? { borderRadius: radius } : {}),
    ...style,
  };

  return (
    <span
      className={`t4-skeleton ${className}`.trim()}
      style={mergedStyle}
      aria-hidden="true"
    />
  );
}

/**
 * Organigramme skeleton matching Association.jsx tiers & member cards.
 */
export function OrgChartSkeleton() {
  const tiers = [
    { key: 'bureau', count: 3 },
    { key: 'coachs', count: 4 },
    { key: 'benevoles', count: 3 },
  ];

  return (
    <div
      className="t4-skeleton-org"
      aria-busy="true"
      aria-label="Chargement..."
    >
      {tiers.map((tier) => (
        <div key={tier.key} className="t4-skeleton-org__tier">
          <Skeleton className="t4-skeleton--pill" width={130} height={24} />
          <div className="t4-skeleton-org__row">
            {Array.from({ length: tier.count }).map((_, idx) => (
              <div key={idx} className="t4-skeleton-org__node">
                <Skeleton className="t4-skeleton--circle" width={52} height={52} />
                <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <Skeleton className="t4-skeleton--text" width="75%" height={15} />
                  <Skeleton className="t4-skeleton--text" width="52%" height={12} />
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * Events & calendar skeleton matching .t4-events-layout in Stages.jsx.
 */
export function EventsSkeleton() {
  return (
    <div
      className="t4-skeleton-events"
      aria-busy="true"
      aria-label="Chargement..."
    >
      <div className="t4-skeleton-events__calendar">
        <div className="flex-between" style={{ gap: 12 }}>
          <Skeleton className="t4-skeleton--title" width="42%" height={24} />
          <div className="flex-row" style={{ gap: 8 }}>
            <Skeleton className="t4-skeleton--pill" width={88} height={30} />
            <Skeleton className="t4-skeleton--pill" width={72} height={30} />
          </div>
        </div>
        <div className="t4-skeleton-events__cal-grid">
          {Array.from({ length: 7 }).map((_, i) => (
            <Skeleton key={`wd-${i}`} className="t4-skeleton--text" height={16} />
          ))}
        </div>
        <div className="t4-skeleton-events__cal-grid">
          {Array.from({ length: 35 }).map((_, i) => (
            <Skeleton key={`cell-${i}`} height={64} radius="10px" />
          ))}
        </div>
      </div>

      <div className="t4-skeleton-events__list">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="t4-skeleton-events__item">
            <div className="flex-between" style={{ gap: 8 }}>
              <Skeleton className="t4-skeleton--pill" width={92} height={22} />
              <Skeleton className="t4-skeleton--text" width={68} height={14} />
            </div>
            <Skeleton className="t4-skeleton--title" width="78%" height={20} />
            <Skeleton className="t4-skeleton--text" width="58%" height={14} />
            <div className="flex-between" style={{ gap: 10, marginTop: 4 }}>
              <Skeleton className="t4-skeleton--text" width="38%" height={14} />
              <Skeleton className="t4-skeleton--pill" width={96} height={30} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Product grid skeleton matching .shop-compact-grid / .shop-compact-card in Boutique.jsx.
 */
export function ShopGridSkeleton({ count = 8 }) {
  return (
    <div
      className="shop-compact-grid"
      aria-busy="true"
      aria-label="Chargement..."
    >
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="t4-skeleton-shop-card">
          <Skeleton
            className="t4-skeleton--media"
            height={156}
            radius="0"
            style={{ border: 'none', borderBottom: '1px solid var(--t4-border, #e5e0d8)' }}
          />
          <div className="t4-skeleton-shop-card__body">
            <Skeleton className="t4-skeleton--title" width="80%" height={18} />
            <Skeleton className="t4-skeleton--text" width="55%" height={13} />
            <div className="flex-between" style={{ gap: 8, marginTop: 4 }}>
              <Skeleton className="t4-skeleton--text" width={62} height={18} />
              <Skeleton className="t4-skeleton--pill" width={88} height={28} />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * Member portal overview skeleton matching MemberPortal.jsx.
 */
export function MemberPortalSkeleton() {
  return (
    <div
      className="t4-skeleton-portal"
      aria-busy="true"
      aria-label="Chargement..."
    >
      {/* Profile banner card */}
      <div className="t4-skeleton-portal__profile">
        <div className="flex-row" style={{ gap: 14 }}>
          <Skeleton className="t4-skeleton--circle" width={56} height={56} />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <Skeleton className="t4-skeleton--title" width={180} height={18} />
            <Skeleton className="t4-skeleton--text" width={240} height={13} />
          </div>
        </div>
        <Skeleton className="t4-skeleton--pill" width={140} height={32} />
      </div>

      {/* 4 KPI cards */}
      <div className="t4-skeleton-portal__kpis">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="t4-skeleton-portal__kpi-card">
            <Skeleton className="t4-skeleton--text" width="65%" height={12} />
            <Skeleton className="t4-skeleton--title" width="42%" height={32} />
            <Skeleton className="t4-skeleton--text" width="50%" height={12} />
          </div>
        ))}
      </div>

      {/* Session / detail panels */}
      <div className="t4-skeleton-portal__panels">
        {Array.from({ length: 2 }).map((_, i) => (
          <div key={i} className="t4-skeleton-portal__panel">
            <Skeleton className="t4-skeleton--title" width="52%" height={20} />
            <Skeleton className="t4-skeleton--text" width="90%" height={14} />
            <Skeleton className="t4-skeleton--text" width="76%" height={14} />
            <Skeleton className="t4-skeleton--card" height={96} />
          </div>
        ))}
      </div>
    </div>
  );
}
