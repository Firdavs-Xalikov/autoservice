import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import api from '@/lib/api';
import { formatDateTime } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/input';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { DataTable } from '@/components/ui/table';
import { useAuth } from '@/store/auth';
import { FilePlus, Download } from 'lucide-react';

const STATUS_VARIANT: Record<string, any> = {
  DRAFT: 'secondary', CONFIRMED: 'default', CANCELLED: 'destructive',
};
const PAY_VARIANT: Record<string, any> = {
  PAID: 'default', PARTIALLY_PAID: 'secondary', UNPAID: 'outline',
};

export default function Invoices() {
  const { t, i18n } = useTranslation();
  const { hasPermission } = useAuth();
  const navigate = useNavigate();

  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [paymentStatus, setPaymentStatus] = useState('');
  const [warehouse, setWarehouse] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);

  const query = useQuery({
    queryKey: ['invoices', search, status, paymentStatus, warehouse, from, to, page],
    queryFn: () => api.get('/invoices', {
      params: { search, status, paymentStatus, warehouse, from, to, page, limit: 20 },
    }).then((r) => r.data),
  });
  const users = useQuery({
    queryKey: ['users-all'],
    queryFn: () => api.get('/users', { params: { limit: 100 } }).then((r) => r.data.items ?? r.data),
  });

  const exportExcel = async () => {
    const res = await api.get('/invoices/export.xlsx', {
      params: { search, status, paymentStatus, warehouse, from, to },
      responseType: 'blob',
    });
    const url = URL.createObjectURL(res.data);
    const a = document.createElement('a');
    a.href = url; a.download = 'invoices.xlsx'; a.click();
    URL.revokeObjectURL(url);
  };

  const rows = query.data?.items ?? [];

  return (
    <div className="space-y-4 p-4 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">{t('invoices.title')}</h1>
        <div className="flex gap-2">
          {hasPermission('invoices.export') && (
            <Button variant="outline" onClick={exportExcel}><Download className="mr-2 h-4 w-4" />Excel</Button>
          )}
          {hasPermission('invoices.write') && (
            <Button onClick={() => navigate('/invoices/new')}><FilePlus className="mr-2 h-4 w-4" />{t('invoices.new')}</Button>
          )}
        </div>
      </div>

      <Card><CardContent className="grid grid-cols-2 gap-3 p-4 md:grid-cols-6">
        <Input placeholder={t('common.search')} value={search}
          onChange={(e) => { setSearch(e.target.value); setPage(1); }} className="col-span-2" />
        <Select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
          <option value="">{t('invoices.status')}</option>
          {['DRAFT', 'CONFIRMED', 'CANCELLED'].map((s) => (
            <option key={s} value={s}>{t(`invoices.statuses.${s}`)}</option>
          ))}
        </Select>
        <Select value={paymentStatus} onChange={(e) => { setPaymentStatus(e.target.value); setPage(1); }}>
          <option value="">{t('invoices.paymentStatus')}</option>
          {['UNPAID', 'PARTIALLY_PAID', 'PAID'].map((s) => (
            <option key={s} value={s}>{t(`invoices.payStatuses.${s}`)}</option>
          ))}
        </Select>
        <Input placeholder={t('invoices.warehouse')} value={warehouse}
          onChange={(e) => { setWarehouse(e.target.value); setPage(1); }} />
        <Select value={from ? 'custom' : ''} onChange={() => {}} className="hidden" />
        <Input type="date" value={from} onChange={(e) => { setFrom(e.target.value); setPage(1); }} />
        <Input type="date" value={to} onChange={(e) => { setTo(e.target.value); setPage(1); }} />
      </CardContent></Card>

      <DataTable
        loading={query.isLoading}
        rows={rows}
        empty={t('common.noData')}
        pagination={query.data ? { page: query.data.page, pages: query.data.pages, total: query.data.total } : undefined}
        onPage={setPage}
        columns={[
          { key: 'number', label: t('invoices.number'), render: (r) => (
            <button className="font-medium text-primary hover:underline" onClick={() => navigate(`/invoices/${r.id}`)}>{r.number}</button>
          )},
          { key: 'createdAt', label: t('common.date'), render: (r) => formatDateTime(r.createdAt, i18n.language === 'uz' ? 'uz-UZ' : 'ru-RU') },
          { key: 'customer', label: t('invoices.customerName'), render: (r) =>
            r.customer ? `${r.customer.firstName} ${r.customer.lastName}` : r.customerName ?? '—' },
          { key: 'customerPhone', label: t('invoices.customerPhone'), render: (r) => r.customer?.phone ?? r.customerPhone ?? '—' },
          { key: 'totalQty', label: t('invoices.totalQty') },
          { key: 'total', label: t('common.total'), render: (r) =>
            r.currency === 'USD'
              ? `$${Number(r.totalUsd).toLocaleString('en-US', { minimumFractionDigits: 2 })}`
              : `${Number(r.totalUzs).toLocaleString('ru-RU')} UZS` },
          { key: 'currency', label: t('invoices.currency') },
          { key: 'warehouse', label: t('invoices.warehouse') },
          { key: 'status', label: t('invoices.status'), render: (r) => (
            <Badge variant={STATUS_VARIANT[r.status]}>{t(`invoices.statuses.${r.status}`)}</Badge>
          )},
          { key: 'paymentStatus', label: t('invoices.paymentStatus'), render: (r) => (
            <Badge variant={PAY_VARIANT[r.paymentStatus]}>{t(`invoices.payStatuses.${r.paymentStatus}`)}</Badge>
          )},
          { key: 'responsible', label: t('invoices.responsible'), render: (r) =>
            r.responsible ? `${r.responsible.firstName} ${r.responsible.lastName}` : '—' },
        ]}
      />
    </div>
  );
}
