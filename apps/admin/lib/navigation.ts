import { normalizeAdminRole, type AdminRouteKey, type AnyAdminRole, type StaffCanonicalRole } from './roles';

export type AdminNavGroupId =
  | '01-overview'
  | '02-academic'
  | '03-learners-growth'
  | '04-marketing-website'
  | '05-system';

export type AdminModuleId =
  | 'M01'
  | 'M02'
  | 'M03'
  | 'M04'
  | 'M05'
  | 'M06'
  | 'M07'
  | 'M08'
  | 'M09'
  | 'M10'
  | 'M11'
  | 'M12'
  | 'M13'
  | 'M14'
  | 'M15';

export type AdminFeatureFlagKey =
  | 'm01_dashboard'
  | 'm02_catalog'
  | 'm03_exams'
  | 'm04_exam_reviews'
  | 'm05_lessons'
  | 'm06_media'
  | 'm07_students'
  | 'm08_leads'
  | 'm09_crm'
  | 'm10_gift_codes'
  | 'm11_website_cms'
  | 'm12_marketing'
  | 'm13_staff'
  | 'm14_compliance'
  | 'm15_system';

export type AdminModuleRelease = 'R1' | 'R2';

export type AdminModuleStatus = 'active' | 'planned' | 'blocked_external';

export type AdminNavIconKey =
  | 'dashboard'
  | 'catalog'
  | 'exams'
  | 'reviews'
  | 'lessons'
  | 'media'
  | 'students'
  | 'leads'
  | 'crm'
  | 'gift-codes'
  | 'settings'
  | 'marketing'
  | 'staff'
  | 'compliance'
  | 'system';

export interface AdminNavGroupDefinition {
  id: AdminNavGroupId;
  code: string;
  label: string;
  order: number;
}

export interface AdminNavChildRoute {
  pattern: RegExp;
  label: string;
}

export interface AdminNavModuleDefinition {
  id: AdminModuleId;
  groupId: AdminNavGroupId;
  label: string;
  description: string;
  href: string;
  routeKey?: AdminRouteKey;
  iconKey: AdminNavIconKey;
  allowedRoles: readonly StaffCanonicalRole[];
  release: AdminModuleRelease;
  status: AdminModuleStatus;
  featureFlag: AdminFeatureFlagKey;
  plannedWorkPackage: string;
  childRoutes?: readonly AdminNavChildRoute[];
}

export type AdminFeatureFlags = Record<AdminFeatureFlagKey, boolean>;

/**
 * Default WP02 flags: only the 5 existing implemented Admin routes are enabled (`true`),
 * while planned (`M02, M04-M07, M12-M15`) and externally blocked (`M09`) modules remain
 * hidden (`false`) so Sidebar never renders 404 or fabricated mock pages.
 */
export const ADMIN_FEATURE_FLAGS: AdminFeatureFlags = {
  m01_dashboard: true,
  m02_catalog: true,
  m03_exams: true,
  m04_exam_reviews: true,
  m05_lessons: true,
  m06_media: true,
  m07_students: true,
  m08_leads: true,
  m09_crm: false,
  m10_gift_codes: true,
  m11_website_cms: true,
  m12_marketing: false,
  m13_staff: true,
  m14_compliance: false,
  m15_system: false,
};

export const ADMIN_NAV_GROUPS: readonly AdminNavGroupDefinition[] = [
  { id: '01-overview', code: '01', label: 'Tổng quan', order: 1 },
  { id: '02-academic', code: '02', label: 'Quản trị Học thuật', order: 2 },
  { id: '03-learners-growth', code: '03', label: 'Học viên & Tăng trưởng', order: 3 },
  { id: '04-marketing-website', code: '04', label: 'Marketing & Website', order: 4 },
  { id: '05-system', code: '05', label: 'Quản trị Hệ thống', order: 5 },
];

