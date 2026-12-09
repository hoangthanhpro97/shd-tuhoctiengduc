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
import { ErrorBanner } from './ui';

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

function getUserInitials(name: string): string {
  const parts = name.trim().split(/\s+/u).filter(Boolean);
  if (parts.length === 0) return 'SH';
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ''}${parts[parts.length - 1]![0] ?? ''}`.toUpperCase();
}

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
  runtimeStage: _runtimeStage = allowDemoLogin ? 'demo' : 'production',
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

  const canonicalMeta = getRoleDisplayMeta(user.role);

  const visibleGroups = useMemo(
    () => getNavigationGroups(user.role, featureFlags),
    [user.role, featureFlags],
  );

  const breadcrumbs = useMemo(() => getBreadcrumbs(pathname), [pathname]);
  const userInitials = useMemo(() => getUserInitials(user.name), [user.name]);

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
    <div className="flex h-full flex-col justify-between overflow-y-auto bg-[#FAFAFA] px-3 py-3">
      <div>
        <Link
          href="/"
          className="flex h-11 items-center border-b border-[#E5E7EB] px-2 pb-2"
          onClick={() => setMobileNavOpen(false)}
        >
          <img
            src="/logo-shd-tu-hoc-tieng-duc.png"
            alt="SHD Education"
            className="h-7 w-auto object-contain"
          />
        </Link>

        <nav className="mt-4 space-y-4" aria-label={`Điều hướng quản trị (${mode})`}>
          {visibleGroups.map(({ group, items }) => {
            const isCollapsed = Boolean(collapsedGroups[group.id]);
            return (
              <section key={group.id} aria-labelledby={`nav-group-${mode}-${group.id}`}>
                <button
                  id={`nav-group-${mode}-${group.id}`}
                  type="button"
                  aria-expanded={!isCollapsed}
                  onClick={() => toggleGroup(group.id)}
                  className="flex w-full items-center justify-between rounded-md px-2 py-1 text-left text-[11px] font-medium tracking-wide text-[#6B7280] transition-colors hover:text-[#111827]"
                >
                  <span>{group.label}</span>
                  {isCollapsed ? (
                    <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                  )}
                </button>

                {!isCollapsed && (
                  <ul className="mt-1 space-y-0.5">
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
                            className={`relative flex h-[34px] items-center gap-2.5 rounded-md px-2.5 text-[13px] transition-colors ${
                              active
                                ? 'bg-slate-200/70 font-semibold text-[#111827]'
                                : 'font-medium text-[#374151] hover:bg-slate-200/45 hover:text-[#111827]'
                            }`}
                          >
                            {active && (
                              <span
                                className="absolute inset-y-1.5 left-0 w-[2px] rounded-r bg-[#DA2527]"
                                aria-hidden="true"
                              />
                            )}
                            <Icon
                              className={`h-4 w-4 shrink-0 ${
                                active ? 'text-[#DA2527]' : 'text-[#6B7280]'
                              }`}
                            />
                            <span className="whitespace-nowrap">{item.label}</span>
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

      <div className="mt-6 border-t border-[#E5E7EB] pt-3">
        <div className="flex items-center gap-2.5 px-1.5 py-1">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-200/80 text-xs font-semibold text-[#111827]">
            {userInitials}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-semibold text-[#111827]">{user.name}</p>
            <p className="truncate text-[11px] font-medium text-[#6B7280]">{canonicalMeta.label}</p>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-white lg:flex">
      {/* Desktop Left Sidebar */}
      <aside className="hidden w-[268px] shrink-0 border-r border-[#E5E7EB] bg-[#FAFAFA] lg:block">
        <div className="sticky top-0 h-screen">{renderSidebarContent('desktop')}</div>
      </aside>

      {/* Mobile Sidebar Overlay */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/35"
            onClick={() => setMobileNavOpen(false)}
          />
          <div className="relative z-10 w-[268px] border-r border-[#E5E7EB] bg-[#FAFAFA]">
            <button
              type="button"
              onClick={() => setMobileNavOpen(false)}
              className="absolute right-3 top-3.5 rounded-md p-1.5 text-[#6B7280] hover:bg-slate-200/60 hover:text-[#111827]"
              aria-label="Đóng menu"
            >
              <X className="h-4 w-4" />
            </button>
            {renderSidebarContent('mobile')}
          </div>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex min-w-0 flex-1 flex-col bg-white">
        <header className="sticky top-0 z-30 border-b border-[#E5E7EB] bg-white/95 px-4 py-2.5 backdrop-blur-xs sm:px-6">
          <div className="flex min-h-[34px] flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => setMobileNavOpen(true)}
                className="rounded-lg border border-[#E5E7EB] p-1.5 text-[#374151] hover:bg-slate-50 lg:hidden"
                aria-label="Mở menu quản trị"
              >
                <Menu className="h-4 w-4" />
              </button>

              <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1.5 text-xs">
                {breadcrumbs.map((segment, index) => {
                  const isLast = index === breadcrumbs.length - 1;
                  return (
                    <span key={`${segment.label}-${index}`} className="inline-flex items-center gap-1.5">
                      {index > 0 && (
                        <span className="text-slate-300" aria-hidden="true">
                          /
                        </span>
                      )}
                      {segment.href && !isLast ? (
                        <Link
                          href={segment.href}
                          className="font-medium text-[#6B7280] transition-colors hover:text-[#111827]"
                        >
                          {segment.label}
                        </Link>
                      ) : (
                        <span
                          className={
                            isLast ? 'font-semibold text-[#111827]' : 'font-medium text-[#6B7280]'
                          }
                        >
                          {segment.label}
                        </span>
                      )}
                    </span>
                  );
                })}
              </nav>

              {isDemoMode && (
                <span className="inline-flex items-center gap-1.5 rounded-md bg-amber-50/70 px-2 py-0.5 text-[11px] font-medium text-[#374151]">
                  <span className="h-1.5 w-1.5 rounded-full bg-amber-500" aria-hidden="true" />
                  <span>Demo</span>
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {allowDemoLogin && (
                <div className="inline-flex items-center gap-0.5 rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] p-0.5">
                  <span className="hidden px-2 text-[11px] font-medium text-[#6B7280] md:inline">
                    Đổi vai trò:
                  </span>
                  {(['super_admin', 'teacher', 'consultant'] as const).map((r) => {
                    const selected = user.role === r;
                    return (
                      <button
                        key={r}
                        type="button"
                        disabled={switchingRole !== null}
                        onClick={() => void handleRoleSwitch(r)}
                        className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[11px] transition-colors ${
                          selected
                            ? 'bg-white font-semibold text-[#111827] shadow-xs ring-1 ring-[#E5E7EB]'
                            : 'font-medium text-[#6B7280] hover:text-[#111827]'
                        }`}
                      >
                        {selected && (
                          <span className="h-1.5 w-1.5 rounded-full bg-[#DA2527]" aria-hidden="true" />
                        )}
                        <span>{ADMIN_ROLE_DEFINITIONS[r].label}</span>
                      </button>
                    );
                  })}
                </div>
              )}

              <a
                href={studentWebUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#374151] transition-colors hover:bg-slate-100 hover:text-[#111827]"
              >
                <span>Mở Web Tự Học</span>
                <ExternalLink className="h-3.5 w-3.5 text-[#6B7280]" />
              </a>

              <button
                type="button"
                disabled={loggingOut}
                onClick={() => void handleLogout()}
                className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#374151] transition-colors hover:bg-rose-50/70 hover:text-[#DA2527]"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Đăng xuất</span>
              </button>
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 space-y-6 bg-white px-4 py-6 sm:px-6 lg:px-8">
          {demoConfigWarning ? (
            <ErrorBanner
              variant="warning"
              title="Cảnh báo cấu hình môi trường Demo / Chính thức"
              message={demoConfigWarning}
            />
          ) : isDemoMode ? (
            <div
              role="status"
              className="flex flex-wrap items-center gap-2 rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] px-3.5 py-2 text-xs text-[#374151]"
            >
              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500" aria-hidden="true" />
              <span className="font-medium">
                <strong className="font-semibold text-[#111827]">Môi trường Demo Cô Lập:</strong> Chỉ phục vụ trình diễn &amp; kiểm thử nội bộ; mọi số liệu báo cáo tách riêng hoàn toàn khỏi dữ liệu mẫu.
              </span>
            </div>
          ) : null}
          {children}
        </main>
      </div>
    </div>
  );
}
