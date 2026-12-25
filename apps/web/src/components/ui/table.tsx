import { cn } from '@/lib/utils';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from './button';
import { useTranslation } from 'react-i18next';

export function DataTable({ columns, rows, loading, empty, pagination, onPage }: {
  columns: { key: string; label: string; className?: string; render?: (row: any) => React.ReactNode }[];
  rows: any[];
  loading?: boolean;
  empty?: React.ReactNode;
  pagination?: { page: number; pages: number; total: number };
  onPage?: (p: number) => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="rounded-lg border bg-card">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b bg-muted/50">
              {columns.map((c) => (
                <th key={c.key} className={cn('px-4 py-3 text-left font-medium text-muted-foreground whitespace-nowrap', c.className)}>
                  {c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {loading ? (
              Array.from({ length: 5 }).map((_, i) => (
                <tr key={i} className="border-b">
                  {columns.map((c) => (
                    <td key={c.key} className="px-4 py-3"><div className="h-4 w-3/4 animate-pulse rounded bg-muted" /></td>
                  ))}
                </tr>
              ))
            ) : rows.length === 0 ? (
              <tr><td colSpan={columns.length} className="px-4 py-12 text-center text-muted-foreground">{empty ?? t('common.noData')}</td></tr>
            ) : (
              rows.map((row, i) => (
                <tr key={row.id ?? i} className="border-b last:border-0 hover:bg-muted/30">
                  {columns.map((c) => (
                    <td key={c.key} className={cn('px-4 py-3', c.className)}>
                      {c.render ? c.render(row) : row[c.key] ?? '—'}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      {pagination && pagination.pages > 1 && (
        <div className="flex items-center justify-between border-t px-4 py-3 text-sm text-muted-foreground">
          <span>{pagination.total} {t('common.results')} — {t('common.page')} {pagination.page}/{pagination.pages}</span>
          <div className="flex gap-1">
            <Button variant="outline" size="sm" disabled={pagination.page <= 1} onClick={() => onPage?.(pagination.page - 1)}>
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <Button variant="outline" size="sm" disabled={pagination.page >= pagination.pages} onClick={() => onPage?.(pagination.page + 1)}>
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
