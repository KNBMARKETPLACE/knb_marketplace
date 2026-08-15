/**
 * KNB Admin — Staff & Roles (OWNER only)
 */

import { useState, useEffect } from 'react';
import { Helmet } from '@dr.pogodin/react-helmet';
import { Shield, Loader2, CheckCircle, AlertCircle } from 'lucide-react';
import {
  fetchAdminUsers,
  updateUserRole,
  formatDate,
  type AdminUser,
} from '@/lib/admin-api';
import { useAdminUser } from '@/layouts/AdminLayout';

const ROLES = [
  { value: 'OWNER',              label: 'Owner',              desc: 'Full access, refunds, role management' },
  { value: 'ORDER_MANAGER',      label: 'Order Manager',      desc: 'View & update orders, reports' },
  { value: 'MARKETING_MANAGER',  label: 'Marketing Manager',  desc: 'Manage coupons & promotions' },
  { value: 'INVENTORY_VIEWER',   label: 'Inventory Viewer',   desc: 'View inventory & reports' },
  { value: 'CUSTOMER_SUPPORT',   label: 'Customer Support',   desc: 'View orders & customers' },
  { value: 'CUSTOMER',           label: 'Customer',           desc: 'Standard customer account' },
];

const ROLE_COLORS: Record<string, string> = {
  OWNER:             'bg-red-100 text-red-700',
  ORDER_MANAGER:     'bg-blue-100 text-blue-700',
  MARKETING_MANAGER: 'bg-purple-100 text-purple-700',
  INVENTORY_VIEWER:  'bg-teal-100 text-teal-700',
  CUSTOMER_SUPPORT:  'bg-indigo-100 text-indigo-700',
  CUSTOMER:          'bg-gray-100 text-gray-600',
};

export default function AdminUsersPage() {
  const currentUser = useAdminUser();
  const [users, setUsers]         = useState<AdminUser[]>([]);
  const [loading, setLoading]     = useState(true);
  const [updating, setUpdating]   = useState<string | null>(null);
  const [messages, setMessages]   = useState<Record<string, string>>({});

  const load = async () => {
    setLoading(true);
    try {
      const res = await fetchAdminUsers({ limit: 100 });
      setUsers(res.data);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const handleRoleChange = async (userId: string, newRole: string) => {
    if (userId === currentUser.id && newRole !== 'OWNER') {
      setMessages((m) => ({ ...m, [userId]: 'Cannot demote yourself from OWNER.' }));
      return;
    }
    setUpdating(userId);
    setMessages((m) => ({ ...m, [userId]: '' }));
    try {
      await updateUserRole(userId, newRole);
      setMessages((m) => ({ ...m, [userId]: `Role updated to ${newRole}` }));
      await load();
    } catch (err) {
      setMessages((m) => ({ ...m, [userId]: err instanceof Error ? err.message : 'Update failed' }));
    } finally {
      setUpdating(null);
    }
  };

  return (
    <>
      <Helmet>
        <title>Staff & Roles — KNB Admin</title>
        <meta name="description" content="KNB Marketplace admin — manage staff accounts and access roles." />
        <link rel="canonical" href="https://knbqt.com/admin/users" />
        <meta name="robots" content="noindex, nofollow" />
      </Helmet>

      <div className="px-5 py-6 max-w-5xl mx-auto space-y-5">
        <div>
          <h1 className="text-xl font-bold text-foreground">Staff & Roles</h1>
          <p className="text-sm text-muted-foreground">{users.length} accounts — manage access levels</p>
        </div>

        {/* Role reference */}
        <div className="bg-card border border-border rounded-2xl p-4">
          <div className="flex items-center gap-2 mb-3">
            <Shield className="h-4 w-4 text-primary" />
            <h2 className="text-sm font-semibold">Role Reference</h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {ROLES.map((r) => (
              <div key={r.value} className="flex items-start gap-2">
                <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full flex-shrink-0 mt-0.5 ${ROLE_COLORS[r.value] ?? ''}`}>
                  {r.label}
                </span>
                <span className="text-xs text-muted-foreground">{r.desc}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Users table */}
        <div className="bg-card border border-border rounded-2xl overflow-hidden">
          {loading ? (
            <div className="p-6 space-y-3">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="h-12 bg-muted rounded-xl animate-pulse" />
              ))}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border bg-muted/30">
                    <th className="text-left px-5 py-3 text-xs font-semibold text-muted-foreground">User</th>
                    <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground">Current Role</th>
                    <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground">MFA</th>
                    <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground">Joined</th>
                    <th className="text-left px-5 py-3 text-xs font-semibold text-muted-foreground">Change Role</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {users.map((u) => (
                    <tr key={u.id} className="hover:bg-muted/20 transition">
                      <td className="px-5 py-3">
                        <p className="font-medium text-sm">{u.firstName ?? ''} {u.lastName ?? ''}</p>
                        <p className="text-xs text-muted-foreground">{u.email}</p>
                      </td>
                      <td className="px-4 py-3">
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${ROLE_COLORS[u.role] ?? 'bg-muted text-muted-foreground'}`}>
                          {u.role}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        {u.mfaEnabled ? (
                          <span className="flex items-center gap-1 text-xs text-green-700">
                            <CheckCircle className="h-3.5 w-3.5" />Enabled
                          </span>
                        ) : (
                          <span className="text-xs text-muted-foreground">Disabled</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs text-muted-foreground whitespace-nowrap">
                        {formatDate(u.createdAt)}
                      </td>
                      <td className="px-5 py-3">
                        <div className="flex items-center gap-2">
                          <select
                            defaultValue={u.role}
                            onChange={(e) => handleRoleChange(u.id, e.target.value)}
                            disabled={updating === u.id}
                            className="h-8 px-2 rounded-lg border border-border bg-background text-xs focus:outline-none focus:ring-2 focus:ring-primary/30 disabled:opacity-50"
                          >
                            {ROLES.map((r) => (
                              <option key={r.value} value={r.value}>{r.label}</option>
                            ))}
                          </select>
                          {updating === u.id && <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" />}
                          {messages[u.id] && (
                            <span className={`text-[10px] ${messages[u.id].includes('failed') || messages[u.id].includes('Cannot') ? 'text-destructive' : 'text-green-700'}`}>
                              {messages[u.id].includes('failed') || messages[u.id].includes('Cannot')
                                ? <AlertCircle className="h-3 w-3 inline mr-0.5" />
                                : <CheckCircle className="h-3 w-3 inline mr-0.5" />}
                              {messages[u.id]}
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
