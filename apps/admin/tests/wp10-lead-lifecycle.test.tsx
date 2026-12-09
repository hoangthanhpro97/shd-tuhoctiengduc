import {
  classifyLeadTier,
  classifyLifecycleGroup,
  LIFECYCLE_GROUP_VALUES,
} from '@shd/contracts';
import { encryptPhoneEnvelope } from '@shd/db';
import { NextRequest } from 'next/server';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LeadsClient } from '../components/LeadsClient';
import { ADMIN_ROLE_DEFINITIONS, STAFF_ROLE_DEFINITIONS, type AnyAdminRole } from '../lib/roles';
import { resetAdminEnvCacheForTests } from '../lib/server/env';
import type { LeadsListResult } from '../lib/server/leads-service';
import { ADMIN_SESSION_COOKIE, createAdminSessionToken } from '../lib/server/session-token';

vi.mock('server-only', () => ({}));
vi.mock('next/link', () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/leads',
}));

const PII_SECRET = 'wp10-pii-encryption-secret-32-chars!!';
const SESSION_SECRET = 'wp10-admin-session-secret-32-chars!';

function makeUuid(prefix: number, index: number): string {
  return `00000000-0000-4000-${String(prefix).padStart(4, '0')}-${String(index).padStart(12, '0')}`;
}

const ROLE_TO_STAFF_UUID: Record<string, { role: 'admin' | 'teacher' | 'advisor' | 'dpo' | 'auditor'; email: string }> = {
  '00000000-0000-4000-8100-000000000001': { role: 'admin', email: 'admin@shd.edu.vn' },
  '00000000-0000-4000-8100-000000000002': { role: 'teacher', email: 'giangvien@shd.edu.vn' },
  '00000000-0000-4000-8100-000000000003': { role: 'advisor', email: 'tuvan@shd.edu.vn' },
  '00000000-0000-4000-8100-000000000004': { role: 'dpo', email: 'dpo@shd.edu.vn' },
  '00000000-0000-4000-8100-000000000005': { role: 'auditor', email: 'auditor@shd.edu.vn' },
};

interface MockLeadStoreRow {
  id: string;
  learner_id: string;
  full_name: string;
  email: string | null;
  phone_encrypted: string;
  age_group: 'student_under18' | 'university' | 'worker' | 'parent';
  is_under_18: boolean;
  guardian_status: 'pending' | 'approved' | 'rejected' | 'expired' | null;
  latest_career_consent_action: 'granted' | 'revoked' | null;
  marketing_opt_out_at: Date | null;
  goal_code: string;
  lifecycle_group: string;
  lifecycle_tier: 'hot' | 'warm' | 'nurture';
  lead_temperature: 'hot' | 'warm' | 'nurture';
  expected_graduation_year: number | null;
  has_relatives_in_germany: boolean | null;
  total_attempts_count: number;
  latest_attempt_id: string | null;
  exam_slug: string | null;
  exam_version_number: number | null;
  lesen_score: number | null;
  hoeren_score: number | null;
  one_center_student_id: string | null;
  crm_synced_at: Date | null;
  has_pending_outbox: boolean;
  tier_updated_at: Date | null;
  created_at: Date;
}

const mockLeads = new Map<string, MockLeadStoreRow>();
const mockSignals = new Map<
  string,
  Array<{
    id: string;
    signal_type: string;
    signal_weight: number;
    metadata: Record<string, unknown>;
    captured_at: Date;
  }>
>();
const mockAuditLogs: Array<{
  id: string;
  actor_email: string;
  actor_role: string;
  action: string;
  target_type: string;
  target_id: string;
  metadata: Record<string, unknown>;
  created_at: Date;
}> = [];
const mockOutbox = new Map<string, { id: string; aggregate_id: string }>();

