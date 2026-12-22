import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

export interface UsePaginationOptions {
  defaultPageSize?: number;
  resetKey?: string | number;
}

export interface PaginationResult<T> {
  page: number;
  setPage: (nextPage: number) => void;
  pageSize: number;
  setPageSize: (nextSize: number) => void;
  totalPages: number;
  totalItems: number;
  startIndex: number;
  endIndex: number;
  pageItems: T[];
}

export function usePagination<T>(
  items: T[],
  options: UsePaginationOptions = {}
): PaginationResult<T> {
  const { defaultPageSize = 20, resetKey } = options;
  const [page, setPageState] = useState(1);
  const [pageSize, setPageSizeState] = useState(defaultPageSize);

  useEffect(() => {
    setPageState(1);
  }, [resetKey]);

  const totalItems = items.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const startIndex = totalItems === 0 ? 0 : (safePage - 1) * pageSize;
  const endIndex = Math.min(startIndex + pageSize, totalItems);

  const pageItems = useMemo(
    () => items.slice(startIndex, endIndex),
    [items, startIndex, endIndex]
  );

  const setPage = (nextPage: number) => {
    const clamped = Math.min(Math.max(1, nextPage), totalPages);
    setPageState(clamped);
  };

  const setPageSize = (nextSize: number) => {
    setPageSizeState(nextSize);
    setPageState(1);
  };

  return {
    page: safePage,
    setPage,
    pageSize,
    setPageSize,
    totalPages,
    totalItems,
    startIndex,
    endIndex,
    pageItems,
  };
}

function buildPageNumbers(current: number, total: number): Array<number | 'ellipsis-start' | 'ellipsis-end'> {
  if (total <= 7) {
    return Array.from({ length: total }, (_, i) => i + 1);
  }
  const pages: Array<number | 'ellipsis-start' | 'ellipsis-end'> = [1];
  const left = Math.max(2, current - 1);
  const right = Math.min(total - 1, current + 1);

  if (left > 2) {
    pages.push('ellipsis-start');
  }
  for (let p = left; p <= right; p++) {
    pages.push(p);
  }
  if (right < total - 1) {
    pages.push('ellipsis-end');
  }
  pages.push(total);
  return pages;
}

export interface PaginationBarProps {
  page: number;
  totalPages: number;
  totalItems: number;
  pageSize: number;
  startIndex: number;
  endIndex: number;
  onPageChange: (page: number) => void;
  onPageSizeChange?: (size: number) => void;
  pageSizeOptions?: number[];
  itemLabel?: string;
  scrollToTop?: boolean;
  compact?: boolean;
}

