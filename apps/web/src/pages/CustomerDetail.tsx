import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import api, { apiError } from '@/lib/api';
import { formatCurrency, formatDate, formatDateTime } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input, Label, Select, Textarea } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { Dialog } from '@/components/ui/dialog';
import { toast } from 'sonner';
import { ArrowLeft } from 'lucide-react';
import { useAuth } from '@/store/auth';
import { CustomerForm } from './Customers';

export default function CustomerDetail() {
  const { id } = useParams();
  const { t } = useTranslation();
  const { hasPermission } = useAuth();
  const qc = useQueryClient();
  const [showEdit, setShowEdit] = useState(false);
  const [showVehicle, setShowVehicle] = useState(false);
  const [tab, setTab] = useState<'repairs' | 'sales' | 'payments' | 'debts'>('repairs');

  const q = useQuery({ queryKey: ['customer', id], queryFn: () => api.get(`/customers/${id}`).then((r) => r.data) });
  const c = q.data;
  const invalidate = () => qc.invalidateQueries({ queryKey: ['customer', id] });

  if (q.isLoading) return <Skeleton className="h-96" />;
  if (!c) return <p>{t('common.noData')}</p>;

  const totalDebt = (c.debts ?? []).reduce((a: number, d: any) => a + Number(d.amount) - Number(d.paidAmount), 0);

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <Link to="/customers"><Button variant="ghost" size="icon"><ArrowLeft className="h-4 w-4" /></Button></Link>
        <div className="flex-1">
          <h1 className="text-2xl font-bold">{c.firstName} {c.lastName}</h1>
          <p className="text-sm text-muted-foreground">{c.phone} {c.email ? `· ${c.email}` : ''}</p>
        </div>
        {hasPermission('customers.write') && <Button variant="outline" onClick={() => setShowEdit(true)}>{t('common.edit')}</Button>}
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader><CardTitle className="text-sm">{t('customers.vehicles')}</CardTitle></CardHeader>
          <CardContent className="space-y-2">
            {c.vehicles.map((v: any) => (
              <div key={v.id} className="flex items-center justify-between rounded border p-2 text-sm">
                <div>
                  <div className="font-medium">{v.brand} {v.model} {v.year}</div>
                  <div className="text-muted-foreground">{v.plateNumber} · {v.mileage?.toLocaleString()} km</div>
                </div>
                {hasPermission('customers.write') && (
                  <Button variant="ghost" size="sm" onClick={() => api.delete(`/customers/vehicles/${v.id}`).then(invalidate)}>✕</Button>
                )}
              </div>
            ))}
            {hasPermission('customers.write') && <Button size="sm" variant="outline" className="w-full" onClick={() => setShowVehicle(true)}>+ {t('customers.addVehicle')}</Button>}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle className="text-sm">{t('customers.debts')}</CardTitle></CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-amber-600">{formatCurrency(totalDebt)}</div>
            <p className="text-xs text-muted-foreground">{c.debts?.length ?? 0} open debts</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle className="text-sm">{t('customers.internalNotes')}</CardTitle></CardHeader>
          <CardContent><p className="text-sm whitespace-pre-wrap">{c.notes || '—'}</p></CardContent>
        </Card>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 border-b">
        {(['repairs', 'sales', 'payments', 'debts'] as const).map((tab2) => (
          <button key={tab2} onClick={() => setTab(tab2)}
            className={`px-4 py-2 text-sm font-medium border-b-2 -mb-px ${tab === tab2 ? 'border-primary text-primary' : 'border-transparent text-muted-foreground'}`}>
            {t(`customers.${tab2 === 'repairs' ? 'repairHistory' : tab2 === 'sales' ? 'purchaseHistory' : tab2 === 'payments' ? 'paymentHistory' : 'debts'}`)}
          </button>
        ))}
      </div>

      {tab === 'repairs' && (
        <div className="space-y-2">
          {(c.repairOrders ?? []).map((o: any) => (
            <Link key={o.id} to={`/repairs/${o.id}`} className="flex items-center justify-between rounded border p-3 hover:bg-accent">
              <div>
                <span className="font-medium">{o.number}</span>
                <span className="ml-2 text-sm text-muted-foreground">{o.vehicle.brand} {o.vehicle.model}</span>
              </div>
              <div className="flex items-center gap-3">
                <span className="text-sm">{formatCurrency(o.totalCost)}</span>
                <Badge variant={o.status === 'DELIVERED' ? 'success' : 'default'}>{t(`repairs.statuses.${o.status}`)}</Badge>
              </div>
            </Link>
          ))}
          {!(c.repairOrders ?? []).length && <p className="text-sm text-muted-foreground">{t('common.noData')}</p>}
        </div>
      )}

      {tab === 'sales' && (
        <div className="space-y-2">
          {(c.sales ?? []).map((s: any) => (
            <div key={s.id} className="flex items-center justify-between rounded border p-3 text-sm">
              <span className="font-medium">{s.number}</span>
              <span className="text-muted-foreground">{s.items?.length ?? 0} items</span>
              <span>{formatCurrency(s.total)}</span>
              <span className="text-muted-foreground">{formatDate(s.createdAt)}</span>
            </div>
          ))}
          {!(c.sales ?? []).length && <p className="text-sm text-muted-foreground">{t('common.noData')}</p>}
        </div>
      )}

      {tab === 'payments' && (
        <div className="space-y-2">
          {(c.payments ?? []).map((p: any) => (
            <div key={p.id} className="flex items-center justify-between rounded border p-3 text-sm">
              <span>{formatDateTime(p.createdAt)} · {p.method}{p.note ? ` · ${p.note}` : ''}</span>
              <span className="font-medium">{formatCurrency(p.amount)}</span>
            </div>
          ))}
          {!(c.payments ?? []).length && <p className="text-sm text-muted-foreground">{t('common.noData')}</p>}
        </div>
      )}

      {tab === 'debts' && (
        <DebtList customerId={id!} />
      )}

      {showEdit && <CustomerForm customer={c} onClose={() => setShowEdit(false)} onSaved={() => { setShowEdit(false); invalidate(); }} />}
      {showVehicle && <VehicleForm customerId={id!} onClose={() => setShowVehicle(false)} onSaved={() => { setShowVehicle(false); invalidate(); }} />}
    </div>
  );
}

