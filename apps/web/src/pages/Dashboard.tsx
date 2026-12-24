import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import {
  AreaChart, Area, BarChart, Bar, XAxis, YAxis, CartesianGrid,
  Tooltip, ResponsiveContainer, Legend,
} from 'recharts';
import api from '@/lib/api';
import { formatCurrency, formatDate } from '@/lib/utils';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Label, Select } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { TrendingUp, Wallet, Package, Wrench, AlertTriangle, Users } from 'lucide-react';

export default function Dashboard() {
  const { t } = useTranslation();
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [period, setPeriod] = useState<'today' | 'week' | 'month' | 'year' | 'custom'>('month');
  const [applied, setApplied] = useState({ from: '', to: '' });

  const statsQuery = useQuery({
    queryKey: ['dashboard-stats', applied],
    queryFn: () => api.get('/dashboard/stats', { params: applied }).then((r) => r.data),
  });
  const seriesQuery = useQuery({
    queryKey: ['dashboard-series', applied],
    queryFn: () => api.get('/reports/timeseries', { params: { ...applied, groupBy: 'day' } }).then((r) => r.data),
  });
  const sellersQuery = useQuery({
    queryKey: ['best-sellers'],
    queryFn: () => api.get('/dashboard/best-sellers', { params: { limit: 8 } }).then((r) => r.data),
  });
  const lowStockQuery = useQuery({
    queryKey: ['low-stock'],
    queryFn: () => api.get('/dashboard/low-stock').then((r) => r.data),
  });

  const stats = statsQuery.data;
  const p = stats?.periods?.[period] ?? stats?.periods?.month;

  const statCards = [
    { label: t('dashboard.revenue'), value: p?.revenue, icon: TrendingUp, color: 'text-emerald-500' },
    { label: t('dashboard.expenses'), value: p?.expenses, icon: Wallet, color: 'text-red-500' },
    { label: t('dashboard.profit'), value: p?.profit, icon: Wallet, color: 'text-blue-500' },
    { label: t('dashboard.sales'), value: p?.count, icon: TrendingUp, color: 'text-primary', suffix: ` (${formatCurrency(p?.paid ?? 0)})` },
    { label: t('dashboard.activeOrders'), value: stats?.activeRepairOrders, icon: Wrench },
    { label: t('dashboard.outstandingDebt'), value: stats?.outstandingDebt, icon: Users, color: 'text-amber-500' },
    { label: t('dashboard.inventoryValue'), value: stats?.inventoryValue, icon: Package },
    { label: t('dashboard.lowStock'), value: stats?.lowStockCount, icon: AlertTriangle, color: 'text-red-500' },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">{t('dashboard.title')}</h1>
        <div className="flex flex-wrap items-end gap-2">
          <div>
            <Label className="text-xs">{t('common.period')}</Label>
            <Select value={period} onChange={(e) => {
              const v = e.target.value as any;
              setPeriod(v);
              if (v !== 'custom') setApplied({ from: '', to: '' });
            }} className="w-32">
              <option value="today">{t('common.today')}</option>
              <option value="week">{t('common.week')}</option>
              <option value="month">{t('common.month')}</option>
              <option value="year">{t('common.year')}</option>
              <option value="custom">{t('common.custom')}</option>
            </Select>
          </div>
          {period === 'custom' && (
            <>
              <div><Label className="text-xs">{t('common.from')}</Label><Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="w-36" /></div>
              <div><Label className="text-xs">{t('common.to')}</Label><Input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="w-36" /></div>
            </>
          )}
          <Button onClick={() => setApplied({ from: period === 'custom' ? from : '', to: period === 'custom' ? to : '' })}>{t('common.apply')}</Button>
        </div>
      </div>

      {/* Stat cards */}
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        {statCards.map((c) => (
          <Card key={c.label}>
            <CardContent className="flex items-center gap-3 p-4">
              <c.icon className={`h-8 w-8 ${c.color ?? 'text-primary'}`} />
              <div className="min-w-0">
                <div className="text-xs text-muted-foreground">{c.label}</div>
                {statsQuery.isLoading ? <Skeleton className="mt-1 h-6 w-20" /> : (
                  <div className="truncate text-lg font-bold">
                    {c.suffix ? c.value : typeof c.value === 'object' || c.value == null ? formatCurrency(c.value ?? 0) : c.value}
                    {c.suffix ?? ''}
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Charts */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>{t('dashboard.financialChart')}</CardTitle></CardHeader>
          <CardContent className="h-72">
            {seriesQuery.isLoading ? <Skeleton className="h-full" /> : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={seriesQuery.data ?? []}>
                  <defs>
                    <linearGradient id="g1" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.3} />
                      <stop offset="95%" stopColor="#3b82f6" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                  <XAxis dataKey="period" tickFormatter={(v) => formatDate(v)} fontSize={11} />
                  <YAxis fontSize={11} tickFormatter={(v) => `${(v / 1000).toFixed(0)}k`} />
                  <Tooltip formatter={(v: any) => formatCurrency(v)} labelFormatter={(v) => formatDate(v)} />
                  <Legend />
                  <Area type="monotone" dataKey="sales" name={t('dashboard.revenue')} stroke="#3b82f6" fill="url(#g1)" />
                  <Area type="monotone" dataKey="repairs" name={t('dashboard.repairRevenue')} stroke="#8b5cf6" fill="none" />
                  <Area type="monotone" dataKey="expenses" name={t('dashboard.expenses')} stroke="#ef4444" fill="none" />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>{t('dashboard.bestSellers')}</CardTitle></CardHeader>
          <CardContent className="h-72">
            {sellersQuery.isLoading ? <Skeleton className="h-full" /> : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={sellersQuery.data ?? []} layout="vertical" margin={{ left: 10 }}>
                  <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                  <XAxis type="number" fontSize={11} />
                  <YAxis type="category" dataKey="name" width={140} fontSize={10} />
                  <Tooltip formatter={(v: any) => `${v} pcs`} />
                  <Bar dataKey="qty" fill="#3b82f6" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Low stock + employee performance */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2"><AlertTriangle className="h-4 w-4 text-amber-500" />{t('dashboard.lowStock')}</CardTitle></CardHeader>
          <CardContent>
            {(lowStockQuery.data ?? []).length === 0 ? (
              <p className="text-sm text-muted-foreground">{t('common.noData')}</p>
            ) : (
              <div className="space-y-2">
                {lowStockQuery.data.slice(0, 8).map((p: any) => (
                  <div key={p.id} className="flex items-center justify-between text-sm">
                    <span className="truncate">{p.name} <span className="text-muted-foreground">({p.sku})</span></span>
                    <Badge variant={p.stockQty === 0 ? 'destructive' : 'warning'}>{p.stockQty} / {p.minStockQty}</Badge>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>{t('dashboard.employeePerformance')}</CardTitle></CardHeader>
          <CardContent>
            <EmployeePerformance />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function EmployeePerformance() {
  const { t } = useTranslation();
  const q = useQuery({
    queryKey: ['emp-perf'],
    queryFn: () => api.get('/dashboard/employee-performance').then((r) => r.data),
  });
  if (q.isLoading) return <Skeleton className="h-40" />;
  const rows = q.data ?? [];
  if (!rows.length) return <p className="text-sm text-muted-foreground">{t('common.noData')}</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b text-left text-muted-foreground">
            <th className="py-2">{t('common.name')}</th>
            <th>{t('employees.role')}</th>
            <th>{t('dashboard.sales')}</th>
            <th>{t('dashboard.repairRevenue')}</th>
          </tr>
        </thead>
        <tbody>
          {rows.slice(0, 8).map((r: any) => (
            <tr key={r.userId} className="border-b last:border-0">
              <td className="py-2">{r.name}</td>
              <td>{r.role}</td>
              <td>{formatCurrency(r.salesTotal)}</td>
              <td>{formatCurrency(r.repairsTotal)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