export default function PaginationBar({
  page,
  totalPages,
  totalItems,
  pageSize,
  startIndex,
  endIndex,
  onPageChange,
  onPageSizeChange,
  pageSizeOptions = [12, 24, 48, 96],
  itemLabel = 'itens',
  scrollToTop = true,
  compact = false,
}: PaginationBarProps) {
  if (totalItems === 0) return null;

  const handlePage = (next: number) => {
    if (next < 1 || next > totalPages || next === page) return;
    onPageChange(next);
    if (scrollToTop && typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const pageNumbers = buildPageNumbers(page, totalPages);

  return (
    <div
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: compact ? '0.5rem' : '0.75rem',
        padding: compact ? '0.5rem 0.75rem' : '0.75rem 1rem',
        marginTop: compact ? '0.5rem' : '1rem',
        backgroundColor: 'var(--surface)',
        border: '1px solid var(--border)',
        borderRadius: 'var(--radius-md)',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: compact ? '0.5rem' : '0.75rem',
          fontSize: compact ? '0.75rem' : '0.8125rem',
          color: 'var(--text-secondary)',
        }}
      >
        <span>
          Exibindo <strong style={{ color: 'var(--text-primary)' }}>{startIndex + 1}–{endIndex}</strong> de{' '}
          <strong style={{ color: 'var(--text-primary)' }}>{totalItems}</strong> {itemLabel}
        </span>

        {onPageSizeChange && (
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
            <span>Por página:</span>
            <select
              value={pageSize}
              onChange={(e) => {
                onPageSizeChange(Number(e.target.value));
                if (scrollToTop && typeof window !== 'undefined') {
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }
              }}
              aria-label={`Itens por página (${itemLabel})`}
              style={{
                padding: compact ? '0.2rem 0.4rem' : '0.25rem 0.5rem',
                borderRadius: 'var(--radius-md)',
                border: '1px solid var(--border)',
                backgroundColor: 'var(--background)',
                color: 'var(--text-primary)',
                fontSize: compact ? '0.75rem' : '0.8125rem',
                fontFamily: 'inherit',
                cursor: 'pointer',
              }}
            >
              {pageSizeOptions.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      {totalPages > 1 && (
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.25rem', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() => handlePage(page - 1)}
            disabled={page <= 1}
            aria-label="Página anterior"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.25rem',
              padding: compact ? '0.25rem 0.5rem' : '0.35rem 0.65rem',
              borderRadius: 'var(--radius-md)',
              border: '1px solid var(--border)',
              backgroundColor: 'var(--surface)',
              color: page <= 1 ? 'var(--text-secondary)' : 'var(--text-primary)',
              opacity: page <= 1 ? 0.5 : 1,
              cursor: page <= 1 ? 'not-allowed' : 'pointer',
              fontSize: compact ? '0.75rem' : '0.8125rem',
              fontWeight: 500,
              fontFamily: 'inherit',
            }}
          >
            <ChevronLeft size={compact ? 14 : 15} />
            {!compact && <span>Anterior</span>}
          </button>

          {pageNumbers.map((item) => {
            if (item === 'ellipsis-start' || item === 'ellipsis-end') {
              return (
                <span
                  key={item}
                  style={{
                    padding: '0 0.25rem',
                    fontSize: compact ? '0.75rem' : '0.8125rem',
                    color: 'var(--text-secondary)',
                    userSelect: 'none',
                  }}
                >
                  …
                </span>
              );
            }
            const isActive = item === page;
            return (
              <button
                key={item}
                type="button"
                onClick={() => handlePage(item)}
                aria-current={isActive ? 'page' : undefined}
                style={{
                  minWidth: compact ? '26px' : '32px',
                  height: compact ? '26px' : '32px',
                  padding: '0 0.35rem',
                  borderRadius: 'var(--radius-md)',
                  border: isActive ? '1px solid var(--primary)' : '1px solid var(--border)',
                  backgroundColor: isActive ? 'var(--primary)' : 'var(--surface)',
                  color: isActive ? '#ffffff' : 'var(--text-primary)',
                  cursor: 'pointer',
                  fontSize: compact ? '0.75rem' : '0.8125rem',
                  fontWeight: isActive ? 700 : 500,
                  fontFamily: 'inherit',
                }}
              >
                {item}
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => handlePage(page + 1)}
            disabled={page >= totalPages}
            aria-label="Próxima página"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.25rem',
              padding: compact ? '0.25rem 0.5rem' : '0.35rem 0.65rem',
              borderRadius: 'var(--radius-md)',
              border: '1px solid var(--border)',
              backgroundColor: 'var(--surface)',
              color: page >= totalPages ? 'var(--text-secondary)' : 'var(--text-primary)',
              opacity: page >= totalPages ? 0.5 : 1,
              cursor: page >= totalPages ? 'not-allowed' : 'pointer',
              fontSize: compact ? '0.75rem' : '0.8125rem',
              fontWeight: 500,
              fontFamily: 'inherit',
            }}
          >
            {!compact && <span>Próxima</span>}
            <ChevronRight size={compact ? 14 : 15} />
          </button>
        </div>
      )}
    </div>
  );
}
