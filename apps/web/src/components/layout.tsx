import { useEffect, useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  LayoutDashboard, ShoppingCart, Package, Wrench, Users, Wallet,
  UserCog, Settings, Menu, X, Sun, Moon, Bell, LogOut, Boxes, Receipt, FileText,
} from 'lucide-react';
import { useAuth } from '@/store/auth';
import { setLanguage } from '@/i18n';
import api from '@/lib/api';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';

const NAV = [
  { to: '/', icon: LayoutDashboard, key: 'dashboard', perm: 'dashboard.read' },
  { to: '/pos', icon: ShoppingCart, key: 'pos', perm: 'sales.create' },
  { to: '/sales', icon: Receipt, key: 'sales', perm: 'sales.read' },
  { to: '/invoices', icon: FileText, key: 'invoices', perm: 'invoices.read' },
  { to: '/products', icon: Package, key: 'products', perm: 'products.read' },
  { to: '/inventory', icon: Boxes, key: 'inventory', perm: 'inventory.read' },
  { to: '/repairs', icon: Wrench, key: 'repairs', perm: 'repairs.read' },
  { to: '/customers', icon: Users, key: 'customers', perm: 'customers.read' },
  { to: '/finance', icon: Wallet, key: 'finance', perm: 'finance.read' },
  { to: '/employees', icon: UserCog, key: 'employees', perm: 'employees.read' },
  { to: '/settings', icon: Settings, key: 'settings', perm: 'settings.read' },
];

export default function Layout() {
  const { t, i18n } = useTranslation();
  const { user, logout, hasPermission } = useAuth();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'));
  const [unread, setUnread] = useState(0);
  const navigate = useNavigate();

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    localStorage.setItem('theme', dark ? 'dark' : 'light');
  }, [dark]);

  useEffect(() => {
    const load = () => api.get('/notifications?unread=true').then((r) => setUnread(r.data.unreadCount)).catch(() => {});
    load();
    const id = setInterval(load, 60_000);
    return () => clearInterval(id);
  }, []);

  const visibleNav = NAV.filter((n) => hasPermission(n.perm));

  return (
    <div className="flex h-screen overflow-hidden">
      {/* Sidebar */}
      <aside className={cn(
        'fixed inset-y-0 left-0 z-40 w-64 border-r bg-card transition-transform lg:static lg:translate-x-0',
        sidebarOpen ? 'translate-x-0' : '-translate-x-full',
      )}>
        <div className="flex h-16 items-center gap-2 border-b px-6">
          <Wrench className="h-6 w-6 text-primary" />
          <span className="font-bold">AutoService Pro</span>
        </div>
        <nav className="flex-1 space-y-1 overflow-y-auto p-3">
          {visibleNav.map((n) => (
            <NavLink
              key={n.to}
              to={n.to}
              end={n.to === '/'}
              onClick={() => setSidebarOpen(false)}
              className={({ isActive }) => cn(
                'flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors',
                isActive ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground',
              )}
            >
              <n.icon className="h-4 w-4" />
              {t(`nav.${n.key}`)}
            </NavLink>
          ))}
        </nav>
        <div className="border-t p-3">
          <div className="px-3 py-2 text-xs text-muted-foreground">
            {user?.firstName} {user?.lastName}
            <div className="font-medium text-foreground">{t(`roles.${user?.role ?? ''}`)}</div>
          </div>
        </div>
      </aside>
      {sidebarOpen && <div className="fixed inset-0 z-30 bg-black/50 lg:hidden" onClick={() => setSidebarOpen(false)} />}

      {/* Main */}
      <div className="flex flex-1 flex-col overflow-hidden">
        <header className="flex h-16 items-center justify-between border-b bg-card px-4 lg:px-6">
          <div className="flex items-center gap-3">
            <Button variant="ghost" size="icon" className="lg:hidden" onClick={() => setSidebarOpen(true)}>
              <Menu className="h-5 w-5" />
            </Button>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="sm" onClick={() => setLanguage(i18n.language === 'uz' ? 'ru' : 'uz')}>
              {i18n.language === 'uz' ? 'RU' : 'UZ'}
            </Button>
            <Button variant="ghost" size="icon" onClick={() => setDark(!dark)}>
              {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </Button>
            <Button variant="ghost" size="icon" onClick={() => navigate('/notifications')} className="relative">
              <Bell className="h-4 w-4" />
              {unread > 0 && <Badge className="absolute -right-1 -top-1 h-5 w-5 justify-center p-0">{unread}</Badge>}
            </Button>
            <Button variant="ghost" size="sm" onClick={logout}>
              <LogOut className="mr-1 h-4 w-4" /> {t('common.logout')}
            </Button>
          </div>
        </header>
        <main className="flex-1 overflow-y-auto p-4 lg:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
