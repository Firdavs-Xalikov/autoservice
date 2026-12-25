import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend,
} from 'recharts';
import api, { apiError } from '@/lib/api';
import { formatCurrency, formatDate } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input, Label, Select } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { DataTable } from '@/components/ui/table';
import { Dialog } from '@/components/ui/dialog';
import { toast } from 'sonner';
import { Download } from 'lucide-react';
import { useAuth } from '@/store/auth';
import { PayDebtDialog } from './CustomerDetail';

const EXPENSE_TYPES = ['GENERAL', 'SALARY', 'SUPPLIER_PAYMENT', 'UTILITIES', 'RENT', 'OTHER'];

export default function Finance() {
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const [tab, setTab] = useState(params.get('tab') ?? 'report');
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">{t('finance.title')}</h1>
      <div className="flex gap-1 border-b">
        {(['report', 'expenses', 'debts', 'salaries'] as const).map((x) => (
          <button key={x} onClick={() => setTab(x)}
            className={`px-4 py-2 text-sm font-medium border-b-2 -mb-px ${tab === x ? 'border-primary text-primary' : 'border-transparent text-muted-foreground'}`}>
            {x === 'report' ? t('finance.financialReport') : x === 'expenses' ? t('nav.expenses') : x === 'debts' ? t('nav.debts') : t('finance.salariesTitle')}
          </button>
        ))}
      </div>
      {tab === 'report' && <FinancialReport />}
      {tab === 'expenses' && <Expenses />}
      {tab === 'debts' && <Debts />}
      {tab === 'salaries' && <Salaries />}
    </div>
  );
}

