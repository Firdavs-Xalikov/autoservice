import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useNavigate, useParams } from 'react-router-dom';
import api, { apiError } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Input, Label, Select } from '@/components/ui/input';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { toast } from 'sonner';
import { Plus, Search, Trash2, UserPlus } from 'lucide-react';
import { useAuth } from '@/store/auth';

interface Line {
  key: string;
  productId?: string;
  name: string; nameRu?: string; nameUz?: string;
  sku?: string; article?: string;
  stockQty?: number;
  qty: number;
  priceCur: number; // price in invoice currency
  discount: number; // in invoice currency
}

let keySeq = 0;
const nextKey = () => `l${++keySeq}`;

export default function InvoiceForm() {
  const { t, i18n } = useTranslation();
  const { id } = useParams();
  const isEdit = !!id;
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { user } = useAuth();

  const [customerId, setCustomerId] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [contractNumber, setContractNumber] = useState('');
  const [warehouse, setWarehouse] = useState('SKLAD');
  const [currency, setCurrency] = useState<'UZS' | 'USD'>('USD');
  const [exchangeRate, setExchangeRate] = useState(12000);
  const [orderDiscount, setOrderDiscount] = useState(0);
  const [note, setNote] = useState('');
  const [lines, setLines] = useState<Line[]>([]);

  const [prodSearch, setProdSearch] = useState('');
  const [prodResults, setProdResults] = useState<any[]>([]);
  const [showResults, setShowResults] = useState(false);
  const [newCustOpen, setNewCustOpen] = useState(false);
  const [nc, setNc] = useState({ firstName: '', lastName: '', phone: '' });

  const existing = useQuery({
    queryKey: ['invoice', id],
    queryFn: () => api.get(`/invoices/${id}`).then((r) => r.data),
    enabled: isEdit,
  });

  useEffect(() => {
    const inv = existing.data;
    if (!inv) return;
    const cur = inv.currency ?? 'USD';
    setCustomerId(inv.customerId ?? '');
    setCustomerPhone(inv.customer?.phone ?? inv.customerPhone ?? '');
    setContractNumber(inv.contractNumber ?? '');
    setWarehouse(inv.warehouse ?? 'SKLAD');
    setCurrency(cur);
    setExchangeRate(Number(inv.exchangeRate) || 1);
    setOrderDiscount(Number(inv.discount) || 0);
    setNote(inv.note ?? '');
    setLines((inv.items ?? []).map((i: any) => ({
      key: nextKey(), productId: i.productId ?? undefined,
      name: i.name, nameRu: i.nameRu, nameUz: i.nameUz, sku: i.sku, article: i.article,
      stockQty: i.product?.stockQty,
      qty: i.qty,
      priceCur: Number(cur === 'USD' ? i.priceUsd : i.priceUzs),
      discount: Number(i.discount) || 0,
    })));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [existing.data]);

  useEffect(() => {
    if (!prodSearch.trim()) { setProdResults([]); return; }
    const h = setTimeout(() => {
      api.get('/products', { params: { search: prodSearch, limit: 10 } })
        .then((r) => setProdResults(r.data.items ?? []))
        .catch(() => setProdResults([]));
    }, 250);
    return () => clearTimeout(h);
  }, [prodSearch]);

  const customers = useQuery({
    queryKey: ['customers-search', customerPhone],
    queryFn: () => api.get('/customers', { params: { search: customerPhone || undefined, limit: 10 } }).then((r) => r.data.items ?? []),
    enabled: customerPhone.length >= 3,
  });

  const addProduct = (p: any) => {
    const priceUzs = Number(p.salePrice);
    const priceCur = currency === 'USD'
      ? (exchangeRate > 0 ? priceUzs / exchangeRate : priceUzs)
      : priceUzs;
    setLines((ls) => [...ls, {
      key: nextKey(), productId: p.id,
      name: p.name, nameRu: p.nameRu, nameUz: p.nameUz,
      sku: p.sku, article: p.articleNumber, stockQty: p.stockQty,
      qty: 1, priceCur: Math.round(priceCur * 100) / 100, discount: 0,
    }]);
    setProdSearch('');
    setShowResults(false);
  };

  const setLine = (key: string, patch: Partial<Line>) =>
    setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const removeLine = (key: string) => setLines((ls) => ls.filter((l) => l.key !== key));

  // ── Real-time calculations ──
  const calc = useMemo(() => {
    let totalQty = 0, totalCur = 0, totalUzs = 0, totalUsd = 0;
    for (const l of lines) {
      const qty = l.qty || 0;
      const gross = qty * l.priceCur - (l.discount || 0);
      const lineCur = Math.max(gross, 0);
      totalQty += qty;
      totalCur += lineCur;
      if (currency === 'USD') {
        totalUsd += lineCur;
        totalUzs += lineCur * (exchangeRate || 1);
      } else {
        totalUzs += lineCur;
        totalUsd += exchangeRate ? lineCur / exchangeRate : 0;
      }
    }
    if (currency === 'USD') {
      totalCur -= orderDiscount;
      totalUsd -= orderDiscount;
      totalUzs -= orderDiscount * (exchangeRate || 1);
    } else {
      totalCur -= orderDiscount;
      totalUzs -= orderDiscount;
      totalUsd -= exchangeRate ? orderDiscount / exchangeRate : 0;
    }
    return {
      totalQty,
      totalCur: Math.max(totalCur, 0),
      totalUzs: Math.max(totalUzs, 0),
      totalUsd: Math.max(totalUsd, 0),
    };
  }, [lines, currency, exchangeRate, orderDiscount]);

  const payload = () => ({
    customerId: customerId || undefined,
    customerPhone: customerPhone || undefined,
    contractNumber: contractNumber || undefined,
    warehouse: warehouse || undefined,
    currency, exchangeRate,
    discount: orderDiscount || undefined,
    note: note || undefined,
    items: lines.map((l) => ({
      productId: l.productId, name: l.name, nameRu: l.nameRu, nameUz: l.nameUz,
      sku: l.sku, article: l.article,
      qty: l.qty,
      ...(currency === 'USD' ? { priceUsd: l.priceCur } : { priceUzs: l.priceCur }),
      discount: l.discount || undefined,
    })),
  });

  const save = useMutation({
    mutationFn: async (confirmNow: boolean) => {
      if (lines.length === 0) throw new Error('empty');
      const p = payload();
      const r = isEdit ? await api.put(`/invoices/${id}`, p) : await api.post('/invoices', p);
      const inv = r.data;
      if (confirmNow && inv.status === 'DRAFT') {
        await api.post(`/invoices/${inv.id}/confirm`);
      }
      return inv;
    },
    onSuccess: (inv) => {
      qc.invalidateQueries({ queryKey: ['invoices'] });
      toast.success(t('invoices.draftSaved'));
      navigate(`/invoices/${inv.id}`);
    },
    onError: (e: any) => {
      if (e?.message === 'empty') toast.error(t('invoices.noItems'));
      else toast.error(apiError(e));
    },
  });

  const createCustomer = useMutation({
    mutationFn: () => api.post('/customers', nc).then((r) => r.data),
    onSuccess: (c) => {
      setCustomerId(c.id);
      setCustomerPhone(c.phone);
      setNewCustOpen(false);
      toast.success(t('common.success'));
      qc.invalidateQueries({ queryKey: ['customers-search', customerPhone] });
    },
    onError: (e) => toast.error(apiError(e)),
  });

  const fmtCur = (v: number) => v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const fmtUzs = (v: number) => `${Math.round(v).toLocaleString('ru-RU')} UZS`;
  const displayName = (p: any) =>
    (i18n.language === 'ru' && p.nameRu ? p.nameRu : i18n.language === 'uz' && p.nameUz ? p.nameUz : p.name);

  return (
    <div className="space-y-4 p-4 md:p-6">
      <h1 className="text-2xl font-bold">{isEdit ? t('common.edit') : t('invoices.new')}</h1>

      <Card><CardContent className="grid grid-cols-2 gap-3 p-4 md:grid-cols-4">
        <div className="col-span-2">
          <Label>{t('invoices.customerPhone')}</Label>
          <div className="flex gap-2">
            <Input placeholder={t('common.phone')} value={customerPhone}
              onChange={(e) => { setCustomerPhone(e.target.value); setCustomerId(''); }} />
            <Button type="button" variant="outline" size="icon" onClick={() => setNewCustOpen(true)} title={t('customers.add')}>
              <UserPlus className="h-4 w-4" />
            </Button>
          </div>
          {customers.data?.length > 0 && !customerId && (
            <div className="mt-1 max-h-32 overflow-y-auto rounded border bg-popover text-sm">
              {customers.data.map((c: any) => (
                <button key={c.id} className="block w-full px-2 py-1 text-left hover:bg-accent"
                  onClick={() => { setCustomerId(c.id); setCustomerPhone(c.phone); }}>
                  {c.firstName} {c.lastName} — {c.phone}
                </button>
              ))}
            </div>
          )}
        </div>
        <div><Label>{t('invoices.contract')}</Label>
          <Input value={contractNumber} onChange={(e) => setContractNumber(e.target.value)} /></div>
        <div><Label>{t('invoices.warehouse')}</Label>
          <Input value={warehouse} onChange={(e) => setWarehouse(e.target.value)} /></div>
        <div><Label>{t('invoices.currency')}</Label>
          <Select value={currency} onChange={(e) => setCurrency(e.target.value as any)}>
            <option value="USD">USD</option><option value="UZS">UZS</option>
          </Select></div>
        <div><Label>{t('invoices.exchangeRate')} (UZS/USD)</Label>
          <Input type="number" min={0} value={exchangeRate} onChange={(e) => setExchangeRate(Number(e.target.value))} /></div>
        <div><Label>{t('invoices.orderDiscount')} ({currency})</Label>
          <Input type="number" min={0} value={orderDiscount} onChange={(e) => setOrderDiscount(Number(e.target.value))} /></div>
        <div className="col-span-2"><Label>{t('common.notes')}</Label>
          <Input value={note} onChange={(e) => setNote(e.target.value)} /></div>
        {user && <div className="col-span-2 text-sm text-muted-foreground md:col-span-4">
          {t('invoices.responsible')}: {user.firstName} {user.lastName}
        </div>}
      </CardContent></Card>

      <Card><CardContent className="space-y-3 p-4">
        <Label>{t('invoices.addProduct')}</Label>
        <div className="relative">
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input className="pl-9" placeholder={t('invoices.searchProduct')} value={prodSearch}
                onChange={(e) => { setProdSearch(e.target.value); setShowResults(true); }} />
            </div>
          </div>
          {showResults && prodResults.length > 0 && (
            <div className="absolute z-20 mt-1 max-h-64 w-full overflow-y-auto rounded border bg-popover shadow-lg">
              {prodResults.map((p) => (
                <button key={p.id} className="flex w-full items-center justify-between px-3 py-2 text-left text-sm hover:bg-accent"
                  onClick={() => addProduct(p)}>
                  <span className="truncate">{displayName(p)} <span className="text-muted-foreground">({p.sku})</span></span>
                  <span className="ml-2 shrink-0 text-muted-foreground">
                    {Number(p.salePrice).toLocaleString()} UZS · {t('invoices.stock')}: {p.stockQty}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b bg-muted/50 text-left text-muted-foreground">
                <th className="px-3 py-2">№</th>
                <th className="px-3 py-2">{t('products.title')}</th>
                <th className="px-3 py-2 w-24">{t('common.quantity')}</th>
                <th className="px-3 py-2 w-32">{currency === 'USD' ? t('invoices.priceUsd') : t('invoices.priceUzs')}</th>
                <th className="px-3 py-2 w-32">{t('invoices.lineDiscount')}</th>
                <th className="px-3 py-2 w-36 text-right">{t('common.amount')}</th>
                <th className="px-3 py-2 w-10"></th>
              </tr>
            </thead>
            <tbody>
              {lines.length === 0 && (
                <tr><td colSpan={7} className="px-3 py-8 text-center text-muted-foreground">{t('invoices.noItems')}</td></tr>
              )}
              {lines.map((l, idx) => {
                const gross = (l.qty || 0) * l.priceCur - (l.discount || 0);
                const lineCur = Math.max(gross, 0);
                const uzs = currency === 'USD' ? lineCur * (exchangeRate || 1) : lineCur;
                const usd = currency === 'USD' ? lineCur : (exchangeRate ? lineCur / exchangeRate : 0);
                return (
                  <tr key={l.key} className="border-b last:border-0">
                    <td className="px-3 py-1.5">{idx + 1}</td>
                    <td className="px-3 py-1.5">
                      <div className="font-medium">{displayName(l)}</div>
                      <div className="text-xs text-muted-foreground">
                        {l.sku}{l.article ? ` · ${t('invoices.article')}: ${l.article}` : ''}
                        {l.stockQty !== undefined && ` · ${t('invoices.stock')}: ${l.stockQty}`}
                      </div>
                    </td>
                    <td className="px-3 py-1.5">
                      <Input type="number" min={1} className="h-8 w-20" value={l.qty}
                        onChange={(e) => setLine(l.key, { qty: Number(e.target.value) || 0 })} />
                    </td>
                    <td className="px-3 py-1.5">
                      <Input type="number" min={0} step="0.01" className="h-8 w-28" value={l.priceCur}
                        onChange={(e) => setLine(l.key, { priceCur: Number(e.target.value) || 0 })} />
                    </td>
                    <td className="px-3 py-1.5">
                      <Input type="number" min={0} step="0.01" className="h-8 w-24" value={l.discount}
                        onChange={(e) => setLine(l.key, { discount: Number(e.target.value) || 0 })} />
                    </td>
                    <td className="px-3 py-1.5 text-right">
                      <div>{fmtCur(lineCur)} {currency}</div>
                      <div className="text-xs text-muted-foreground">{fmtUzs(uzs)} / ${fmtCur(usd)}</div>
                    </td>
                    <td className="px-3 py-1.5">
                      <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => removeLine(l.key)}>
                        <Trash2 className="h-4 w-4 text-destructive" />
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-6 text-sm">
          <span>{t('invoices.totalQty')}: <b>{calc.totalQty}</b></span>
          <span>{t('invoices.grandTotal')}: <b>{fmtCur(calc.totalCur)} {currency}</b></span>
          <span className="text-muted-foreground">{fmtUzs(calc.totalUzs)} / ${fmtCur(calc.totalUsd)}</span>
        </div>

        <div className="flex justify-end gap-2 border-t pt-4">
          <Button variant="outline" onClick={() => navigate(-1)}>{t('common.cancel')}</Button>
          <Button variant="outline" disabled={save.isPending || lines.length === 0}
            onClick={() => save.mutate(false)}>{t('common.save')}</Button>
          <Button disabled={save.isPending || lines.length === 0}
            onClick={() => save.mutate(true)}>{t('invoices.confirmInvoice')}</Button>
        </div>
      </CardContent></Card>

      <Dialog open={newCustOpen} onClose={() => setNewCustOpen(false)} title={t('customers.add')} footer={
        <>
          <Button variant="outline" onClick={() => setNewCustOpen(false)}>{t('common.cancel')}</Button>
          <Button disabled={createCustomer.isPending || !nc.firstName || !nc.phone}
            onClick={() => createCustomer.mutate()}>{t('common.save')}</Button>
        </>
      }>
        <div className="grid grid-cols-2 gap-3">
          <div><Label>{t('common.firstName')}</Label>
            <Input value={nc.firstName} onChange={(e) => setNc({ ...nc, firstName: e.target.value })} /></div>
          <div><Label>{t('common.lastName')}</Label>
            <Input value={nc.lastName} onChange={(e) => setNc({ ...nc, lastName: e.target.value })} /></div>
          <div className="col-span-2"><Label>{t('common.phone')}</Label>
            <Input value={nc.phone} onChange={(e) => setNc({ ...nc, phone: e.target.value })} /></div>
        </div>
      </Dialog>
    </div>
  );
}