export const ADMIN_NAV_MODULES: readonly AdminNavModuleDefinition[] = [
  {
    id: 'M01',
    groupId: '01-overview',
    label: 'Dashboard điều hành',
    description: 'KPI học thuật, phễu chuyển đổi và cảnh báo vận hành.',
    href: '/',
    routeKey: 'dashboard',
    iconKey: 'dashboard',
    allowedRoles: ['admin', 'teacher', 'advisor', 'dpo', 'auditor'],
    release: 'R1',
    status: 'active',
    featureFlag: 'm01_dashboard',
    plannedWorkPackage: 'WP02 (Hiện có · nâng cấp real-only tại WP05)',
  },
  {
    id: 'M02',
    groupId: '02-academic',
    label: 'Danh mục học tập',
    description: 'Trình độ CEFR, chuẩn khảo thí, kỹ năng, chủ đề và dạng câu hỏi.',
    href: '/catalog',
    routeKey: 'catalog',
    iconKey: 'catalog',
    allowedRoles: ['admin', 'teacher', 'auditor'],
    release: 'R1',
    status: 'active',
    featureFlag: 'm02_catalog',
    plannedWorkPackage: 'WP06 (Đã kích hoạt)',
  },
  {
    id: 'M03',
    groupId: '02-academic',
    label: 'Ngân hàng đề thi',
    description: 'Danh sách đề, No-Code Editor, Hybrid JSON Editor và phiên bản đề.',
    href: '/exams',
    routeKey: 'exams',
    iconKey: 'exams',
    allowedRoles: ['admin', 'teacher', 'auditor'],
    release: 'R1',
    status: 'active',
    featureFlag: 'm03_exams',
    plannedWorkPackage: 'WP02 (Hiện có · nâng cấp versioning tại WP07)',
    childRoutes: [
      { pattern: /^\/exams\/new\/?$/u, label: 'Soạn đề thi mới' },
      { pattern: /^\/exams\/[^/]+\/edit\/?$/u, label: 'Chỉnh sửa đề thi' },
      { pattern: /^\/exams\/[^/]+\/versions\/?$/u, label: 'Lịch sử phiên bản' },
    ],
  },
  {
    id: 'M04',
    groupId: '02-academic',
    label: 'Kiểm duyệt & xuất bản',
    description: 'Hàng đợi bản nháp, kiểm định kỹ thuật và duyệt 4 bước.',
    href: '/exams/reviews',
    routeKey: 'reviews',
    iconKey: 'reviews',
    allowedRoles: ['admin', 'teacher', 'auditor'],
    release: 'R1',
    status: 'active',
    featureFlag: 'm04_exam_reviews',
    plannedWorkPackage: 'WP07 (Đã kích hoạt)',
  },
  {
    id: 'M05',
    groupId: '02-academic',
    label: 'Quản lý bài học',
    description: 'Hören/Lesen, Schreiben, Sprechen, Diktat và lộ trình CEFR.',
    href: '/lessons',
    routeKey: 'lessons',
    iconKey: 'lessons',
    allowedRoles: ['admin', 'teacher', 'auditor'],
    release: 'R1',
    status: 'active',
    featureFlag: 'm05_lessons',
    plannedWorkPackage: 'WP08 (Đã kích hoạt)',
    childRoutes: [{ pattern: /^\/lessons\/roadmap\/?$/u, label: 'Lộ trình CEFR' }],
  },
  {
    id: 'M06',
    groupId: '02-academic',
    label: 'Kho tài nguyên',
    description: 'Audio Cloudflare R2, hình ảnh, tài liệu PDF và kiểm soát orphan.',
    href: '/media',
    routeKey: 'media',
    iconKey: 'media',
    allowedRoles: ['admin', 'teacher', 'auditor'],
    release: 'R1',
    status: 'active',
    featureFlag: 'm06_media',
    plannedWorkPackage: 'WP06 (Đã kích hoạt)',
  },
  {
    id: 'M07',
    groupId: '03-learners-growth',
    label: 'Quản lý học viên',
    description: 'Hồ sơ học viên, lịch sử luyện tập, kết quả thi và mục tiêu học.',
    href: '/students',
    routeKey: 'students',
    iconKey: 'students',
    allowedRoles: ['admin', 'teacher', 'advisor', 'dpo', 'auditor'],
    release: 'R1',
    status: 'active',
    featureFlag: 'm07_students',
    plannedWorkPackage: 'WP09 (Đã kích hoạt)',
    childRoutes: [{ pattern: /^\/students\/[^/]+\/?$/u, label: 'Chi tiết học viên' }],
  },
  {
    id: 'M08',
    groupId: '03-learners-growth',
    label: 'Lead Lifecycle',
    description: 'Phễu Lead, phân nhóm vòng đời, tín hiệu học thuật và Audit mở SĐT.',
    href: '/leads',
    routeKey: 'leads',
    iconKey: 'leads',
    allowedRoles: ['admin', 'advisor', 'dpo', 'auditor'],
    release: 'R1',
    status: 'active',
    featureFlag: 'm08_leads',
    plannedWorkPackage: 'WP02 (Hiện có · phân trang & vòng đời tại WP10)',
  },
  {
    id: 'M09',
    groupId: '03-learners-growth',
    label: 'One Center CRM',
    description: 'Hàng đợi đồng bộ Outbox, lỗi, Retry/DLQ và đối soát CRM.',
    href: '/crm',
    iconKey: 'crm',
    allowedRoles: ['admin', 'advisor', 'dpo', 'auditor'],
    release: 'R2',
    status: 'blocked_external',
    featureFlag: 'm09_crm',
    plannedWorkPackage: 'WP13 (Chờ tài liệu API & Sandbox One Center — G6A)',
  },
  {
    id: 'M10',
    groupId: '03-learners-growth',
    label: 'Gift Codes',
    description: 'Quản lý mã quà tặng hiện có và đối soát sử dụng ở giai đoạn R2.',
    href: '/gift-codes',
    routeKey: 'gift-codes',
    iconKey: 'gift-codes',
    allowedRoles: ['admin', 'advisor', 'auditor'],
    release: 'R2',
    status: 'active',
    featureFlag: 'm10_gift_codes',
    plannedWorkPackage: 'WP02 (Giữ M10.01 hiện có · nâng cấp atomic tại WP13)',
  },
  {
    id: 'M11',
    groupId: '04-marketing-website',
    label: 'CMS Website',
    description: 'Cấu hình Banner đầu trang, Thanh hỗ trợ nổi, Hero, CTA và Menu/Footer.',
    href: '/settings',
    routeKey: 'settings',
    iconKey: 'settings',
    allowedRoles: ['admin', 'auditor'],
    release: 'R1',
    status: 'active',
    featureFlag: 'm11_website_cms',
    plannedWorkPackage: 'WP02 (Hiện có · mở rộng Hero/CTA/4 miền tại WP11)',
  },
  {
    id: 'M12',
    groupId: '04-marketing-website',
    label: 'Chiến dịch Marketing',
    description: 'Theo dõi UTM, Landing Pages, hiệu quả CTA và SEO Analytics.',
    href: '/marketing',
    iconKey: 'marketing',
    allowedRoles: ['admin', 'advisor', 'dpo', 'auditor'],
    release: 'R2',
    status: 'planned',
    featureFlag: 'm12_marketing',
    plannedWorkPackage: 'WP14',
  },
  {
    id: 'M13',
    groupId: '05-system',
    label: 'Nhân sự & phân quyền',
    description: 'Quản lý tài khoản nhân sự, thống nhất vai trò và thu hồi phiên.',
    href: '/staff',
    routeKey: 'staff',
    iconKey: 'staff',
    allowedRoles: ['admin', 'dpo', 'auditor'],
    release: 'R1',
    status: 'active',
    featureFlag: 'm13_staff',
    plannedWorkPackage: 'WP04 (Đã kích hoạt)',
  },
  {
    id: 'M14',
    groupId: '05-system',
    label: 'Bảo mật & tuân thủ',
    description: 'Quản lý Consent, xác minh Phụ huynh <18, Data Requests & Audit Log.',
    href: '/compliance',
    iconKey: 'compliance',
    allowedRoles: ['admin', 'advisor', 'dpo', 'auditor'],
    release: 'R2',
    status: 'planned',
    featureFlag: 'm14_compliance',
    plannedWorkPackage: 'WP14',
  },
  {
    id: 'M15',
    groupId: '05-system',
    label: 'Vận hành hệ thống',
    description: 'Giám sát sức khỏe dịch vụ, Database, R2 Storage, Backup & Lỗi.',
    href: '/system',
    iconKey: 'system',
    allowedRoles: ['admin', 'dpo', 'auditor'],
    release: 'R2',
    status: 'planned',
    featureFlag: 'm15_system',
    plannedWorkPackage: 'WP15',
  },
];

