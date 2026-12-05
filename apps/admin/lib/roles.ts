/**
 * Temporary compatibility layer preserving existing runtime roles (`super_admin`, `teacher`,
 * `consultant`) while introducing target canonical roles from `staff_users`
 * (`admin`, `teacher`, `advisor`, `dpo`, `auditor`) ahead of WP04 / M13 Staff Auth.
 */
export type AdminRole = 'super_admin' | 'teacher' | 'consultant';

export type StaffCanonicalRole = 'admin' | 'teacher' | 'advisor' | 'dpo' | 'auditor';

export type AnyAdminRole = AdminRole | StaffCanonicalRole;

export type AdminRouteKey = 'dashboard' | 'leads' | 'settings' | 'exams' | 'gift-codes';

export interface AdminUser {
  email: string;
  name: string;
  role: AdminRole;
}

export interface RoleDefinition {
  role: AdminRole;
  canonicalRole: StaffCanonicalRole;
  label: string;
  description: string;
  defaultUser: AdminUser;
  allowedRoutes: AdminRouteKey[];
  canRevealPhone: boolean;
  canViewFullPhoneDirectly: boolean;
  canSyncCrm: boolean;
  canEditSettings: boolean;
  canManageGiftCodes: boolean;
  canPublishExams: boolean;
}

export interface StaffRoleMeta {
  role: StaffCanonicalRole;
  label: string;
  description: string;
  legacyAlias: AdminRole | null;
  allowedRouteKeys: readonly AdminRouteKey[];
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
    allowedRouteKeys: ['dashboard', 'leads', 'settings', 'exams', 'gift-codes'],
  },
  teacher: {
    role: 'teacher',
    label: 'Giảng viên',
    description:
      'Xem KPI học thuật, Danh mục, Soạn/kiểm định/duyệt đề thi B1 & B2, Bài học & Audio. Bị chặn PII Lead, CMS Website & Gift Code.',
    legacyAlias: 'teacher',
    allowedRouteKeys: ['dashboard', 'exams'],
  },
  advisor: {
    role: 'advisor',
    label: 'Tư vấn viên',
    description:
      'Xem KPI, xử lý Lead Lifecycle/CRM, mở khóa SĐT có Audit và tra cứu Gift Code. Bị chặn soạn đề & cấu hình Website.',
    legacyAlias: 'consultant',
    allowedRouteKeys: ['dashboard', 'leads', 'gift-codes'],
  },
  dpo: {
    role: 'dpo',
    label: 'Chuyên trách Bảo mật Dữ liệu (DPO)',
    description:
      'Giám sát Consent, xác minh Phụ huynh <18, xử lý yêu cầu dữ liệu cá nhân & Audit Log tuân thủ Luật 91/2025/QH15.',
    legacyAlias: null,
    allowedRouteKeys: ['dashboard', 'leads'],
  },
  auditor: {
    role: 'auditor',
    label: 'Kiểm toán Nội bộ (Read-only)',
    description:
      'Chỉ đọc KPI, Nhật ký kiểm toán, Tuân thủ, Sức khỏe hệ thống và Danh mục nội dung; không chỉnh sửa hay mở khóa SĐT hàng loạt.',
    legacyAlias: null,
    allowedRouteKeys: ['dashboard', 'leads', 'exams', 'gift-codes', 'settings'],
  },
};

export const ADMIN_ROLE_DEFINITIONS: Record<AdminRole, RoleDefinition> = {
  super_admin: {
    role: 'super_admin',
    canonicalRole: 'admin',
    label: STAFF_ROLE_DEFINITIONS.admin.label,
    description:
      'Toàn quyền Dashboard, Lead CRM, Cấu hình Banner, Soạn/Xuất bản Đề, Upload Audio R2 & Gift Code.',
    defaultUser: {
      email: 'admin@shd.edu.vn',
      name: 'Nguyễn Quản Trị',
      role: 'super_admin',
    },
    allowedRoutes: ['dashboard', 'leads', 'settings', 'exams', 'gift-codes'],
    canRevealPhone: true,
    canViewFullPhoneDirectly: true,
    canSyncCrm: true,
    canEditSettings: true,
    canManageGiftCodes: true,
    canPublishExams: true,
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
    },
    allowedRoutes: ['dashboard', 'exams'],
    canRevealPhone: false,
    canViewFullPhoneDirectly: false,
    canSyncCrm: false,
    canEditSettings: false,
    canManageGiftCodes: false,
    canPublishExams: false,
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
    },
    allowedRoutes: ['dashboard', 'leads', 'gift-codes'],
    canRevealPhone: true,
    canViewFullPhoneDirectly: false,
    canSyncCrm: true,
    canEditSettings: false,
    canManageGiftCodes: false,
    canPublishExams: false,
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

export function normalizeAdminRole(role: AnyAdminRole): StaffCanonicalRole {
  return ROLE_ALIAS_MAP[role];
}

export function toLegacyRuntimeRole(role: AnyAdminRole): AdminRole | null {
  return isAdminRole(role) ? role : CANONICAL_TO_LEGACY_MAP[role];
}

export function getRoleDisplayMeta(role: AnyAdminRole): StaffRoleMeta {
  return STAFF_ROLE_DEFINITIONS[normalizeAdminRole(role)];
}

export function canAccessRoute(role: AnyAdminRole, routeKey: AdminRouteKey): boolean {
  return STAFF_ROLE_DEFINITIONS[normalizeAdminRole(role)].allowedRouteKeys.includes(routeKey);
}
