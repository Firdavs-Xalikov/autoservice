import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import api, { apiError } from '@/lib/api';
import { formatCurrency, formatDate } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input, Label, Select, Textarea } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { DataTable } from '@/components/ui/table';
import { Dialog } from '@/components/ui/dialog';
import { toast } from 'sonner';
import { useAuth } from '@/store/auth';

const STATUSES = ['PENDING', 'DIAGNOSTICS', 'IN_PROGRESS', 'WAITING_FOR_PARTS', 'COMPLETED', 'DELIVERED', 'CANCELLED'];

function statusVariant(s: string) {
  if (s === 'DELIVERED' || s === 'COMPLETED') return 'success';
  if (s === 'CANCELLED') return 'destructive';
  if (s === 'WAITING_FOR_PARTS') return 'warning';
  return 'default';
}

export default function Repairs() {
  const { t } = useTranslation();
  const { hasPermission } = useAuth();
  const qc = useQueryClient();
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [showForm, setShowForm] = useState(false);

  const q = useQuery({
    queryKey: ['repairs', status, search, page],
    queryFn: () => api.get('/repair-orders', { params: { status, search, page, limit: 20 } }).then((r) => r.data),
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">{t('repairs.title')}</h1>
        {hasPermission('repairs.write') && <Button onClick={() => setShowForm(true)}>+ {t('repairs.new')}</Button>}
      </div>
      <div className="flex flex-wrap gap-3">
        <Input placeholder={t('common.search')} value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} className="max-w-xs" />
        <Select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className="w-52">
          <option value="">{t('common.status')}: {t('common.all')}</option>
          {STATUSES.map((s) => <option key={s} value={s}>{t(`repairs.statuses.${s}`)}</option>)}
        </Select>
      </div>
      <DataTable
        loading={q.isLoading}
        rows={q.data?.items ?? []}
        empty={t('common.noData')}
        pagination={{ page: q.data?.page ?? 1, pages: q.data?.pages ?? 0, total: q.data?.total ?? 0 }}
        onPage={setPage}
        columns={[
          { key: 'number', label: '#', render: (r) => <Link to={`/repairs/${r.id}`} className="font-medium text-primary hover:underline">{r.number}</Link> },
          { key: 'customer', label: t('pos.customer'), render: (r) => `${r.customer.firstName} ${r.customer.lastName}` },
          { key: 'vehicle', label: t('repairs.vehicle'), render: (r) => `${r.vehicle.brand} ${r.vehicle.model} (${r.vehicle.plateNumber})` },
          { key: 'description', label: t('repairs.problem'), render: (r) => <span className="max-w-[200px] truncate">{r.description}</span> },
          { key: 'mechanic', label: t('repairs.mechanic'), render: (r) => r.mechanic ? `${r.mechanic.firstName} ${r.mechanic.lastName}` : '—' },
          { key: 'totalCost', label: t('repairs.totalCost'), render: (r) => formatCurrency(r.totalCost) },
          { key: 'status', label: t('common.status'), render: (r) => <Badge variant={statusVariant(r.status) as any}>{t(`repairs.statuses.${r.status}`)}</Badge> },
          { key: 'createdAt', label: t('common.date'), render: (r) => formatDate(r.createdAt) },
        ]}
      />
      {showForm && <NewOrderDialog onClose={() => setShowForm(false)} onSaved={() => { setShowForm(false); qc.invalidateQueries({ queryKey: ['repairs'] }); }} />}
    </div>
  );
}

function NewOrderDialog({ onClose, onSaved }: any) {
  const { t } = useTranslation();
  const [form, setForm] = useState({ customerId: '', vehicleId: '', description: '', mechanicId: '', expectedDate: '', internalNotes: '', customerNotes: '' });
  const [customerSearch, setCustomerSearch] = useState('');

  const customers = useQuery({
    queryKey: ['cust-search', customerSearch],
    queryFn: () => api.get('/customers/search', { params: { q: customerSearch } }).then((r) => r.data),
    enabled: customerSearch.length >= 2,
  });
  const vehicles = useQuery({
    queryKey: ['vehicles-of', form.customerId],
    queryFn: () => api.get(`/customers/${form.customerId}`).then((r) => r.data.vehicles),
    enabled: !!form.customerId,
  });
  const mechanics = useQuery({
    queryKey: ['mechanics'],
    queryFn: () => api.get('/users', { params: { role: 'MECHANIC', limit: 50 } }).then((r) => r.data.items),
  });

  const create = useMutation({
    mutationFn: () => api.post('/repair-orders', {
      ...form,
      expectedDate: form.expectedDate || undefined,
      mechanicId: form.mechanicId || undefined,
    }),
    onSuccess: () => { toast.success(t('common.success')); onSaved(); },
    onError: (e) => toast.error(apiError(e)),
  });

  return (
    <Dialog open onClose={onClose} title={t('repairs.new')} wide footer={
      <><Button variant="outline" onClick={onClose}>{t('common.cancel')}</Button>
      <Button onClick={() => create.mutate()} disabled={create.isPending || !form.customerId || !form.vehicleId || !form.description}>{t('common.create')}</Button></>
    }>
      <div className="grid grid-cols-2 gap-4">
        <div className="col-span-2 relative">
          <Label>{t('pos.customer')} *</Label>
          <Input placeholder={t('common.search')} value={customerSearch} onChange={(e) => { setCustomerSearch(e.target.value); if (form.customerId) setForm({ ...form, customerId: '', vehicleId: '' }); }} />
          {customerSearch.length >= 2 && !form.customerId && (
            <div className="absolute z-10 mt-1 max-h-40 w-full overflow-y-auto rounded border bg-card shadow">
              {(customers.data ?? []).map((c: any) => (
                <button key={c.id} className="block w-full px-3 py-2 text-left text-sm hover:bg-accent" onClick={() => { setForm({ ...form, customerId: c.id, vehicleId: '' }); setCustomerSearch(`${c.firstName} ${c.lastName}`); }}>
                  {c.firstName} {c.lastName} — {c.phone}
                </button>
              ))}
            </div>
          )}
        </div>
        <div>
          <Label>{t('repairs.vehicle')} *</Label>
          <Select value={form.vehicleId} onChange={(e) => setForm({ ...form, vehicleId: e.target.value })} disabled={!form.customerId}>
            <option value="">—</option>
            {(vehicles.data ?? []).map((v: any) => <option key={v.id} value={v.id}>{v.brand} {v.model} ({v.plateNumber})</option>)}
          </Select>
        </div>
        <div>
          <Label>{t('repairs.mechanic')}</Label>
          <Select value={form.mechanicId} onChange={(e) => setForm({ ...form, mechanicId: e.target.value })}>
            <option value="">—</option>
            {(mechanics.data ?? []).map((u: any) => <option key={u.id} value={u.id}>{u.firstName} {u.lastName}</option>)}
          </Select>
        </div>
        <div className="col-span-2">
          <Label>{t('repairs.problem')} *</Label>
          <Textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
        </div>
        <div>
          <Label>{t('repairs.expectedDate')}</Label>
          <Input type="date" value={form.expectedDate} onChange={(e) => setForm({ ...form, expectedDate: e.target.value })} />
        </div>
        <div>
          <Label>{t('common.notes')}</Label>
          <Input value={form.customerNotes} onChange={(e) => setForm({ ...form, customerNotes: e.target.value })} />
        </div>
        <div className="col-span-2">
          <Label>{t('customers.internalNotes')}</Label>
          <Textarea value={form.internalNotes} onChange={(e) => setForm({ ...form, internalNotes: e.target.value })} />
        </div>
      </div>
    </Dialog>
  );
}
