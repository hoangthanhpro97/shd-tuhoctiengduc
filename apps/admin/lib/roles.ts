/**
 * Canonical staff_users roles (`admin`, `teacher`, `advisor`, `dpo`, `auditor`)
 * with backward compatibility for legacy demo session cookies (`super_admin`, `consultant`).
 */
export type AdminRole = 'super_admin' | 'teacher' | 'consultant';

export type StaffCanonicalRole = 'admin' | 'teacher' | 'advisor' | 'dpo' | 'auditor';

export type AnyAdminRole = AdminRole | StaffCanonicalRole;

export type AdminRouteKey =
  | 'dashboard'
  | 'catalog'
  | 'leads'
  | 'settings'
  | 'exams'
  | 'reviews'
  | 'lessons'
  | 'media'
  | 'students'
  | 'gift-codes'
  | 'staff';

export const STAFF_CANONICAL_ROLES: readonly StaffCanonicalRole[] = [
  'admin',
  'teacher',
  'advisor',
  'dpo',
  'auditor',
];

export interface AdminUser {
  email: string;
  name: string;
  role: AnyAdminRole;
  staffId?: string;
  sessionId?: string;
  tokenVersion?: number;
  authMode?: 'staff' | 'demo';
}

export interface RoleCapabilities {
  role: AnyAdminRole;
  canonicalRole: StaffCanonicalRole;
  label: string;
  description: string;
  allowedRoutes: readonly AdminRouteKey[];
  canRevealPhone: boolean;
  canViewFullPhoneDirectly: boolean;
  canSyncCrm: boolean;
  canEditSettings: boolean;
  canManageGiftCodes: boolean;
  canPublishExams: boolean;
  canManageStaff: boolean;
}

export interface RoleDefinition extends RoleCapabilities {
  role: AdminRole;
  defaultUser: AdminUser;
  allowedRoutes: AdminRouteKey[];
}

export interface StaffRoleMeta {
  role: StaffCanonicalRole;
  label: string;
  description: string;
  legacyAlias: AdminRole | null;
  allowedRouteKeys: readonly AdminRouteKey[];
  canRevealPhone: boolean;
  canViewFullPhoneDirectly: boolean;
  canSyncCrm: boolean;
  canEditSettings: boolean;
  canManageGiftCodes: boolean;
  canPublishExams: boolean;
  canManageStaff: boolean;
}

const ROLE_ALIAS_MAP: Record<AnyAdminRole, StaffCanonicalRole> = {
  super_admin: 'admin',
  admin: 'admin',
  teacher: 'teacher',
  consultant: 'advisor',
  advisor: 'advisor',
  dpo: 'dpo',
  auditor: 'auditor',
};

const CANONICAL_TO_LEGACY_MAP: Record<StaffCanonicalRole, AdminRole | null> = {
  admin: 'super_admin',
  teacher: 'teacher',
  advisor: 'consultant',
  dpo: null,
  auditor: null,
};

export const STAFF_ROLE_DEFINITIONS: Record<StaffCanonicalRole, StaffRoleMeta> = {
  admin: {
    role: 'admin',
    label: 'Quản trị viên',
    description:
      'Toàn quyền điều hành KPI, Nhân sự/RBAC, Xuất bản Đề, Lead CRM, Gift Code, Website CMS & Hệ thống.',
    legacyAlias: 'super_admin',
    allowedRouteKeys: ['dashboard', 'catalog', 'leads', 'settings', 'exams', 'reviews', 'lessons', 'media', 'students', 'gift-codes', 'staff'],
    canRevealPhone: true,
    canViewFullPhoneDirectly: true,
    canSyncCrm: true,
    canEditSettings: true,
    canManageGiftCodes: true,
    canPublishExams: true,
    canManageStaff: true,
  },
  teacher: {
    role: 'teacher',
    label: 'Giảng viên',
    description:
      'Xem KPI học thuật, Danh mục, Soạn/kiểm định/duyệt đề thi B1 & B2, Bài học & Audio. Bị chặn PII Lead, CMS Website & Gift Code.',
    legacyAlias: 'teacher',
    allowedRouteKeys: ['dashboard', 'catalog', 'exams', 'reviews', 'lessons', 'media', 'students'],
    canRevealPhone: false,
    canViewFullPhoneDirectly: false,
    canSyncCrm: false,
    canEditSettings: false,
    canManageGiftCodes: false,
    canPublishExams: false,
    canManageStaff: false,
  },
  advisor: {
    role: 'advisor',
    label: 'Tư vấn viên',
    description:
      'Xem KPI, xử lý Lead Lifecycle/CRM, mở khóa SĐT có Audit và tra cứu Gift Code. Bị chặn soạn đề, CMS Website & Nhân sự.',
    legacyAlias: 'consultant',
    allowedRouteKeys: ['dashboard', 'students', 'leads', 'gift-codes'],
    canRevealPhone: true,
    canViewFullPhoneDirectly: false,
    canSyncCrm: true,
    canEditSettings: false,
    canManageGiftCodes: false,
    canManageStaff: false,
    canPublishExams: false,
  },
  dpo: {
    role: 'dpo',
    label: 'Chuyên trách Bảo mật Dữ liệu (DPO)',
    description:
      'Giám sát Consent, xác minh Phụ huynh <18, Lead/Audit Log tuân thủ Luật 91/2025/QH15. Chỉ đọc nhân sự, bị chặn soạn đề & chỉnh CMS.',
    legacyAlias: null,
    allowedRouteKeys: ['dashboard', 'students', 'leads', 'staff'],
    canRevealPhone: true,
    canViewFullPhoneDirectly: false,
    canSyncCrm: false,
    canEditSettings: false,
    canManageGiftCodes: false,
    canPublishExams: false,
    canManageStaff: false,
  },
  auditor: {
    role: 'auditor',
    label: 'Kiểm toán Nội bộ (Read-only)',
    description:
      'Chỉ đọc KPI, Nhật ký kiểm toán, Danh mục đề, Nhân sự & Danh sách Lead masked; không chỉnh sửa hay mở khóa SĐT.',
    legacyAlias: null,
    allowedRouteKeys: ['dashboard', 'catalog', 'leads', 'exams', 'reviews', 'lessons', 'media', 'students', 'gift-codes', 'settings', 'staff'],
    canRevealPhone: false,
    canViewFullPhoneDirectly: false,
    canSyncCrm: false,
    canEditSettings: false,
    canManageGiftCodes: false,
    canPublishExams: false,
    canManageStaff: false,
  },
};

