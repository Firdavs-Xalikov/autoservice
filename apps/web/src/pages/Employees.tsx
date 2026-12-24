import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import api, { apiError } from '@/lib/api';
import { formatCurrency, formatDate } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input, Label, Select } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { DataTable } from '@/components/ui/table';
import { Dialog } from '@/components/ui/dialog';
import { toast } from 'sonner';
import { useAuth } from '@/store/auth';

const ROLES = ['SUPER_ADMIN', 'OWNER', 'MANAGER', 'ACCOUNTANT', 'CASHIER', 'MECHANIC', 'WAREHOUSE_MANAGER'];

export default function Employees() {
  const { t } = useTranslation();
  const { hasPermission } = useAuth();
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [showUserForm, setShowUserForm] = useState(false);
  const [showEmpForm, setShowEmpForm] = useState(false);
  const [statsTarget, setStatsTarget] = useState<any>(null);

  const q = useQuery({
    queryKey: ['employees', search, page],
    queryFn: () => api.get('/employees', { params: { search, page, limit: 20 } }).then((r) => r.data),
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">{t('employees.title')}</h1>
        <div className="flex gap-2">
          {hasPermission('users.write') && <Button variant="outline" onClick={() => setShowUserForm(true)}>+ {t('employees.addUser')}</Button>}
          {hasPermission('employees.write') && <Button onClick={() => setShowEmpForm(true)}>+ {t('common.add')}</Button>}
        </div>
      </div>
      <Input placeholder={t('common.search')} value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} className="max-w-xs" />
      <DataTable
        loading={q.isLoading}
        rows={q.data?.items ?? []}
        empty={t('common.noData')}
        pagination={{ page: q.data?.page ?? 1, pages: q.data?.pages ?? 0, total: q.data?.total ?? 0 }}
        onPage={setPage}
        columns={[
          { key: 'name', label: t('common.name'), render: (r) => `${r.user.firstName} ${r.user.lastName}` },
          { key: 'email', label: t('common.email'), render: (r) => r.user.email },
          { key: 'phone', label: t('common.phone'), render: (r) => r.user.phone ?? '—' },
          { key: 'role', label: t('employees.role'), render: (r) => <Badge variant="secondary">{String(t(`roles.${r.user.role?.name ?? ''}`))}</Badge> },
          { key: 'position', label: t('employees.position'), render: (r) => r.position ?? '—' },
          { key: 'salary', label: t('employees.salary'), render: (r) => r.salary ? formatCurrency(r.salary) : '—' },
          { key: 'status', label: t('common.status'), render: (r) => <Badge variant={r.status === 'ACTIVE' ? 'success' : 'warning'}>{r.status}</Badge> },
          { key: 'actions', label: '', render: (r) => <Button variant="ghost" size="sm" onClick={() => setStatsTarget(r)}>{t('employees.performance')}</Button> },
        ]}
      />
      {showUserForm && <UserForm onClose={() => setShowUserForm(false)} onSaved={() => { setShowUserForm(false); qc.invalidateQueries({ queryKey: ['employees'] }); qc.invalidateQueries({ queryKey: ['users-noexist'] }); }} />}
      {showEmpForm && <EmployeeForm onClose={() => setShowEmpForm(false)} onSaved={() => { setShowEmpForm(false); qc.invalidateQueries({ queryKey: ['employees'] }); }} />}
      {statsTarget && <EmployeeStats employee={statsTarget} onClose={() => setStatsTarget(null)} />}
    </div>
  );
}

