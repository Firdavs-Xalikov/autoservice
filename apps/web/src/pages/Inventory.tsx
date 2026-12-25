import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import api, { apiError } from '@/lib/api';
import { formatDateTime } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input, Label, Select } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { DataTable } from '@/components/ui/table';
import { Dialog } from '@/components/ui/dialog';
import { toast } from 'sonner';
import { useAuth } from '@/store/auth';

const MOVEMENT_TYPES = ['RESTOCK', 'SALE', 'RETURN', 'ADJUSTMENT', 'REPAIR_USE'];

export default function Inventory() {
  const { t } = useTranslation();
  const [tab, setTab] = useState<'movements' | 'suppliers' | 'lowstock'>('movements');
  const [showSupplier, setShowSupplier] = useState(false);
  const { hasPermission } = useAuth();
  const qc = useQueryClient();

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">{t('nav.inventory')}</h1>
        {hasPermission('suppliers.write') && tab === 'suppliers' && (
          <Button onClick={() => setShowSupplier(true)}>+ {t('nav.suppliers')}</Button>
        )}
      </div>
      <div className="flex gap-1 border-b">
        {(['movements', 'suppliers', 'lowstock'] as const).map((x) => (
          <button key={x} onClick={() => setTab(x)}
            className={`px-4 py-2 text-sm font-medium border-b-2 -mb-px ${tab === x ? 'border-primary text-primary' : 'border-transparent text-muted-foreground'}`}>
            {x === 'movements' ? t('nav.movements') : x === 'suppliers' ? t('nav.suppliers') : t('dashboard.lowStock')}
          </button>
        ))}
      </div>
      {tab === 'movements' && <Movements />}
      {tab === 'suppliers' && <Suppliers onAdd={() => setShowSupplier(true)} />}
      {tab === 'lowstock' && <LowStock />}
      {showSupplier && <SupplierForm onClose={() => setShowSupplier(false)} onSaved={() => { setShowSupplier(false); qc.invalidateQueries({ queryKey: ['suppliers'] }); }} />}
    </div>
  );
}

function Movements() {
  const { t } = useTranslation();
  const [productId, setProductId] = useState('');
  const [type, setType] = useState('');
  const [page, setPage] = useState(1);
  const q = useQuery({
    queryKey: ['movements', productId, type, page],
    queryFn: () => api.get('/inventory/movements', { params: { productId, type, page, limit: 30 } }).then((r) => r.data),
  });
  return (
    <div className="space-y-4">
      <div className="flex gap-3">
        <Select value={type} onChange={(e) => { setType(e.target.value); setPage(1); }} className="w-44">
          <option value="">{t('common.all')}</option>
          {MOVEMENT_TYPES.map((x) => <option key={x} value={x}>{x}</option>)}
        </Select>
      </div>
      <DataTable
        loading={q.isLoading}
        rows={q.data?.items ?? []}
        pagination={{ page: q.data?.page ?? 1, pages: q.data?.pages ?? 0, total: q.data?.total ?? 0 }}
        onPage={setPage}
        columns={[
          { key: 'createdAt', label: t('common.date'), render: (r) => formatDateTime(r.createdAt) },
          { key: 'product', label: t('products.title'), render: (r) => `${r.product.name} (${r.product.sku})` },
          { key: 'type', label: t('common.status'), render: (r) => <Badge variant="secondary">{r.type}</Badge> },
          { key: 'qty', label: t('common.quantity'), render: (r) => <Badge variant={r.qty > 0 ? 'success' : 'destructive'}>{r.qty > 0 ? '+' : ''}{r.qty}</Badge> },
          { key: 'note', label: t('common.notes'), render: (r) => r.note ?? r.refType ?? '—' },
          { key: 'user', label: t('sales.cashier'), render: (r) => r.user ? `${r.user.firstName} ${r.user.lastName}` : '—' },
        ]}
      />
    </div>
  );
}