function FinancialReport() {
  const { t } = useTranslation();
  const { hasPermission } = useAuth();
  const now = new Date();
  const [from, setFrom] = useState(`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`);
  const [to, setTo] = useState(now.toISOString().slice(0, 10));
  const [groupBy, setGroupBy] = useState('day');

  const report = useQuery({
    queryKey: ['fin-report', from, to],
    queryFn: () => api.get('/reports/financial', { params: { from, to } }).then((r) => r.data),
  });
  const series = useQuery({
    queryKey: ['fin-series', from, to, groupBy],
    queryFn: () => api.get('/reports/timeseries', { params: { from, to, groupBy } }).then((r) => r.data),
  });
  const r = report.data;

  const exportFile = async (format: 'xlsx' | 'pdf') => {
    const res = await api.get(`/reports/export.${format}`, { params: { from, to }, responseType: 'blob' });
    const url = URL.createObjectURL(res.data);
    const a = document.createElement('a');
    a.href = url; a.download = `report.${format}`; a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-2">
        <div><Label>{t('common.from')}</Label><Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="w-40" /></div>
        <div><Label>{t('common.to')}</Label><Input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="w-40" /></div>
        <div><Label>{t('common.groupBy')}</Label>
          <Select value={groupBy} onChange={(e) => setGroupBy(e.target.value)} className="w-28">
            <option value="day">{t('common.day')}</option><option value="month">{t('common.month')}</option>
          </Select>
        </div>
        {hasPermission('reports.export') && (
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={() => exportFile('xlsx')}><Download className="h-4 w-4" /> Excel</Button>
            <Button variant="outline" size="sm" onClick={() => exportFile('pdf')}><Download className="h-4 w-4" /> PDF</Button>
          </div>
        )}
      </div>

      {report.isLoading ? <p>{t('common.loading')}</p> : r && (
        <>
          <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
            {[
              { l: t('dashboard.revenue'), v: r.totalRevenue },
              { l: t('dashboard.cogs') || 'COGS', v: r.cogs },
              { l: t('dashboard.grossProfit'), v: r.grossProfit },
              { l: t('dashboard.netProfit'), v: r.netProfit },
            ].map((c) => (
              <Card key={c.l}><CardContent className="p-4">
                <div className="text-xs text-muted-foreground">{c.l}</div>
                <div className="text-xl font-bold">{formatCurrency(c.v)}</div>
              </CardContent></Card>
            ))}
          </div>

          <Card>
            <CardHeader><CardTitle>{t('dashboard.financialChart')}</CardTitle></CardHeader>
            <CardContent className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={series.data ?? []}>
                  <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                  <XAxis dataKey="period" tickFormatter={(v) => formatDate(v)} fontSize={11} />
                  <YAxis fontSize={11} tickFormatter={(v) => `${(v / 1000).toFixed(0)}k`} />
                  <Tooltip formatter={(v: any) => formatCurrency(v)} labelFormatter={(v) => formatDate(v)} />
                  <Legend />
                  <Bar dataKey="sales" name={t('dashboard.revenue')} fill="#3b82f6" stackId="a" />
                  <Bar dataKey="repairs" name={t('dashboard.repairRevenue')} fill="#8b5cf6" stackId="a" />
                  <Bar dataKey="expenses" name={t('dashboard.expenses')} fill="#ef4444" />
                </BarChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>

          <div className="grid gap-4 md:grid-cols-2">
            <Card><CardHeader><CardTitle className="text-sm">{t('finance.expenseCategory')}</CardTitle></CardHeader>
              <CardContent className="space-y-1 text-sm">
                {r.expenses.byType.map((e: any) => (
                  <div key={e.type} className="flex justify-between"><span>{t(`finance.expenseTypes.${e.type}`)}</span><span>{formatCurrency(e.amount)}</span></div>
                ))}
                <div className="flex justify-between border-t pt-1 font-bold"><span>{t('common.total')}</span><span>{formatCurrency(r.expenses.total)}</span></div>
              </CardContent>
            </Card>
            <Card><CardHeader><CardTitle className="text-sm">{t('sales.paymentsByMethod')}</CardTitle></CardHeader>
              <CardContent className="space-y-1 text-sm">
                {r.paymentsByMethod.map((p: any) => (
                  <div key={p.method} className="flex justify-between"><span>{p.method}</span><span>{formatCurrency(p.total)}</span></div>
                ))}
                <div className="flex justify-between border-t pt-1 font-bold"><span>{t('common.total')}</span><span>{formatCurrency(r.paymentsByMethod.reduce((a: number, p: any) => a + Number(p.total), 0))}</span></div>
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}

function Expenses() {
  const { t } = useTranslation();
  const { hasPermission } = useAuth();
  const qc = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [type, setType] = useState('');
  const [page, setPage] = useState(1);

  const q = useQuery({
    queryKey: ['expenses', from, to, type, page],
    queryFn: () => api.get('/expenses', { params: { from, to, type, page, limit: 20 } }).then((r) => r.data),
  });
  const cats = useQuery({ queryKey: ['exp-cats'], queryFn: () => api.get('/expense-categories').then((r) => r.data) });

  const del = useMutation({
    mutationFn: (id: string) => api.delete(`/expenses/${id}`),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['expenses'] }); toast.success(t('common.success')); },
    onError: (e) => toast.error(apiError(e)),
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-3">
          <Input type="date" value={from} onChange={(e) => { setFrom(e.target.value); setPage(1); }} className="w-40" />
          <Input type="date" value={to} onChange={(e) => { setTo(e.target.value); setPage(1); }} className="w-40" />
          <Select value={type} onChange={(e) => { setType(e.target.value); setPage(1); }} className="w-44">
            <option value="">{t('common.all')}</option>
            {EXPENSE_TYPES.map((x) => <option key={x} value={x}>{t(`finance.expenseTypes.${x}`)}</option>)}
          </Select>
        </div>
        {hasPermission('finance.write') && <Button onClick={() => setShowForm(true)}>+ {t('finance.addExpense')}</Button>}
      </div>
      {q.data && <p className="text-sm text-muted-foreground">{t('common.total')}: <b>{formatCurrency(q.data.totalAmount)}</b></p>}
      <DataTable
        loading={q.isLoading}
        rows={q.data?.items ?? []}
        pagination={{ page: q.data?.page ?? 1, pages: q.data?.pages ?? 0, total: q.data?.total ?? 0 }}
        onPage={setPage}
        columns={[
          { key: 'expenseDate', label: t('finance.expenseDate'), render: (r) => formatDate(r.expenseDate) },
          { key: 'description', label: t('finance.description') },
          { key: 'category', label: t('finance.expenseCategory'), render: (r) => r.category?.name ?? '—' },
          { key: 'type', label: t('common.status'), render: (r) => <Badge variant="secondary">{t(`finance.expenseTypes.${r.type}`)}</Badge> },
          { key: 'amount', label: t('common.amount'), render: (r) => formatCurrency(r.amount) },
          { key: 'actions', label: '', render: (r) => hasPermission('finance.write') ? <Button variant="ghost" size="sm" onClick={() => del.mutate(r.id)}>{t('common.delete')}</Button> : null },
        ]}
      />
      {showForm && <ExpenseForm categories={cats.data ?? []} onClose={() => setShowForm(false)} onSaved={() => { setShowForm(false); qc.invalidateQueries({ queryKey: ['expenses'] }); }} />}
    </div>
  );
}

function ExpenseForm({ categories, onClose, onSaved }: any) {
  const { t } = useTranslation();
  const [form, setForm] = useState({ type: 'GENERAL', amount: '', description: '', expenseDate: new Date().toISOString().slice(0, 10), categoryId: '' });
  const save = useMutation({
    mutationFn: () => api.post('/expenses', form),
    onSuccess: () => { toast.success(t('common.success')); onSaved(); },
    onError: (e) => toast.error(apiError(e)),
  });
  return (
    <Dialog open onClose={onClose} title={t('finance.addExpense')} footer={
      <><Button variant="outline" onClick={onClose}>{t('common.cancel')}</Button>
      <Button onClick={() => save.mutate()} disabled={save.isPending || !form.amount || !form.description}>{t('common.save')}</Button></>
    }>
      <div className="grid grid-cols-2 gap-4">
        <div><Label>{t('common.amount')} (UZS) *</Label><Input type="number" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} /></div>
        <div><Label>{t('finance.expenseDate')}</Label><Input type="date" value={form.expenseDate} onChange={(e) => setForm({ ...form, expenseDate: e.target.value })} /></div>
        <div><Label>{t('common.type')}</Label>
          <Select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
            {EXPENSE_TYPES.map((x) => <option key={x} value={x}>{t(`finance.expenseTypes.${x}`)}</option>)}
          </Select>
        </div>
        <div><Label>{t('finance.expenseCategory')}</Label>
          <Select value={form.categoryId} onChange={(e) => setForm({ ...form, categoryId: e.target.value })}>
            <option value="">—</option>
            {categories.map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
        </div>
        <div className="col-span-2"><Label>{t('finance.description')} *</Label><Input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></div>
      </div>
    </Dialog>
  );
}

function Debts() {
  const { t } = useTranslation();
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [payTarget, setPayTarget] = useState<any>(null);
  const q = useQuery({
    queryKey: ['debts', status, page],
    queryFn: () => api.get('/debts', { params: { status, page, limit: 20 } }).then((r) => r.data),
  });
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <Select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className="w-48">
          <option value="">{t('common.status')}: {t('common.all')}</option>
          {['OPEN', 'PARTIALLY_PAID', 'PAID', 'WRITTEN_OFF'].map((s) => <option key={s} value={s}>{s}</option>)}
        </Select>
        {q.data && <Badge variant="warning">{t('finance.outstandingBalance')}: {formatCurrency(q.data.outstanding)}</Badge>}
      </div>
      <DataTable
        loading={q.isLoading}
        rows={q.data?.items ?? []}
        pagination={{ page: q.data?.page ?? 1, pages: q.data?.pages ?? 0, total: q.data?.total ?? 0 }}
        onPage={setPage}
        columns={[
          { key: 'description', label: t('finance.description') },
          { key: 'customer', label: t('pos.customer'), render: (r) => `${r.customer.firstName} ${r.customer.lastName} (${r.customer.phone})` },
          { key: 'ref', label: 'Ref', render: (r) => r.sale?.number ?? r.repairOrder?.number ?? '—' },
          { key: 'amount', label: t('common.amount'), render: (r) => `${formatCurrency(r.paidAmount)} / ${formatCurrency(r.amount)}` },
          { key: 'status', label: t('common.status'), render: (r) => <Badge variant={r.status === 'PAID' ? 'success' : r.status === 'OPEN' ? 'destructive' : 'warning'}>{r.status}</Badge> },
          { key: 'dueDate', label: t('common.date'), render: (r) => formatDate(r.dueDate ?? r.createdAt) },
          { key: 'actions', label: '', render: (r) => Number(r.amount) - Number(r.paidAmount) > 0 && r.status !== 'WRITTEN_OFF' ? (
            <Button size="sm" variant="outline" onClick={() => setPayTarget(r)}>{t('finance.payDebt')}</Button>
          ) : null },
        ]}
      />
      {payTarget && <PayDebtDialog debt={payTarget} onClose={() => setPayTarget(null)} onSaved={() => { setPayTarget(null); q.refetch(); }} />}
    </div>
  );
}