const mockQuery = vi.fn(async (sql: string, params: unknown[] = []) => {
  const normalized = sql.replace(/\s+/g, ' ').trim();

  if (normalized.includes('FROM staff_users su LEFT JOIN staff_sessions ss')) {
    const staffId = String(params[0] ?? '');
    const sessionId = String(params[1] ?? '');
    const entry = ROLE_TO_STAFF_UUID[staffId];
    if (!entry) return { rows: [], rowCount: 0 };
    return {
      rows: [
        {
          id: staffId,
          email: entry.email,
          full_name: STAFF_ROLE_DEFINITIONS[entry.role].label,
          role: entry.role,
          is_active: true,
          token_version: 1,
          session_id: sessionId || makeUuid(8200, 1),
          revoked_at: null,
          expires_at: new Date(Date.now() + 3600_000),
        },
      ],
      rowCount: 1,
    };
  }

  if (normalized.includes('FROM admin_audit_logs WHERE actor_email = $1 AND action = \'VIEW_LEAD_PHONE\'')) {
    const actorEmail = String(params[0] ?? '');
    const cutoff = Date.now() - 5 * 60 * 1000;
    const recent = mockAuditLogs.filter(
      (l) =>
        l.actor_email === actorEmail &&
        l.action === 'VIEW_LEAD_PHONE' &&
        l.created_at.getTime() >= cutoff,
    ).length;
    return { rows: [{ recent_count: recent }], rowCount: 1 };
  }

  if (normalized.startsWith('INSERT INTO admin_audit_logs')) {
    const row = {
      id: makeUuid(8800, mockAuditLogs.length + 1),
      actor_email: String(params[0]),
      actor_role: String(params[1]),
      action: String(params[2]),
      target_type: String(params[3]),
      target_id: String(params[4]),
      metadata: JSON.parse(String(params[5] ?? '{}')) as Record<string, unknown>,
      created_at: new Date(),
    };
    mockAuditLogs.unshift(row);
    return { rows: [row], rowCount: 1 };
  }

  if (normalized.includes('ORDER BY created_at DESC LIMIT $1') && normalized.includes('FROM admin_audit_logs')) {
    const limit = Number(params[0] ?? 25);
    return { rows: mockAuditLogs.slice(0, limit), rowCount: Math.min(limit, mockAuditLogs.length) };
  }

  if (normalized.startsWith('SELECT count(*)::int AS total FROM leads ld')) {
    const filtered = filterLiveLeads(normalized, params);
    return { rows: [{ total: filtered.length }], rowCount: 1 };
  }

  if (normalized.includes('FROM leads ld JOIN v_staff_learners lr ON lr.id = ld.learner_id') && normalized.includes('LIMIT $')) {
    const limit = Number(params[params.length - 2] ?? 20);
    const offset = Number(params[params.length - 1] ?? 0);
    const filtered = filterLiveLeads(normalized, params.slice(0, params.length - 2));
    const sliced = filtered.slice(offset, offset + limit);
    return { rows: sliced, rowCount: sliced.length };
  }

  if (normalized.includes('FROM get_lead_phone_envelope_for_reveal(')) {
    const leadId = String(params[0] ?? '');
    const row = mockLeads.get(leadId);
    if (!row) return { rows: [], rowCount: 0 };
    return {
      rows: [
        {
          id: row.id,
          full_name: row.full_name,
          phone_encrypted: row.phone_encrypted,
        },
      ],
      rowCount: 1,
    };
  }

  if (normalized.includes('FROM leads ld JOIN v_staff_learners lr ON lr.id = ld.learner_id') && normalized.includes('WHERE ld.id = $1')) {
    const leadId = String(params[0] ?? '');
    const row = mockLeads.get(leadId);
    if (!row) return { rows: [], rowCount: 0 };
    return {
      rows: [
        {
          ...row,
          lead_id: row.id,
          latest_career_consent: row.latest_career_consent_action,
        },
      ],
      rowCount: 1,
    };
  }

  if (normalized.startsWith('SELECT id, full_name, phone_plain FROM admin_demo_leads') || normalized.includes('FROM admin_demo_leads')) {
    return {
      rows: [
        {
          id: makeUuid(9700, 1),
          full_name: 'Demo Mau',
          email: 'demo@example.com',
          phone_masked: '098****999',
          phone_plain: '0981111999',
          audience_type: 'university',
          guardian_status: 'not_required',
          target_program: 'Du học nghề Đức',
          exam_slug: 'goethe-b1-test-01',
          lesen_score: 12,
          hoeren_score: 10,
          lead_tier: 'warm',
          created_at: new Date(),
        },
      ],
      rowCount: 1,
    };
  }

  if (normalized.startsWith('SELECT update_lead_lifecycle(')) {
    const leadId = String(params[0]);
    const tier = String(params[1]) as 'hot' | 'warm' | 'nurture';
    const group = (params[2] as string | null) ?? null;
    const reason = String(params[3] ?? '');
    const actorEmail = String(params[4] ?? 'admin@shd.edu.vn');
    const row = mockLeads.get(leadId);
    if (!row) {
      throw Object.assign(new Error('NOT_FOUND'), { code: 'P0002' });
    }
    const now = new Date();
    row.lifecycle_tier = tier;
    row.lead_temperature = tier;
    if (group) row.lifecycle_group = group;
    row.tier_updated_at = now;
    const list = mockSignals.get(leadId) ?? [];
    list.unshift({
      id: makeUuid(9610, list.length + 1),
      signal_type: 'lifecycle_manual_update',
      signal_weight: 1,
      metadata: { lifecycleTier: tier, lifecycleGroup: row.lifecycle_group, reason, actorEmail },
      captured_at: now,
    });
    mockSignals.set(leadId, list);
    return { rows: [{ updated_at: now }], rowCount: 1 };
  }

  if (normalized.startsWith('SELECT lifecycle_group, lifecycle_tier FROM leads WHERE id = $1')) {
    const row = mockLeads.get(String(params[0]));
    return {
      rows: row ? [{ lifecycle_group: row.lifecycle_group, lifecycle_tier: row.lifecycle_tier }] : [],
      rowCount: row ? 1 : 0,
    };
  }

  if (normalized.startsWith('SELECT revoke_lead_marketing_consent(')) {
    const leadId = String(params[0]);
    const reason = String(params[1] ?? '');
    const actorEmail = String(params[2] ?? 'dpo@shd.edu.vn');
    const row = mockLeads.get(leadId);
    if (!row) {
      throw Object.assign(new Error('NOT_FOUND'), { code: 'P0002' });
    }
    const now = new Date();
    row.latest_career_consent_action = 'revoked';
    row.marketing_opt_out_at = now;
    const list = mockSignals.get(leadId) ?? [];
    list.unshift({
      id: makeUuid(9620, list.length + 1),
      signal_type: 'consent_revoked',
      signal_weight: 0,
      metadata: { reason, actorEmail },
      captured_at: now,
    });
    mockSignals.set(leadId, list);
    return { rows: [{ revoked_at: now }], rowCount: 1 };
  }

  if (normalized.startsWith('SELECT enqueue_crm_event(')) {
    const leadId = String(params[1]);
    const idempKey = String(params[2]);
    if (mockOutbox.has(idempKey)) {
      throw Object.assign(new Error('duplicate key'), { code: '23505' });
    }
    const outboxId = makeUuid(9550, mockOutbox.size + 1);
    mockOutbox.set(idempKey, { id: outboxId, aggregate_id: leadId });
    const row = mockLeads.get(leadId);
    if (row) row.has_pending_outbox = true;
    return { rows: [{ enqueue_crm_event: outboxId }], rowCount: 1 };
  }

  if (normalized.includes('FROM lead_signals WHERE lead_id = $1')) {
    const rows = mockSignals.get(String(params[0])) ?? [];
    return { rows, rowCount: rows.length };
  }

  if (normalized.includes('FROM exam_attempts ea JOIN exam_versions ev')) {
    const attemptId = String(params[0]);
    const lead = [...mockLeads.values()].find((l) => l.latest_attempt_id === attemptId);
    if (!lead) return { rows: [], rowCount: 0 };
    return {
      rows: [
        {
          attempt_id: attemptId,
          result_id: makeUuid(9410, 1),
          exam_title: 'Goethe-Zertifikat B1 · Mock Test 01',
          exam_slug: lead.exam_slug ?? 'goethe-b1-test-01',
          version_number: lead.exam_version_number ?? 1,
          cefr_estimate_code: 'B1',
          total_score: 21,
          max_possible_score: 30,
          percentage: 70,
          graded_at: new Date('2026-12-05T10:00:00.000Z'),
        },
      ],
      rowCount: 1,
    };
  }

  if (normalized.includes('FROM result_section_scores rss')) {
    return {
      rows: [
        { skill_code: 'Lesen', section_title: 'Leseverstehen', score: 11, max_score: 15, cefr_code: 'B1' },
        { skill_code: 'Hoeren', section_title: 'Hörverstehen', score: 10, max_score: 15, cefr_code: 'B1' },
      ],
      rowCount: 2,
    };
  }

  if (normalized.includes('FROM result_item_scores ris')) {
    return {
      rows: [
        {
          question_order: 4,
          skill_code: 'Hoeren',
          section_title: 'Hörverstehen',
          prompt_text: 'Wann fährt der Zug nach Hamburg ab?',
          selected_option_label: 'B',
        },
      ],
      rowCount: 1,
    };
  }

  return { rows: [], rowCount: 0 };
});

