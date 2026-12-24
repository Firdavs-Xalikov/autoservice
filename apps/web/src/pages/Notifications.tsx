import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import api from '@/lib/api';
import { formatDateTime } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { toast } from 'sonner';

export default function Notifications() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ['notifications'],
    queryFn: () => api.get('/notifications').then((r) => r.data),
    refetchInterval: 30_000,
  });
  const markAll = useMutation({
    mutationFn: () => api.patch('/notifications/read-all'),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['notifications'] }); toast.success(t('common.success')); },
  });

  return (
    <div className="max-w-2xl space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">{t('nav.settings') /* notifications */} Notifications</h1>
        <Button variant="outline" size="sm" onClick={() => markAll.mutate()}>{t('common.all')} ✓</Button>
      </div>
      <div className="space-y-2">
        {(q.data?.items ?? []).map((n: any) => (
          <Card key={n.id} className={n.isRead ? 'opacity-60' : ''}>
            <CardContent className="flex items-center justify-between p-4">
              <div className="flex items-center gap-3">
                <Badge variant={n.type === 'LOW_STOCK' ? 'warning' : n.type === 'NEW_ORDER' ? 'default' : 'secondary'}>{n.type}</Badge>
                <div>
                  <div className="text-sm font-medium">{n.title}</div>
                  <div className="text-xs text-muted-foreground">{n.message}</div>
                </div>
              </div>
              <div className="text-xs text-muted-foreground">{formatDateTime(n.createdAt)}</div>
            </CardContent>
          </Card>
        ))}
        {!(q.data?.items ?? []).length && <p className="text-sm text-muted-foreground">{t('common.noData')}</p>}
      </div>
    </div>
  );
}