export const ADMIN_ROLE_DEFINITIONS: Record<AdminRole, RoleDefinition> = {
  super_admin: {
    role: 'super_admin',
    canonicalRole: 'admin',
    label: STAFF_ROLE_DEFINITIONS.admin.label,
    description:
      'Toàn quyền Dashboard, Lead CRM, Cấu hình Banner, Soạn/Xuất bản Đề, Upload Audio R2, Gift Code & Nhân sự.',
    defaultUser: {
      email: 'admin@shd.edu.vn',
      name: 'Nguyễn Quản Trị',
      role: 'super_admin',
      authMode: 'demo',
    },
    allowedRoutes: [...STAFF_ROLE_DEFINITIONS.admin.allowedRouteKeys],
    canRevealPhone: true,
    canViewFullPhoneDirectly: true,
    canSyncCrm: true,
    canEditSettings: true,
    canManageGiftCodes: true,
    canPublishExams: true,
    canManageStaff: true,
  },
  teacher: {
    role: 'teacher',
    canonicalRole: 'teacher',
    label: STAFF_ROLE_DEFINITIONS.teacher.label,
    description:
      'Xem KPI học thuật, soạn/kiểm định/duyệt đề thi B1 & B2 và upload audio. Bị chặn Lead, Banner & Gift Code.',
    defaultUser: {
      email: 'giangvien@shd.edu.vn',
      name: 'ThS. Trần Học Thuật',
      role: 'teacher',
      authMode: 'demo',
    },
    allowedRoutes: [...STAFF_ROLE_DEFINITIONS.teacher.allowedRouteKeys],
    canRevealPhone: false,
    canViewFullPhoneDirectly: false,
    canSyncCrm: false,
    canEditSettings: false,
    canManageGiftCodes: false,
    canPublishExams: false,
    canManageStaff: false,
  },
  consultant: {
    role: 'consultant',
    canonicalRole: 'advisor',
    label: STAFF_ROLE_DEFINITIONS.advisor.label,
    description:
      'Xem KPI, xử lý Lead CRM và tra cứu Gift Code cấp cho học viên. Bị chặn chỉnh sửa hệ thống & Ngân hàng Đề.',
    defaultUser: {
      email: 'tuvan@shd.edu.vn',
      name: 'Lê Tư Vấn SHD',
      role: 'consultant',
      authMode: 'demo',
    },
    allowedRoutes: [...STAFF_ROLE_DEFINITIONS.advisor.allowedRouteKeys],
    canRevealPhone: true,
    canViewFullPhoneDirectly: false,
    canSyncCrm: true,
    canEditSettings: false,
    canManageGiftCodes: false,
    canPublishExams: false,
    canManageStaff: false,
  },
};

export function isAdminRole(value: unknown): value is AdminRole {
  return value === 'super_admin' || value === 'teacher' || value === 'consultant';
}

export function isStaffCanonicalRole(value: unknown): value is StaffCanonicalRole {
  return (
    value === 'admin' ||
    value === 'teacher' ||
    value === 'advisor' ||
    value === 'dpo' ||
    value === 'auditor'
  );
}

export function isAnyAdminRole(value: unknown): value is AnyAdminRole {
  return isAdminRole(value) || isStaffCanonicalRole(value);
}

export function normalizeAdminRole(role: AnyAdminRole): StaffCanonicalRole {
  return ROLE_ALIAS_MAP[role];
}

export function toLegacyRuntimeRole(role: AnyAdminRole): AdminRole | null {
  return isAdminRole(role) ? role : CANONICAL_TO_LEGACY_MAP[role];
}

export function getRoleDisplayMeta(role: AnyAdminRole): StaffRoleMeta {
  return STAFF_ROLE_DEFINITIONS[normalizeAdminRole(role)];
}

export function getRoleCapabilities(role: AnyAdminRole): RoleCapabilities {
  const meta = STAFF_ROLE_DEFINITIONS[normalizeAdminRole(role)];
  return {
    role,
    canonicalRole: meta.role,
    label: meta.label,
    description: meta.description,
    allowedRoutes: meta.allowedRouteKeys,
    canRevealPhone: meta.canRevealPhone,
    canViewFullPhoneDirectly: meta.canViewFullPhoneDirectly,
    canSyncCrm: meta.canSyncCrm,
    canEditSettings: meta.canEditSettings,
    canManageGiftCodes: meta.canManageGiftCodes,
    canPublishExams: meta.canPublishExams,
    canManageStaff: meta.canManageStaff,
  };
}

export function canAccessRoute(role: AnyAdminRole, routeKey: AdminRouteKey): boolean {
  return STAFF_ROLE_DEFINITIONS[normalizeAdminRole(role)].allowedRouteKeys.includes(routeKey);
}