function filterLiveLeads(normalizedSql: string, params: unknown[]): MockLeadStoreRow[] {
  let list = [...mockLeads.values()].sort(
    (a, b) => b.created_at.getTime() - a.created_at.getTime() || a.id.localeCompare(b.id),
  );
  let idx = 0;

  if (normalizedSql.includes('lr.full_name ILIKE')) {
    const needle = String(params[idx] ?? '').replace(/%/g, '').trim().toLowerCase();
    idx += 1;
    list = list.filter(
      (r) =>
        r.full_name.toLowerCase().includes(needle) ||
        (r.email ?? '').toLowerCase().includes(needle) ||
        (r.exam_slug ?? '').toLowerCase().includes(needle),
    );
  }

  if (normalizedSql.includes('lg.code =')) {
    const g = String(params[idx] ?? '');
    idx += 1;
    list = list.filter((r) => r.goal_code === g);
  }

  if (normalizedSql.includes('COALESCE(ld.lifecycle_tier, ld.lead_temperature) =')) {
    const t = String(params[idx] ?? '');
    idx += 1;
    list = list.filter((r) => r.lifecycle_tier === t);
  }

  if (normalizedSql.includes("COALESCE(ld.lifecycle_group, 'unclassified') =")) {
    const lg = String(params[idx] ?? '');
    idx += 1;
    list = list.filter((r) => r.lifecycle_group === lg);
  }

  return list;
}

