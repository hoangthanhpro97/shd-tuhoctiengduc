import 'server-only';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import {
  normalizeAdminRole,
  STAFF_CANONICAL_ROLES,
  type AdminUser,
  type StaffCanonicalRole,
} from '../roles';
import { recordAdminAuditLog } from './audit';
import { getAdminPool } from './db';
import { getAdminEnv } from './env';
import { hashStaffPassword, verifyStaffPassword } from './password';
import { createAdminSessionToken } from './session-token';

export interface StaffAccountItem {
  id: string;
  email: string;
  fullName: string;
  role: StaffCanonicalRole;
  isActive: boolean;
  tokenVersion: number;
  activeSessionCount: number;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export class StaffServiceError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'StaffServiceError';
  }
}

export const StaffLoginSchema = z
  .object({
    email: z.string().trim().email('Email đăng nhập không hợp lệ.').max(255),
    password: z.string().min(1, 'Vui lòng nhập mật khẩu.').max(200),
  })
  .strict();

export const CreateStaffUserSchema = z
  .object({
    email: z.string().trim().email('Email không hợp lệ.').max(255),
    fullName: z.string().trim().min(2, 'Họ tên tối thiểu 2 ký tự.').max(128),
    role: z.enum(STAFF_CANONICAL_ROLES as [StaffCanonicalRole, ...StaffCanonicalRole[]]),
    password: z.string().min(8, 'Mật khẩu tối thiểu 8 ký tự.').max(128),
    isActive: z.boolean().optional().default(true),
  })
  .strict();

export const UpdateStaffUserSchema = z
  .object({
    fullName: z.string().trim().min(2, 'Họ tên tối thiểu 2 ký tự.').max(128).optional(),
    role: z.enum(STAFF_CANONICAL_ROLES as [StaffCanonicalRole, ...StaffCanonicalRole[]]).optional(),
    isActive: z.boolean().optional(),
    newPassword: z.string().min(8, 'Mật khẩu mới tối thiểu 8 ký tự.').max(128).optional(),
  })
  .strict()
  .refine(
    (data) =>
      data.fullName !== undefined ||
      data.role !== undefined ||
      data.isActive !== undefined ||
      data.newPassword !== undefined,
    { message: 'Cần cung cấp ít nhất một trường cần cập nhật.' },
  );

function hashClientIp(ipRaw: string | null | undefined, pepper: string): string | null {
  const cleaned = ipRaw?.split(',')[0]?.trim();
  if (!cleaned) return null;
  return createHash('sha256').update(`${pepper}:${cleaned}`, 'utf8').digest('hex');
}

