import { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import api, { apiError } from '@/lib/api';
import { formatCurrency, formatDateTime } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input, Label, Select, Textarea } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { DataTable } from '@/components/ui/table';
import { Dialog } from '@/components/ui/dialog';
import { toast } from 'sonner';
import { Search, Trash2, Printer, Plus, Minus } from 'lucide-react';
import { useAuth } from '@/store/auth';

interface CartItem {
  productId?: string;
  name: string;
  sku?: string;
  qty: number;
  unitPrice: number;
  discount: number;
}

const METHODS = ['CASH', 'CARD', 'TRANSFER'] as const;

export default function POS() {
  const { t } = useTranslation();
  const { hasPermission } = useAuth();
  const qc = useQueryClient();
  const searchRef = useRef<HTMLInputElement>(null);

  const [tab, setTab] = useState<'pos' | 'history'>('pos');
  const [search, setSearch] = useState('');
  const [cart, setCart] = useState<CartItem[]>([]);
  const [customerId, setCustomerId] = useState('');
  const [note, setNote] = useState('');
  const [discountType, setDiscountType] = useState<'percent' | 'fixed'>('percent');
  const [discountValue, setDiscountValue] = useState(0);
  const [payments, setPayments] = useState<{ amount: string; method: string }[]>([{ amount: '', method: 'CASH' }]);
  const [receipt, setReceipt] = useState<any>(null);
  const [page, setPage] = useState(1);
  const [saleSearch, setSaleSearch] = useState('');
  const [newCustomer, setNewCustomer] = useState<any>(null);

  // Product search — debounce
  const [debounced, setDebounced] = useState('');
  useEffect(() => {
    const id = setTimeout(() => setDebounced(search), 250);
    return () => clearTimeout(id);
  }, [search]);

  const productsQuery = useQuery({
    queryKey: ['pos-search', debounced],
    queryFn: async () => {
      // Try barcode/SKU exact match first
      const exact = await api.get(`/products/barcode/${encodeURIComponent(debounced)}`).then((r) => r.data).catch(() => null);
      if (exact) return [exact];
      const res = await api.get('/products', { params: { search: debounced, limit: 12 } });
      return res.data.items;
    },
    enabled: debounced.length >= 2,
  });

  const customersQuery = useQuery({
    queryKey: ['customers-lite'],
    queryFn: () => api.get('/customers', { params: { limit: 200 } }).then((r) => r.data.items),
  });

  const salesQuery = useQuery({
    queryKey: ['sales', saleSearch, page],
    queryFn: () => api.get('/sales', { params: { search: saleSearch, page, limit: 20 } }).then((r) => r.data),
    enabled: tab === 'history',
  });

  const addToCart = (p: any) => {
    setCart((c) => {
      const existing = c.find((i) => i.productId === p.id);
      if (existing) return c.map((i) => i.productId === p.id ? { ...i, qty: i.qty + 1 } : i);
      return [...c, { productId: p.id, name: p.name, sku: p.sku, qty: 1, unitPrice: Number(p.salePrice), discount: 0 }];
    });
    setSearch('');
    searchRef.current?.focus();
  };

  const subtotal = cart.reduce((a, i) => a + i.unitPrice * i.qty - i.discount, 0);
  const orderDiscount = discountType === 'percent'
    ? subtotal * (discountValue / 100)
    : Math.min(discountValue, subtotal);
  const total = Math.max(0, subtotal - orderDiscount);
  const paidTotal = payments.reduce((a, p) => a + (parseFloat(p.amount) || 0), 0);
  const debt = Math.max(0, total - paidTotal);

  const checkout = useMutation({
    mutationFn: () => api.post('/sales', {
      customerId: customerId || undefined,
      note: note || undefined,
      discount: orderDiscount > 0 ? orderDiscount.toFixed(2) : undefined,
      items: cart.map((i) => ({
        productId: i.productId, name: i.name, sku: i.sku, qty: i.qty,
        unitPrice: i.unitPrice.toString(), discount: i.discount > 0 ? i.discount.toString() : undefined,
      })),
      payments: payments.filter((p) => parseFloat(p.amount) > 0).map((p) => ({
        amount: p.amount, method: p.method,
      })),
    }),
    onSuccess: (res) => {
      setReceipt(res.data);
      setCart([]); setPayments([{ amount: '', method: 'CASH' }]);
      setDiscountValue(0); setNote(''); setCustomerId('');
      qc.invalidateQueries({ queryKey: ['products'] });
      qc.invalidateQueries({ queryKey: ['sales'] });
      qc.invalidateQueries({ queryKey: ['dashboard-stats'] });
      toast.success(t('pos.saleComplete'));
    },
    onError: (e) => toast.error(apiError(e)),
  });

  const canCheckout = cart.length > 0 && !checkout.isPending && paidTotal <= total + 0.01;

  const printReceipt = () => {
    if (!receipt) return;
    const w = window.open('', '_blank', 'width=400,height=600');
    if (!w) return;
    w.document.write(`
      <html><head><title>Receipt ${receipt.number}</title>
      <style>body{font-family:monospace;font-size:12px;width:280px;margin:auto;padding:10px}h2{text-align:center}.row{display:flex;justify-content:space-between}.total{font-weight:bold;font-size:14px;border-top:1px dashed #000;padding-top:4px}</style>
      </head><body>
      <h2>${t('pos.receiptTitle')}</h2>
      <p style="text-align:center">${receipt.number}<br>${formatDateTime(receipt.createdAt)}</p>
      <hr>
      ${receipt.items.map((i: any) => `<div class="row"><span>${i.qty}x ${i.name}</span><span>${formatCurrency(i.total)}</span></div>`).join('')}
      <hr>
      <div class="row"><span>${t('pos.subtotal')}</span><span>${formatCurrency(receipt.subtotal)}</span></div>
      <div class="row"><span>${t('common.discount')}</span><span>-${formatCurrency(receipt.discount)}</span></div>
      <div class="row total"><span>${t('pos.total')}</span><span>${formatCurrency(receipt.total)}</span></div>
      <div class="row"><span>${t('pos.paid')}</span><span>${formatCurrency(receipt.paidAmount)}</span></div>
      ${Number(receipt.debtAmount) > 0 ? `<div class="row"><span>${t('pos.debt')}</span><span>${formatCurrency(receipt.debtAmount)}</span></div>` : ''}
      <p style="text-align:center;margin-top:10px">${t('pos.thankYou')}</p>
      <script>window.onload=()=>window.print()</script>
      </body></html>`);
    w.document.close();
  };

  const updatePayment = (idx: number, field: string, value: string) => {
    setPayments((p) => p.map((x, i) => i === idx ? { ...x, [field]: value } : x));
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">{t('pos.title')}</h1>
        <div className="flex gap-2">
          <Button variant={tab === 'pos' ? 'default' : 'outline'} size="sm" onClick={() => setTab('pos')}>{t('pos.title')}</Button>
          <Button variant={tab === 'history' ? 'default' : 'outline'} size="sm" onClick={() => setTab('history')}>{t('nav.sales')}</Button>
        </div>
      </div>

      {tab === 'pos' ? (
        <div className="grid gap-4 lg:grid-cols-5">
          {/* Product search */}
          <div className="space-y-3 lg:col-span-2">
            <div className="relative">
              <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
              <Input ref={searchRef} autoFocus placeholder={t('pos.scanOrSearch')} className="pl-9" value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>
            {debounced.length >= 2 && (
              <Card className="max-h-80 overflow-y-auto">
                <CardContent className="p-0">
                  {(productsQuery.data ?? []).map((p: any) => (
                    <button key={p.id} onClick={() => addToCart(p)} className="flex w-full items-center justify-between border-b px-4 py-2 text-left text-sm last:border-0 hover:bg-accent">
                      <div>
                        <div className="font-medium">{p.name}</div>
                        <div className="text-xs text-muted-foreground">{p.sku} {p.barcode ? `• ${p.barcode}` : ''}</div>
                      </div>
                      <div className="text-right">
                        <div>{formatCurrency(p.salePrice)}</div>
                        <Badge variant={p.stockQty <= p.minStockQty ? 'warning' : 'secondary'}>{p.stockQty}</Badge>
                      </div>
                    </button>
                  ))}
                  {productsQuery.isLoading && <div className="p-4 text-sm text-muted-foreground">{t('common.loading')}</div>}
                  {!productsQuery.isLoading && (productsQuery.data ?? []).length === 0 && <div className="p-4 text-sm text-muted-foreground">{t('common.noData')}</div>}
                </CardContent>
              </Card>
            )}
          </div>

          {/* Cart */}
          <Card className="lg:col-span-3">
            <CardHeader className="pb-2"><CardTitle className="text-base">{t('pos.cart')}</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              <div className="max-h-56 space-y-2 overflow-y-auto">
                {cart.length === 0 && <p className="py-6 text-center text-sm text-muted-foreground">{t('common.noData')}</p>}
                {cart.map((item, idx) => (
                  <div key={idx} className="flex items-center gap-2 rounded border p-2">
                    <div className="flex-1">
                      <div className="text-sm font-medium">{item.name}</div>
                      <div className="text-xs text-muted-foreground">{item.sku}</div>
                    </div>
                    <div className="flex items-center gap-1">
                      <Button variant="outline" size="icon" className="h-7 w-7" onClick={() => setCart((c) => c.map((x, i) => i === idx ? { ...x, qty: Math.max(1, x.qty - 1) } : x))}><Minus className="h-3 w-3" /></Button>
                      <span className="w-8 text-center text-sm">{item.qty}</span>
                      <Button variant="outline" size="icon" className="h-7 w-7" onClick={() => setCart((c) => c.map((x, i) => i === idx ? { ...x, qty: x.qty + 1 } : x))}><Plus className="h-3 w-3" /></Button>
                    </div>
                    <Input type="number" className="w-20 h-8" value={item.unitPrice} onChange={(e) => setCart((c) => c.map((x, i) => i === idx ? { ...x, unitPrice: +e.target.value } : x))} />
                    <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => setCart((c) => c.filter((_, i) => i !== idx))}><Trash2 className="h-3 w-3" /></Button>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>{t('pos.customer')}</Label>
                  <Select value={customerId} onChange={(e) => setCustomerId(e.target.value)}>
                    <option value="">{t('pos.walkIn')}</option>
                    {(customersQuery.data ?? []).map((c: any) => <option key={c.id} value={c.id}>{c.firstName} {c.lastName} — {c.phone}</option>)}
                  </Select>
                </div>
                <div>
                  <Label>{t('common.discount')}</Label>
                  <div className="flex gap-1">
                    <Select value={discountType} onChange={(e) => setDiscountType(e.target.value as any)} className="w-24">
                      <option value="percent">%</option>
                      <option value="fixed">UZS</option>
                    </Select>
                    <Input type="number" min={0} value={discountValue} onChange={(e) => setDiscountValue(+e.target.value)} />
                  </div>
                </div>
              </div>
              <div>
                <Label>{t('common.notes')}</Label>
                <Textarea rows={1} value={note} onChange={(e) => setNote(e.target.value)} />
              </div>

              {/* Payments */}
              <div className="space-y-2 rounded border p-3">
                <div className="flex items-center justify-between">
                  <Label>{t('pos.paymentMethod')}</Label>
                  <Button variant="ghost" size="sm" onClick={() => setPayments((p) => [...p, { amount: '', method: 'CASH' }])}><Plus className="h-3 w-3" /> {t('pos.mixed')}</Button>
                </div>
                {payments.map((p, i) => (
                  <div key={i} className="flex gap-2">
                    <Select value={p.method} onChange={(e) => updatePayment(i, 'method', e.target.value)} className="w-32">
                      {METHODS.map((m) => <option key={m} value={m}>{t(`pos.${m.toLowerCase()}`)}</option>)}
                    </Select>
                    <Input type="number" placeholder={t('pos.paid')} value={p.amount} onChange={(e) => updatePayment(i, 'amount', e.target.value)} />
                    {payments.length > 1 && <Button variant="ghost" size="icon" onClick={() => setPayments((x) => x.filter((_, j) => j !== i))}><Trash2 className="h-3 w-3" /></Button>}
                  </div>
                ))}
              </div>

              {/* Totals */}
              <div className="space-y-1 border-t pt-3 text-sm">
                <div className="flex justify-between"><span>{t('pos.subtotal')}</span><span>{formatCurrency(subtotal)}</span></div>
                <div className="flex justify-between text-muted-foreground"><span>{t('common.discount')}</span><span>-{formatCurrency(orderDiscount)}</span></div>
                <div className="flex justify-between text-lg font-bold"><span>{t('pos.total')}</span><span>{formatCurrency(total)}</span></div>
                <div className="flex justify-between"><span>{t('pos.paid')}</span><span>{formatCurrency(paidTotal)}</span></div>
                {debt > 0 && <div className="flex justify-between font-medium text-amber-600"><span>{t('pos.debt')}</span><span>{formatCurrency(debt)}</span></div>}
                {debt > 0 && !customerId && <p className="text-xs text-destructive">{t('pos.addCustomer')} *</p>}
              </div>

              <div className="flex gap-2">
                <Button variant="outline" className="flex-1" onClick={() => setCart([])} disabled={!cart.length}>{t('pos.clearCart')}</Button>
                <Button className="flex-1" size="lg" disabled={!canCheckout} onClick={() => checkout.mutate()}>
                  {checkout.isPending ? t('common.loading') : `${t('pos.checkout')} — ${formatCurrency(total)}`}
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      ) : (
        <SalesHistory />
      )}

      {/* Receipt dialog */}
      <Dialog open={!!receipt} onClose={() => setReceipt(null)} title={receipt?.number ?? ''} footer={
        <><Button variant="outline" onClick={() => setReceipt(null)}>{t('common.close')}</Button>
        <Button onClick={printReceipt}><Printer className="h-4 w-4" /> {t('pos.receipt')}</Button></>
      }>
        {receipt && (
          <div className="space-y-1 font-mono text-sm">
            {receipt.items.map((i: any) => (
              <div key={i.id} className="flex justify-between"><span>{i.qty}x {i.name}</span><span>{formatCurrency(i.total)}</span></div>
            ))}
            <div className="border-t pt-2 mt-2">
              <div className="flex justify-between"><span>{t('pos.subtotal')}</span><span>{formatCurrency(receipt.subtotal)}</span></div>
              <div className="flex justify-between"><span>{t('common.discount')}</span><span>-{formatCurrency(receipt.discount)}</span></div>
              <div className="flex justify-between font-bold text-base"><span>{t('pos.total')}</span><span>{formatCurrency(receipt.total)}</span></div>
              <div className="flex justify-between"><span>{t('pos.paid')}</span><span>{formatCurrency(receipt.paidAmount)}</span></div>
              {Number(receipt.debtAmount) > 0 && <div className="flex justify-between text-amber-600"><span>{t('pos.debt')}</span><span>{formatCurrency(receipt.debtAmount)}</span></div>}
            </div>
          </div>
        )}
      </Dialog>
    </div>
  );
}

function SalesHistory() {
  const { t } = useTranslation();
  const { hasPermission } = useAuth();
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [refundTarget, setRefundTarget] = useState<any>(null);

  const q = useQuery({
    queryKey: ['sales', search, page],
    queryFn: () => api.get('/sales', { params: { search, page, limit: 20 } }).then((r) => r.data),
  });
  const [refundReason, setRefundReason] = useState('');

  const refund = useMutation({
    mutationFn: () => api.post(`/sales/${refundTarget.id}/refund`, { reason: refundReason }),
    onSuccess: () => { toast.success(t('common.success')); setRefundTarget(null); qc.invalidateQueries({ queryKey: ['sales'] }); },
    onError: (e) => toast.error(apiError(e)),
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3">
        <Input placeholder={t('common.search')} value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} className="max-w-xs" />
        {q.data?.summary && (
          <div className="flex gap-4 text-sm">
            <Badge variant="secondary">{q.data.summary.count} sales</Badge>
            <Badge variant="success">{formatCurrency(q.data.summary.total)}</Badge>
            <Badge variant="warning">{formatCurrency(q.data.summary.debt)} debt</Badge>
          </div>
        )}
      </div>
      <DataTable
        loading={q.isLoading}
        rows={q.data?.items ?? []}
        pagination={{ page: q.data?.page ?? 1, pages: q.data?.pages ?? 0, total: q.data?.total ?? 0 }}
        onPage={setPage}
        columns={[
          { key: 'number', label: t('sales.number') },
          { key: 'createdAt', label: t('common.date'), render: (r) => formatDateTime(r.createdAt) },
          { key: 'customer', label: t('pos.customer'), render: (r) => r.customer ? `${r.customer.firstName} ${r.customer.lastName}` : '—' },
          { key: 'user', label: t('sales.cashier'), render: (r) => `${r.user.firstName} ${r.user.lastName}` },
          { key: 'total', label: t('pos.total'), render: (r) => formatCurrency(r.total) },
          { key: 'paidAmount', label: t('pos.paid'), render: (r) => formatCurrency(r.paidAmount) },
          { key: 'debtAmount', label: t('pos.debt'), render: (r) => Number(r.debtAmount) > 0 ? <Badge variant="warning">{formatCurrency(r.debtAmount)}</Badge> : '—' },
          { key: 'status', label: t('common.status'), render: (r) => <Badge variant={r.status === 'REFUNDED' ? 'destructive' : r.status === 'PARTIALLY_REFUNDED' ? 'warning' : 'success'}>{r.status}</Badge> },
          { key: 'actions', label: '', render: (r) => hasPermission('sales.refund') && r.status !== 'REFUNDED' ? (
            <Button variant="ghost" size="sm" onClick={() => setRefundTarget(r)}>{t('sales.refund')}</Button>
          ) : null },
        ]}
      />
      {refundTarget && (
        <Dialog open onClose={() => setRefundTarget(null)} title={`${t('sales.refund')}: ${refundTarget.number}`} footer={
          <><Button variant="outline" onClick={() => setRefundTarget(null)}>{t('common.cancel')}</Button>
          <Button variant="destructive" onClick={() => refund.mutate()} disabled={refund.isPending}>{t('common.confirm')}</Button></>
        }>
          <div><Label>{t('sales.refundReason')}</Label><Input value={refundReason} onChange={(e) => setRefundReason(e.target.value)} /></div>
        </Dialog>
      )}
    </div>
  );
}