function UserForm({ onClose, onSaved }: any) {
  const { t } = useTranslation();
  const [form, setForm] = useState({ email: '', password: '', firstName: '', lastName: '', phone: '', role: 'CASHIER' });
  const set = (k: string, v: string) => setForm((f) => ({ ...f, [k]: v }));
  const save = useMutation({
    mutationFn: () => api.post('/users', form),
    onSuccess: () => { toast.success(t('common.success')); onSaved(); },
    onError: (e) => toast.error(apiError(e)),
  });
  return (
    <Dialog open onClose={onClose} title={t('employees.addUser')} wide footer={
      <><Button variant="outline" onClick={onClose}>{t('common.cancel')}</Button>
      <Button onClick={() => save.mutate()} disabled={save.isPending}>{t('common.save')}</Button></>
    }>
      <div className="grid grid-cols-2 gap-4">
        <div className="col-span-2"><Label>{t('common.email')} *</Label><Input type="email" value={form.email} onChange={(e) => set('email', e.target.value)} /></div>
        <div><Label>{t('auth.password')} *</Label><Input type="password" value={form.password} onChange={(e) => set('password', e.target.value)} /></div>
        <div><Label>{t('employees.role')}</Label>
          <Select value={form.role} onChange={(e) => set('role', e.target.value)}>
            {ROLES.map((r) => <option key={r} value={r}>{t(`roles.${r}`)}</option>)}
          </Select>
        </div>
        <div><Label>First name *</Label><Input value={form.firstName} onChange={(e) => set('firstName', e.target.value)} /></div>
        <div><Label>Last name *</Label><Input value={form.lastName} onChange={(e) => set('lastName', e.target.value)} /></div>
        <div className="col-span-2"><Label>{t('common.phone')}</Label><Input value={form.phone} onChange={(e) => set('phone', e.target.value)} /></div>
      </div>
    </Dialog>
  );
}

function EmployeeForm({ onClose, onSaved }: any) {
  const { t } = useTranslation();
  const [form, setForm] = useState({ userId: '', position: '', hireDate: '', salary: '' });
  const users = useQuery({ queryKey: ['users-noemp'], queryFn: () => api.get('/users', { params: { limit: 100 } }).then((r) => r.data.items) });
  const save = useMutation({
    mutationFn: () => api.post('/employees', { ...form, hireDate: form.hireDate || undefined }),
    onSuccess: () => { toast.success(t('common.success')); onSaved(); },
    onError: (e) => toast.error(apiError(e)),
  });
  return (
    <Dialog open onClose={onClose} title={t('common.add')} footer={
      <><Button variant="outline" onClick={onClose}>{t('common.cancel')}</Button>
      <Button onClick={() => save.mutate()} disabled={save.isPending || !form.userId}>{t('common.save')}</Button></>
    }>
      <div className="grid grid-cols-2 gap-4">
        <div className="col-span-2"><Label>User *</Label>
          <Select value={form.userId} onChange={(e) => setForm({ ...form, userId: e.target.value })}>
            <option value="">—</option>
            {(users.data ?? []).map((u: any) => <option key={u.id} value={u.id}>{u.firstName} {u.lastName} ({u.email})</option>)}
          </Select>
        </div>
        <div><Label>{t('employees.position')}</Label><Input value={form.position} onChange={(e) => setForm({ ...form, position: e.target.value })} /></div>
        <div><Label>{t('employees.hireDate')}</Label><Input type="date" value={form.hireDate} onChange={(e) => setForm({ ...form, hireDate: e.target.value })} /></div>
        <div className="col-span-2"><Label>{t('employees.salary')} (UZS)</Label><Input type="number" value={form.salary} onChange={(e) => setForm({ ...form, salary: e.target.value })} /></div>
      </div>
    </Dialog>
  );
}

function EmployeeStats({ employee, onClose }: any) {
  const { t } = useTranslation();
  const q = useQuery({ queryKey: ['emp-stats', employee.id], queryFn: () => api.get(`/employees/${employee.id}/stats`).then((r) => r.data) });
  const s = q.data?.stats;
  return (
    <Dialog open onClose={onClose} title={`${employee.user.firstName} ${employee.user.lastName}`}>
      {q.isLoading ? <p>{t('common.loading')}</p> : s && (
        <div className="grid grid-cols-2 gap-4 text-sm">
          <div><span className="text-muted-foreground">{t('employees.salesCount')}:</span> {s.salesCount}</div>
          <div><span className="text-muted-foreground">{t('employees.salesTotal')}:</span> {formatCurrency(s.salesTotal)}</div>
          <div><span className="text-muted-foreground">{t('employees.repairsCount')}:</span> {s.repairsAssigned} ({s.repairsCompleted} done)</div>
          <div><span className="text-muted-foreground">{t('employees.paymentsTotal')}:</span> {s.paymentsCount}</div>
        </div>
      )}
    </Dialog>
  );
}
