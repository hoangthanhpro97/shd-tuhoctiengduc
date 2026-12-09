import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import type { ReactNode } from 'react';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ADMIN_FEATURE_FLAGS,
  ADMIN_NAV_GROUPS,
  ADMIN_NAV_MODULES,
  canRoleAccessModule,
  getBreadcrumbs,
  getNavigationGroups,
  getVisibleModulesForRole,
  resolveAdminModuleByPath,
  type AdminFeatureFlags,
} from '../lib/navigation';
import {
  ADMIN_ROLE_DEFINITIONS,
  canAccessRoute,
  normalizeAdminRole,
  toLegacyRuntimeRole,
  type StaffCanonicalRole,
} from '../lib/roles';

const navMockState = vi.hoisted(() => ({ pathname: '/' }));

vi.mock('next/link', () => ({
  default: ({
    href,
    children,
    className,
  }: {
    href: string;
    children: ReactNode;
    className?: string;
  }) => createElement('a', { href, className }, children),
}));

vi.mock('next/navigation', () => ({
  usePathname: () => navMockState.pathname,
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
}));

import { AdminShell } from '../components/AdminShell';
import { ExamsCatalogClient } from '../components/ExamsCatalogClient';
import { GiftCodesClient } from '../components/GiftCodesClient';
import {
  AuditHistoryDrawer,
  ConfirmModal,
  DataTable,
  EmptyState,
  ErrorBanner,
  FilterBar,
  LoadingSkeleton,
  StatusBadge,
} from '../components/ui';

const repoRoot = process.cwd().replace(/\\/g, '/').endsWith('apps/admin')
  ? resolve(process.cwd(), '../..')
  : process.cwd();

function appPageFileForHref(href: string): string {
  if (href === '/') {
    return resolve(repoRoot, 'apps/admin/app/page.tsx');
  }
  return resolve(repoRoot, `apps/admin/app${href}/page.tsx`);
}