function mapStaffRow(row: {
  id: string;
  email: string;
  full_name: string;
  role: StaffCanonicalRole;
  is_active: boolean;
  token_version: number;
  active_session_count?: number;
  last_login_at: Date | string | null;
  created_at: Date | string;
  updated_at: Date | string;
}): StaffAccountItem {
  return {
    id: row.id,
    email: row.email,
    fullName: row.full_name,
    role: row.role,
    isActive: row.is_active,
    tokenVersion: Number(row.token_version ?? 1),
    activeSessionCount: Number(row.active_session_count ?? 0),
    lastLoginAt: row.last_login_at ? new Date(row.last_login_at).toISOString() : null,
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}

export async function authenticateStaffUser(input: {
  email: string;
  password: string;
  userAgent?: string | null;
  ipAddress?: string | null;
}): Promise<{ user: AdminUser; token: string }> {
  const pool = getAdminPool();
  const env = getAdminEnv();
  const normalizedEmail = input.email.trim().toLowerCase();

  const staffRes = await pool.query<{
    id: string;
    email: string;
    full_name: string;
    role: StaffCanonicalRole;
    is_active: boolean;
    password_hash: string | null;
    token_version: number;
  }>(
    `SELECT id, email, full_name, role, is_active, password_hash, token_version
       FROM staff_users
      WHERE lower(btrim(email)) = $1
      LIMIT 1`,
    [normalizedEmail],
  );

  const staff = staffRes.rows[0];
  if (!staff || !staff.is_active || !verifyStaffPassword(input.password, staff.password_hash)) {
    throw new StaffServiceError(
      401,
      'INVALID_CREDENTIALS',
      'Email hoặc mật khẩu không đúng, hoặc tài khoản đã bị vô hiệu hóa.',
    );
  }

  const ipHash = hashClientIp(input.ipAddress, env.ADMIN_SESSION_SECRET);
  const ua = input.userAgent?.slice(0, 300) ?? null;

  const sessionRes = await pool.query<{ id: string }>(
    `INSERT INTO staff_sessions (staff_user_id, token_version, user_agent, ip_hash, expires_at)
     VALUES ($1, $2, $3, $4, now() + interval '7 days')
     RETURNING id`,
    [staff.id, staff.token_version, ua, ipHash],
  );
  const sessionId = sessionRes.rows[0]?.id;
  if (!sessionId) {
    throw new StaffServiceError(500, 'SESSION_CREATE_FAILED', 'Không thể khởi tạo phiên làm việc.');
  }

  await pool.query(
    `UPDATE staff_users SET last_login_at = now(), updated_at = now() WHERE id = $1`,
    [staff.id],
  );

  const user: AdminUser = {
    staffId: staff.id,
    sessionId,
    tokenVersion: staff.token_version,
    authMode: 'staff',
    email: staff.email,
    name: staff.full_name,
    role: staff.role,
  };

  const token = createAdminSessionToken(user, env.ADMIN_SESSION_SECRET);

  await recordAdminAuditLog({
    actorEmail: user.email,
    actorRole: normalizeAdminRole(user.role),
    action: 'ADMIN_LOGIN',
    targetType: 'staff_sessions',
    targetId: sessionId,
    metadata: { mode: 'staff_password', staffId: staff.id, role: staff.role },
  }).catch(() => undefined);

  return { user, token };
}

export async function revokeCurrentStaffSession(user: AdminUser | null): Promise<void> {
  if (!user?.staffId) return;
  const pool = getAdminPool();
  if (user.sessionId) {
    await pool.query(
      `UPDATE staff_sessions
          SET revoked_at = COALESCE(revoked_at, now())
        WHERE id = $1 AND staff_user_id = $2`,
      [user.sessionId, user.staffId],
    );
  }
  await recordAdminAuditLog({
    actorEmail: user.email,
    actorRole: normalizeAdminRole(user.role),
    action: 'STAFF_LOGOUT',
    targetType: 'staff_sessions',
    targetId: user.sessionId ?? user.staffId,
    metadata: { staffId: user.staffId },
  }).catch(() => undefined);
}

export async function listStaffUsers(): Promise<StaffAccountItem[]> {
  const pool = getAdminPool();
  const res = await pool.query<{
    id: string;
    email: string;
    full_name: string;
    role: StaffCanonicalRole;
    is_active: boolean;
    token_version: number;
    active_session_count: number;
    last_login_at: Date | string | null;
    created_at: Date | string;
    updated_at: Date | string;
  }>(
    `SELECT
       su.id,
       su.email,
       su.full_name,
       su.role,
       su.is_active,
       su.token_version,
       (
         SELECT COUNT(*)::int
           FROM staff_sessions ss
          WHERE ss.staff_user_id = su.id
            AND ss.revoked_at IS NULL
            AND ss.expires_at > now()
            AND ss.token_version = su.token_version
       ) AS active_session_count,
       su.last_login_at,
       su.created_at,
       su.updated_at
     FROM staff_users su
     ORDER BY su.created_at ASC, su.email ASC`,
  );

  return res.rows.map(mapStaffRow);
}

export async function createStaffUser(
  rawInput: unknown,
  actor: AdminUser,
): Promise<StaffAccountItem> {
  const input = CreateStaffUserSchema.parse(rawInput);
  const pool = getAdminPool();
  const email = input.email.trim().toLowerCase();
  const passwordHash = hashStaffPassword(input.password);

  try {
    const res = await pool.query<{
      id: string;
      email: string;
      full_name: string;
      role: StaffCanonicalRole;
      is_active: boolean;
      token_version: number;
      last_login_at: Date | string | null;
      created_at: Date | string;
      updated_at: Date | string;
    }>(
      `INSERT INTO staff_users (email, full_name, role, is_active, password_hash, token_version)
       VALUES ($1, $2, $3, $4, $5, 1)
       RETURNING id, email, full_name, role, is_active, token_version, last_login_at, created_at, updated_at`,
      [email, input.fullName, input.role, input.isActive, passwordHash],
    );

    const created = mapStaffRow({ ...res.rows[0]!, active_session_count: 0 });

    await recordAdminAuditLog({
      actorEmail: actor.email,
      actorRole: normalizeAdminRole(actor.role),
      action: 'CREATE_STAFF_USER',
      targetType: 'staff_users',
      targetId: created.id,
      metadata: {
        email: created.email,
        role: created.role,
        isActive: created.isActive,
      },
    });

    return created;
  } catch (err) {
    const pgCode = (err as { code?: string } | null)?.code;
    if (pgCode === '23505') {
      throw new StaffServiceError(409, 'DUPLICATE_STAFF_EMAIL', 'Email nhân sự đã tồn tại.');
    }
    throw err;
  }
}

export async function updateStaffUser(
  targetId: string,
  rawInput: unknown,
  actor: AdminUser,
): Promise<StaffAccountItem> {
  const input = UpdateStaffUserSchema.parse(rawInput);
  const pool = getAdminPool();
  const existingRes = await pool.query<{
    id: string;
    email: string;
    full_name: string;
    role: StaffCanonicalRole;
    is_active: boolean;
    token_version: number;
  }>(
    `SELECT id, email, full_name, role, is_active, token_version
       FROM staff_users
      WHERE id = $1
      LIMIT 1`,
    [targetId],
  );

  const existing = existingRes.rows[0];
  if (!existing) {
    throw new StaffServiceError(404, 'NOT_FOUND', 'Không tìm thấy tài khoản nhân sự.');
  }

  const isSelf =
    (actor.staffId && actor.staffId === existing.id) ||
    actor.email.trim().toLowerCase() === existing.email.trim().toLowerCase();

  if (isSelf && input.role !== undefined && input.role !== existing.role) {
    throw new StaffServiceError(
      403,
      'SELF_ROLE_CHANGE_FORBIDDEN',
      'Không được tự thay đổi hoặc tự nâng vai trò của chính tài khoản đang đăng nhập.',
    );
  }

  if (isSelf && input.isActive === false) {
    throw new StaffServiceError(
      400,
      'CANNOT_DISABLE_SELF',
      'Không thể tự vô hiệu hóa chính tài khoản đang đăng nhập.',
    );
  }

  const nextRole = input.role ?? existing.role;
  const nextActive = input.isActive ?? existing.is_active;

  if (existing.role === 'admin' && existing.is_active && (nextRole !== 'admin' || !nextActive)) {
    const adminCountRes = await pool.query<{ active_admins: number }>(
      `SELECT COUNT(*)::int AS active_admins
         FROM staff_users
        WHERE role = 'admin' AND is_active = true`,
    );
    const activeAdmins = adminCountRes.rows[0]?.active_admins ?? 0;
    if (activeAdmins <= 1) {
      throw new StaffServiceError(
        409,
        'LAST_ACTIVE_ADMIN_PROTECTED',
        'Không thể khóa hoặc hạ vai trò của Quản trị viên (admin) hoạt động duy nhất.',
      );
    }
  }

  const roleChanged = nextRole !== existing.role;
  const locked = existing.is_active && !nextActive;
  const passwordReset = Boolean(input.newPassword);
  const mustInvalidateSessions = roleChanged || locked || passwordReset;

  const updatedPasswordHash = input.newPassword ? hashStaffPassword(input.newPassword) : null;
  const res = await pool.query<{
    id: string;
    email: string;
    full_name: string;
    role: StaffCanonicalRole;
    is_active: boolean;
    token_version: number;
    last_login_at: Date | string | null;
    created_at: Date | string;
    updated_at: Date | string;
  }>(
    `UPDATE staff_users
        SET full_name = COALESCE($2, full_name),
            role = $3,
            is_active = $4,
            password_hash = COALESCE($5, password_hash),
            token_version = CASE WHEN $6 THEN token_version + 1 ELSE token_version END,
            updated_at = now()
      WHERE id = $1
      RETURNING id, email, full_name, role, is_active, token_version, last_login_at, created_at, updated_at`,
    [
      targetId,
      input.fullName ?? null,
      nextRole,
      nextActive,
      updatedPasswordHash,
      mustInvalidateSessions,
    ],
  );

  if (mustInvalidateSessions) {
    await pool.query(
      `UPDATE staff_sessions
          SET revoked_at = COALESCE(revoked_at, now())
        WHERE staff_user_id = $1 AND revoked_at IS NULL`,
      [targetId],
    );
  }

  const updated = mapStaffRow({ ...res.rows[0]!, active_session_count: 0 });

  await recordAdminAuditLog({
    actorEmail: actor.email,
    actorRole: normalizeAdminRole(actor.role),
    action: 'UPDATE_STAFF_USER',
    targetType: 'staff_users',
    targetId: updated.id,
    metadata: {
      previousRole: existing.role,
      nextRole: updated.role,
      previousActive: existing.is_active,
      nextActive: updated.isActive,
      passwordReset,
      sessionsRevoked: mustInvalidateSessions,
    },
  });

  return updated;
}

export async function revokeAllStaffSessions(
  targetId: string,
  actor: AdminUser,
): Promise<{ id: string; email: string; tokenVersion: number; revokedSessions: number }> {
  const pool = getAdminPool();
  const userRes = await pool.query<{ id: string; email: string; token_version: number }>(
    `UPDATE staff_users
        SET token_version = token_version + 1,
            updated_at = now()
      WHERE id = $1
      RETURNING id, email, token_version`,
    [targetId],
  );

  const row = userRes.rows[0];
  if (!row) {
    throw new StaffServiceError(404, 'NOT_FOUND', 'Không tìm thấy tài khoản nhân sự.');
  }

  const revokeRes = await pool.query(
    `UPDATE staff_sessions
        SET revoked_at = COALESCE(revoked_at, now())
      WHERE staff_user_id = $1 AND revoked_at IS NULL`,
    [targetId],
  );

  const revokedCount = revokeRes.rowCount ?? 0;

  await recordAdminAuditLog({
    actorEmail: actor.email,
    actorRole: normalizeAdminRole(actor.role),
    action: 'REVOKE_STAFF_SESSIONS',
    targetType: 'staff_users',
    targetId: row.id,
    metadata: {
      targetEmail: row.email,
      newTokenVersion: row.token_version,
      revokedSessions: revokedCount,
    },
  });

  return {
    id: row.id,
    email: row.email,
    tokenVersion: row.token_version,
    revokedSessions: revokedCount,
  };
}
