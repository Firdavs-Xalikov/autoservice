import { useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import api, { apiError } from '@/lib/api';
import { formatCurrency, formatDateTime } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input, Label, Select, Textarea } from '@/components/ui/input';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { DataTable } from '@/components/ui/table';
import { Dialog, ConfirmDialog } from '@/components/ui/dialog';
import { toast } from 'sonner';
import { Download, Upload, Package, Archive, SlidersHorizontal } from 'lucide-react';
import { useAuth } from '@/store/auth';

export default function Products() {
  const { t } = useTranslation();
  const { hasPermission } = useAuth();
  const qc = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);

  const [search, setSearch] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [lowStock, setLowStock] = useState(false);
  const [page, setPage] = useState(1);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<any>(null);
  const [archiveTarget, setArchiveTarget] = useState<any>(null);
  const [adjustTarget, setAdjustTarget] = useState<any>(null);
  const [detail, setDetail] = useState<any>(null);

  const query = useQuery({
    queryKey: ['products', search, categoryId, lowStock, page],
    queryFn: () => api.get('/products', {
      params: { search, categoryId, lowStock: lowStock ? 'true' : '', page, limit: 20 },
    }).then((r) => r.data),
  });
  const categories = useQuery({ queryKey: ['categories'], queryFn: () => api.get('/categories').then((r) => r.data) });
  const suppliers = useQuery({ queryKey: ['suppliers'], queryFn: () => api.get('/suppliers', { params: { limit: 100 } }).then((r) => r.data.items) });

  const archive = useMutation({
    mutationFn: (id: string) => api.delete(`/products/${id}`),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['products'] }); toast.success(t('common.success')); setArchiveTarget(null); },
    onError: (e) => toast.error(apiError(e)),
  });

  const exportExcel = async () => {
    const res = await api.get('/products-export', { responseType: 'blob' });
    const url = URL.createObjectURL(res.data);
    const a = document.createElement('a');
    a.href = url; a.download = 'products.xlsx'; a.click();
    URL.revokeObjectURL(url);
  };

  const importExcel = async (file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    try {
      const res = await api.post('/products-import', fd);
      toast.success(`${t('common.success')}: +${res.data.created} / ~${res.data.updated} / !${res.data.errors.length}`);
      qc.invalidateQueries({ queryKey: ['products'] });
    } catch (e) { toast.error(apiError(e)); }
  };

  const canWrite = hasPermission('products.write');

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">{t('products.title')}</h1>
        <div className="flex gap-2">
          {hasPermission('products.export') && <Button variant="outline" size="sm" onClick={exportExcel}><Download className="h-4 w-4" /> {t('products.exportExcel')}</Button>}
          {hasPermission('products.import') && <>
            <input ref={fileRef} type="file" accept=".xlsx,.xls" className="hidden" onChange={(e) => e.target.files?.[0] && importExcel(e.target.files[0])} />
            <Button variant="outline" size="sm" onClick={() => fileRef.current?.click()}><Upload className="h-4 w-4" /> {t('products.importExcel')}</Button>
          </>}
          {canWrite && <Button size="sm" onClick={() => { setEditing(null); setShowForm(true); }}><Package className="h-4 w-4" /> {t('products.add')}</Button>}
        </div>
      </div>

      <Card><CardContent className="flex flex-wrap gap-3 p-4">
        <Input placeholder={t('common.search')} value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} className="max-w-xs" />
        <Select value={categoryId} onChange={(e) => { setCategoryId(e.target.value); setPage(1); }} className="w-48">
          <option value="">{t('products.category')}: {t('common.all')}</option>
          {(categories.data ?? []).map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </Select>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={lowStock} onChange={(e) => { setLowStock(e.target.checked); setPage(1); }} />
          {t('products.lowStockOnly')}
        </label>
      </CardContent></Card>

      <DataTable
        loading={query.isLoading}
        rows={query.data?.items ?? []}
        empty={t('common.noData')}
        pagination={{ page: query.data?.page ?? 1, pages: query.data?.pages ?? 0, total: query.data?.total ?? 0 }}
        onPage={setPage}
        columns={[
          { key: 'sku', label: t('products.sku') },
          { key: 'barcode', label: t('products.barcode') },
          { key: 'name', label: t('common.name'), render: (r) => <button className="font-medium text-primary hover:underline" onClick={async () => setDetail(await api.get(`/products/${r.id}`).then((x) => x.data))}>{r.name}</button> },
          { key: 'category', label: t('products.category'), render: (r) => r.category?.name ?? '—' },
          { key: 'purchasePrice', label: t('products.purchasePrice'), render: (r) => formatCurrency(r.purchasePrice) },
          { key: 'salePrice', label: t('products.salePrice'), render: (r) => formatCurrency(r.salePrice) },
          { key: 'stockQty', label: t('products.stock'), render: (r) => <Badge variant={r.stockQty <= r.minStockQty ? 'warning' : 'success'}>{r.stockQty}</Badge> },
          { key: 'actions', label: t('common.actions'), render: (r) => (
            <div className="flex gap-1">
              {canWrite && <Button variant="ghost" size="sm" onClick={() => { setEditing(r); setShowForm(true); }}>{t('common.edit')}</Button>}
              {hasPermission('inventory.adjust') && <Button variant="ghost" size="sm" onClick={() => setAdjustTarget(r)}><SlidersHorizontal className="h-3 w-3" /></Button>}
              {hasPermission('products.archive') && !r.isArchived && <Button variant="ghost" size="sm" onClick={() => setArchiveTarget(r)}><Archive className="h-3 w-3" /></Button>}
            </div>
          )},
        ]}
      />

      {showForm && <ProductForm product={editing} categories={categories.data ?? []} suppliers={suppliers.data ?? []} onClose={() => setShowForm(false)} onSaved={() => { setShowForm(false); qc.invalidateQueries({ queryKey: ['products'] }); }} />}
      {archiveTarget && <ConfirmDialog open onClose={() => setArchiveTarget(null)} onConfirm={() => archive.mutate(archiveTarget.id)} title={t('products.archive')} message={`${archiveTarget.name}?`} loading={archive.isPending} />}
      {adjustTarget && <AdjustDialog product={adjustTarget} onClose={() => setAdjustTarget(null)} onSaved={() => { setAdjustTarget(null); qc.invalidateQueries({ queryKey: ['products'] }); }} />}
      {detail && <ProductDetail product={detail} onClose={() => setDetail(null)} />}
    </div>
  );
}

