import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import api, { apiError } from '@/lib/api';
import { formatCurrency, formatDate, formatDateTime } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input, Label, Select } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { Dialog } from '@/components/ui/dialog';
import { toast } from 'sonner';
import { ArrowLeft } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '@/store/auth';

const NEXT: Record<string, string[]> = {
  PENDING: ['DIAGNOSTICS', 'CANCELLED'],
  DIAGNOSTICS: ['IN_PROGRESS', 'WAITING_FOR_PARTS', 'CANCELLED'],
  IN_PROGRESS: ['WAITING_FOR_PARTS', 'COMPLETED', 'CANCELLED'],
  WAITING_FOR_PARTS: ['IN_PROGRESS', 'CANCELLED'],
  COMPLETED: ['DELIVERED'],
  DELIVERED: [],
  CANCELLED: [],
};

export default function RepairDetail() {
  const { id } = useParams();
  const { t } = useTranslation();
  const { hasPermission } = useAuth();
  const qc = useQueryClient();
  const [showService, setShowService] = useState(false);
  const [showPart, setShowPart] = useState(false);
  const [showPayment, setShowPayment] = useState(false);
  const [statusTarget, setStatusTarget] = useState('');

  const q = useQuery({
    queryKey: ['repair', id],
    queryFn: () => api.get(`/repair-orders/${id}`).then((r) => r.data),
  });
  const order = q.data;

  const invalidate = () => qc.invalidateQueries({ queryKey: ['repair', id] });
  const statusMut = useMutation({
    mutationFn: (s: string) => api.post(`/repair-orders/${id}/status`, { status: s }),
    onSuccess: () => { invalidate(); qc.invalidateQueries({ queryKey: ['repairs'] }); toast.success(t('common.success')); setStatusTarget(''); },
    onError: (e) => toast.error(apiError(e)),
  });

  if (q.isLoading) return <div className="space-y-4"><Skeleton className="h-8 w-48" /><Skeleton className="h-64" /></div>;
  if (!order) return <p>{t('common.noData')}</p>;

  const open = !['COMPLETED', 'DELIVERED', 'CANCELLED'].includes(order.status);
  const balance = Number(order.totalCost) - Number(order.paidAmount);

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <Link to="/repairs"><Button variant="ghost" size="icon"><ArrowLeft className="h-4 w-4" /></Button></Link>
        <h1 className="text-2xl font-bold">{order.number}</h1>
        <Badge variant={order.status === 'DELIVERED' ? 'success' : order.status === 'CANCELLED' ? 'destructive' : 'default'}>{t(`repairs.statuses.${order.status}`)}</Badge>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card>
            <CardHeader><CardTitle>{t('repairs.problem')}</CardTitle></CardHeader>
            <CardContent className="space-y-2 text-sm">
              <p>{order.description}</p>
              <div className="grid grid-cols-2 gap-2 pt-2 text-muted-foreground">
                <div>{t('pos.customer')}: <span className="text-foreground">{order.customer.firstName} {order.customer.lastName} ({order.customer.phone})</span></div>
                <div>{t('repairs.vehicle')}: <span className="text-foreground">{order.vehicle.brand} {order.vehicle.model}, {order.vehicle.plateNumber}</span></div>
                <div>{t('repairs.mechanic')}: <span className="text-foreground">{order.mechanic ? `${order.mechanic.firstName} ${order.mechanic.lastName}` : '—'}</span></div>
                <div>{t('repairs.expectedDate')}: <span className="text-foreground">{formatDate(order.expectedDate)}</span></div>
                {order.customerNotes && <div className="col-span-2">{t('common.notes')}: {order.customerNotes}</div>}
                {order.internalNotes && <div className="col-span-2">{t('customers.internalNotes')}: {order.internalNotes}</div>}
              </div>
            </CardContent>
          </Card>

          {/* Services */}
          <Card>
            <CardHeader className="flex-row items-center justify-between">
              <CardTitle>{t('repairs.services')}</CardTitle>
              {open && hasPermission('repairs.write') && <Button size="sm" variant="outline" onClick={() => setShowService(true)}>+ {t('repairs.addService')}</Button>}
            </CardHeader>
            <CardContent>
              {order.services.length === 0 ? <p className="text-sm text-muted-foreground">{t('common.noData')}</p> : (
                <table className="w-full text-sm">
                  <tbody>
                    {order.services.map((s: any) => (
                      <tr key={s.id} className="border-b last:border-0">
                        <td className="py-2">{s.name} ×{s.qty}</td>
                        <td className="text-right">{formatCurrency(Number(s.price) * s.qty)}</td>
                        {open && hasPermission('repairs.write') && (
                          <td className="w-10"><Button variant="ghost" size="sm" onClick={async () => { await api.delete(`/repair-orders/${id}/services/${s.id}`); invalidate(); }}>✕</Button></td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </CardContent>
          </Card>

          {/* Parts */}
          <Card>
            <CardHeader className="flex-row items-center justify-between">
              <CardTitle>{t('repairs.parts')}</CardTitle>
              {open && hasPermission('repairs.write') && <Button size="sm" variant="outline" onClick={() => setShowPart(true)}>+ {t('repairs.addPart')}</Button>}
            </CardHeader>
            <CardContent>
              {order.parts.length === 0 ? <p className="text-sm text-muted-foreground">{t('common.noData')}</p> : (
                <table className="w-full text-sm">
                  <tbody>
                    {order.parts.map((p: any) => (
                      <tr key={p.id} className="border-b last:border-0">
                        <td className="py-2">{p.product.name} <span className="text-muted-foreground">({p.product.sku})</span></td>
                        <td>×{p.qty}</td>
                        <td className="text-right">{formatCurrency(p.total)}</td>
                        {open && hasPermission('repairs.write') && (
                          <td className="w-10"><Button variant="ghost" size="sm" onClick={async () => { await api.delete(`/repair-orders/${id}/parts/${p.id}`); invalidate(); }}>✕</Button></td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Sidebar: totals, status, payments */}
        <div className="space-y-4">
          <Card>
            <CardHeader><CardTitle>{t('pos.total')}</CardTitle></CardHeader>
            <CardContent className="space-y-1 text-sm">
              <div className="flex justify-between"><span>{t('repairs.laborCost')}</span><span>{formatCurrency(order.laborCost)}</span></div>
              <div className="flex justify-between"><span>{t('repairs.partsCost')}</span><span>{formatCurrency(order.partsCost)}</span></div>
              {Number(order.discount) > 0 && <div className="flex justify-between text-muted-foreground"><span>{t('common.discount')}</span><span>-{formatCurrency(order.discount)}</span></div>}
              <div className="flex justify-between border-t pt-2 text-lg font-bold"><span>{t('repairs.totalCost')}</span><span>{formatCurrency(order.totalCost)}</span></div>
              <div className="flex justify-between"><span>{t('pos.paid')}</span><span>{formatCurrency(order.paidAmount)}</span></div>
              <div className="flex justify-between font-medium text-amber-600"><span>{t('pos.debt')}</span><span>{formatCurrency(balance)}</span></div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>{t('repairs.markStatus')}</CardTitle></CardHeader>
            <CardContent className="space-y-2">
              {NEXT[order.status]?.map((s) => (
                <Button key={s} variant={s === 'CANCELLED' ? 'destructive' : 'outline'} className="w-full" size="sm"
                  disabled={!hasPermission('repairs.status') || statusMut.isPending}
                  onClick={() => setStatusTarget(s)}>
                  {t(`repairs.statuses.${s}`)}
                </Button>
              ))}
              {hasPermission('payments.create') && balance > 0 && (
                <Button className="w-full" size="sm" onClick={() => setShowPayment(true)}>{t('repairs.payment')}</Button>
              )}
            </CardContent>
          </Card>

          {/* Payments history */}
          <Card>
            <CardHeader><CardTitle>{t('customers.paymentHistory')}</CardTitle></CardHeader>
            <CardContent>
              {order.payments.length === 0 ? <p className="text-sm text-muted-foreground">{t('common.noData')}</p> : (
                <div className="space-y-1 text-sm">
                  {order.payments.map((p: any) => (
                    <div key={p.id} className="flex justify-between">
                      <span>{formatDateTime(p.createdAt)} · {p.method}</span>
                      <span className={Number(p.amount) < 0 ? 'text-destructive' : ''}>{formatCurrency(p.amount)}</span>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      {showService && <AddServiceDialog orderId={id!} onClose={() => setShowService(false)} onSaved={() => { setShowService(false); invalidate(); }} />}
      {showPart && <AddPartDialog orderId={id!} onClose={() => setShowPart(false)} onSaved={() => { setShowPart(false); invalidate(); qc.invalidateQueries({ queryKey: ['products'] }); }} />}
      {showPayment && <AddPaymentDialog order={order} onClose={() => setShowPayment(false)} onSaved={() => { setShowPayment(false); invalidate(); }} />}
      {statusTarget && (
        <Dialog open onClose={() => setStatusTarget('')} title={t(`repairs.statuses.${statusTarget}`)} footer={
          <><Button variant="outline" onClick={() => setStatusTarget('')}>{t('common.cancel')}</Button>
          <Button variant={statusTarget === 'CANCELLED' ? 'destructive' : 'default'} onClick={() => statusMut.mutate(statusTarget)} disabled={statusMut.isPending}>{t('common.confirm')}</Button></>
        }>
          <p className="text-sm text-muted-foreground">{order.number}: {t(`repairs.statuses.${order.status}`)} → {t(`repairs.statuses.${statusTarget}`)}</p>
        </Dialog>
      )}
    </div>
  );
}

function AddServiceDialog({ orderId, onClose, onSaved }: any) {
  const { t } = useTranslation();
  const [form, setForm] = useState({ name: '', price: '', qty: 1 });
  const save = useMutation({
    mutationFn: () => api.post(`/repair-orders/${orderId}/services`, form),
    onSuccess: () => { toast.success(t('common.success')); onSaved(); },
    onError: (e) => toast.error(apiError(e)),
  });
  return (
    <Dialog open onClose={onClose} title={t('repairs.addService')} footer={
      <><Button variant="outline" onClick={onClose}>{t('common.cancel')}</Button>
      <Button onClick={() => save.mutate()} disabled={save.isPending || !form.name || !form.price}>{t('common.add')}</Button></>
    }>
      <div className="space-y-3">
        <div><Label>{t('common.name')}</Label><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
        <div className="grid grid-cols-2 gap-3">
          <div><Label>{t('common.price')}</Label><Input type="number" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} /></div>
          <div><Label>{t('common.quantity')}</Label><Input type="number" min={1} value={form.qty} onChange={(e) => setForm({ ...form, qty: +e.target.value })} /></div>
        </div>
      </div>
    </Dialog>
  );
}

function AddPartDialog({ orderId, onClose, onSaved }: any) {
  const { t } = useTranslation();
  const [search, setSearch] = useState('');
  const [productId, setProductId] = useState('');
  const [qty, setQty] = useState(1);
  const products = useQuery({
    queryKey: ['part-search', search],
    queryFn: () => api.get('/products', { params: { search, limit: 10 } }).then((r) => r.data.items),
    enabled: search.length >= 2,
  });
  const selected = products.data?.find((p: any) => p.id === productId);
  const save = useMutation({
    mutationFn: () => api.post(`/repair-orders/${orderId}/parts`, { productId, qty }),
    onSuccess: () => { toast.success(t('common.success')); onSaved(); },
    onError: (e) => toast.error(apiError(e)),
  });
  return (
    <Dialog open onClose={onClose} title={t('repairs.addPart')} footer={
      <><Button variant="outline" onClick={onClose}>{t('common.cancel')}</Button>
      <Button onClick={() => save.mutate()} disabled={save.isPending || !productId}>{t('common.add')}</Button></>
    }>
      <div className="space-y-3">
        <div className="relative">
          <Label>{t('products.title')}</Label>
          <Input placeholder={t('common.search')} value={search} onChange={(e) => { setSearch(e.target.value); setProductId(''); }} />
          {search.length >= 2 && (
            <div className="absolute z-10 mt-1 max-h-40 w-full overflow-y-auto rounded border bg-card shadow">
              {(products.data ?? []).map((p: any) => (
                <button key={p.id} className="flex w-full justify-between px-3 py-2 text-left text-sm hover:bg-accent" onClick={() => { setProductId(p.id); setSearch(`${p.name} (${p.sku})`); }}>
                  <span>{p.name}</span><span className="text-muted-foreground">{p.stockQty} pcs</span>
                </button>
              ))}
            </div>
          )}
        </div>
        {selected && <p className="text-sm text-muted-foreground">{t('products.salePrice')}: {formatCurrency(selected.salePrice)} · {t('products.stock')}: {selected.stockQty}</p>}
        <div><Label>{t('common.quantity')}</Label><Input type="number" min={1} value={qty} onChange={(e) => setQty(+e.target.value)} /></div>
      </div>
    </Dialog>
  );
}

function AddPaymentDialog({ order, onClose, onSaved }: any) {
  const { t } = useTranslation();
  const [amount, setAmount] = useState(String(Number(order.totalCost) - Number(order.paidAmount)));
  const [method, setMethod] = useState('CASH');
  const save = useMutation({
    mutationFn: () => api.post(`/repair-orders/${order.id}/payments`, { amount, method }),
    onSuccess: () => { toast.success(t('common.success')); onSaved(); },
    onError: (e) => toast.error(apiError(e)),
  });
  return (
    <Dialog open onClose={onClose} title={t('repairs.payment')} footer={
      <><Button variant="outline" onClick={onClose}>{t('common.cancel')}</Button>
      <Button onClick={() => save.mutate()} disabled={save.isPending}>{t('common.save')}</Button></>
    }>
      <div className="space-y-3">
        <div><Label>{t('pos.paid')} (UZS)</Label><Input type="number" value={amount} onChange={(e) => setAmount(e.target.value)} /></div>
        <div><Label>{t('pos.paymentMethod')}</Label>
          <Select value={method} onChange={(e) => setMethod(e.target.value)}>
            <option value="CASH">{t('pos.cash')}</option>
            <option value="CARD">{t('pos.card')}</option>
            <option value="TRANSFER">{t('pos.transfer')}</option>
          </Select>
        </div>
      </div>
    </Dialog>
  );
}
