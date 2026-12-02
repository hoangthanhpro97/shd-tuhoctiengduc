export type AdminRole = 'super_admin' | 'teacher' | 'consultant';

export type AdminRouteKey = 'dashboard' | 'leads' | 'settings' | 'exams' | 'gift-codes';

export interface AdminUser {
  email: string;
  name: string;
  role: AdminRole;
}

export interface RoleDefinition {
  role: AdminRole;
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

export const ADMIN_ROLE_DEFINITIONS: Record<AdminRole, RoleDefinition> = {
  super_admin: {
    role: 'super_admin',
    label: 'Quản trị viên',
    description: 'Toàn quyền Dashboard, Lead CRM, Cấu hình Banner, Soạn/Xuất bản Đề, Upload Audio R2 & Gift Code.',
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
    label: 'Giảng viên',
    description: 'Xem KPI học thuật, soạn/kiểm định/duyệt đề thi B1 & B2 và upload audio. Bị chặn Lead, Banner & Gift Code.',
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
    label: 'Tư vấn viên',
    description: 'Xem KPI, xử lý Lead CRM và tra cứu Gift Code cấp cho học viên. Bị chặn chỉnh sửa hệ thống & Ngân hàng Đề.',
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

export function canAccessRoute(role: AdminRole, routeKey: AdminRouteKey): boolean {
  return ADMIN_ROLE_DEFINITIONS[role].allowedRoutes.includes(routeKey);
}