export interface NavigationGroupWithModules {
  group: AdminNavGroupDefinition;
  items: AdminNavModuleDefinition[];
}

export interface BreadcrumbSegment {
  label: string;
  href?: string;
}

export function canRoleAccessModule(
  role: AnyAdminRole,
  moduleDef: Pick<AdminNavModuleDefinition, 'allowedRoles'>,
): boolean {
  return moduleDef.allowedRoles.includes(normalizeAdminRole(role));
}

export function isModuleFeatureEnabled(
  moduleDef: Pick<AdminNavModuleDefinition, 'featureFlag'>,
  featureFlags: AdminFeatureFlags = ADMIN_FEATURE_FLAGS,
): boolean {
  return Boolean(featureFlags[moduleDef.featureFlag]);
}

/**
 * Only modules that are both permitted for the caller role and enabled by feature flag
 * are rendered in navigation. Unimplemented (`false` flag) routes stay hidden to prevent 404s.
 */
export function isModuleVisibleInNav(
  role: AnyAdminRole,
  moduleDef: AdminNavModuleDefinition,
  featureFlags: AdminFeatureFlags = ADMIN_FEATURE_FLAGS,
): boolean {
  return isModuleFeatureEnabled(moduleDef, featureFlags) && canRoleAccessModule(role, moduleDef);
}