function DebtList({ customerId }: { customerId: string }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [payTarget, setPayTarget] = useState<any>(null);
  const q = useQuery({ queryKey: ['debts', customerId], queryFn: () => api.get('/debts', { params: { customerId, limit: 50 } }).then((r) => r.data) });
  return (
    <div className="space-y-2">
      {(q.data?.items ?? []).map((d: any) => {
        const balance = Number(d.amount) - Number(d.paidAmount);
        return (
          <div key={d.id} className="flex items-center justify-between rounded border p-3 text-sm">
            <div>
              <span className="font-medium">{d.description}</span>
              <span className="ml-2 text-muted-foreground">{formatDate(d.createdAt)}</span>
            </div>
            <div className="flex items-center gap-3">
              <span>{formatCurrency(d.paidAmount)} / {formatCurrency(d.amount)}</span>
              <Badge variant={d.status === 'PAID' ? 'success' : 'warning'}>{d.status}</Badge>
              {balance > 0 && <Button size="sm" variant="outline" onClick={() => setPayTarget(d)}>{t('finance.payDebt')}</Button>}
            </div>
          </div>
        );
      })}
      {!(q.data?.items ?? []).length && <p className="text-sm text-muted-foreground">{t('common.noData')}</p>}
      {payTarget && <PayDebtDialog debt={payTarget} onClose={() => setPayTarget(null)} onSaved={() => { setPayTarget(null); qc.invalidateQueries(); }} />}
    </div>
  );
}

export function PayDebtDialog({ debt, onClose, onSaved }: any) {
  const { t } = useTranslation();
  const balance = Number(debt.amount) - Number(debt.paidAmount);
  const [amount, setAmount] = useState(String(balance));
  const [method, setMethod] = useState('CASH');
  const save = useMutation({
    mutationFn: () => api.post(`/debts/${debt.id}/pay`, { amount, method }),
    onSuccess: () => { toast.success(t('common.success')); onSaved(); },
    onError: (e) => toast.error(apiError(e)),
  });
  return (
    <Dialog open onClose={onClose} title={t('finance.payDebt')} footer={
      <><Button variant="outline" onClick={onClose}>{t('common.cancel')}</Button>
      <Button onClick={() => save.mutate()} disabled={save.isPending}>{t('common.save')}</Button></>
    }>
      <div className="space-y-3">
        <p className="text-sm text-muted-foreground">{t('finance.outstandingBalance')}: {formatCurrency(balance)}</p>
        <div><Label>{t('common.amount')} (UZS)</Label><Input type="number" value={amount} onChange={(e) => setAmount(e.target.value)} /></div>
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

function VehicleForm({ customerId, onClose, onSaved }: any) {
  const { t } = useTranslation();
  const [form, setForm] = useState({ brand: '', model: '', year: '', plateNumber: '', vin: '', mileage: '', fuelType: 'Petrol' });
  const set = (k: string, v: any) => setForm((f) => ({ ...f, [k]: v }));
  const save = useMutation({
    mutationFn: () => api.post(`/customers/${customerId}/vehicles`, {
      ...form,
      year: form.year ? +form.year : undefined,
      mileage: form.mileage ? +form.mileage : undefined,
    }),
    onSuccess: () => { toast.success(t('common.success')); onSaved(); },
    onError: (e) => toast.error(apiError(e)),
  });
  return (
    <Dialog open onClose={onClose} title={t('customers.addVehicle')} wide footer={
      <><Button variant="outline" onClick={onClose}>{t('common.cancel')}</Button>
      <Button onClick={() => save.mutate()} disabled={save.isPending || !form.brand || !form.model || !form.plateNumber}>{t('common.save')}</Button></>
    }>
      <div className="grid grid-cols-3 gap-4">
        <div><Label>{t('customers.brand')} *</Label><Input value={form.brand} onChange={(e) => set('brand', e.target.value)} /></div>
        <div><Label>{t('customers.model')} *</Label><Input value={form.model} onChange={(e) => set('model', e.target.value)} /></div>
        <div><Label>{t('customers.year')}</Label><Input type="number" value={form.year} onChange={(e) => set('year', e.target.value)} /></div>
        <div><Label>{t('customers.plateNumber')} *</Label><Input value={form.plateNumber} onChange={(e) => set('plateNumber', e.target.value)} /></div>
        <div><Label>VIN</Label><Input value={form.vin} onChange={(e) => set('vin', e.target.value)} /></div>
        <div><Label>{t('customers.mileage')}</Label><Input type="number" value={form.mileage} onChange={(e) => set('mileage', e.target.value)} /></div>
        <div><Label>{t('customers.fuelType')}</Label>
          <Select value={form.fuelType} onChange={(e) => set('fuelType', e.target.value)}>
            {['PETROL','DIESEL','GAS','HYBRID','ELECTRIC'].map((f) => <option key={f} value={f}>{t(`customers.fuelTypes.${f}`)}</option>)}
          </Select>
        </div>
      </div>
    </Dialog>
  );
}
