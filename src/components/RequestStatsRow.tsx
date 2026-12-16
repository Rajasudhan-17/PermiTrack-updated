import React, { useMemo } from 'react';
import { Card, Badge } from './ui';

interface RequestStatsRowProps {
  pieTitle: string;
  pieSubtitle: string;
  approvedCount: number;
  inReviewCount: number;
  rejectedCount: number;
  takenTitle: string;
  takenCount: number;
  takenSubtitle: string;
  takenIcon: React.ReactNode;
}

export const RequestStatsRow: React.FC<RequestStatsRowProps> = ({
  pieTitle,
  pieSubtitle,
  approvedCount,
  inReviewCount,
  rejectedCount,
  takenTitle,
  takenCount,
  takenSubtitle,
  takenIcon,
}) => {
  const total = approvedCount + inReviewCount + rejectedCount;

  const pieSlices = useMemo(() => {
    const raw = [
      { key: 'approved', label: 'Approved', count: approvedCount, color: '#5D3EC1' },
      { key: 'in_review', label: 'In Review', count: inReviewCount, color: '#9871E8' },
      { key: 'rejected', label: 'Rejected', count: rejectedCount, color: '#2F2C36' },
    ];
    const radius = 52;
    const circumference = 2 * Math.PI * radius;
    let cumulative = 0;

    return {
      radius,
      circumference,
      items: raw.map((slice) => {
        const ratio = total > 0 ? slice.count / total : 0;
        const pct = total > 0 ? Math.round(ratio * 100) : 0;
        const length = ratio * circumference;
        const offset = -cumulative;
        cumulative += length;
        return { ...slice, pct, length, offset };
      }),
    };
  }, [approvedCount, inReviewCount, rejectedCount, total]);

  return (
    <div className="grid grid-cols-1 md:grid-cols-12 gap-5">
      {/* Left: Single Purple-Theme Status Pie Chart */}
      <Card hoverable className="md:col-span-7 p-5 sm:p-6 flex flex-col justify-between gap-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-text-primary">{pieTitle}</h3>
            <p className="text-[11px] text-text-muted mt-0.5">{pieSubtitle}</p>
          </div>
          <Badge variant="primary" size="sm" className="shrink-0 whitespace-nowrap">
            {total} Total
          </Badge>
        </div>

        <div className="flex flex-col sm:flex-row items-center justify-center gap-6 py-1">
          <div className="relative w-36 h-36 shrink-0 flex items-center justify-center">
            <svg
              viewBox="0 0 140 140"
              className="w-full h-full -rotate-90"
              role="img"
              aria-label={`${pieTitle}: ${approvedCount} approved, ${inReviewCount} in review, ${rejectedCount} rejected`}
            >
              <circle
                cx="70"
                cy="70"
                r={pieSlices.radius}
                fill="none"
                stroke="#EFEAFE"
                strokeWidth="22"
              />
              {total > 0 ? (
                pieSlices.items
                  .filter((s) => s.length > 0)
                  .map((s) => (
                    <circle
                      key={s.key}
                      cx="70"
                      cy="70"
                      r={pieSlices.radius}
                      fill="none"
                      stroke={s.color}
                      strokeWidth="22"
                      strokeDasharray={`${s.length} ${pieSlices.circumference}`}
                      strokeDashoffset={s.offset}
                    />
                  ))
              ) : (
                <circle
                  cx="70"
                  cy="70"
                  r={pieSlices.radius}
                  fill="none"
                  stroke="#CBB6F8"
                  strokeWidth="22"
                />
              )}
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
              <span className="text-2xl font-bold text-text-primary font-display leading-none">
                {total}
              </span>
              <span className="text-[10px] font-semibold text-primary mt-1">
                Applications
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2.5 w-full max-w-xs">
            {pieSlices.items.map((item) => (
              <div
                key={item.key}
                className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-surface-elevated border border-border/60"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: item.color }}
                  />
                  <span className="text-xs font-medium text-text-secondary truncate">{item.label}</span>
                </div>
                <div className="text-xs font-bold text-text-primary shrink-0">
                  {item.count} <span className="text-[10px] font-normal text-text-muted">({item.pct}%)</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </Card>

      {/* Right: Leaves / ODs Taken Count Card */}
      <Card hoverable className="md:col-span-5 p-5 sm:p-6 flex flex-col justify-between gap-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <span className="text-xs font-semibold uppercase tracking-wider text-text-muted block">
              {takenTitle}
            </span>
            <p className="text-[11px] text-text-muted mt-0.5">{takenSubtitle}</p>
          </div>
          <div className="w-11 h-11 rounded-full bg-primary-subtle text-primary flex items-center justify-center shrink-0">
            {takenIcon}
          </div>
        </div>

        <div className="py-2">
          <div className="text-4xl sm:text-5xl font-bold text-text-primary font-display leading-none">
            {takenCount}
          </div>
          <p className="text-xs font-medium text-primary mt-2">
            {takenCount === 1 ? '1 marked day recorded' : `${takenCount} marked days recorded`}
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-border/70">
          <div className="px-3 py-2 rounded-lg bg-primary-subtle/60">
            <div className="text-sm font-bold text-text-primary font-display">{approvedCount}</div>
            <div className="text-[11px] text-text-muted">Approved</div>
          </div>
          <div className="px-3 py-2 rounded-lg bg-surface-elevated border border-border/60">
            <div className="text-sm font-bold text-text-primary font-display">{inReviewCount}</div>
            <div className="text-[11px] text-text-muted">In Review</div>
          </div>
        </div>
      </Card>
    </div>
  );
};
