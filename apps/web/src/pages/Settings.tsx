import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import api, { apiError } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Input, Label } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { toast } from 'sonner';
import { Send } from 'lucide-react';
import { useAuth } from '@/store/auth';

export default function Settings() {
  const { t } = useTranslation();
  const { hasPermission, user } = useAuth();
  const qc = useQueryClient();

  const settings = useQuery({ queryKey: ['settings'], queryFn: () => api.get('/settings').then((r) => r.data) });
  const telegram = useQuery({ queryKey: ['telegram-status'], queryFn: () => api.get('/telegram/status').then((r) => r.data) });

  const [companyName, setCompanyName] = useState('');
  const [chatIds, setChatIds] = useState('');
  const [initialized, setInitialized] = useState(false);

  // init once settings load
  if (settings.data && !initialized) {
    const map = Object.fromEntries(settings.data.map((s: any) => [s.key, s.value]));
    setCompanyName(map.company_name ?? '');
    setChatIds((telegram.data?.allowedChatIds ?? []).join(', '));
    setInitialized(true);
  }

  const saveSetting = useMutation({
    mutationFn: (kv: { key: string; value: string }) => api.put('/settings', kv),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['settings'] }); toast.success(t('common.success')); },
    onError: (e) => toast.error(apiError(e)),
  });

  const saveChats = useMutation({
    mutationFn: () => api.put('/telegram/allowed-chats', { chatIds: chatIds.split(',').map((s) => s.trim()).filter(Boolean) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['telegram-status'] }); toast.success(t('common.success')); },
    onError: (e) => toast.error(apiError(e)),
  });

  const testMsg = useMutation({
    mutationFn: () => api.post('/telegram/test', {}),
    onSuccess: () => toast.success(t('common.success')),
    onError: (e) => toast.error(apiError(e)),
  });

  const changePassword = useMutation({
    mutationFn: (d: { currentPassword: string; newPassword: string }) => api.post('/auth/change-password', d),
    onSuccess: () => toast.success(t('common.success')),
    onError: (e) => toast.error(apiError(e)),
  });
  const [pw, setPw] = useState({ currentPassword: '', newPassword: '' });

  return (
    <div className="max-w-2xl space-y-6">
      <h1 className="text-2xl font-bold">{t('settings.title')}</h1>

      <Card>
        <CardHeader><CardTitle>{t('common.profile')}</CardTitle></CardHeader>
        <CardContent className="space-y-2 text-sm">
          <div>{user?.firstName} {user?.lastName} — {user?.email}</div>
          <div className="text-muted-foreground">{t(`roles.${user?.role}`)}</div>
        </CardContent>
      </Card>

      {hasPermission('settings.write') && (
        <Card>
          <CardHeader><CardTitle>{t('settings.companyName')}</CardTitle></CardHeader>
          <CardContent className="flex gap-2">
            <Input value={companyName} onChange={(e) => setCompanyName(e.target.value)} />
            <Button onClick={() => saveSetting.mutate({ key: 'company_name', value: companyName })}>{t('common.save')}</Button>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader><CardTitle>{t('auth.password')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          <div><Label>{t('auth.password')} (current)</Label><Input type="password" value={pw.currentPassword} onChange={(e) => setPw({ ...pw, currentPassword: e.target.value })} /></div>
          <div><Label>{t('auth.password')} (new)</Label><Input type="password" value={pw.newPassword} onChange={(e) => setPw({ ...pw, newPassword: e.target.value })} /></div>
          <Button onClick={() => changePassword.mutate(pw)} disabled={!pw.currentPassword || pw.newPassword.length < 8}>{t('common.save')}</Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>{t('settings.telegram')}</CardTitle></CardHeader>
        <CardContent className="space-y-3 text-sm">
          <div className="flex items-center gap-2">
            <span className={`h-2 w-2 rounded-full ${telegram.data?.enabled ? 'bg-emerald-500' : 'bg-gray-400'}`} />
            {telegram.data?.enabled ? 'Enabled' : 'Disabled'}
          </div>
          <p className="text-muted-foreground">{t('settings.telegramCommands')}</p>
          {hasPermission('settings.write') && (
            <>
              <div><Label>{t('settings.allowedChats')}</Label>
                <Input value={chatIds} onChange={(e) => setChatIds(e.target.value)} placeholder="123456789, 987654321" />
              </div>
              <div className="flex gap-2">
                <Button variant="outline" onClick={() => saveChats.mutate()}>{t('common.save')}</Button>
                <Button variant="secondary" onClick={() => testMsg.mutate()} disabled={testMsg.isPending}><Send className="h-4 w-4" /> {t('settings.testMessage')}</Button>
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
