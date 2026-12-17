import { normalizeAdminRole, type AnyAdminRole, type StaffCanonicalRole } from './roles';

export type AdminPermission =
  | 'dashboard:read'
  | 'catalog:read'
  | 'catalog:manage'
  | 'exams:read'
  | 'exams:edit'
  | 'exams:approve'
  | 'exams:publish'
  | 'exams:delete_published'
  | 'lessons:read'
  | 'lessons:manage'
  | 'media:read'
  | 'media:presign'
  | 'media:manage'
  | 'students:read'
  | 'students:manage'
  | 'leads:read'
  | 'leads:manage'
  | 'leads:revoke_consent'
  | 'leads:reveal_phone'
  | 'leads:sync_crm'
  | 'gift_codes:read'
  | 'gift_codes:write'
  | 'settings:read'
  | 'settings:write'
  | 'marketing:read'
  | 'marketing:manage'
  | 'staff:read'
  | 'staff:manage'
  | 'compliance:read'
  | 'compliance:manage'
  | 'audit:read'
  | 'system:read';

const ALL_ADMIN_PERMISSIONS: readonly AdminPermission[] = [
  'dashboard:read',
  'catalog:read',
  'catalog:manage',
  'exams:read',
  'exams:edit',
  'exams:approve',
  'exams:publish',
  'exams:delete_published',
  'lessons:read',
  'lessons:manage',
  'media:read',
  'media:presign',
  'media:manage',
  'students:read',
  'students:manage',
  'leads:read',
  'leads:manage',
  'leads:revoke_consent',
  'leads:reveal_phone',
  'leads:sync_crm',
  'gift_codes:read',
  'gift_codes:write',
  'settings:read',
  'settings:write',
  'marketing:read',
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
    'catalog:read',
    'catalog:manage',
    'exams:read',
    'exams:edit',
    'exams:approve',
    'lessons:read',
    'lessons:manage',
    'media:read',
    'media:presign',
    'media:manage',
    'students:read',
  ],
  advisor: [
    'dashboard:read',
    'students:read',
    'leads:read',
    'leads:manage',
    'leads:revoke_consent',
    'leads:reveal_phone',
    'leads:sync_crm',
    'gift_codes:read',
    'marketing:read',
    'compliance:read',
  ],
  dpo: [
    'dashboard:read',
    'students:read',
    'leads:read',
    'leads:revoke_consent',
    'leads:reveal_phone',
    'compliance:read',
    'compliance:manage',
    'audit:read',
    'staff:read',
    'system:read',
  ],
  auditor: [
    'dashboard:read',
    'catalog:read',
    'exams:read',
    'lessons:read',
    'media:read',
    'students:read',
    'leads:read',
    'gift_codes:read',
    'settings:read',
    'marketing:read',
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