function Salaries() {
  const { t } = useTranslation();
  const { hasPermission } = useAuth();
  const qc = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [year, setYear] = useState(new Date().getFullYear());
  const [month, setMonth] = useState('');

  const q = useQuery({
    queryKey: ['salaries', year, month],
    queryFn: () => api.get('/salaries', { params: { year, month } }).then((r) => r.data),
  });
  const pay = useMutation({
    mutationFn: (id: string) => api.post(`/salaries/${id}/pay`),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['salaries'] }); toast.success(t('common.success')); },
    onError: (e) => toast.error(apiError(e)),
  });

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <Input type="number" value={year} onChange={(e) => setYear(+e.target.value)} className="w-28" />
        <Select value={month} onChange={(e) => setMonth(e.target.value)} className="w-32">
          <option value="">{t('finance.salaryMonth')}: {t('common.all')}</option>
          {Array.from({ length: 12 }, (_, i) => <option key={i + 1} value={i + 1}>{i + 1}</option>)}
        </Select>
        {hasPermission('salaries.write') && <Button onClick={() => setShowForm(true)}>+ {t('common.add')}</Button>}
      </div>
      <DataTable
        loading={q.isLoading}
        rows={q.data ?? []}
        columns={[
          { key: 'employee', label: t('common.name'), render: (r) => `${r.employee.user.firstName} ${r.employee.user.lastName}` },
          { key: 'month', label: t('finance.salaryMonth'), render: (r) => `${r.month}/${r.year}` },
          { key: 'amount', label: t('common.amount'), render: (r) => formatCurrency(r.amount) },
          { key: 'bonus', label: t('finance.bonus'), render: (r) => formatCurrency(r.bonus) },
          { key: 'status', label: t('common.status'), render: (r) => <Badge variant={r.status === 'PAID' ? 'success' : 'warning'}>{r.status}</Badge> },
          { key: 'actions', label: '', render: (r) => hasPermission('salaries.write') && r.status === 'PENDING' ? (
            <Button size="sm" variant="outline" onClick={() => pay.mutate(r.id)}>{t('finance.paySalary')}</Button>
          ) : null },
        ]}
      />
      {showForm && <SalaryForm onClose={() => setShowForm(false)} onSaved={() => { setShowForm(false); qc.invalidateQueries({ queryKey: ['salaries'] }); }} />}
    </div>
  );
}

