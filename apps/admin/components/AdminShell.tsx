'use client';

import {
  BarChart3,
  BookOpen,
  ExternalLink,
  Gift,
  LogOut,
  Menu,
  SlidersHorizontal,
  Users,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useState } from 'react';
import {
  ADMIN_ROLE_DEFINITIONS,
  canAccessRoute,
  type AdminRole,
  type AdminRouteKey,
  type AdminUser,
} from '../lib/roles';

interface NavItem {
  key: AdminRouteKey;
  href: string;
  label: string;
  icon: typeof BarChart3;
}

const NAV_ITEMS: NavItem[] = [
  { key: 'dashboard', href: '/', label: 'Dashboard KPI & Phễu', icon: BarChart3 },
  { key: 'leads', href: '/leads', label: 'Khách hàng & CRM', icon: Users },
  { key: 'exams', href: '/exams', label: 'Ngân hàng Đề', icon: BookOpen },
  { key: 'gift-codes', href: '/gift-codes', label: 'Mã quà tặng (Gift Codes)', icon: Gift },
  { key: 'settings', href: '/settings', label: 'Cấu hình Banner', icon: SlidersHorizontal },
];

export function AdminShell({
  user,
  allowDemoLogin,
  studentWebUrl,
  children,
}: {
  user: AdminUser;
  allowDemoLogin: boolean;
  studentWebUrl: string;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [switchingRole, setSwitchingRole] = useState<AdminRole | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);

  const roleDef = ADMIN_ROLE_DEFINITIONS[user.role];

  async function handleRoleSwitch(nextRole: AdminRole) {
    if (nextRole === user.role || switchingRole) return;
    setSwitchingRole(nextRole);
    try {
      const res = await fetch('/api/auth/demo-login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ role: nextRole }),
      });
      if (res.ok) {
        router.refresh();
        window.location.href = '/';
      }
    } finally {
      setSwitchingRole(null);
    }
  }

  async function handleLogout() {
    setLoggingOut(true);
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
      window.location.href = '/login';
    } finally {
      setLoggingOut(false);
    }
  }

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between bg-white px-4 py-5">
      <div>
        <Link href="/" className="flex items-center gap-3 px-2" onClick={() => setMobileNavOpen(false)}>
          <img
            src="/logo-shd-tu-hoc-tieng-duc.png"
            alt="SHD Education"
            className="h-9 w-auto object-contain"
          />
        </Link>
        <div className="mt-2 px-2">
          <span className="inline-flex items-center rounded-md bg-rose-50 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-[#da2527]">
            SHD Admin Portal · MVP
          </span>
        </div>

        <nav className="mt-7 space-y-1.5" aria-label="Điều hướng quản trị">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const allowed = canAccessRoute(user.role, item.key);
            const active =
              item.href === '/' ? pathname === '/' : pathname.startsWith(item.href);

            return (
              <Link
                key={item.key}
                href={item.href}
                onClick={() => setMobileNavOpen(false)}
                className={`flex items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-semibold transition-all ${
                  active
                    ? 'bg-rose-50 text-[#da2527] ring-1 ring-rose-200/80'
                    : allowed
                      ? 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                      : 'text-slate-400 hover:bg-slate-50'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                </span>
                {!allowed && (
                  <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-400">
                    Khóa
                  </span>
                )}
              </Link>
            );
          })}
        </nav>
      </div>

      <div className="rounded-xl border border-slate-200 bg-slate-50/90 p-3.5 text-xs">
        <p className="font-bold text-slate-800">{user.name}</p>
        <p className="truncate text-slate-500">{user.email}</p>
        <div className="mt-2 flex items-center justify-between">
          <span className="inline-flex rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-extrabold text-[#da2527]">
            {roleDef.label}
          </span>
          <span className="text-[10px] font-semibold text-slate-400">{user.role}</span>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 lg:flex">
      {/* Desktop Left Sidebar */}
      <aside className="hidden w-64 shrink-0 border-r border-slate-200 bg-white lg:block">
        <div className="sticky top-0 h-screen">{sidebarContent}</div>
      </aside>

      {/* Mobile Sidebar Overlay */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileNavOpen(false)}
          />
          <div className="relative z-10 w-64 border-r border-slate-200 bg-white">
            <button
              type="button"
              onClick={() => setMobileNavOpen(false)}
              className="absolute right-3 top-4 rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
              aria-label="Đóng menu"
            >
              <X className="h-5 w-5" />
            </button>
            {sidebarContent}
          </div>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 px-4 py-3 backdrop-blur-sm sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setMobileNavOpen(true)}
                className="rounded-lg border border-slate-200 p-2 text-slate-700 hover:bg-slate-50 lg:hidden"
                aria-label="Mở menu quản trị"
              >
                <Menu className="h-4 w-4" />
              </button>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  Vai trò:
                </span>
                <span className="inline-flex items-center rounded-full bg-rose-50 px-2.5 py-1 text-xs font-extrabold text-[#da2527] ring-1 ring-rose-200">
                  {roleDef.label} ({user.role})
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {allowDemoLogin && (
                <div className="flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 p-1">
                  <span className="px-2 text-[11px] font-bold text-slate-500">Đổi vai trò:</span>
                  {(['super_admin', 'teacher', 'consultant'] as const).map((r) => (
                    <button
                      key={r}
                      type="button"
                      disabled={switchingRole !== null}
                      onClick={() => void handleRoleSwitch(r)}
                      className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition-colors ${
                        user.role === r
                          ? 'bg-[#da2527] text-white shadow-xs'
                          : 'text-slate-600 hover:bg-white hover:text-slate-900'
                      }`}
                    >
                      {ADMIN_ROLE_DEFINITIONS[r].label}
                    </button>
                  ))}
                </div>
              )}

              <a
                href={studentWebUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50"
              >
                <span>Mở Web Tự Học</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </a>

              <button
                type="button"
                disabled={loggingOut}
                onClick={() => void handleLogout()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-600 transition-colors hover:border-rose-200 hover:bg-rose-50 hover:text-[#da2527]"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Đăng xuất</span>
              </button>
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
          {children}
        </main>
      </div>
    </div>
  );
}
