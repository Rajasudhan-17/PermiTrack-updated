import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

export interface PaginationBarProps {
  page: number;
  pages: number;
  total: number;
  itemCount: number;
  label?: string;
  onPageChange: (nextPage: number) => void;
}

export const PaginationBar: React.FC<PaginationBarProps> = ({
  page,
  pages,
  total,
  itemCount,
  label = 'records',
  onPageChange,
}) => {
  if (total <= 0) return null;

  const pageNumbers: number[] = [];
  const start = Math.max(1, page - 1);
  const end = Math.min(pages, page + 1);
  for (let p = start; p <= end; p++) {
    pageNumbers.push(p);
  }

  return (
    <div className="px-4 py-3.5 border-t border-border bg-surface flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-text-muted">
      <span>
        Showing <strong className="text-text-primary">{itemCount}</strong> of{' '}
        <strong className="text-text-primary">{total}</strong> {label}
      </span>

      <div className="flex items-center gap-1.5">
        <button
          type="button"
          disabled={page <= 1}
          onClick={() => onPageChange(Math.max(1, page - 1))}
          aria-label="Previous page"
          className="w-8 h-8 rounded-full border border-border bg-surface flex items-center justify-center text-text-secondary hover:bg-surface-elevated disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
        >
          <ChevronLeft className="w-3.5 h-3.5" />
        </button>

        {pageNumbers.map((num) => (
          <button
            key={num}
            type="button"
            onClick={() => onPageChange(num)}
            className={`w-8 h-8 rounded-full text-xs font-semibold transition-colors ${
              num === page
                ? 'bg-primary-pastel text-hero shadow-sm'
                : 'border border-border bg-surface text-text-secondary hover:bg-surface-elevated'
            }`}
          >
            {num}
          </button>
        ))}

        <button
          type="button"
          disabled={page >= pages}
          onClick={() => onPageChange(Math.min(pages, page + 1))}
          aria-label="Next page"
          className="w-8 h-8 rounded-full border border-border bg-surface flex items-center justify-center text-text-secondary hover:bg-surface-elevated disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
        >
          <ChevronRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};
