'use client';

import {
  BarChart3,
  BookOpen,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  ExternalLink,
  FolderTree,
  Gift,
  GraduationCap,
  LogOut,
  Megaphone,
  Menu,
  Music,
  RefreshCw,
  Server,
  ShieldCheck,
  SlidersHorizontal,
  UserCheck,
  UserCog,
  Users,
  X,
  type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import {
  ADMIN_FEATURE_FLAGS,
  canRoleAccessModule,
  getBreadcrumbs,
  getNavigationGroups,
  isModuleVisibleInNav,
  type AdminFeatureFlags,
  type AdminNavIconKey,
  type AdminNavModuleDefinition,
} from '../lib/navigation';
import {
  ADMIN_ROLE_DEFINITIONS,
  getRoleDisplayMeta,
  type AdminRole,
  type AdminUser,
} from '../lib/roles';
import { ErrorBanner, StatusBadge } from './ui';

const NAV_ICON_MAP: Record<AdminNavIconKey, LucideIcon> = {
  dashboard: BarChart3,
  catalog: FolderTree,
  exams: BookOpen,
  reviews: ClipboardCheck,
  lessons: GraduationCap,
  media: Music,
  students: UserCheck,
  leads: Users,
  crm: RefreshCw,
  'gift-codes': Gift,
  settings: SlidersHorizontal,
  marketing: Megaphone,
  staff: UserCog,
  compliance: ShieldCheck,
  system: Server,
};

function isNavItemActive(pathname: string, item: AdminNavModuleDefinition): boolean {
  if (item.href === '/') {
    return pathname === '/';
  }
  if (item.href === '/exams' && pathname.startsWith('/exams/reviews')) {
    return false;
  }
  return pathname === item.href || pathname.startsWith(`${item.href}/`);
}

export function AdminShell({
  user,
  allowDemoLogin,
  studentWebUrl,
  runtimeStage = allowDemoLogin ? 'demo' : 'production',
  isDemoMode = allowDemoLogin,
  demoConfigWarning = null,
  featureFlags = ADMIN_FEATURE_FLAGS,
  children,
}: {
  user: AdminUser;
  allowDemoLogin: boolean;
  studentWebUrl: string;
  runtimeStage?: 'development' | 'test' | 'demo' | 'production';
  isDemoMode?: boolean;
  demoConfigWarning?: string | null;
  featureFlags?: AdminFeatureFlags;
  children: React.ReactNode;
}) {
  const pathname = usePathname() || '/';
  const router = useRouter();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [switchingRole, setSwitchingRole] = useState<AdminRole | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);

  const roleDef = ADMIN_ROLE_DEFINITIONS[user.role];
  const canonicalMeta = getRoleDisplayMeta(user.role);

  const visibleGroups = useMemo(
    () => getNavigationGroups(user.role, featureFlags),
    [user.role, featureFlags],
  );

  const breadcrumbs = useMemo(() => getBreadcrumbs(pathname), [pathname]);

  const roleModuleStats = useMemo(() => {
    const allPermitted = visibleGroups.reduce((acc, g) => acc + g.items.length, 0);
    return { activeCount: allPermitted };
  }, [visibleGroups]);

  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});

  function toggleGroup(groupId: string) {
    setCollapsedGroups((prev) => ({
      ...prev,
      [groupId]: !prev[groupId],
    }));
  }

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

  const renderSidebarContent = (mode: 'desktop' | 'mobile') => (
    <div className="flex h-full flex-col justify-between overflow-y-auto bg-white px-4 py-5">
      <div>
        <Link
          href="/"
          className="flex items-center gap-3 px-2"
          onClick={() => setMobileNavOpen(false)}
        >
          <img
            src="/logo-shd-tu-hoc-tieng-duc.png"
            alt="SHD Education"
            className="h-9 w-auto object-contain"
          />
        </Link>
        <div className="mt-2 px-2">
          <span className="inline-flex items-center rounded-md bg-rose-50 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-[#da2527]">
            SHD Learning Ops Center
          </span>
        </div>

        <nav className="mt-6 space-y-4" aria-label={`Điều hướng quản trị (${mode})`}>
          {visibleGroups.map(({ group, items }) => {
            const isCollapsed = Boolean(collapsedGroups[group.id]);
            return (
              <section key={group.id} aria-labelledby={`nav-group-${mode}-${group.id}`}>
                <button
                  id={`nav-group-${mode}-${group.id}`}
                  type="button"
                  aria-expanded={!isCollapsed}
                  onClick={() => toggleGroup(group.id)}
                  className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-[11px] font-extrabold uppercase tracking-wider text-slate-400 transition-colors hover:bg-slate-50 hover:text-slate-700"
                >
                  <span>
                    {group.code}. {group.label}
                  </span>
                  {isCollapsed ? (
                    <ChevronRight className="h-3.5 w-3.5 shrink-0" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5 shrink-0" />
                  )}
                </button>

                {!isCollapsed && (
                  <ul className="mt-1 space-y-1">
                    {items.map((item) => {
                      if (!isModuleVisibleInNav(user.role, item, featureFlags)) {
                        return null;
                      }
                      const Icon = NAV_ICON_MAP[item.iconKey];
                      const active = isNavItemActive(pathname, item);
                      const permitted = canRoleAccessModule(user.role, item);
                      if (!permitted) return null;

                      return (
                        <li key={item.id}>
                          <Link
                            href={item.href}
                            onClick={() => setMobileNavOpen(false)}
                            className={`flex items-center justify-between rounded-xl px-3 py-2 text-sm font-semibold transition-all ${
                              active
                                ? 'bg-rose-50 text-[#da2527] ring-1 ring-rose-200/80'
                                : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                            }`}
                          >
                            <span className="flex min-w-0 items-center gap-2.5">
                              <Icon className="h-4 w-4 shrink-0" />
                              <span className="truncate">{item.label}</span>
                            </span>
                            <span className="ml-2 shrink-0 text-[10px] font-bold text-slate-400">
                              {item.id}
                            </span>
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            );
          })}
        </nav>
      </div>

      <div className="mt-6 space-y-3">
        <div className="rounded-xl border border-slate-200/80 bg-slate-50 px-3 py-2 text-[11px] text-slate-500">
          <span className="font-bold text-slate-700">
            {roleModuleStats.activeCount} phân hệ khả dụng
          </span>{' '}
          được bật cho vai trò của bạn; các phân hệ đang xây dựng được ẩn theo feature flag.
        </div>

        <div className="rounded-xl border border-slate-200 bg-slate-50/90 p-3.5 text-xs">
          <p className="font-bold text-slate-800">{user.name}</p>
          <p className="truncate text-slate-500">{user.email}</p>
          <div className="mt-2 flex items-center justify-between gap-2">
            <span className="inline-flex rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-extrabold text-[#da2527]">
              {roleDef.label}
            </span>
            <span className="text-[10px] font-semibold text-slate-400">
              {canonicalMeta.role}
              {user.role !== canonicalMeta.role ? ` (${user.role})` : ''}
            </span>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 lg:flex">
      {/* Desktop Left Sidebar */}
      <aside className="hidden w-72 shrink-0 border-r border-slate-200 bg-white lg:block">
        <div className="sticky top-0 h-screen">{renderSidebarContent('desktop')}</div>
      </aside>

      {/* Mobile Sidebar Overlay */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileNavOpen(false)}
          />
          <div className="relative z-10 w-72 border-r border-slate-200 bg-white">
            <button
              type="button"
              onClick={() => setMobileNavOpen(false)}
              className="absolute right-3 top-4 rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
              aria-label="Đóng menu"
            >
              <X className="h-5 w-5" />
            </button>
            {renderSidebarContent('mobile')}
          </div>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 px-4 py-3 backdrop-blur-sm sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-col gap-1">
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
                    {roleDef.label} ({canonicalMeta.role})
                  </span>
                  <StatusBadge
                    label={isDemoMode ? `Demo (${runtimeStage})` : 'Production'}
                    tone={isDemoMode ? 'warning' : 'success'}
                    dot={true}
                  />
                </div>
              </div>

              <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1.5 text-xs">
                {breadcrumbs.map((segment, index) => {
                  const isLast = index === breadcrumbs.length - 1;
                  return (
                    <span key={`${segment.label}-${index}`} className="inline-flex items-center gap-1.5">
                      {index > 0 && <ChevronRight className="h-3 w-3 text-slate-400" />}
                      {segment.href && !isLast ? (
                        <Link
                          href={segment.href}
                          className="font-semibold text-slate-500 transition-colors hover:text-[#da2527]"
                        >
                          {segment.label}
                        </Link>
                      ) : (
                        <span
                          className={
                            isLast ? 'font-bold text-slate-800' : 'font-semibold text-slate-500'
                          }
                        >
                          {segment.label}
                        </span>
                      )}
                    </span>
                  );
                })}
              </nav>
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

        <main className="mx-auto w-full max-w-7xl flex-1 space-y-5 px-4 py-6 sm:px-6 lg:px-8">
          {demoConfigWarning ? (
            <ErrorBanner
              variant="warning"
              title="Cảnh báo cấu hình Demo / Production"
              message={demoConfigWarning}
            />
          ) : isDemoMode ? (
            <div
              role="status"
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200/80 bg-amber-50/70 px-3.5 py-2 text-xs text-amber-900"
            >
              <span className="font-semibold">
                <strong>Môi trường Demo Cô Lập ({runtimeStage}):</strong> chỉ phục vụ trình diễn &amp; kiểm thử nội bộ, không dùng cho dữ liệu thật Production.
              </span>
            </div>
          ) : null}
          {children}
        </main>
      </div>
    </div>
  );
}
