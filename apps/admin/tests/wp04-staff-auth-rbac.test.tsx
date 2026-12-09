import { NextRequest } from 'next/server';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ADMIN_ROLE_DEFINITIONS, STAFF_CANONICAL_ROLES, type StaffCanonicalRole } from '../lib/roles';
import { getPermissionsForRole, hasPermission } from '../lib/permissions';
import { hashStaffPassword, verifyStaffPassword } from '../lib/server/password';
import { ADMIN_SESSION_COOKIE, createAdminSessionToken } from '../lib/server/session-token';
import { DemoLoginClient } from '../components/DemoLoginClient';
import { StaffClient } from '../components/StaffClient';

vi.mock('server-only', () => ({}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/staff',
}));

interface MockStaffRow {
  id: string;
  email: string;
  full_name: string;
  role: StaffCanonicalRole;
  is_active: boolean;
  password_hash: string | null;
  token_version: number;
  last_login_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

interface MockSessionRow {
  id: string;
  staff_user_id: string;
  token_version: number;
  revoked_at: Date | null;
  expires_at: Date;
}

const mockStaffStore = new Map<string, MockStaffRow>();
const mockSessionStore = new Map<string, MockSessionRow>();
const mockRecordAudit = vi.fn().mockResolvedValue({});

let idCounter = 0;
function nextUuid(prefix: number): string {
  idCounter += 1;
  return `00000000-0000-4000-${String(8000 + (prefix % 1000)).padStart(4, '0')}-${String(idCounter).padStart(12, '0')}`;
}

const mockAdminQuery = vi.fn(async (sql: string, params: unknown[] = []) => {
  const normalizedSql = sql.replace(/\s+/g, ' ').trim();

  if (normalizedSql.includes('FROM staff_users su LEFT JOIN staff_sessions ss')) {
    const staffId = String(params[0] ?? '');
    const sessionId = params[1] ? String(params[1]) : null;
    const staff = mockStaffStore.get(staffId);
    if (!staff) {
      return { rows: [], rowCount: 0 };
    }
    const session = sessionId ? mockSessionStore.get(sessionId) : undefined;
    const validSession = session && session.staff_user_id === staff.id ? session : undefined;
    return {
      rows: [
        {
          id: staff.id,
          email: staff.email,
          full_name: staff.full_name,
          role: staff.role,
          is_active: staff.is_active,
          token_version: staff.token_version,
          session_id: validSession?.id ?? null,
          revoked_at: validSession?.revoked_at ?? null,
          expires_at: validSession?.expires_at ?? null,
        },
      ],
      rowCount: 1,
    };
  }

  if (normalizedSql.includes('WHERE lower(btrim(email)) = $1')) {
    const email = String(params[0] ?? '').trim().toLowerCase();
    const found = [...mockStaffStore.values()].find((u) => u.email.toLowerCase() === email);
    return { rows: found ? [found] : [], rowCount: found ? 1 : 0 };
  }

  if (normalizedSql.startsWith('INSERT INTO staff_sessions')) {
    const sessionId = nextUuid(2000);
    const row: MockSessionRow = {
      id: sessionId,
      staff_user_id: String(params[0]),
      token_version: Number(params[1]),
      revoked_at: null,
      expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    };
    mockSessionStore.set(sessionId, row);
    return { rows: [{ id: sessionId }], rowCount: 1 };
  }

  if (normalizedSql.startsWith('UPDATE staff_users SET last_login_at')) {
    const staff = mockStaffStore.get(String(params[0]));
    if (staff) {
      staff.last_login_at = new Date();
      staff.updated_at = new Date();
    }
    return { rows: [], rowCount: staff ? 1 : 0 };
  }

  if (normalizedSql.includes('FROM staff_users su ORDER BY')) {
    const rows = [...mockStaffStore.values()].map((u) => {
      const activeCount = [...mockSessionStore.values()].filter(
        (s) => s.staff_user_id === u.id && s.revoked_at === null && s.expires_at.getTime() > Date.now(),
      ).length;
      return {
        ...u,
        active_session_count: activeCount,
      };
    });
    return { rows, rowCount: rows.length };
  }

  if (normalizedSql.startsWith('INSERT INTO staff_users')) {
    const email = String(params[0]);
    if ([...mockStaffStore.values()].some((u) => u.email.toLowerCase() === email.toLowerCase())) {
      const dupErr = Object.assign(new Error('duplicate key value violates unique constraint'), {
        code: '23505',
      });
      throw dupErr;
    }
    const now = new Date();
    const created: MockStaffRow = {
      id: nextUuid(1000),
      email,
      full_name: String(params[1]),
      role: params[2] as StaffCanonicalRole,
      is_active: Boolean(params[3]),
      password_hash: String(params[4]),
      token_version: 1,
      last_login_at: null,
      created_at: now,
      updated_at: now,
    };
    mockStaffStore.set(created.id, created);
    return { rows: [created], rowCount: 1 };
  }

  if (
    normalizedSql.startsWith(
      'SELECT id, email, full_name, role, is_active, token_version FROM staff_users WHERE id = $1',
    )
  ) {
    const staff = mockStaffStore.get(String(params[0]));
    return { rows: staff ? [staff] : [], rowCount: staff ? 1 : 0 };
  }

  if (normalizedSql.includes("WHERE role = 'admin' AND is_active = true")) {
    const activeAdmins = [...mockStaffStore.values()].filter(
      (u) => u.role === 'admin' && u.is_active,
    ).length;
    return { rows: [{ active_admins: activeAdmins }], rowCount: 1 };
  }

  if (normalizedSql.startsWith('UPDATE staff_users SET full_name = COALESCE')) {
    const id = String(params[0]);
    const existing = mockStaffStore.get(id);
    if (!existing) return { rows: [], rowCount: 0 };
    if (params[1] !== null && params[1] !== undefined) existing.full_name = String(params[1]);
    existing.role = params[2] as StaffCanonicalRole;
    existing.is_active = Boolean(params[3]);
    if (params[4] !== null && params[4] !== undefined) existing.password_hash = String(params[4]);
    if (params[5] === true) existing.token_version += 1;
    existing.updated_at = new Date();
    return { rows: [existing], rowCount: 1 };
  }

  if (normalizedSql.startsWith('UPDATE staff_users SET token_version = token_version + 1')) {
    const id = String(params[0]);
    const existing = mockStaffStore.get(id);
    if (!existing) return { rows: [], rowCount: 0 };
    existing.token_version += 1;
    existing.updated_at = new Date();
    return {
      rows: [{ id: existing.id, email: existing.email, token_version: existing.token_version }],
      rowCount: 1,
    };
  }

  if (normalizedSql.startsWith('UPDATE staff_sessions SET revoked_at = COALESCE')) {
    if (normalizedSql.includes('WHERE id = $1 AND staff_user_id = $2')) {
      const sess = mockSessionStore.get(String(params[0]));
      if (sess && sess.staff_user_id === String(params[1])) {
        sess.revoked_at ??= new Date();
        return { rows: [], rowCount: 1 };
      }
      return { rows: [], rowCount: 0 };
    }
    const staffId = String(params[0]);
    let count = 0;
    for (const sess of mockSessionStore.values()) {
      if (sess.staff_user_id === staffId && sess.revoked_at === null) {
        sess.revoked_at = new Date();
        count += 1;
      }
    }
    return { rows: [], rowCount: count };
  }

  return { rows: [], rowCount: 0 };
});

vi.mock('../lib/server/db', () => ({
  getAdminPool: () => ({
    query: mockAdminQuery,
  }),
}));

vi.mock('../lib/server/audit', () => ({
  recordAdminAuditLog: mockRecordAudit,
  listAdminAuditLogs: vi.fn().mockResolvedValue([]),
}));

function seedStaffAccount(role: StaffCanonicalRole, suffix = 'primary'): MockStaffRow {
  const id = nextUuid(100);
  const now = new Date();
  const row: MockStaffRow = {
    id,
    email: `${role}.${suffix}@shd.edu.vn`,
    full_name: `SHD ${role.toUpperCase()}`,
    role,
    is_active: true,
    password_hash: hashStaffPassword('StrongPass#2026'),
    token_version: 1,
    last_login_at: null,
    created_at: now,
    updated_at: now,
  };
  mockStaffStore.set(id, row);
  return row;
}

function issueCookieForStaff(row: MockStaffRow): string {
  const sessionId = nextUuid(3000);
  mockSessionStore.set(sessionId, {
    id: sessionId,
    staff_user_id: row.id,
    token_version: row.token_version,
    revoked_at: null,
    expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
  });
  const token = createAdminSessionToken(
    {
      staffId: row.id,
      sessionId,
      tokenVersion: row.token_version,
      authMode: 'staff',
      email: row.email,
      name: row.full_name,
      role: row.role,
    },
    process.env.ADMIN_SESSION_SECRET!,
    60_000,
  );
  return `${ADMIN_SESSION_COOKIE}=${token}`;
}

function buildStaffRequest(url: string, method: string, cookie: string | null, body?: unknown): NextRequest {
  return new NextRequest(url, {
    method,
    headers: {
      ...(cookie ? { cookie } : {}),
      ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

describe('@shd/admin WP04 Real Staff Auth, Sessions & 5-Role RBAC (M13)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockStaffStore.clear();
    mockSessionStore.clear();
    idCounter = 0;

    Reflect.set(process.env, 'NODE_ENV', 'test');
    process.env.DATABASE_URL = 'postgresql://user:pass@localhost:5432/testdb';
    process.env.ADMIN_SESSION_SECRET = 'unit-test-admin-secret-key-min-32-chars';
    process.env.SHD_RUNTIME_STAGE = 'test';
    process.env.ALLOW_ADMIN_DEMO_LOGIN = 'true';
    process.env.SHD_DEMO_MODE = 'true';
    process.env.NEXT_PUBLIC_STUDENT_WEB_URL = 'http://localhost:3000';
  });

  it('hashes and verifies staff passwords cleanly using per-password scrypt salts', () => {
    const hashA = hashStaffPassword('StrongPass#2026');
    const hashB = hashStaffPassword('StrongPass#2026');

    expect(hashA.startsWith('scrypt$16384$8$1$')).toBe(true);
    expect(hashA).not.toBe(hashB);
    expect(verifyStaffPassword('StrongPass#2026', hashA)).toBe(true);
    expect(verifyStaffPassword('StrongPass#2026', hashB)).toBe(true);
    expect(verifyStaffPassword('WrongPass#2026', hashA)).toBe(false);
    expect(verifyStaffPassword('StrongPass#2026', null)).toBe(false);
    expect(verifyStaffPassword('StrongPass#2026', 'scrypt$bad$format')).toBe(false);
    expect(() => hashStaffPassword('short')).toThrow(/8 ký tự/);
  });

  it('authenticates via /api/auth/login, inspects /api/auth/me, and revokes on /api/auth/logout', async () => {
    const adminRow = seedStaffAccount('admin');
    const { POST: loginPost } = await import('../app/api/auth/login/route');
    const { GET: meGet } = await import('../app/api/auth/me/route');
    const { POST: logoutPost } = await import('../app/api/auth/logout/route');

    const badRes = await loginPost(
      buildStaffRequest('http://localhost:3001/api/auth/login', 'POST', null, {
        email: adminRow.email,
        password: 'WrongPassword123',
      }),
    );
    expect(badRes.status).toBe(401);

    const loginRes = await loginPost(
      buildStaffRequest('http://localhost:3001/api/auth/login', 'POST', null, {
        email: adminRow.email,
        password: 'StrongPass#2026',
      }),
    );
    expect(loginRes.status).toBe(200);
    const cookieMatch = loginRes.headers
      .get('set-cookie')
      ?.match(new RegExp(`${ADMIN_SESSION_COOKIE}=([^;]+)`));
    const cookieVal = cookieMatch?.[1];
    expect(cookieVal).toBeTruthy();

    const cookieHeader = `${ADMIN_SESSION_COOKIE}=${cookieVal}`;
    const meRes = await meGet(buildStaffRequest('http://localhost:3001/api/auth/me', 'GET', cookieHeader));
    expect(meRes.status).toBe(200);
    const meJson = (await meRes.json()) as {
      authenticated: boolean;
      user: { canonicalRole: string; authMode: string };
      permissions: string[];
    };
    expect(meJson.authenticated).toBe(true);
    expect(meJson.user.canonicalRole).toBe('admin');
    expect(meJson.user.authMode).toBe('staff');
    expect(meJson.permissions).toContain('staff:manage');
    expect(mockRecordAudit).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'ADMIN_LOGIN', targetType: 'staff_sessions' }),
    );

    const logoutRes = await logoutPost(
      buildStaffRequest('http://localhost:3001/api/auth/logout', 'POST', cookieHeader),
    );
    expect(logoutRes.status).toBe(200);

    // Old cookie must fail with 401 immediately because staff_sessions.revoked_at is set
    const afterLogoutMe = await meGet(
      buildStaffRequest('http://localhost:3001/api/auth/me', 'GET', cookieHeader),
    );
    expect(afterLogoutMe.status).toBe(401);
  });

