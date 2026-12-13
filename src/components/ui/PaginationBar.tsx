import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from './Button';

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
  return (
    <div className="px-4 py-3 border-t border-border bg-surface-elevated/20 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-text-muted">
      <span>
        Showing <strong className="text-text-primary">{itemCount}</strong> of{' '}
        <strong className="text-text-primary">{total}</strong> {label} (Page {page} of {pages})
      </span>
      <div className="flex items-center gap-2">
        <Button
          variant="outline"
          size="sm"
          disabled={page <= 1}
          icon={<ChevronLeft className="w-3.5 h-3.5" />}
          onClick={() => onPageChange(Math.max(1, page - 1))}
        >
          Prev
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled={page >= pages}
          onClick={() => onPageChange(Math.min(pages, page + 1))}
        >
          <span className="inline-flex items-center gap-1">
            Next <ChevronRight className="w-3.5 h-3.5" />
          </span>
        </Button>
      </div>
    </div>
  );
};
