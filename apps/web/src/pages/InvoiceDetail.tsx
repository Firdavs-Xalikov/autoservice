import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useNavigate, useParams } from 'react-router-dom';
import api, { apiError } from '@/lib/api';
import { formatDateTime } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input, Label, Select } from '@/components/ui/input';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Dialog, ConfirmDialog } from '@/components/ui/dialog';
import { toast } from 'sonner';
import { useAuth } from '@/store/auth';
import { ArrowLeft, CheckCircle, XCircle, Copy, Printer, FileDown, Banknote } from 'lucide-react';

const STATUS_VARIANT: Record<string, any> = { DRAFT: 'secondary', CONFIRMED: 'default', CANCELLED: 'destructive' };
const PAY_VARIANT: Record<string, any> = { PAID: 'default', PARTIALLY_PAID: 'secondary', UNPAID: 'outline' };

function printInvoice(inv: any, lang: string) {
  const isUz = lang === 'uz';
  const L = isUz ? {
    title: 'Chiqim yuk xati', number: 'Yuk xati №', date: 'Sana', customer: 'Mijoz', phone: 'Telefon',
    contract: 'Shartnoma №', warehouse: 'Ombor', currency: 'Valyuta', rate: 'Valyuta kursi',
    responsible: 'Mas\'ul', status: 'Holat', payment: 'To\'lov holati',
    num: '№', product: 'Mahsulot', qty: 'Miqdor', price: 'Narx', amount: 'Summa',
    priceCur: 'Valyutadagi narx', amountCur: 'Valyutadagi summa',
    totalQty: 'Jami miqdor', total: 'UMUMIY SUMMA', paid: 'To\'langan', debt: 'Qarz',
    signature: 'Imzo', received: 'Qabul qildi', delivered: 'Topshirdi',
  } : {
    title: 'Расходная накладная', number: 'Накладная №', date: 'Дата', customer: 'Клиент', phone: 'Телефон',
    contract: 'Договор №', warehouse: 'Склад', currency: 'Валюта', rate: 'Курс валюты',
    responsible: 'Ответственный', status: 'Статус', payment: 'Статус оплаты',
    num: '№', product: 'Товар', qty: 'Кол-во', price: 'Цена', amount: 'Сумма',
    priceCur: 'Цена в валюте', amountCur: 'Сумма в валюте',
    totalQty: 'Всего кол-во', total: 'ИТОГО', paid: 'Оплачено', debt: 'Долг',
    signature: 'Подпись', received: 'Получил', delivered: 'Выдал',
  };
  const fmt = (v: number) => Number(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const money = (usd: number, uzs: number) =>
    inv.currency === 'USD' ? `$${fmt(usd)}` : `${Math.round(uzs).toLocaleString('ru-RU')} UZS`;
  const custName = inv.customer ? `${inv.customer.firstName} ${inv.customer.lastName}` : inv.customerName ?? '—';
  const custPhone = inv.customer?.phone ?? inv.customerPhone ?? '—';
  const rate = Number(inv.exchangeRate) || 1;
  const curLabel = inv.currency === 'USD' ? 'USD' : 'UZS';
  const otherLabel = inv.currency === 'USD' ? 'UZS' : 'USD';

  const rows = inv.items.map((it: any, i: number) => {
    const curPrice = inv.currency === 'USD' ? Number(it.priceUsd) : Number(it.priceUzs);
    const curTotal = inv.currency === 'USD' ? Number(it.totalUsd) : Number(it.totalUzs);
    const othPrice = inv.currency === 'USD' ? Number(it.priceUzs) : Number(it.priceUsd);
    const othTotal = inv.currency === 'USD' ? Number(it.totalUzs) : Number(it.totalUsd);
    const othFmt = (v: number) => inv.currency === 'USD'
      ? `${Math.round(v).toLocaleString('ru-RU')} UZS`
      : `$${fmt(v)}`;
    return `<tr>
      <td>${i + 1}</td><td>${it.name}${it.article ? ` (${it.article})` : ''}</td>
      <td class="r">${it.qty}</td>
      <td class="r">${fmt(curPrice)}</td>
      <td class="r">${fmt(curTotal)}</td>
      <td class="r">${othFmt(othPrice)}</td>
      <td class="r">${othFmt(othTotal)}</td>
    </tr>`;
  }).join('');

  const html = `<!doctype html><html><head><meta charset="utf-8"><title>${inv.number}</title>
<style>
  body{font-family:Arial,sans-serif;font-size:12px;color:#000;margin:24px}
  h1{font-size:18px;text-align:center;margin:0 0 4px}
  .sub{text-align:center;color:#444;margin-bottom:14px}
  table.info{width:100%;border-collapse:collapse;margin-bottom:12px}
  table.info td{padding:3px 6px;vertical-align:top}
  table.items{width:100%;border-collapse:collapse}
  table.items th,table.items td{border:1px solid #000;padding:5px 6px}
  table.items th{background:#eee}
  td.r{text-align:right}
  .totals{margin-top:10px;text-align:right;font-size:13px}
  .totals b{font-size:15px}
  .sig{display:flex;justify-content:space-between;margin-top:48px;font-size:12px}
  .sig div{width:30%;border-top:1px solid #000;padding-top:4px;text-align:center}
  @media print{body{margin:10mm}}
</style></head><body>
<h1>${L.title}</h1>
<div class="sub">AutoService Pro</div>
<table class="info"><tr>
  <td><b>${L.number}:</b> ${inv.number}<br><b>${L.date}:</b> ${formatDateTime(inv.createdAt, isUz ? 'uz-UZ' : 'ru-RU')}</td>
  <td><b>${L.customer}:</b> ${custName}<br><b>${L.phone}:</b> ${custPhone}</td>
  <td><b>${L.contract}:</b> ${inv.contractNumber ?? '—'}<br><b>${L.warehouse}:</b> ${inv.warehouse ?? '—'}</td>
  <td><b>${L.currency}:</b> ${curLabel} (${otherLabel} @ ${rate.toLocaleString('ru-RU')})<br><b>${L.responsible}:</b> ${inv.responsible ? `${inv.responsible.firstName} ${inv.responsible.lastName}` : '—'}</td>
</tr></table>
<table class="items">
<thead><tr>
  <th>${L.num}</th><th>${L.product}</th><th>${L.qty}</th>
  <th>${L.price} (${curLabel})</th><th>${L.amount} (${curLabel})</th>
  <th>${L.priceCur} (${otherLabel})</th><th>${L.amountCur} (${otherLabel})</th>
</tr></thead>
<tbody>${rows}</tbody></table>
<div class="totals">
  <div>${L.totalQty}: <b>${inv.totalQty}</b></div>
  <div>${L.total}: <b>${inv.currency === 'USD' ? `$${fmt(Number(inv.totalUsd))}` : `${Math.round(Number(inv.totalUzs)).toLocaleString('ru-RU')} UZS`}</b>
  &nbsp;/&nbsp; ${inv.currency === 'USD' ? `${Math.round(Number(inv.totalUzs)).toLocaleString('ru-RU')} UZS` : `$${fmt(Number(inv.totalUsd))}`}</div>
  <div>${L.paid}: ${fmt(Number(inv.paidAmount))} ${curLabel} &nbsp; ${L.debt}: ${fmt(Number(inv.debtAmount))} ${curLabel}</div>
</div>
<div class="sig">
  <div>${L.delivered}</div><div>${L.signature}</div><div>${L.received}</div>
</div>
<script>window.onload=function(){window.print()}</script>
</body></html>`;
  const w = window.open('', '_blank');
  if (w) { w.document.write(html); w.document.close(); }
}

export default function InvoiceDetail() {
  const { t, i18n } = useTranslation();
  const { id } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { hasPermission } = useAuth();

  const [payOpen, setPayOpen] = useState(false);
  const [payAmount, setPayAmount] = useState(0);
  const [payMethod, setPayMethod] = useState('CASH');
  const [payNote, setPayNote] = useState('');
  const [confirmAction, setConfirmAction] = useState<'confirm' | 'cancel' | null>(null);

  const inv = useQuery({ queryKey: ['invoice', id], queryFn: () => api.get(`/invoices/${id}`).then((r) => r.data) });
  const d = inv.data;

  const invalidate = () => { qc.invalidateQueries({ queryKey: ['invoice', id] }); qc.invalidateQueries({ queryKey: ['invoices'] }); };
  const act = useMutation({
    mutationFn: (a: 'confirm' | 'cancel') => api.post(`/invoices/${id}/${a}`),
    onSuccess: () => { invalidate(); setConfirmAction(null); toast.success(t('common.success')); },
    onError: (e) => toast.error(apiError(e)),
  });
  const dup = useMutation({
    mutationFn: () => api.post(`/invoices/${id}/duplicate`),
    onSuccess: (r) => { qc.invalidateQueries({ queryKey: ['invoices'] }); navigate(`/invoices/${r.data.id}`); },
    onError: (e) => toast.error(apiError(e)),
  });
  const pay = useMutation({
    mutationFn: () => api.post(`/invoices/${id}/payments`, { amount: payAmount, method: payMethod, note: payNote || undefined }),
    onSuccess: () => { invalidate(); setPayOpen(false); setPayAmount(0); setPayNote(''); toast.success(t('common.success')); },
    onError: (e) => toast.error(apiError(e)),
  });

  const downloadPdf = async () => {
    const res = await api.get(`/invoices/${id}/pdf`, { responseType: 'blob' });
    const url = URL.createObjectURL(res.data);
    const a = document.createElement('a');
    a.href = url; a.download = `${d?.number ?? 'invoice'}.pdf`; a.click();
    URL.revokeObjectURL(url);
  };

  const fmt = (v: number) => Number(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const money = (usd: number, uzs: number) =>
    d?.currency === 'USD' ? `$${fmt(usd)}` : `${Math.round(uzs).toLocaleString('ru-RU')} UZS`;
  const oth = (usd: number, uzs: number) =>
    d?.currency === 'USD' ? `${Math.round(uzs).toLocaleString('ru-RU')} UZS` : `$${fmt(usd)}`;

  if (inv.isLoading) return <div className="p-6">{t('common.loading')}</div>;
  if (!d) return <div className="p-6">{t('common.error')}</div>;

  const editable = d.status === 'DRAFT';

  return (
    <div className="space-y-4 p-4 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" onClick={() => navigate(-1)}><ArrowLeft className="h-4 w-4" /></Button>
          <h1 className="text-2xl font-bold">{t('invoices.number')}: {d.number}
            {d.isImported && <Badge variant="outline" className="ml-2">{t('invoices.imported')}</Badge>}
          </h1>
          <Badge variant={STATUS_VARIANT[d.status]}>{t(`invoices.statuses.${d.status}`)}</Badge>
          <Badge variant={PAY_VARIANT[d.paymentStatus]}>{t(`invoices.payStatuses.${d.paymentStatus}`)}</Badge>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => printInvoice(d, i18n.language)}><Printer className="mr-2 h-4 w-4" />{t('common.print')}</Button>
          <Button variant="outline" onClick={downloadPdf}><FileDown className="mr-2 h-4 w-4" />PDF</Button>
          {editable && hasPermission('invoices.write') && (
            <Button variant="outline" onClick={() => navigate(`/invoices/${d.id}/edit`)}>{t('common.edit')}</Button>
          )}
          {editable && hasPermission('invoices.write') && (
            <Button variant="outline" onClick={() => dup.mutate()} disabled={dup.isPending}><Copy className="mr-2 h-4 w-4" />{t('invoices.duplicate')}</Button>
          )}
          {editable && hasPermission('invoices.confirm') && (
            <Button onClick={() => setConfirmAction('confirm')}><CheckCircle className="mr-2 h-4 w-4" />{t('invoices.confirmInvoice')}</Button>
          )}
          {d.status === 'CONFIRMED' && d.paymentStatus !== 'PAID' && hasPermission('invoices.payments') && (
            <Button variant="outline" onClick={() => setPayOpen(true)}><Banknote className="mr-2 h-4 w-4" />{t('invoices.addPayment')}</Button>
          )}
          {d.status !== 'CANCELLED' && hasPermission('invoices.cancel') && (
            <Button variant="destructive" onClick={() => setConfirmAction('cancel')}><XCircle className="mr-2 h-4 w-4" />{t('invoices.cancelInvoice')}</Button>
          )}
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Card><CardContent className="grid grid-cols-2 gap-2 p-4 text-sm">
          <div><span className="text-muted-foreground">{t('invoices.customerName')}: </span>
            {d.customer ? `${d.customer.firstName} ${d.customer.lastName}` : d.customerName ?? '—'}</div>
          <div><span className="text-muted-foreground">{t('invoices.customerPhone')}: </span>
            {d.customer?.phone ?? d.customerPhone ?? '—'}</div>
          <div><span className="text-muted-foreground">{t('invoices.contract')}: </span>{d.contractNumber ?? '—'}</div>
          <div><span className="text-muted-foreground">{t('invoices.warehouse')}: </span>{d.warehouse ?? '—'}</div>
          <div><span className="text-muted-foreground">{t('invoices.currency')}: </span>{d.currency}</div>
          <div><span className="text-muted-foreground">{t('invoices.exchangeRate')}: </span>{Number(d.exchangeRate).toLocaleString('ru-RU')}</div>
          <div><span className="text-muted-foreground">{t('invoices.responsible')}: </span>
            {d.responsible ? `${d.responsible.firstName} ${d.responsible.lastName}` : '—'}</div>
          <div><span className="text-muted-foreground">{t('invoices.invoiceDate')}: </span>{formatDateTime(d.createdAt, i18n.language === 'uz' ? 'uz-UZ' : 'ru-RU')}</div>
          {d.note && <div className="col-span-2"><span className="text-muted-foreground">{t('common.notes')}: </span>{d.note}</div>}
        </CardContent></Card>

        <Card><CardContent className="space-y-1 p-4 text-sm">
          <div className="flex justify-between"><span className="text-muted-foreground">{t('invoices.totalQty')}</span><b>{d.totalQty}</b></div>
          <div className="flex justify-between"><span className="text-muted-foreground">{t('invoices.amountUsd')}</span><b>${fmt(Number(d.totalUsd))}</b></div>
          <div className="flex justify-between"><span className="text-muted-foreground">{t('invoices.amountUzs')}</span><b>{Math.round(Number(d.totalUzs)).toLocaleString('ru-RU')} UZS</b></div>
          <div className="flex justify-between border-t pt-1"><span>{t('invoices.grandTotal')}</span>
            <b>{money(Number(d.totalUsd), Number(d.totalUzs))}</b></div>
          <div className="flex justify-between text-muted-foreground">
            <span>{t('invoices.paid')} / {t('invoices.debt')}</span>
            <span>{fmt(Number(d.paidAmount))} {d.currency} / {fmt(Number(d.debtAmount))} {d.currency}</span>
          </div>
          {d.sale && <div className="pt-1 text-xs text-muted-foreground">Sale: {d.sale.number}</div>}
        </CardContent></Card>
      </div>

      <Card><CardContent className="p-0">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b bg-muted/50 text-left text-muted-foreground">
                <th className="px-4 py-3">№</th>
                <th className="px-4 py-3">{t('products.title')}</th>
                <th className="px-4 py-3 text-right">{t('common.quantity')}</th>
                <th className="px-4 py-3 text-right">{t('invoices.priceUzs')} / {t('invoices.priceUsd')}</th>
                <th className="px-4 py-3 text-right">{t('common.discount')}</th>
                <th className="px-4 py-3 text-right">{t('invoices.amountUzs')} / {t('invoices.amountUsd')}</th>
              </tr>
            </thead>
            <tbody>
              {d.items.map((it: any, i: number) => (
                <tr key={it.id} className="border-b last:border-0">
                  <td className="px-4 py-2">{i + 1}</td>
                  <td className="px-4 py-2">
                    <div>{it.name}</div>
                    <div className="text-xs text-muted-foreground">{it.sku}{it.article ? ` · ${it.article}` : ''}</div>
                  </td>
                  <td className="px-4 py-2 text-right">{it.qty}</td>
                  <td className="px-4 py-2 text-right">{Math.round(Number(it.priceUzs)).toLocaleString('ru-RU')} / ${fmt(Number(it.priceUsd))}</td>
                  <td className="px-4 py-2 text-right">{Number(it.discount) ? fmt(Number(it.discount)) : '—'}</td>
                  <td className="px-4 py-2 text-right">{Math.round(Number(it.totalUzs)).toLocaleString('ru-RU')} UZS / ${fmt(Number(it.totalUsd))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </CardContent></Card>

      {(d.payments?.length ?? 0) > 0 && (
        <Card><CardContent className="p-4">
          <h3 className="mb-2 font-semibold">{t('invoices.paymentHistory')}</h3>
          <table className="w-full text-sm">
            <tbody>
              {d.payments.map((p: any) => (
                <tr key={p.id} className="border-b last:border-0">
                  <td className="py-1.5">{formatDateTime(p.createdAt, i18n.language === 'uz' ? 'uz-UZ' : 'ru-RU')}</td>
                  <td className="py-1.5">{p.method}</td>
                  <td className="py-1.5 text-right font-medium">{fmt(Number(p.amount))} UZS</td>
                  <td className="py-1.5 text-muted-foreground">{p.user ? `${p.user.firstName} ${p.user.lastName}` : ''} {p.note ?? ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent></Card>
      )}

      <Dialog open={payOpen} onClose={() => setPayOpen(false)} title={t('invoices.addPayment')} footer={
        <>
          <Button variant="outline" onClick={() => setPayOpen(false)}>{t('common.cancel')}</Button>
          <Button disabled={pay.isPending || payAmount <= 0} onClick={() => pay.mutate()}>{t('common.save')}</Button>
        </>
      }>
        <div className="space-y-3">
          <div><Label>{t('invoices.debt')} ({d.currency})</Label>
            <Input type="number" min={0} step="0.01" value={payAmount}
              onChange={(e) => setPayAmount(Number(e.target.value))} /></div>
          <div><Label>{t('pos.paymentMethod')}</Label>
            <Select value={payMethod} onChange={(e) => setPayMethod(e.target.value)}>
              {['CASH', 'CARD', 'TRANSFER', 'MIXED'].map((m) => <option key={m} value={m}>{t(`pos.${m.toLowerCase()}`)}</option>)}
            </Select></div>
          <div><Label>{t('common.notes')}</Label>
            <Input value={payNote} onChange={(e) => setPayNote(e.target.value)} /></div>
        </div>
      </Dialog>

      <ConfirmDialog
        open={!!confirmAction}
        onClose={() => setConfirmAction(null)}
        onConfirm={() => confirmAction && act.mutate(confirmAction)}
        loading={act.isPending}
        title={confirmAction === 'confirm' ? t('invoices.confirmInvoice') : t('invoices.cancelInvoice')}
        message={confirmAction === 'confirm' ? t('invoices.confirmInvoice') + '?' : t('invoices.cancelInvoice') + '?'}
      />
    </div>
  );
}