  it('rejects revoked sessions, token_version mismatch, inactive users, and production demo logins', async () => {
    const adminRow = seedStaffAccount('admin');
    const teacherRow = seedStaffAccount('teacher');
    const adminCookie = issueCookieForStaff(adminRow);
    const teacherCookie = issueCookieForStaff(teacherRow);

    const { GET: meGet } = await import('../app/api/auth/me/route');
    const { POST: revokePost } = await import('../app/api/v1/staff/[id]/revoke/route');
    const { POST: demoLoginPost } = await import('../app/api/auth/demo-login/route');

    // Teacher starts authenticated
    expect(
      (await meGet(buildStaffRequest('http://localhost:3001/api/auth/me', 'GET', teacherCookie))).status,
    ).toBe(200);

    // Admin revokes all sessions of teacher -> teacher's existing cookie must return 401 immediately
    const revokeRes = await revokePost(
      buildStaffRequest(`http://localhost:3001/api/v1/staff/${teacherRow.id}/revoke`, 'POST', adminCookie),
      { params: Promise.resolve({ id: teacherRow.id }) },
    );
    expect(revokeRes.status).toBe(200);
    expect(
      (await meGet(buildStaffRequest('http://localhost:3001/api/auth/me', 'GET', teacherCookie))).status,
    ).toBe(401);

    // Inactive staff user is also blocked immediately on existing valid cookie
    const secondTeacherCookie = issueCookieForStaff(teacherRow);
    expect(
      (await meGet(buildStaffRequest('http://localhost:3001/api/auth/me', 'GET', secondTeacherCookie))).status,
    ).toBe(200);
    teacherRow.is_active = false;
    expect(
      (await meGet(buildStaffRequest('http://localhost:3001/api/auth/me', 'GET', secondTeacherCookie))).status,
    ).toBe(401);

    // Production runtime strictly blocks demo-login (403) and legacy demo tokens without staffId (401)
    process.env.SHD_RUNTIME_STAGE = 'production';
    process.env.ALLOW_ADMIN_DEMO_LOGIN = 'false';
    process.env.SHD_DEMO_MODE = 'false';

    const prodDemoRes = await demoLoginPost(
      buildStaffRequest('http://localhost:3001/api/auth/demo-login', 'POST', null, {
        role: 'super_admin',
      }),
    );
    expect(prodDemoRes.status).toBe(403);

    const legacyDemoToken = createAdminSessionToken(
      ADMIN_ROLE_DEFINITIONS.super_admin.defaultUser,
      process.env.ADMIN_SESSION_SECRET!,
      60_000,
    );
    const prodLegacyRes = await meGet(
      buildStaffRequest(
        'http://localhost:3001/api/auth/me',
        'GET',
        `${ADMIN_SESSION_COOKIE}=${legacyDemoToken}`,
      ),
    );
    expect(prodLegacyRes.status).toBe(401);
  });