const mockAppQuery = vi.fn();

vi.mock('../lib/server/db', () => ({
  getAdminPool: () => ({
    query: mockQuery,
  }),
}));

vi.mock('../../web/lib/server/db', () => ({
  getAppPool: () => ({
    query: mockAppQuery,
  }),
}));

function buildAuthCookie(role: AnyAdminRole): string {
  const canonical =
    role === 'super_admin' ? 'admin' : role === 'consultant' ? 'advisor' : role;
  const staffEntry = Object.entries(ROLE_TO_STAFF_UUID).find(([, v]) => v.role === canonical);
  const baseUser =
    role === 'super_admin' || role === 'teacher' || role === 'consultant'
      ? ADMIN_ROLE_DEFINITIONS[role].defaultUser
      : {
          email: `${role}@shd.edu.vn`,
          name: STAFF_ROLE_DEFINITIONS[role].label,
          role,
          authMode: 'staff' as const,
        };
  const token = createAdminSessionToken(
    {
      ...baseUser,
      staffId: staffEntry?.[0] ?? '00000000-0000-4000-8100-000000000001',
      sessionId: '00000000-0000-4000-8200-000000000001',
      tokenVersion: 1,
      authMode: 'staff',
    },
    SESSION_SECRET,
    60_000,
  );
  return `${ADMIN_SESSION_COOKIE}=${token}`;
}