function SalaryForm({ onClose, onSaved }: any) {
  const { t } = useTranslation();
  const [form, setForm] = useState({ employeeId: '', month: new Date().getMonth() + 1, year: new Date().getFullYear(), amount: '', bonus: '' });
  const employees = useQuery({ queryKey: ['employees-lite'], queryFn: () => api.get('/employees', { params: { limit: 100 } }).then((r) => r.data.items) });
  const save = useMutation({
    mutationFn: () => api.post('/salaries', form),
    onSuccess: () => { toast.success(t('common.success')); onSaved(); },
    onError: (e) => toast.error(apiError(e)),
  });
  return (
    <Dialog open onClose={onClose} title={t('finance.salariesTitle')} footer={
      <><Button variant="outline" onClick={onClose}>{t('common.cancel')}</Button>
      <Button onClick={() => save.mutate()} disabled={save.isPending || !form.employeeId || !form.amount}>{t('common.save')}</Button></>
    }>
      <div className="grid grid-cols-2 gap-4">
        <div className="col-span-2"><Label>{t('employees.title')}</Label>
          <Select value={form.employeeId} onChange={(e) => setForm({ ...form, employeeId: e.target.value })}>
            <option value="">—</option>
            {(employees.data ?? []).map((e: any) => <option key={e.id} value={e.id}>{e.user.firstName} {e.user.lastName} — {e.position}</option>)}
          </Select>
        </div>
        <div><Label>{t('finance.salaryMonth')}</Label><Input type="number" min={1} max={12} value={form.month} onChange={(e) => setForm({ ...form, month: +e.target.value })} /></div>
        <div><Label>{t('common.year')}</Label><Input type="number" value={form.year} onChange={(e) => setForm({ ...form, year: +e.target.value })} /></div>
        <div><Label>{t('common.amount')} (UZS)</Label><Input type="number" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} /></div>
        <div><Label>{t('finance.bonus')}</Label><Input type="number" value={form.bonus} onChange={(e) => setForm({ ...form, bonus: e.target.value })} /></div>
      </div>
    </Dialog>
  );
}