function ProductForm({ product, categories, suppliers, onClose, onSaved }: any) {
  const { t } = useTranslation();
  const [form, setForm] = useState({
    sku: product?.sku ?? '', barcode: product?.barcode ?? '', name: product?.name ?? '',
    description: product?.description ?? '', categoryId: product?.categoryId ?? '', supplierId: product?.supplierId ?? '',
    purchasePrice: product?.purchasePrice ?? '', salePrice: product?.salePrice ?? '',
    stockQty: product?.stockQty ?? 0, minStockQty: product?.minStockQty ?? 5,
  });
  const set = (k: string, v: any) => setForm((f) => ({ ...f, [k]: v }));

  const save = useMutation({
    mutationFn: () => product
      ? api.patch(`/products/${product.id}`, form)
      : api.post('/products', form),
    onSuccess: () => { toast.success(t('common.success')); onSaved(); },
    onError: (e) => toast.error(apiError(e)),
  });

  return (
    <Dialog open onClose={onClose} title={product ? t('products.edit') : t('products.add')} wide footer={
      <><Button variant="outline" onClick={onClose}>{t('common.cancel')}</Button>
      <Button onClick={() => save.mutate()} disabled={save.isPending}>{t('common.save')}</Button></>
    }>
      <div className="grid grid-cols-2 gap-4">
        <div><Label>{t('products.sku')} *</Label><Input value={form.sku} onChange={(e) => set('sku', e.target.value)} /></div>
        <div><Label>{t('products.barcode')}</Label><Input value={form.barcode} onChange={(e) => set('barcode', e.target.value)} /></div>
        <div className="col-span-2"><Label>{t('common.name')} *</Label><Input value={form.name} onChange={(e) => set('name', e.target.value)} /></div>
        <div className="col-span-2"><Label>{t('common.notes')}</Label><Textarea value={form.description} onChange={(e) => set('description', e.target.value)} /></div>
        <div><Label>{t('products.category')}</Label>
          <Select value={form.categoryId} onChange={(e) => set('categoryId', e.target.value)}>
            <option value="">—</option>
            {categories.map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
        </div>
        <div><Label>{t('products.supplier')}</Label>
          <Select value={form.supplierId} onChange={(e) => set('supplierId', e.target.value)}>
            <option value="">—</option>
            {suppliers.map((s: any) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </Select>
        </div>
        <div><Label>{t('products.purchasePrice')} *</Label><Input type="number" value={form.purchasePrice} onChange={(e) => set('purchasePrice', e.target.value)} /></div>
        <div><Label>{t('products.salePrice')} *</Label><Input type="number" value={form.salePrice} onChange={(e) => set('salePrice', e.target.value)} /></div>
        {!product && <div><Label>{t('products.stock')}</Label><Input type="number" min={0} value={form.stockQty} onChange={(e) => set('stockQty', +e.target.value)} /></div>}
        <div><Label>{t('products.minStock')}</Label><Input type="number" min={0} value={form.minStockQty} onChange={(e) => set('minStockQty', +e.target.value)} /></div>
      </div>
    </Dialog>
  );
}

function AdjustDialog({ product, onClose, onSaved }: any) {
  const { t } = useTranslation();
  const [qty, setQty] = useState(1);
  const [note, setNote] = useState('');
  const save = useMutation({
    mutationFn: () => api.post(`/products/${product.id}/adjust`, { qty, note }),
    onSuccess: () => { toast.success(t('common.success')); onSaved(); },
    onError: (e) => toast.error(apiError(e)),
  });
  return (
    <Dialog open onClose={onClose} title={`${t('products.adjustStock')}: ${product.name}`} footer={
      <><Button variant="outline" onClick={onClose}>{t('common.cancel')}</Button>
      <Button onClick={() => save.mutate()} disabled={save.isPending || qty === 0}>{t('common.save')}</Button></>
    }>
      <p className="mb-3 text-sm text-muted-foreground">{t('products.stock')}: {product.stockQty}</p>
      <div className="space-y-3">
        <div><Label>{t('common.quantity')} (+/-)</Label><Input type="number" value={qty} onChange={(e) => setQty(+e.target.value)} /></div>
        <div><Label>{t('common.notes')}</Label><Input value={note} onChange={(e) => setNote(e.target.value)} /></div>
      </div>
    </Dialog>
  );
}

function ProductDetail({ product, onClose }: any) {
  const { t } = useTranslation();
  return (
    <Dialog open onClose={onClose} title={product.name} wide>
      <div className="grid grid-cols-2 gap-4 text-sm md:grid-cols-4">
        <div><span className="text-muted-foreground">{t('products.sku')}:</span> {product.sku}</div>
        <div><span className="text-muted-foreground">{t('products.barcode')}:</span> {product.barcode ?? '—'}</div>
        <div><span className="text-muted-foreground">{t('products.stock')}:</span> {product.stockQty}</div>
        <div><span className="text-muted-foreground">{t('products.category')}:</span> {product.category?.name ?? '—'}</div>
        <div><span className="text-muted-foreground">{t('products.purchasePrice')}:</span> {formatCurrency(product.purchasePrice)}</div>
        <div><span className="text-muted-foreground">{t('products.salePrice')}:</span> {formatCurrency(product.salePrice)}</div>
        <div><span className="text-muted-foreground">{t('products.profit')}:</span> {formatCurrency(Number(product.salePrice) - Number(product.purchasePrice))}</div>
      </div>
      <h3 className="mt-6 mb-2 font-semibold">{t('products.movementHistory')}</h3>
      <div className="max-h-64 overflow-y-auto rounded border">
        <table className="w-full text-sm">
          <thead className="bg-muted"><tr><th className="p-2 text-left">{t('common.date')}</th><th className="p-2 text-left">{t('common.quantity')}</th><th className="p-2 text-left">{t('common.notes')}</th><th className="p-2 text-left">{t('common.name')}</th></tr></thead>
          <tbody>
            {(product.movements ?? []).map((m: any) => (
              <tr key={m.id} className="border-t">
                <td className="p-2">{formatDateTime(m.createdAt)}</td>
                <td className="p-2"><Badge variant={m.qty > 0 ? 'success' : 'destructive'}>{m.qty > 0 ? '+' : ''}{m.qty}</Badge></td>
                <td className="p-2">{m.note ?? m.type}</td>
                <td className="p-2">{m.user ? `${m.user.firstName} ${m.user.lastName}` : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Dialog>
  );
}