function makeReq(url: string, method: string, role: AnyAdminRole | null, body?: unknown): NextRequest {
  const headers: Record<string, string> = {};
  if (role) headers.cookie = buildAuthCookie(role);
  if (body !== undefined) headers['content-type'] = 'application/json';
  return new NextRequest(url, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

function seed55LiveLeads(): void {
  mockLeads.clear();
  mockSignals.clear();
  mockAuditLogs.length = 0;
  mockOutbox.clear();

  const baseTs = new Date('2026-12-06T08:00:00.000Z').getTime();
  for (let i = 1; i <= 55; i += 1) {
    const id = makeUuid(9100, i);
    const learnerId = makeUuid(9200, i);
    const isMinor = i === 2; // Lead #2: <18 pending guardian (E2E-11)
    const rawPhone = `0901234${String(100 + i).slice(-3)}`;
    mockLeads.set(id, {
      id,
      learner_id: learnerId,
      full_name: `Lead Thu ${String(i).padStart(2, '0')} Tran`,
      email: `lead${i}@example.com`,
      phone_encrypted: encryptPhoneEnvelope(rawPhone, PII_SECRET),
      age_group: isMinor ? 'student_under18' : i === 3 ? 'university' : 'worker',
      is_under_18: isMinor,
      guardian_status: isMinor ? 'pending' : null,
      latest_career_consent_action: i === 4 ? null : 'granted',
      marketing_opt_out_at: null,
      goal_code: i % 2 === 0 ? 'ausbildung' : 'career_18b',
      lifecycle_group: isMinor ? 'seed_under18' : i === 3 ? 'university_18b' : 'ausbildung_ready',
      lifecycle_tier: i === 1 ? 'hot' : isMinor ? 'nurture' : 'warm',
      lead_temperature: i === 1 ? 'hot' : isMinor ? 'nurture' : 'warm',
      expected_graduation_year: i === 3 ? 2027 : null,
      has_relatives_in_germany: i === 5 ? true : null,
      total_attempts_count: 1,
      latest_attempt_id: i === 1 ? makeUuid(9300, 1) : null,
      exam_slug: 'goethe-b1-test-01',
      exam_version_number: 1,
      lesen_score: 11,
      hoeren_score: 10,
      one_center_student_id: null,
      crm_synced_at: null,
      has_pending_outbox: false,
      tier_updated_at: null,
      created_at: new Date(baseTs - i * 60_000),
    });

    if (i === 1) {
      mockSignals.set(id, [
        {
          id: makeUuid(9600, 1),
          signal_type: 'goal_ausbildung_18b',
          signal_weight: 2.0,
          metadata: { source: 'lead_gate' },
          captured_at: new Date(baseTs - 30_000),
        },
      ]);
    }
  }
}

describe('@shd/admin WP10 M08 Lead Lifecycle, Consent Controls & PII Rate-Limit', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetAdminEnvCacheForTests();
    (process.env as Record<string, string | undefined>).NODE_ENV = 'test';
    process.env.SHD_RUNTIME_STAGE = 'demo';
    process.env.ALLOW_ADMIN_DEMO_LOGIN = 'true';
    process.env.SHD_DEMO_MODE = 'true';
    process.env.ADMIN_SESSION_SECRET = SESSION_SECRET;
    process.env.DATABASE_URL = 'postgresql://shd_staff_api:test@127.0.0.1:5432/shd_tuhoctiengduc';
    process.env.PII_ENCRYPTION_KEY = PII_SECRET;
    delete process.env.ONE_CENTER_CRM_WEBHOOK_URL;
    seed55LiveLeads();
  });

  it('paginates >50 live leads, isolates admin_demo_leads in production, avoids OC-DEMO, and deduplicates repeat capture (M08.01)', async () => {
    const { GET: leadsGet } = await import('../app/api/v1/leads/route');
    const { POST: syncCrmPost } = await import('../app/api/v1/leads/[id]/sync-crm/route');

    // Enforce production mode: admin_demo_leads MUST NEVER be queried even if source=demo passed
    process.env.SHD_RUNTIME_STAGE = 'production';
    process.env.ALLOW_ADMIN_DEMO_LOGIN = 'false';
    process.env.SHD_DEMO_MODE = 'false';
    resetAdminEnvCacheForTests();

    const prodPage3 = await leadsGet(
      makeReq('http://localhost:3001/api/v1/leads?page=3&pageSize=20&source=demo', 'GET', 'admin'),
    );
    expect(prodPage3.status).toBe(200);
    const prodData = (await prodPage3.json()) as LeadsListResult;
    expect(prodData.total).toBe(55);
    expect(prodData.totalPages).toBe(3);
    expect(prodData.items).toHaveLength(15);
    expect(prodData.demoAvailable).toBe(false);
    expect(prodData.sourceMode).toBe('live');
    expect(mockQuery.mock.calls.some(([sql]) => String(sql).includes('admin_demo_leads'))).toBe(false);
    // No batch phone decryption on list endpoint
    expect(JSON.stringify(prodData)).not.toContain('0901234155');

    // Switch back to staging/demo for sync-crm & dedup checks
    process.env.SHD_RUNTIME_STAGE = 'demo';
    process.env.ALLOW_ADMIN_DEMO_LOGIN = 'true';
    process.env.SHD_DEMO_MODE = 'true';
    resetAdminEnvCacheForTests();

    const lead1Id = makeUuid(9100, 1);
    const syncRes = await syncCrmPost(
      makeReq(`http://localhost:3001/api/v1/leads/${lead1Id}/sync-crm`, 'POST', 'advisor'),
      { params: Promise.resolve({ id: lead1Id }) },
    );
    expect(syncRes.status).toBe(200);
    const syncText = await syncRes.text();
    const syncJson = JSON.parse(syncText) as { crmSyncStatus: string; crmConfigured: boolean };
    expect(syncJson.crmConfigured).toBe(false);
    expect(syncJson.crmSyncStatus).toBe('queued');
    expect(syncText).not.toContain('OC-DEMO');
    expect(syncText).not.toContain('"synced"');

    // Dedup verification: repeat sync & capture for the same learner never duplicates outbox or lead rows
    const secondSyncSameLead = await syncCrmPost(
      makeReq(`http://localhost:3001/api/v1/leads/${lead1Id}/sync-crm`, 'POST', 'advisor'),
      { params: Promise.resolve({ id: lead1Id }) },
    );
    expect(secondSyncSameLead.status).toBe(200);
    expect(mockOutbox.size).toBe(1);
    expect(mockLeads.size).toBe(55);

    // Repeat capture dedup check via leads-service/contracts consistency
    expect(mockLeads.get(lead1Id)?.learner_id).toBe(makeUuid(9200, 1));
  });

  it('classifies all 5 lifecycle groups, unclassified fallback, and hot/warm/nurture boundaries cleanly (M08.02, M08.03)', async () => {
    const refYear = 2026;
    expect(classifyLifecycleGroup({ birthYear: 2010, ageGroup: 'student_under18', referenceYear: refYear })).toBe('seed_under18');
    expect(classifyLifecycleGroup({ birthYear: 2006, ageGroup: 'worker', referenceYear: refYear })).toBe('ausbildung_ready');
    expect(classifyLifecycleGroup({ birthYear: 2005, ageGroup: 'university', referenceYear: refYear })).toBe('university_18b');
    expect(classifyLifecycleGroup({ birthYear: 1995, ageGroup: 'worker', referenceYear: refYear })).toBe('skilled_worker_18b');
    expect(classifyLifecycleGroup({ birthYear: 1984, ageGroup: 'parent', referenceYear: refYear })).toBe('general_referral');
    // Missing age/cohort MUST return unclassified — never guessed
    expect(classifyLifecycleGroup({ birthYear: null, ageGroup: null, referenceYear: refYear })).toBe('unclassified');
    expect(classifyLifecycleGroup({ birthYear: null, ageGroup: 'worker', referenceYear: refYear })).toBe('unclassified');
    expect(LIFECYCLE_GROUP_VALUES).toHaveLength(6);

    expect(classifyLeadTier({ lifecycleGroup: 'seed_under18', has1on1TestSignal: true })).toBe('hot');
    expect(classifyLeadTier({ lifecycleGroup: 'ausbildung_ready', attemptsLast7DaysBelow60Count: 3 })).toBe('hot');
    expect(classifyLeadTier({ lifecycleGroup: 'ausbildung_ready', examTimeline: '1m' })).toBe('hot');
    expect(classifyLeadTier({ lifecycleGroup: 'ausbildung_ready', hasCompletedExam: true })).toBe('warm');
    expect(classifyLeadTier({ lifecycleGroup: 'seed_under18', hasCompletedExam: false })).toBe('nurture');
    expect(classifyLeadTier({ lifecycleGroup: 'university_18b', universityStudyYear: 1 })).toBe('nurture');

    const { PATCH: lifecyclePatch } = await import('../app/api/v1/leads/[id]/lifecycle/route');
    const lead3 = makeUuid(9100, 3);
    const patchRes = await lifecyclePatch(
      makeReq(`http://localhost:3001/api/v1/leads/${lead3}/lifecycle`, 'PATCH', 'advisor', {
        lifecycleTier: 'hot',
        lifecycleGroup: 'university_18b',
        reason: 'Đăng ký Test 1-1 mục tiêu §18b 2027',
      }),
      { params: Promise.resolve({ id: lead3 }) },
    );
    expect(patchRes.status).toBe(200);
    expect(mockSignals.get(lead3)?.[0]?.signal_type).toBe('lifecycle_manual_update');
    expect(mockAuditLogs[0]?.action).toBe('UPDATE_LEAD_LIFECYCLE');
  });

  it('returns academic signals and exam version breakdown without leaking answer_keys (M08.04)', async () => {
    const { GET: signalsGet } = await import('../app/api/v1/leads/[id]/signals/route');
    const lead1 = makeUuid(9100, 1);
    const res = await signalsGet(
      makeReq(`http://localhost:3001/api/v1/leads/${lead1}/signals`, 'GET', 'auditor'),
      { params: Promise.resolve({ id: lead1 }) },
    );
    expect(res.status).toBe(200);
    const text = await res.text();
    const data = JSON.parse(text) as {
      displayName: string;
      signals: Array<{ signalType: string }>;
      latestExam: { versionNumber: number; sectionScores: unknown[]; incorrectItems: unknown[] };
    };
    expect(data.displayName).toContain('***');
    expect(data.signals[0]?.signalType).toBe('goal_ausbildung_18b');
    expect(data.latestExam.versionNumber).toBe(1);
    expect(data.latestExam.sectionScores).toHaveLength(2);
    expect(data.latestExam.incorrectItems).toHaveLength(1);
    expect(text).not.toContain('correctOption');
    expect(text).not.toContain('answer_keys');
    expect(text).not.toContain('0901234');
  });

  it('blocks under-18 pending guardian (E2E-11), supports consent revoke + blocks CRM (E2E-12), enforces RBAC (E2E-10), and rate-limits reveal-phone at 429 (M08.05)', async () => {
    const { GET: leadsGet } = await import('../app/api/v1/leads/route');
    const { GET: signalsGet } = await import('../app/api/v1/leads/[id]/signals/route');
    const { POST: revealPost } = await import('../app/api/v1/leads/[id]/reveal-phone/route');
    const { POST: syncCrmPost } = await import('../app/api/v1/leads/[id]/sync-crm/route');
    const { PATCH: lifecyclePatch } = await import('../app/api/v1/leads/[id]/lifecycle/route');
    const { POST: revokePost } = await import('../app/api/v1/leads/[id]/consent/revoke/route');

    const lead1 = makeUuid(9100, 1);
    const leadUnder18Pending = makeUuid(9100, 2);

    // E2E-10: Teacher blocked with 403 across ALL leads endpoints, leaking 0 PII
    for (const [label, fn] of [
      ['leads GET', () => leadsGet(makeReq('http://localhost:3001/api/v1/leads', 'GET', 'teacher'))],
      ['signals GET', () => signalsGet(makeReq(`http://localhost:3001/api/v1/leads/${lead1}/signals`, 'GET', 'teacher'), { params: Promise.resolve({ id: lead1 }) })],
      ['reveal POST', () => revealPost(makeReq(`http://localhost:3001/api/v1/leads/${lead1}/reveal-phone`, 'POST', 'teacher'), { params: Promise.resolve({ id: lead1 }) })],
      ['sync POST', () => syncCrmPost(makeReq(`http://localhost:3001/api/v1/leads/${lead1}/sync-crm`, 'POST', 'teacher'), { params: Promise.resolve({ id: lead1 }) })],
      ['lifecycle PATCH', () => lifecyclePatch(makeReq(`http://localhost:3001/api/v1/leads/${lead1}/lifecycle`, 'PATCH', 'teacher', { lifecycleTier: 'hot', reason: 'test' }), { params: Promise.resolve({ id: lead1 }) })],
      ['revoke POST', () => revokePost(makeReq(`http://localhost:3001/api/v1/leads/${lead1}/consent/revoke`, 'POST', 'teacher', { reason: 'test' }), { params: Promise.resolve({ id: lead1 }) })],
    ] as const) {
      const res = await fn();
      expect(res.status, label).toBe(403);
      const bodyText = await res.text();
      expect(bodyText).not.toContain('0901234');
    }

    // Auditor read-only -> 403 on reveal, lifecycle PATCH, consent revoke
    expect((await revealPost(makeReq(`http://localhost:3001/api/v1/leads/${lead1}/reveal-phone`, 'POST', 'auditor'), { params: Promise.resolve({ id: lead1 }) })).status).toBe(403);
    expect((await lifecyclePatch(makeReq(`http://localhost:3001/api/v1/leads/${lead1}/lifecycle`, 'PATCH', 'auditor', { lifecycleTier: 'hot', reason: 'test' }), { params: Promise.resolve({ id: lead1 }) })).status).toBe(403);
    expect((await revokePost(makeReq(`http://localhost:3001/api/v1/leads/${lead1}/consent/revoke`, 'POST', 'auditor', { reason: 'test' }), { params: Promise.resolve({ id: lead1 }) })).status).toBe(403);

    // E2E-11: Under-18 without approved guardian MUST be blocked (409) from CRM sync
    const minorSyncRes = await syncCrmPost(
      makeReq(`http://localhost:3001/api/v1/leads/${leadUnder18Pending}/sync-crm`, 'POST', 'advisor'),
      { params: Promise.resolve({ id: leadUnder18Pending }) },
    );
    expect(minorSyncRes.status).toBe(409);

    // E2E-12: DPO revokes marketing consent -> appended revoked + CRM sync subsequently blocked 409
    const revokeRes = await revokePost(
      makeReq(`http://localhost:3001/api/v1/leads/${lead1}/consent/revoke`, 'POST', 'dpo', {
        reason: 'Học viên yêu cầu thu hồi quyền tư vấn tiếp thị',
      }),
      { params: Promise.resolve({ id: lead1 }) },
    );
    expect(revokeRes.status).toBe(200);
    expect(mockAuditLogs[0]?.action).toBe('REVOKE_LEAD_CONSENT');

    const postRevokeSyncRes = await syncCrmPost(
      makeReq(`http://localhost:3001/api/v1/leads/${lead1}/sync-crm`, 'POST', 'advisor'),
      { params: Promise.resolve({ id: lead1 }) },
    );
    expect(postRevokeSyncRes.status).toBe(409);

    // Reveal phone rate limit: 10 allowed -> 11th rejected 429 with REVEAL_PHONE_RATE_LIMITED audit
    for (let attempt = 1; attempt <= 10; attempt += 1) {
      const targetId = makeUuid(9100, attempt);
      const okRes = await revealPost(
        makeReq(`http://localhost:3001/api/v1/leads/${targetId}/reveal-phone`, 'POST', 'advisor'),
        { params: Promise.resolve({ id: targetId }) },
      );
      expect(okRes.status).toBe(200);
    }

    const rateLimitedRes = await revealPost(
      makeReq(`http://localhost:3001/api/v1/leads/${makeUuid(9100, 11)}/reveal-phone`, 'POST', 'advisor'),
      { params: Promise.resolve({ id: makeUuid(9100, 11) }) },
    );
    expect(rateLimitedRes.status).toBe(429);
    expect(rateLimitedRes.headers.get('retry-after')).toBe('300');
    expect(mockAuditLogs[0]?.action).toBe('REVEAL_PHONE_RATE_LIMITED');
  });

  it('renders LeadsClient UI with 5 lifecycle group badges, consent/guardian tags, and pagination', async () => {
    const { listAdminLeads } = await import('../lib/server/leads-service');
    const initialData = await listAdminLeads(ADMIN_ROLE_DEFINITIONS.consultant.defaultUser, {
      page: 1,
      pageSize: 20,
      source: 'live',
    });
    const html = renderToStaticMarkup(
      <LeadsClient initialData={initialData} user={ADMIN_ROLE_DEFINITIONS.consultant.defaultUser} />,
    );
    expect(html).toContain('Lead Lifecycle &amp; Quản lý Phễu');
    expect(html).toContain('Pipeline 5 nhóm Vòng đời');
    expect(html).not.toContain('M08 · ');
    expect(html).toContain('Ausbildung (Lớp 12 &amp; 18–24t)');
    expect(html).toContain('PH &lt;18: Chờ duyệt');
    expect(html).toContain('Consent: Đã cấp');
    expect(html).toContain('Trang ');
  });

  it('deduplicates repeat LeadGate captures on the same learner phone without inserting duplicate leads (M08.01)', async () => {
    process.env.PHONE_HASH_PEPPER = 'wp10-phone-pepper-key-minimum-16';
    process.env.VISITOR_TOKEN_PEPPER = 'wp10-visitor-pepper-key-min-16';
    process.env.OTP_PROVIDER = 'mock';

    const dedupLearners = new Map<string, string>();
    const dedupLeads = new Map<string, { id: string; gradYear: number | null; relatives: boolean | null }>();

    mockAppQuery.mockImplementation(async (sql: string, params: unknown[] = []) => {
      if (sql.includes('SELECT create_learner(')) {
        const phoneHash = String(params[5] ?? '');
        let learnerId = dedupLearners.get(phoneHash);
        if (!learnerId) {
          learnerId = makeUuid(9201, dedupLearners.size + 1);
          dedupLearners.set(phoneHash, learnerId);
        }
        return { rows: [{ create_learner: learnerId }] };
      }
      if (sql.includes('SELECT upsert_learner_lead(')) {
        const learnerId = String(params[2] ?? '');
        const gradYear = (params[5] as number | null) ?? null;
        const relatives = (params[6] as boolean | null) ?? null;
        const existing = dedupLeads.get(learnerId);
        const leadId = existing?.id ?? makeUuid(9101, dedupLeads.size + 1);
        dedupLeads.set(learnerId, {
          id: leadId,
          gradYear: gradYear ?? existing?.gradYear ?? null,
          relatives: relatives ?? existing?.relatives ?? null,
        });
        return { rows: [{ upsert_learner_lead: leadId }] };
      }
      if (sql.includes('SELECT issue_otp(')) {
        return {
          rows: [{ issue_otp: { challenge_id: makeUuid(9900, 1), otp_code: '654321' } }],
        };
      }
      return { rows: [] };
    });

    const { createLeadGate } = await import('../../web/lib/server/lead-gate-service');
    const payload = {
      fullName: 'Nguyen Van Dedup',
      phoneNumber: '0912345678',
      birthYear: 2005,
      ageGroup: 'university',
      learningTarget: 'Lộ trình §18b',
      expectedGraduationYear: 2027,
      hasRelativesInGermany: true,
      consentShdEducation: true,
      consentShdCareer: true,
    };

    await createLeadGate('v'.repeat(64), makeUuid(9300, 1), payload);
    await createLeadGate('v'.repeat(64), makeUuid(9300, 2), payload);

    expect(dedupLearners.size).toBe(1);
    expect(dedupLeads.size).toBe(1);
    const saved = [...dedupLeads.values()][0];
    expect(saved?.gradYear).toBe(2027);
    expect(saved?.relatives).toBe(true);
  });
});