export function getVisibleModulesForRole(
  role: AnyAdminRole,
  featureFlags: AdminFeatureFlags = ADMIN_FEATURE_FLAGS,
): AdminNavModuleDefinition[] {
  return ADMIN_NAV_MODULES.filter((mod) => isModuleVisibleInNav(role, mod, featureFlags));
}

export function getNavigationGroups(
  role: AnyAdminRole,
  featureFlags: AdminFeatureFlags = ADMIN_FEATURE_FLAGS,
): NavigationGroupWithModules[] {
  const sortedGroups = [...ADMIN_NAV_GROUPS].sort((a, b) => a.order - b.order);
  return sortedGroups
    .map((group) => ({
      group,
      items: ADMIN_NAV_MODULES.filter(
        (mod) => mod.groupId === group.id && isModuleVisibleInNav(role, mod, featureFlags),
      ),
    }))
    .filter((entry) => entry.items.length > 0);
}

function normalizePathname(pathname: string): string {
  const clean = pathname.split(/[?#]/u)[0]?.trim() || '/';
  if (clean.length > 1 && clean.endsWith('/')) {
    return clean.slice(0, -1);
  }
  return clean;
}

function matchesRoutePrefix(pathname: string, href: string): boolean {
  if (href === '/') {
    return pathname === '/';
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

/**
 * Resolves the most specific module for a given pathname (e.g. `/exams/reviews` matches M04
 * instead of M03 `/exams`, while `/exams/new` and `/exams/[id]/edit` stay under M03).
 */
export function resolveAdminModuleByPath(pathname: string): {
  group: AdminNavGroupDefinition;
  module: AdminNavModuleDefinition;
  childLabel?: string;
} | null {
  const cleanPath = normalizePathname(pathname);

  const candidates = [...ADMIN_NAV_MODULES]
    .filter((mod) => matchesRoutePrefix(cleanPath, mod.href))
    .sort((a, b) => b.href.length - a.href.length);

  const matched = candidates[0];
  if (!matched) {
    return null;
  }

  const group = ADMIN_NAV_GROUPS.find((g) => g.id === matched.groupId);
  if (!group) {
    return null;
  }

  const childMatch = matched.childRoutes?.find((child) => child.pattern.test(cleanPath));

  return {
    group,
    module: matched,
    ...(childMatch ? { childLabel: childMatch.label } : {}),
  };
}

export function getBreadcrumbs(pathname: string): BreadcrumbSegment[] {
  const cleanPath = normalizePathname(pathname);
  if (cleanPath === '/login') {
    return [{ label: 'Cổng Quản trị', href: '/' }, { label: 'Đăng nhập' }];
  }

  const resolved = resolveAdminModuleByPath(cleanPath);
  if (!resolved) {
    return [{ label: 'Tổng quan', href: '/' }, { label: cleanPath }];
  }

  const segments: BreadcrumbSegment[] = [
    { label: `${resolved.group.code}. ${resolved.group.label}` },
  ];

  if (resolved.childLabel) {
    segments.push({ label: resolved.module.label, href: resolved.module.href });
    segments.push({ label: resolved.childLabel });
  } else {
    segments.push({ label: resolved.module.label });
  }

  return segments;
}
