import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import api, { apiError } from '@/lib/api';
import { formatCurrency, formatDate, formatDateTime } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input, Label, Textarea } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { DataTable } from '@/components/ui/table';
import { Dialog, ConfirmDialog } from '@/components/ui/dialog';
import { toast } from 'sonner';
import { useAuth } from '@/store/auth';

export default function Customers() {
  const { t } = useTranslation();
  const { hasPermission } = useAuth();
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [showForm, setShowForm] = useState(false);

  const q = useQuery({
    queryKey: ['customers', search, page],
    queryFn: () => api.get('/customers', { params: { search, page, limit: 20 } }).then((r) => r.data),
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">{t('customers.title')}</h1>
        {hasPermission('customers.write') && <Button onClick={() => setShowForm(true)}>+ {t('customers.add')}</Button>}
      </div>
      <Input placeholder={t('common.search')} value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} className="max-w-xs" />
      <DataTable
        loading={q.isLoading}
        rows={q.data?.items ?? []}
        empty={t('common.noData')}
        pagination={{ page: q.data?.page ?? 1, pages: q.data?.pages ?? 0, total: q.data?.total ?? 0 }}
        onPage={setPage}
        columns={[
          { key: 'name', label: t('common.name'), render: (r) => <Link to={`/customers/${r.id}`} className="font-medium text-primary hover:underline">{r.firstName} {r.lastName}</Link> },
          { key: 'phone', label: t('common.phone') },
          { key: 'email', label: t('common.email'), render: (r) => r.email ?? '—' },
          { key: 'vehicles', label: t('customers.vehicles'), render: (r) => r.vehicles.map((v: any) => `${v.brand} ${v.model}`).join(', ') || '—' },
          { key: 'createdAt', label: t('common.date'), render: (r) => formatDate(r.createdAt) },
        ]}
      />
      {showForm && <CustomerForm onClose={() => setShowForm(false)} onSaved={() => { setShowForm(false); qc.invalidateQueries({ queryKey: ['customers'] }); }} />}
    </div>
  );
}

export function CustomerForm({ customer, onClose, onSaved }: any) {
  const { t } = useTranslation();
  const [form, setForm] = useState({
    firstName: customer?.firstName ?? '', lastName: customer?.lastName ?? '',
    phone: customer?.phone ?? '', email: customer?.email ?? '', notes: customer?.notes ?? '',
  });
  const set = (k: string, v: string) => setForm((f) => ({ ...f, [k]: v }));
  const save = useMutation({
    mutationFn: () => customer ? api.patch(`/customers/${customer.id}`, form) : api.post('/customers', form),
    onSuccess: () => { toast.success(t('common.success')); onSaved(); },
    onError: (e) => toast.error(apiError(e)),
  });
  return (
    <Dialog open onClose={onClose} title={customer ? t('common.edit') : t('customers.add')} footer={
      <><Button variant="outline" onClick={onClose}>{t('common.cancel')}</Button>
      <Button onClick={() => save.mutate()} disabled={save.isPending}>{t('common.save')}</Button></>
    }>
      <div className="grid grid-cols-2 gap-4">
        <div><Label>{t('customers.firstName') || 'First name'}</Label><Input value={form.firstName} onChange={(e) => set('firstName', e.target.value)} /></div>
        <div><Label>Last name</Label><Input value={form.lastName} onChange={(e) => set('lastName', e.target.value)} /></div>
        <div><Label>{t('common.phone')} *</Label><Input value={form.phone} onChange={(e) => set('phone', e.target.value)} /></div>
        <div><Label>{t('common.email')}</Label><Input value={form.email} onChange={(e) => set('email', e.target.value)} /></div>
        <div className="col-span-2"><Label>{t('customers.internalNotes')}</Label><Textarea value={form.notes} onChange={(e) => set('notes', e.target.value)} /></div>
      </div>
    </Dialog>
  );
}
