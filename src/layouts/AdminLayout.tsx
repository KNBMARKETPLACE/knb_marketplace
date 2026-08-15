/**
 * KNB Marketplace — Admin Layout
 *
 * Wraps all /admin/* pages.
 * - Guards: redirects to /login if unauthenticated or CUSTOMER role.
 * - Shows MFA setup reminder banner for OWNER without MFA.
 * - Responsive sidebar: collapsible on mobile.
 */

import { useState, useEffect, createContext, useContext } from 'react';
import { Link, useLocation, useNavigate, Outlet } from 'react-router-dom';
import {
  LayoutDashboard,
  ShoppingBag,
  Package,
  Tag,
  Users,
  Shield,
  Menu,
  X,
  LogOut,
  ChevronRight,
  AlertTriangle,
  Store,
} from 'lucide-react';
import { fetchMe, type AdminUser } from '@/lib/admin-api';

// ── Context ───────────────────────────────────────────────────────────────────

interface AdminContextValue {
  user: AdminUser;
}

const AdminContext = createContext<AdminContextValue | null>(null);

export function useAdminUser(): AdminUser {
  const ctx = useContext(AdminContext);
  if (!ctx) throw new Error('useAdminUser must be used within AdminLayout');
  return ctx.user;
}

// ── Nav items ─────────────────────────────────────────────────────────────────

const NAV_ITEMS = [
  { to: '/admin',            label: 'Overview',            icon: LayoutDashboard, exact: true },
  { to: '/admin/orders',     label: 'Orders & Fulfillment', icon: ShoppingBag },
  { to: '/admin/inventory',  label: 'Inventory & Sync',    icon: Package },
  { to: '/admin/coupons',    label: 'Promotions & Coupons', icon: Tag },
  { to: '/admin/users',      label: 'Staff & Roles',       icon: Users,  ownerOnly: true },
  { to: '/admin/security',   label: 'Security Audit',      icon: Shield, ownerOnly: true },
];

const PRIVILEGED_ROLES = ['OWNER', 'ORDER_MANAGER', 'MARKETING_MANAGER', 'INVENTORY_VIEWER', 'CUSTOMER_SUPPORT'];

// ── Sidebar ───────────────────────────────────────────────────────────────────

function Sidebar({
  user,
  open,
  onClose,
}: {
  user: AdminUser;
  open: boolean;
  onClose: () => void;
}) {
  const location = useLocation();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' });
    navigate('/login');
  };

  const isActive = (to: string, exact?: boolean) =>
    exact ? location.pathname === to : location.pathname.startsWith(to);

  return (
    <>
      {/* Mobile overlay */}
      {open && (
        <div
          className="fixed inset-0 z-30 bg-black/50 md:hidden"
          onClick={onClose}
          aria-hidden="true"
        />
      )}

      <aside
        className={`fixed top-0 left-0 z-40 h-full w-64 bg-secondary text-white flex flex-col transition-transform duration-250
          ${open ? 'translate-x-0' : '-translate-x-full'} md:translate-x-0 md:static md:z-auto`}
        aria-label="Admin navigation"
      >
        {/* Logo / brand */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/10">
          <Link to="/admin" className="flex items-center gap-2.5" onClick={onClose}>
            <div className="h-8 w-8 rounded-lg bg-primary flex items-center justify-center flex-shrink-0">
              <Store className="h-4 w-4 text-white" />
            </div>
            <div>
              <p className="text-sm font-bold leading-tight">KNB Admin</p>
              <p className="text-[10px] text-white/50 leading-tight">Store Manager</p>
            </div>
          </Link>
          <button
            onClick={onClose}
            className="md:hidden flex items-center justify-center h-7 w-7 rounded-lg hover:bg-white/10 transition"
            aria-label="Close menu"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Nav */}
        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-0.5">
          {NAV_ITEMS.map((item) => {
            if (item.ownerOnly && user.role !== 'OWNER') return null;
            const active = isActive(item.to, item.exact);
            const Icon = item.icon;
            return (
              <Link
                key={item.to}
                to={item.to}
                onClick={onClose}
                className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition group ${
                  active
                    ? 'bg-primary text-white'
                    : 'text-white/70 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4 flex-shrink-0" />
                {item.label}
                {active && <ChevronRight className="h-3.5 w-3.5 ml-auto opacity-60" />}
              </Link>
            );
          })}
        </nav>

        {/* User + logout */}
        <div className="px-3 py-4 border-t border-white/10 space-y-2">
          <div className="px-3 py-2 rounded-xl bg-white/5">
            <p className="text-xs font-semibold text-white truncate">
              {user.firstName ?? user.email}
            </p>
            <p className="text-[10px] text-white/50 truncate">{user.role}</p>
          </div>
          <button
            onClick={handleLogout}
            className="flex items-center gap-2 w-full px-3 py-2 rounded-xl text-sm text-white/70 hover:bg-white/10 hover:text-white transition"
          >
            <LogOut className="h-4 w-4" />
            Sign out
          </button>
        </div>
      </aside>
    </>
  );
}

// ── Main layout ───────────────────────────────────────────────────────────────

export default function AdminLayout() {
  const navigate = useNavigate();
  const [user, setUser]         = useState<AdminUser | null>(null);
  const [loading, setLoading]   = useState(true);
  const [sidebarOpen, setSidebarOpen] = useState(false);

  useEffect(() => {
    fetchMe()
      .then((me) => {
        if (me.role === 'CUSTOMER' || !PRIVILEGED_ROLES.includes(me.role)) {
          navigate('/login', { replace: true });
          return;
        }
        setUser(me);
      })
      .catch(() => navigate('/login', { replace: true }))
      .finally(() => setLoading(false));
  }, [navigate]);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-screen bg-background">
        <div className="flex flex-col items-center gap-3">
          <div className="h-8 w-8 rounded-full border-2 border-primary border-t-transparent animate-spin" />
          <p className="text-sm text-muted-foreground">Loading admin panel…</p>
        </div>
      </div>
    );
  }

  if (!user) return null;

  return (
    <AdminContext.Provider value={{ user }}>
      <div className="flex h-screen overflow-hidden bg-background">
        <Sidebar user={user} open={sidebarOpen} onClose={() => setSidebarOpen(false)} />

        {/* Main content area */}
        <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
          {/* Top bar (mobile) */}
          <header className="flex items-center gap-3 px-4 py-3 border-b border-border bg-background md:hidden">
            <button
              onClick={() => setSidebarOpen(true)}
              className="flex items-center justify-center h-9 w-9 rounded-lg border border-border hover:bg-muted transition"
              aria-label="Open menu"
            >
              <Menu className="h-4 w-4" />
            </button>
            <span className="text-sm font-semibold text-foreground">KNB Admin</span>
          </header>

          {/* MFA reminder banner */}
          {user.role === 'OWNER' && !user.mfaEnabled && (
            <div className="flex items-center gap-3 px-5 py-3 bg-amber-50 border-b border-amber-200 text-amber-800 text-sm">
              <AlertTriangle className="h-4 w-4 flex-shrink-0" />
              <span>
                <strong>Security reminder:</strong> Two-factor authentication (MFA) is not enabled on your owner account.{' '}
                <Link to="/account/security" className="font-semibold underline hover:no-underline">
                  Enable MFA now
                </Link>
              </span>
            </div>
          )}

          {/* Page content */}
          <main className="flex-1 overflow-y-auto">
            <Outlet />
          </main>
        </div>
      </div>
    </AdminContext.Provider>
  );
}
