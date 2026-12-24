import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatCurrency(value: number | string | { toString(): string }, currency = 'UZS'): string {
  const n = typeof value === 'object' ? Number(value.toString()) : Number(value);
  if (isNaN(n)) return '0 ' + currency;
  return `${n.toLocaleString('uz-UZ', { maximumFractionDigits: 2 })} ${currency}`;
}

export function formatDate(d?: string | Date | null, locale = 'uz-UZ'): string {
  if (!d) return '—';
  return new Date(d).toLocaleDateString(locale, { day: '2-digit', month: '2-digit', year: 'numeric' });
}

export function formatDateTime(d?: string | Date | null, locale = 'uz-UZ'): string {
  if (!d) return '—';
  return new Date(d).toLocaleString(locale, { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}