describe('@shd/admin navigation registry, RBAC & Shared UI (WP02)', () => {
  beforeEach(() => {
    navMockState.pathname = '/';
  });

  it('defines all 5 admin groups and 15 unique modules without duplicate hrefs', () => {
    expect(ADMIN_NAV_GROUPS).toHaveLength(5);
    expect(ADMIN_NAV_MODULES).toHaveLength(15);

    const ids = ADMIN_NAV_MODULES.map((m) => m.id);
    const hrefs = ADMIN_NAV_MODULES.map((m) => m.href);
    expect(new Set(ids).size).toBe(15);
    expect(new Set(hrefs).size).toBe(15);
  });

  it('only enables feature flags for implemented active pages (0 dead 404 links)', () => {
    const enabled = ADMIN_NAV_MODULES.filter((m) => ADMIN_FEATURE_FLAGS[m.featureFlag]);
    expect(enabled.map((m) => m.id)).toEqual(['M01', 'M02', 'M03', 'M04', 'M05', 'M06', 'M07', 'M08', 'M10', 'M11', 'M13']);

    for (const mod of enabled) {
      expect(mod.status).toBe('active');
      expect(existsSync(appPageFileForHref(mod.href))).toBe(true);
    }

    const inactive = ADMIN_NAV_MODULES.filter((m) => !ADMIN_FEATURE_FLAGS[m.featureFlag]);
    expect(inactive).toHaveLength(4);
    expect(inactive.every((m) => m.status !== 'active')).toBe(true);
  });

  it('keeps role compatibility between canonical staff_users roles and legacy runtime roles', () => {
    expect(normalizeAdminRole('super_admin')).toBe('admin');
    expect(normalizeAdminRole('consultant')).toBe('advisor');
    expect(normalizeAdminRole('teacher')).toBe('teacher');
    expect(normalizeAdminRole('dpo')).toBe('dpo');
    expect(normalizeAdminRole('auditor')).toBe('auditor');

    expect(toLegacyRuntimeRole('admin')).toBe('super_admin');
    expect(toLegacyRuntimeRole('advisor')).toBe('consultant');
    expect(toLegacyRuntimeRole('dpo')).toBeNull();
    expect(toLegacyRuntimeRole('auditor')).toBeNull();

    const activeWithRouteKeys = ADMIN_NAV_MODULES.filter((m) => m.routeKey);
    const rolesToCheck = ['super_admin', 'teacher', 'consultant', 'admin', 'advisor', 'dpo', 'auditor'] as const;
    for (const role of rolesToCheck) {
      for (const mod of activeWithRouteKeys) {
        if (!mod.routeKey) continue;
        expect(canRoleAccessModule(role, mod)).toBe(canAccessRoute(role, mod.routeKey));
      }
    }
  });

  it('filters visible default navigation positively and negatively by role', () => {
    expect(getVisibleModulesForRole('super_admin').map((m) => m.href)).toEqual([
      '/',
      '/catalog',
      '/exams',
      '/exams/reviews',
      '/lessons',
      '/media',
      '/students',
      '/leads',
      '/gift-codes',
      '/settings',
      '/staff',
    ]);
    expect(getVisibleModulesForRole('admin').map((m) => m.href)).toEqual([
      '/',
      '/catalog',
      '/exams',
      '/exams/reviews',
      '/lessons',
      '/media',
      '/students',
      '/leads',
      '/gift-codes',
      '/settings',
      '/staff',
    ]);

    const teacherHrefs = getVisibleModulesForRole('teacher').map((m) => m.href);
    expect(teacherHrefs).toEqual(['/', '/catalog', '/exams', '/exams/reviews', '/lessons', '/media', '/students']);
    expect(teacherHrefs).not.toContain('/leads');
    expect(teacherHrefs).not.toContain('/gift-codes');
    expect(teacherHrefs).not.toContain('/settings');
    expect(teacherHrefs).not.toContain('/staff');

    const consultantHrefs = getVisibleModulesForRole('consultant').map((m) => m.href);
    expect(consultantHrefs).toEqual(['/', '/students', '/leads', '/gift-codes']);
    expect(consultantHrefs).not.toContain('/catalog');
    expect(consultantHrefs).not.toContain('/exams');
    expect(consultantHrefs).not.toContain('/exams/reviews');
    expect(consultantHrefs).not.toContain('/lessons');
    expect(consultantHrefs).not.toContain('/media');
    expect(consultantHrefs).not.toContain('/settings');
    expect(consultantHrefs).not.toContain('/staff');

    const advisorHrefs = getVisibleModulesForRole('advisor').map((m) => m.href);
    expect(advisorHrefs).toEqual(['/', '/students', '/leads', '/gift-codes']);

    expect(getVisibleModulesForRole('dpo').map((m) => m.href)).toEqual(['/', '/students', '/leads', '/staff']);
    expect(getVisibleModulesForRole('auditor').map((m) => m.href)).toEqual([
      '/',
      '/catalog',
      '/exams',
      '/exams/reviews',
      '/lessons',
      '/media',
      '/students',
      '/leads',
      '/gift-codes',
      '/settings',
      '/staff',
    ]);
  });

  it('enforces full 15-module RBAC when all feature flags are turned on', () => {
    const allEnabled = Object.fromEntries(
      Object.keys(ADMIN_FEATURE_FLAGS).map((k) => [k, true]),
    ) as AdminFeatureFlags;

    const matrix = (role: StaffCanonicalRole) =>
      getVisibleModulesForRole(role, allEnabled).map((m) => m.id);

    expect(matrix('admin')).toHaveLength(15);
    expect(matrix('teacher')).toEqual(['M01', 'M02', 'M03', 'M04', 'M05', 'M06', 'M07']);
    expect(matrix('advisor')).toEqual(['M01', 'M07', 'M08', 'M09', 'M10', 'M12', 'M14']);
    expect(matrix('dpo')).toEqual(['M01', 'M07', 'M08', 'M09', 'M12', 'M13', 'M14', 'M15']);
    expect(matrix('auditor')).toHaveLength(15);

    expect(getNavigationGroups('admin', allEnabled)).toHaveLength(5);
    expect(getNavigationGroups('teacher', allEnabled)).toHaveLength(3);
  });

  it('resolves longest-prefix module matches and dynamic breadcrumbs accurately', () => {
    expect(resolveAdminModuleByPath('/exams/reviews')?.module.id).toBe('M04');
    expect(resolveAdminModuleByPath('/exams/new')?.module.id).toBe('M03');
    expect(resolveAdminModuleByPath('/exams/new')?.childLabel).toBe('Soạn đề thi mới');

    expect(getBreadcrumbs('/')).toEqual([
      { label: 'Tổng quan' },
      { label: 'Dashboard điều hành' },
    ]);
    expect(getBreadcrumbs('/exams/123e4567-e89b-12d3-a456-426614174000/edit')).toEqual([
      { label: 'Quản trị Học thuật' },
      { label: 'Ngân hàng đề thi', href: '/exams' },
      { label: 'Chỉnh sửa đề thi' },
    ]);
    expect(getBreadcrumbs('/leads')).toEqual([
      { label: 'Học viên & Tăng trưởng' },
      { label: 'Lead Lifecycle' },
    ]);
    expect(getBreadcrumbs('/gift-codes')).toEqual([
      { label: 'Học viên & Tăng trưởng' },
      { label: 'Gift Codes' },
    ]);
    expect(getBreadcrumbs('/settings')).toEqual([
      { label: 'Marketing & Website' },
      { label: 'CMS Website' },
    ]);
  });

  it('renders AdminShell without dead links or forbidden "Khóa" placeholders', () => {
    navMockState.pathname = '/exams/new';
    const teacherHtml = renderToStaticMarkup(
      <AdminShell
        user={ADMIN_ROLE_DEFINITIONS.teacher.defaultUser}
        allowDemoLogin={true}
        studentWebUrl="https://tuhoctiengduc.shdeducation.vn"
      >
        <div>Teacher Workspace</div>
      </AdminShell>,
    );

    expect(teacherHtml).toContain('Dashboard điều hành');
    expect(teacherHtml).toContain('Ngân hàng đề thi');
    expect(teacherHtml).toContain('Soạn đề thi mới');
    expect(teacherHtml).toContain('aria-label="Breadcrumb"');
    expect(teacherHtml).toContain('https://tuhoctiengduc.shdeducation.vn');
    expect(teacherHtml).not.toContain('href="/leads"');
    expect(teacherHtml).not.toContain('href="/gift-codes"');
    expect(teacherHtml).not.toContain('href="/settings"');
    expect(teacherHtml).toContain('href="/catalog"');
    expect(teacherHtml).toContain('href="/media"');
    expect(teacherHtml).not.toContain('>Khóa<');

    navMockState.pathname = '/leads';
    const consultantHtml = renderToStaticMarkup(
      <AdminShell
        user={ADMIN_ROLE_DEFINITIONS.consultant.defaultUser}
        allowDemoLogin={false}
        studentWebUrl="http://localhost:3000"
      >
        <div>Leads Workspace</div>
      </AdminShell>,
    );

    expect(consultantHtml).toContain('href="/leads"');
    expect(consultantHtml).toContain('href="/gift-codes"');
    expect(consultantHtml).toContain('Tư vấn viên');
    expect(consultantHtml).not.toContain('href="/exams"');
    expect(consultantHtml).not.toContain('href="/settings"');
    expect(consultantHtml).not.toContain('Đổi vai trò:');

    navMockState.pathname = '/';
    const adminHtml = renderToStaticMarkup(
      <AdminShell
        user={ADMIN_ROLE_DEFINITIONS.super_admin.defaultUser}
        allowDemoLogin={true}
        studentWebUrl="http://localhost:3000"
      >
        <div>Admin Home</div>
      </AdminShell>,
    );
    expect(adminHtml).toContain('href="/"');
    expect(adminHtml).toContain('href="/catalog"');
    expect(adminHtml).toContain('href="/exams"');
    expect(adminHtml).toContain('href="/media"');
    expect(adminHtml).toContain('href="/students"');
    expect(adminHtml).toContain('href="/leads"');
    expect(adminHtml).toContain('href="/gift-codes"');
    expect(adminHtml).toContain('href="/settings"');
    expect(adminHtml).toContain('href="/staff"');
    expect(adminHtml).toContain('>NT<');
    expect(adminHtml).not.toContain('N(');
    expect(adminHtml).toContain('Kiểm duyệt đề');
    expect(adminHtml).toContain('Nhân sự &amp; Quyền');
    expect(adminHtml).toContain('w-[268px]');
    expect(adminHtml).toContain('bg-[#FAFAFA]');
    expect(adminHtml).toContain('w-[2px]');
    expect(adminHtml).not.toContain('SHD Learning Ops Center');
    expect(adminHtml).not.toContain('>M01<');
    expect(adminHtml).not.toContain('>M13<');
    expect(adminHtml).not.toContain('super_admin');
    expect(adminHtml).not.toContain('feature flag');
    expect(adminHtml).not.toContain('href="/crm"');
    expect(teacherHtml).not.toContain('href="/staff"');
    expect(consultantHtml).not.toContain('href="/staff"');
    expect(consultantHtml).not.toContain('href="/catalog"');
    expect(consultantHtml).not.toContain('href="/media"');

    // Q14: GiftCodesClient R1 scope clarity banner
    const giftCodesHtml = renderToStaticMarkup(
      <GiftCodesClient initialItems={[]} userRole="admin" />,
    );
    expect(giftCodesHtml).toContain('Demo R1 · M10.01');
    expect(giftCodesHtml).toContain('redemptions');
    expect(giftCodesHtml).toContain('entitlements');
    expect(giftCodesHtml).toContain('M10.02');
    expect(giftCodesHtml).toContain('M10.03');

    // QH-04: Single '+' icon on ExamsCatalogClient CTA (no '+ +' duplication)
    const examsHtml = renderToStaticMarkup(
      <ExamsCatalogClient
        catalog={{
          items: [],
          totalFiltered: 0,
          page: 1,
          pageSize: 20,
          totalPages: 1,
          totalExams: 31,
          seededCount: 31,
          jsonFallbackCount: 0,
          totalQuestions: 1678,
        }}
        initialDrafts={[]}
        userRole="teacher"
      />,
    );
    expect(examsHtml).toContain('Tạo đề thi mới');
    expect(examsHtml).not.toContain('+ Tạo đề thi mới');
  });

  it('renders Shared UI kit components cleanly across loading, error, empty, and active states', () => {
    interface SampleRow {
      id: string;
      name: string;
    }

    const columns = [
      { key: 'id', header: 'ID', render: (row: SampleRow) => row.id },
      { key: 'name', header: 'Tên', render: (row: SampleRow) => row.name },
    ];

    const loadingHtml = renderToStaticMarkup(
      <DataTable columns={columns} rows={[]} rowKey={(r) => r.id} loading={true} />,
    );
    expect(loadingHtml).toContain('aria-busy="true"');

    const errorHtml = renderToStaticMarkup(
      <DataTable
        columns={columns}
        rows={[]}
        rowKey={(r) => r.id}
        error="Mất kết nối PostgreSQL"
        onRetry={vi.fn()}
      />,
    );
    expect(errorHtml).toContain('role="alert"');
    expect(errorHtml).toContain('Mất kết nối PostgreSQL');

    const emptyHtml = renderToStaticMarkup(
      <DataTable columns={columns} rows={[]} rowKey={(r) => r.id} emptyTitle="Trống" />,
    );
    expect(emptyHtml).toContain('Trống');

    const tableHtml = renderToStaticMarkup(
      <DataTable
        columns={columns}
        rows={[{ id: '1', name: 'Đề mẫu B1' }]}
        rowKey={(r) => r.id}
        pagination={{ page: 1, pageSize: 20, total: 25, onPageChange: vi.fn() }}
      />,
    );
    expect(tableHtml).toContain('Đề mẫu B1');
    expect(tableHtml).toContain('Trang ');

    const uiHtml = renderToStaticMarkup(
      <div>
        <StatusBadge label="Đã xuất bản" tone="success" dot={true} />
        <FilterBar
          searchValue="osd"
          onSearchChange={vi.fn()}
          filters={[
            {
              key: 'status',
              label: 'Trạng thái',
              value: 'active',
              options: [{ value: 'active', label: 'Đang mở' }],
              onChange: vi.fn(),
            },
          ]}
          onReset={vi.fn()}
        />
        <LoadingSkeleton lines={2} />
        <EmptyState title="Không có bản ghi" />
        <ErrorBanner message="Cảnh báo cấu hình" variant="warning" correlationId="req-123" />
        <ConfirmModal
          open={true}
          title="Xác nhận khóa"
          description="Thao tác có ghi Audit Log"
          tone="danger"
          requireReason={true}
          onConfirm={vi.fn()}
          onCancel={vi.fn()}
        />
        <AuditHistoryDrawer
          open={true}
          items={[
            {
              id: 'aud-1',
              action: 'UPDATE_SITE_SETTING',
              actorEmail: 'admin@shd.edu.vn',
              actorRole: 'super_admin',
              createdAt: '2026-12-04T10:00:00.000Z',
              targetId: 'top_announcement_bar',
              summary: 'Cập nhật banner đầu trang',
            },
          ]}
          onClose={vi.fn()}
        />
      </div>,
    );

    expect(uiHtml).toContain('Đã xuất bản');
    expect(uiHtml).toContain('h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500');
    expect(uiHtml).toContain('Xóa lọc (2)');
    expect(uiHtml).toContain('req-123');
    expect(uiHtml).toContain('Xác nhận khóa');
    expect(uiHtml).toContain('UPDATE_SITE_SETTING');
    expect(uiHtml).toContain('Cập nhật banner đầu trang');
    expect(tableHtml).toContain('border-[#E5E7EB]');
    expect(tableHtml).toContain('bg-[#FAFAFA]');
  });
});