function Suppliers({ onAdd }: { onAdd: () => void }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [edit, setEdit] = useState<any>(null);
  const q = useQuery({
    queryKey: ['suppliers', search, page],
    queryFn: () => api.get('/suppliers', { params: { search, page, limit: 20 } }).then((r) => r.data),
  });
  const del = useMutation({
    mutationFn: (id: string) => api.delete(`/suppliers/${id}`),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['suppliers'] }); toast.success(t('common.success')); },
    onError: (e) => toast.error(apiError(e)),
  });
  return (
    <div className="space-y-4">
      <Input placeholder={t('common.search')} value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} className="max-w-xs" />
      <DataTable
        loading={q.isLoading}
        rows={q.data?.items ?? []}
        pagination={{ page: q.data?.page ?? 1, pages: q.data?.pages ?? 0, total: q.data?.total ?? 0 }}
        onPage={setPage}
        columns={[
          { key: 'name', label: t('common.name') },
          { key: 'phone', label: t('common.phone'), render: (r) => r.phone ?? '—' },
          { key: 'email', label: t('common.email'), render: (r) => r.email ?? '—' },
          { key: 'address', label: 'Address', render: (r) => r.address ?? '—' },
          { key: '_count', label: t('products.title'), render: (r) => r._count?.products ?? 0 },
          { key: 'actions', label: t('common.actions'), render: (r) => (
            <div className="flex gap-1">
              <Button variant="ghost" size="sm" onClick={() => setEdit(r)}>{t('common.edit')}</Button>
              <Button variant="ghost" size="sm" onClick={() => del.mutate(r.id)}>{t('common.delete')}</Button>
            </div>
          )},
        ]}
      />
      {edit && <SupplierForm supplier={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); qc.invalidateQueries({ queryKey: ['suppliers'] }); }} />}
    </div>
  );
}

function SupplierForm({ supplier, onClose, onSaved }: any) {
  const { t } = useTranslation();
  const [form, setForm] = useState({ name: supplier?.name ?? '', phone: supplier?.phone ?? '', email: supplier?.email ?? '', address: supplier?.address ?? '', notes: supplier?.notes ?? '' });
  const set = (k: string, v: string) => setForm((f) => ({ ...f, [k]: v }));
  const save = useMutation({
    mutationFn: () => supplier ? api.patch(`/suppliers/${supplier.id}`, form) : api.post('/suppliers', form),
    onSuccess: () => { toast.success(t('common.success')); onSaved(); },
    onError: (e) => toast.error(apiError(e)),
  });
  return (
    <Dialog open onClose={onClose} title={supplier ? t('common.edit') : t('nav.suppliers')} footer={
      <><Button variant="outline" onClick={onClose}>{t('common.cancel')}</Button>
      <Button onClick={() => save.mutate()} disabled={save.isPending || !form.name}>{t('common.save')}</Button></>
    }>
      <div className="grid grid-cols-2 gap-4">
        <div className="col-span-2"><Label>{t('common.name')} *</Label><Input value={form.name} onChange={(e) => set('name', e.target.value)} /></div>
        <div><Label>{t('common.phone')}</Label><Input value={form.phone} onChange={(e) => set('phone', e.target.value)} /></div>
        <div><Label>{t('common.email')}</Label><Input value={form.email} onChange={(e) => set('email', e.target.value)} /></div>
        <div className="col-span-2"><Label>{t('common.address')}</Label><Input value={form.address} onChange={(e) => set('address', e.target.value)} /></div>
        <div className="col-span-2"><Label>{t('common.notes')}</Label><Input value={form.notes} onChange={(e) => set('notes', e.target.value)} /></div>
      </div>
    </Dialog>
  );
}

function LowStock() {
  const { t } = useTranslation();
  const q = useQuery({ queryKey: ['low-stock'], queryFn: () => api.get('/products/low-stock').then((r) => r.data) });
  return (
    <Card>
      <CardHeader><CardTitle>{t('dashboard.lowStock')}</CardTitle></CardHeader>
      <CardContent>
        {(q.data ?? []).length === 0 ? <p className="text-sm text-muted-foreground">{t('common.noData')}</p> : (
          <table className="w-full text-sm">
            <thead><tr className="border-b text-left text-muted-foreground">
              <th className="py-2">{t('products.sku')}</th><th>{t('common.name')}</th><th>{t('products.category')}</th>
              <th>{t('products.stock')}</th><th>{t('products.minStock')}</th>
            </tr></thead>
            <tbody>
              {(q.data ?? []).map((p: any) => (
                <tr key={p.id} className="border-b last:border-0">
                  <td className="py-2">{p.sku}</td><td>{p.name}</td><td>{p.categoryName ?? '—'}</td>
                  <td><Badge variant={p.stockQty === 0 ? 'destructive' : 'warning'}>{p.stockQty}</Badge></td>
                  <td>{p.minStockQty}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </CardContent>
    </Card>
  );
}
