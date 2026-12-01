export type AdminRole = 'super_admin' | 'teacher' | 'consultant';

export type AdminRouteKey = 'dashboard' | 'leads' | 'settings' | 'exams';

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
}

export const ADMIN_ROLE_DEFINITIONS: Record<AdminRole, RoleDefinition> = {
  super_admin: {
    role: 'super_admin',
    label: 'Quản trị viên',
    description: 'Toàn quyền Dashboard, Lead CRM, Cấu hình Banner, Ngân hàng Đề, xem SĐT & toàn bộ Audit Log.',
    defaultUser: {
      email: 'admin@shd.edu.vn',
      name: 'Nguyễn Quản Trị',
      role: 'super_admin',
    },
    allowedRoutes: ['dashboard', 'leads', 'settings', 'exams'],
    canRevealPhone: true,
    canViewFullPhoneDirectly: true,
    canSyncCrm: true,
    canEditSettings: true,
  },
  teacher: {
    role: 'teacher',
    label: 'Giảng viên',
    description: 'Xem KPI học thuật, câu hỏi hay sai và danh sách Ngân hàng Đề. Bị chặn Lead & Cài đặt hệ thống.',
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
  },
  consultant: {
    role: 'consultant',
    label: 'Tư vấn viên',
    description: 'Xem KPI chuyển đổi & xử lý Lead CRM. SĐT mặc định che ẩn, mở khóa SĐT sẽ ghi Audit Log.',
    defaultUser: {
      email: 'tuvan@shd.edu.vn',
      name: 'Lê Tư Vấn SHD',
      role: 'consultant',
    },
    allowedRoutes: ['dashboard', 'leads'],
    canRevealPhone: true,
    canViewFullPhoneDirectly: false,
    canSyncCrm: true,
    canEditSettings: false,
  },
};

export function isAdminRole(value: unknown): value is AdminRole {
  return value === 'super_admin' || value === 'teacher' || value === 'consultant';
}

export function canAccessRoute(role: AdminRole, routeKey: AdminRouteKey): boolean {
  return ADMIN_ROLE_DEFINITIONS[role].allowedRoutes.includes(routeKey);
}
