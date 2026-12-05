import { normalizeAdminRole, type AnyAdminRole, type StaffCanonicalRole } from './roles';

export type AdminPermission =
  | 'dashboard:read'
  | 'catalog:manage'
  | 'exams:read'
  | 'exams:edit'
  | 'exams:approve'
  | 'exams:publish'
  | 'exams:delete_published'
  | 'lessons:manage'
  | 'media:presign'
  | 'students:read'
  | 'leads:read'
  | 'leads:reveal_phone'
  | 'leads:sync_crm'
  | 'gift_codes:read'
  | 'gift_codes:write'
  | 'settings:read'
  | 'settings:write'
  | 'marketing:manage'
  | 'staff:read'
  | 'staff:manage'
  | 'compliance:read'
  | 'compliance:manage'
  | 'audit:read'
  | 'system:read';

const ALL_ADMIN_PERMISSIONS: readonly AdminPermission[] = [
  'dashboard:read',
  'catalog:manage',
  'exams:read',
  'exams:edit',
  'exams:approve',
  'exams:publish',
  'exams:delete_published',
  'lessons:manage',
  'media:presign',
  'students:read',
  'leads:read',
  'leads:reveal_phone',
  'leads:sync_crm',
  'gift_codes:read',
  'gift_codes:write',
  'settings:read',
  'settings:write',
  'marketing:manage',
  'staff:read',
  'staff:manage',
  'compliance:read',
  'compliance:manage',
  'audit:read',
  'system:read',
];

/**
 * Authoritative RBAC permission mapping matching `docs/admin/PERMISSION_MATRIX.md`.
 */
export const ROLE_PERMISSIONS: Record<StaffCanonicalRole, readonly AdminPermission[]> = {
  admin: ALL_ADMIN_PERMISSIONS,
  teacher: [
    'dashboard:read',
    'catalog:manage',
    'exams:read',
    'exams:edit',
    'exams:approve',
    'lessons:manage',
    'media:presign',
    'students:read',
  ],
  advisor: [
    'dashboard:read',
    'students:read',
    'leads:read',
    'leads:reveal_phone',
    'leads:sync_crm',
    'gift_codes:read',
    'compliance:read',
  ],
  dpo: [
    'dashboard:read',
    'students:read',
    'leads:read',
    'leads:reveal_phone',
    'compliance:read',
    'compliance:manage',
    'audit:read',
    'staff:read',
    'system:read',
  ],
  auditor: [
    'dashboard:read',
    'exams:read',
    'students:read',
    'leads:read',
    'gift_codes:read',
    'settings:read',
    'staff:read',
    'compliance:read',
    'audit:read',
    'system:read',
  ],
};

export function hasPermission(role: AnyAdminRole, permission: AdminPermission): boolean {
  const canonical = normalizeAdminRole(role);
  return ROLE_PERMISSIONS[canonical].includes(permission);
}

export function hasAnyPermission(
  role: AnyAdminRole,
  permissions: readonly AdminPermission[],
): boolean {
  return permissions.some((permission) => hasPermission(role, permission));
}

export function getPermissionsForRole(role: AnyAdminRole): readonly AdminPermission[] {
  return ROLE_PERMISSIONS[normalizeAdminRole(role)];
}