  it('enforces the 5-role positive and negative RBAC matrix across Admin APIs (E2E-10)', async () => {
    const accounts: Record<StaffCanonicalRole, MockStaffRow> = {
      admin: seedStaffAccount('admin'),
      teacher: seedStaffAccount('teacher'),
      advisor: seedStaffAccount('advisor'),
      dpo: seedStaffAccount('dpo'),
      auditor: seedStaffAccount('auditor'),
    };
    const cookiesByRole: Record<StaffCanonicalRole, string> = {
      admin: issueCookieForStaff(accounts.admin),
      teacher: issueCookieForStaff(accounts.teacher),
      advisor: issueCookieForStaff(accounts.advisor),
      dpo: issueCookieForStaff(accounts.dpo),
      auditor: issueCookieForStaff(accounts.auditor),
    };

    const { GET: staffGet, POST: staffPost } = await import('../app/api/v1/staff/route');
    const { GET: leadsGet } = await import('../app/api/v1/leads/route');
    const { POST: revealPost } = await import('../app/api/v1/leads/[id]/reveal-phone/route');
    const { POST: syncCrmPost } = await import('../app/api/v1/leads/[id]/sync-crm/route');
    const { GET: draftsGet } = await import('../app/api/v1/exams/drafts/route');
    const { POST: publishPost } = await import('../app/api/v1/exams/drafts/[id]/publish/route');
    const { GET: settingsGet, PUT: settingsPut } = await import('../app/api/v1/settings/route');
    const { GET: giftCodesGet, POST: giftCodesPost } = await import('../app/api/v1/gift-codes/route');

    // Unauthenticated request -> 401
    expect((await staffGet(buildStaffRequest('http://localhost:3001/api/v1/staff', 'GET', null))).status).toBe(
      401,
    );

    const leadUuid = nextUuid(9000);
    const draftUuid = nextUuid(9001);

    // Staff read/manage
    expect((await staffGet(buildStaffRequest('http://localhost:3001/api/v1/staff', 'GET', cookiesByRole.admin))).status).toBe(200);
    expect((await staffGet(buildStaffRequest('http://localhost:3001/api/v1/staff', 'GET', cookiesByRole.dpo))).status).toBe(200);
    expect((await staffGet(buildStaffRequest('http://localhost:3001/api/v1/staff', 'GET', cookiesByRole.auditor))).status).toBe(200);
    expect((await staffGet(buildStaffRequest('http://localhost:3001/api/v1/staff', 'GET', cookiesByRole.teacher))).status).toBe(403);
    expect((await staffGet(buildStaffRequest('http://localhost:3001/api/v1/staff', 'GET', cookiesByRole.advisor))).status).toBe(403);

    for (const deniedRole of ['teacher', 'advisor', 'dpo', 'auditor'] as const) {
      const res = await staffPost(
        buildStaffRequest('http://localhost:3001/api/v1/staff', 'POST', cookiesByRole[deniedRole], {
          email: `new.${deniedRole}@shd.edu.vn`,
          fullName: 'New Member',
          role: 'advisor',
          password: 'Password#2026',
        }),
      );
      expect(res.status).toBe(403);
    }

    // Teacher & Auditor MUST NOT reach Lead PII endpoints; Auditor read-only enforced on settings/gift-codes/publish
    const teacherLeadsRes = await leadsGet(
      buildStaffRequest('http://localhost:3001/api/v1/leads', 'GET', cookiesByRole.teacher),
    );
    expect(teacherLeadsRes.status).toBe(403);
    expect((await teacherLeadsRes.text()).includes('090')).toBe(false);

    expect(
      (
        await revealPost(
          buildStaffRequest(`http://localhost:3001/api/v1/leads/${leadUuid}/reveal-phone`, 'POST', cookiesByRole.auditor),
          { params: Promise.resolve({ id: leadUuid }) },
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await syncCrmPost(
          buildStaffRequest(`http://localhost:3001/api/v1/leads/${leadUuid}/sync-crm`, 'POST', cookiesByRole.dpo),
          { params: Promise.resolve({ id: leadUuid }) },
        )
      ).status,
    ).toBe(403);

    // Advisor can read leads, DPO/Auditor/Advisor succeed on reads, Teacher cannot publish exams
    expect((await leadsGet(buildStaffRequest('http://localhost:3001/api/v1/leads', 'GET', cookiesByRole.advisor))).status).toBe(200);
    expect((await leadsGet(buildStaffRequest('http://localhost:3001/api/v1/leads', 'GET', cookiesByRole.dpo))).status).toBe(200);
    expect((await draftsGet(buildStaffRequest('http://localhost:3001/api/v1/exams/drafts', 'GET', cookiesByRole.teacher))).status).toBe(200);
    expect(
      (
        await publishPost(
          buildStaffRequest(`http://localhost:3001/api/v1/exams/drafts/${draftUuid}/publish`, 'POST', cookiesByRole.teacher),
          { params: Promise.resolve({ id: draftUuid }) },
        )
      ).status,
    ).toBe(403);

    // Auditor read-only checks on settings & gift codes
    expect((await settingsGet(buildStaffRequest('http://localhost:3001/api/v1/settings', 'GET', cookiesByRole.auditor))).status).toBe(200);
    expect(
      (
        await settingsPut(
          buildStaffRequest('http://localhost:3001/api/v1/settings', 'PUT', cookiesByRole.auditor, {
            key: 'top_announcement_bar',
            isActive: true,
            value: { text: 'Test', ctaLabel: 'Go', ctaHref: '/de-thi' },
          }),
        )
      ).status,
    ).toBe(403);
    expect((await giftCodesGet(buildStaffRequest('http://localhost:3001/api/v1/gift-codes', 'GET', cookiesByRole.auditor))).status).toBe(200);
    expect(
      (
        await giftCodesPost(
          buildStaffRequest('http://localhost:3001/api/v1/gift-codes', 'POST', cookiesByRole.auditor, {
            code: 'TEST99',
          }),
        )
      ).status,
    ).toBe(403);

    // Verify all 5 canonical roles exist in permission matrix
    for (const role of STAFF_CANONICAL_ROLES) {
      expect(getPermissionsForRole(role).length).toBeGreaterThan(0);
      expect(hasPermission(role, 'dashboard:read')).toBe(true);
    }
  });

  it('prevents self-privilege escalation, self-disable, and disabling the last active admin', async () => {
    const soloAdmin = seedStaffAccount('admin', 'solo');
    const teacherRow = seedStaffAccount('teacher', 'edit');
    const soloAdminCookie = issueCookieForStaff(soloAdmin);

    const { POST: staffPost } = await import('../app/api/v1/staff/route');
    const { PATCH: staffPatch } = await import('../app/api/v1/staff/[id]/route');

    // Guard 1: cannot disable solo active admin (self guard triggers first -> 400 CANNOT_DISABLE_SELF)
    const selfDisable = await staffPatch(
      buildStaffRequest(`http://localhost:3001/api/v1/staff/${soloAdmin.id}`, 'PATCH', soloAdminCookie, {
        isActive: false,
      }),
      { params: Promise.resolve({ id: soloAdmin.id }) },
    );
    expect(selfDisable.status).toBe(400);

    // Guard 2: cannot self-change role (403 SELF_ROLE_CHANGE_FORBIDDEN)
    const selfRoleChange = await staffPatch(
      buildStaffRequest(`http://localhost:3001/api/v1/staff/${soloAdmin.id}`, 'PATCH', soloAdminCookie, {
        role: 'advisor',
      }),
      { params: Promise.resolve({ id: soloAdmin.id }) },
    );
    expect(selfRoleChange.status).toBe(403);

    // Guard 3: create second admin and have second admin try to disable soloAdmin while soloAdmin is disabled? Wait: first demote soloAdmin? Still 2 admins -> succeeds, now only 1 admin left -> cannot disable/demote last active admin -> 409!
    const createSecondAdmin = await staffPost(
      buildStaffRequest('http://localhost:3001/api/v1/staff', 'POST', soloAdminCookie, {
        email: 'admin.second@shd.edu.vn',
        fullName: 'Second Admin',
        role: 'admin',
        password: 'StrongPass#2026',
      }),
    );
    expect(createSecondAdmin.status).toBe(201);
    const secondCreated = ((await createSecondAdmin.json()) as { item: { id: string } }).item;
    const secondAdminRow = mockStaffStore.get(secondCreated.id)!;
    const secondAdminCookie = issueCookieForStaff(secondAdminRow);

    // Update teacher role cleanly (regression check for nextActive boolean preservation)
    const updateTeacher = await staffPatch(
      buildStaffRequest(`http://localhost:3001/api/v1/staff/${teacherRow.id}`, 'PATCH', soloAdminCookie, {
        role: 'advisor',
      }),
      { params: Promise.resolve({ id: teacherRow.id }) },
    );
    expect(updateTeacher.status).toBe(200);
    expect(mockStaffStore.get(teacherRow.id)?.is_active).toBe(true);

    // Demote first admin when two active admins exist -> allowed (200), leaves secondAdmin as sole active admin
    const demoteFirst = await staffPatch(
      buildStaffRequest(`http://localhost:3001/api/v1/staff/${soloAdmin.id}`, 'PATCH', secondAdminCookie, {
        role: 'dpo',
      }),
      { params: Promise.resolve({ id: soloAdmin.id }) },
    );
    expect(demoteFirst.status).toBe(200);

    // Now test protecting last active admin using another admin-like mock? Since soloAdmin is now dpo (403 on staff:manage), re-seed backup inactive admin won't help, so verify direct last-active-admin guard when another admin acts via service or when secondAdmin has 1 active admin total:
    // Make third admin briefly inactive, keep secondAdmin active, call staffPatch from another valid staff cookie:
    soloAdmin.role = 'admin';
    soloAdmin.is_active = false;
    const onlyOneActiveAdminErr = await staffPatch(
      buildStaffRequest(`http://localhost:3001/api/v1/staff/${secondAdminRow.id}`, 'PATCH', soloAdminCookie, {
        role: 'advisor',
      }),
      { params: Promise.resolve({ id: secondAdminRow.id }) },
    );
    // soloAdmin has is_active=false, so token check returns 401! Restore soloAdmin inactive vs secondAdmin: actually self-role throws 403 before 409; test service directly for exact 409 LAST_ACTIVE_ADMIN_PROTECTED:
    const { updateStaffUser } = await import('../lib/server/staff-service');
    await expect(
      updateStaffUser(
        secondAdminRow.id,
        { isActive: false },
        {
          staffId: nextUuid(9999),
          email: 'external.admin@shd.edu.vn',
          name: 'External',
          role: 'admin',
        },
      ),
    ).rejects.toMatchObject({ status: 409, code: 'LAST_ACTIVE_ADMIN_PROTECTED' });
    expect(onlyOneActiveAdminErr.status).toBe(401);
  });

  it('renders StaffClient and DemoLoginClient securely across demo and production stages', () => {
    const prodLoginHtml = renderToStaticMarkup(
      <DemoLoginClient allowDemoLogin={false} runtimeStage="production" isDemoMode={false} />,
    );
    expect(prodLoginHtml).toContain('Đăng nhập Tài khoản Nhân sự');
    expect(prodLoginHtml).toContain('type="password"');
    expect(prodLoginHtml).toContain('ALLOW_ADMIN_DEMO_LOGIN=false');
    expect(prodLoginHtml).not.toContain('<button type="button"');

    const demoLoginHtml = renderToStaticMarkup(
      <DemoLoginClient allowDemoLogin={true} runtimeStage="demo" isDemoMode={true} />,
    );
    expect(demoLoginHtml).toContain('Đăng nhập Tài khoản Nhân sự');
    expect(demoLoginHtml).toContain('<button type="button"');
    expect(demoLoginHtml).toContain('Demo 1 chạm');

    const staffHtml = renderToStaticMarkup(
      <StaffClient
        initialItems={[
          {
            id: '00000000-0000-4000-8000-000000000001',
            email: 'admin@shd.edu.vn',
            fullName: 'SHD Admin',
            role: 'admin',
            isActive: true,
            tokenVersion: 1,
            activeSessionCount: 1,
            lastLoginAt: null,
            createdAt: '2026-12-01T00:00:00.000Z',
            updatedAt: '2026-12-01T00:00:00.000Z',
          },
        ]}
        initialAuditLogs={[]}
        currentUser={{
          staffId: '00000000-0000-4000-8000-000000000001',
          email: 'admin@shd.edu.vn',
          name: 'SHD Admin',
          role: 'admin',
        }}
      />,
    );
    expect(staffHtml).toContain('Nhân sự, Vai trò &amp; Thu hồi Phiên');
    expect(staffHtml).not.toContain('M13 · ');
    expect(staffHtml).not.toContain('staff_users');
    expect(staffHtml).toContain('admin@shd.edu.vn');
    expect(staffHtml).toContain('Thêm nhân sự');
  });
});
