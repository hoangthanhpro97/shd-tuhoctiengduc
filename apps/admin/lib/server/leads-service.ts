import 'server-only';
import { decryptPhoneEnvelope, parsePhoneEnvelope } from '@shd/db';
import { ADMIN_ROLE_DEFINITIONS, type AdminRole, type AdminUser } from '../roles';
import { listAdminAuditLogs, recordAdminAuditLog, type AdminAuditRecord } from './audit';
import { getAdminPool } from './db';

export interface AdminLeadItem {
  id: string;
  source: 'demo' | 'live';
  fullName: string;
  email: string | null;
  phoneMasked: string;
  phonePlain: string | null;
  audienceType: 'student_under18' | 'university' | 'worker' | 'parent';
  guardianStatus: 'not_required' | 'pending' | 'approved' | 'rejected' | 'expired';
  targetProgram: string;
  examSlug: string;
  lesenScore: number | null;
  hoerenScore: number | null;
  leadTier: 'hot' | 'warm' | 'nurture';
  crmSyncStatus: 'pending' | 'synced';
  crmSyncedAt: string | null;
  createdAt: string;
}

export interface LeadsListResult {
  items: AdminLeadItem[];
  auditLogs: AdminAuditRecord[];
  totalCount: number;
}

const TARGET_PROGRAM_FROM_GOAL: Record<string, string> = {
  ausbildung: 'Du học nghề Đức',
  career_18b: 'Chương trình §18b',
  intensive: 'Lớp Cấp tốc',
  certificate: 'Chứng chỉ B1/B2',
};

function matchesLeadFilter(
  lead: AdminLeadItem,
  filters: { q?: string; program?: string; crmStatus?: string },
): boolean {
  if (filters.program && filters.program !== 'all' && lead.targetProgram !== filters.program) {
    return false;
  }
  if (filters.crmStatus && filters.crmStatus !== 'all' && lead.crmSyncStatus !== filters.crmStatus) {
    return false;
  }
  if (filters.q) {
    const needle = filters.q.trim().toLowerCase();
    if (
      needle &&
      !lead.fullName.toLowerCase().includes(needle) &&
      !(lead.email ?? '').toLowerCase().includes(needle) &&
      !lead.examSlug.toLowerCase().includes(needle)
    ) {
      return false;
    }
  }
  return true;
}

async function loadRealLeads(role: AdminRole): Promise<AdminLeadItem[]> {
  const pool = getAdminPool();
  const canViewDirect = ADMIN_ROLE_DEFINITIONS[role].canViewFullPhoneDirectly;

  try {
    const res = await pool.query<{
      id: string;
      full_name: string;
      email: string | null;
      phone_encrypted: string;
      age_group: string;
      guardian_status: string | null;
      goal_code: string;
      exam_slug: string | null;
      lesen_score: string | null;
      hoeren_score: string | null;
      lead_temperature: 'hot' | 'warm' | 'nurture';
      crm_synced_at: Date | string | null;
      created_at: Date | string;
    }>(
      `SELECT
         ld.id,
         lr.full_name,
         lr.email,
         lr.phone_encrypted,
         lr.age_group,
         g.verification_status AS guardian_status,
         lg.code AS goal_code,
         e.slug AS exam_slug,
         (
           SELECT SUM(rss.score)
           FROM results r
           JOIN result_section_scores rss ON rss.result_id = r.id
           JOIN sections s ON s.id = rss.section_id
           JOIN skills sk ON sk.id = s.skill_id
           WHERE r.attempt_id = ea.id AND sk.code = 'Lesen'
         ) AS lesen_score,
         (
           SELECT SUM(rss.score)
           FROM results r
           JOIN result_section_scores rss ON rss.result_id = r.id
           JOIN sections s ON s.id = rss.section_id
           JOIN skills sk ON sk.id = s.skill_id
           WHERE r.attempt_id = ea.id AND sk.code = 'Hoeren'
         ) AS hoeren_score,
         ld.lead_temperature,
         cl.synced_at AS crm_synced_at,
         ld.created_at
       FROM leads ld
       JOIN learners lr ON lr.id = ld.learner_id
       JOIN learning_goals lg ON lg.id = ld.learning_goal_id
       LEFT JOIN guardians g ON g.learner_id = lr.id
       LEFT JOIN exam_attempts ea ON ea.id = ld.latest_attempt_id
       LEFT JOIN exam_versions ev ON ev.id = ea.version_id
       LEFT JOIN exams e ON e.id = ev.exam_id
       LEFT JOIN crm_links cl ON cl.learner_id = lr.id
       ORDER BY ld.created_at DESC
       LIMIT 50`,
    );

    return res.rows.map((row) => {
      const envelope = parsePhoneEnvelope(row.phone_encrypted);
      const decrypted = canViewDirect ? decryptPhoneEnvelope(row.phone_encrypted) : null;
      const phoneMasked = envelope?.masked ?? '09x****xxx';
      const phonePlain = canViewDirect
        ? decrypted ??
          (row.phone_encrypted.startsWith('0')
            ? row.phone_encrypted
            : envelope
              ? 'Không thể giải mã SĐT (lệch khóa PII)'
              : 'Hồ sơ cũ trước nâng cấp AES-256-GCM')
        : null;

      return {
        id: row.id,
        source: 'live',
        fullName: row.full_name,
        email: row.email,
        phoneMasked,
        phonePlain,
        audienceType:
          row.age_group === 'student_under18' ||
          row.age_group === 'university' ||
          row.age_group === 'worker' ||
          row.age_group === 'parent'
            ? row.age_group
            : 'university',
        guardianStatus:
          row.age_group === 'student_under18'
            ? ((row.guardian_status as AdminLeadItem['guardianStatus']) ?? 'pending')
            : 'not_required',
        targetProgram: TARGET_PROGRAM_FROM_GOAL[row.goal_code] ?? 'Chứng chỉ B1/B2',
        examSlug: row.exam_slug ?? 'osd-b1-mock-01',
        lesenScore: row.lesen_score !== null ? Number(row.lesen_score) : null,
        hoerenScore: row.hoeren_score !== null ? Number(row.hoeren_score) : null,
        leadTier: row.lead_temperature,
        crmSyncStatus: row.crm_synced_at ? 'synced' : 'pending',
        crmSyncedAt: row.crm_synced_at ? new Date(row.crm_synced_at).toISOString() : null,
        createdAt: new Date(row.created_at).toISOString(),
      };
    });
  } catch {
    return [];
  }
}

export async function listAdminLeads(
  actor: AdminUser,
  filters: { q?: string; program?: string; crmStatus?: string } = {},
): Promise<LeadsListResult> {
  const pool = getAdminPool();
  const canViewDirect = ADMIN_ROLE_DEFINITIONS[actor.role].canViewFullPhoneDirectly;

  const [demoRes, liveLeads, auditLogs] = await Promise.all([
    pool.query<{
      id: string;
      full_name: string;
      email: string | null;
      phone_masked: string;
      phone_plain: string;
      audience_type: 'student_under18' | 'university' | 'worker';
      guardian_status: 'not_required' | 'pending' | 'approved';
      target_program: string;
      exam_slug: string;
      lesen_score: string | null;
      hoeren_score: string | null;
      lead_tier: 'hot' | 'warm' | 'nurture';
      crm_sync_status: 'pending' | 'synced';
      crm_synced_at: Date | string | null;
      created_at: Date | string;
    }>(
      `SELECT id, full_name, email, phone_masked, phone_plain, audience_type,
              guardian_status, target_program, exam_slug, lesen_score, hoeren_score,
              lead_tier, crm_sync_status, crm_synced_at, created_at
         FROM admin_demo_leads
        ORDER BY created_at DESC`,
    ),
    loadRealLeads(actor.role),
    listAdminAuditLogs(25),
  ]);

  const demoLeads: AdminLeadItem[] = demoRes.rows.map((row) => ({
    id: row.id,
    source: 'demo',
    fullName: row.full_name,
    email: row.email,
    phoneMasked: row.phone_masked,
    // Tư vấn viên mặc định bị che SĐT, chỉ mở khi bấm "Mở khóa SĐT" để ghi Audit Log
    phonePlain: canViewDirect ? row.phone_plain : null,
    audienceType: row.audience_type,
    guardianStatus: row.guardian_status,
    targetProgram: row.target_program,
    examSlug: row.exam_slug,
    lesenScore: row.lesen_score !== null ? Number(row.lesen_score) : null,
    hoerenScore: row.hoeren_score !== null ? Number(row.hoeren_score) : null,
    leadTier: row.lead_tier,
    crmSyncStatus: row.crm_sync_status,
    crmSyncedAt: row.crm_synced_at ? new Date(row.crm_synced_at).toISOString() : null,
    createdAt: new Date(row.created_at).toISOString(),
  }));

  const combined = [...liveLeads, ...demoLeads].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  );
  const filtered = combined.filter((item) => matchesLeadFilter(item, filters));

  return {
    items: filtered,
    auditLogs,
    totalCount: combined.length,
  };
}

export async function revealLeadPhoneNumber(
  leadId: string,
  actor: AdminUser,
): Promise<{ phonePlain: string; auditLog: AdminAuditRecord } | null> {
  const pool = getAdminPool();
  const demoRes = await pool.query<{ id: string; full_name: string; phone_plain: string }>(
    `SELECT id, full_name, phone_plain FROM admin_demo_leads WHERE id = $1`,
    [leadId],
  );

  let phonePlain: string | null = demoRes.rows[0]?.phone_plain ?? null;
  let targetType = 'admin_demo_leads';
  let fullName = demoRes.rows[0]?.full_name ?? 'Học viên';

  if (!phonePlain) {
    const liveRes = await pool.query<{ id: string; full_name: string; phone_encrypted: string }>(
      `SELECT ld.id, lr.full_name, lr.phone_encrypted
         FROM leads ld
         JOIN learners lr ON lr.id = ld.learner_id
        WHERE ld.id = $1`,
      [leadId],
    );
    if (liveRes.rows[0]) {
      targetType = 'leads';
      fullName = liveRes.rows[0].full_name;
      const rawEncrypted = liveRes.rows[0].phone_encrypted;
      const decrypted = decryptPhoneEnvelope(rawEncrypted);
      if (decrypted) {
        phonePlain = decrypted;
      } else if (rawEncrypted.startsWith('0')) {
        phonePlain = rawEncrypted;
      } else if (parsePhoneEnvelope(rawEncrypted)) {
        phonePlain = 'Không thể giải mã SĐT (lệch khóa PII)';
      } else {
        phonePlain = 'Hồ sơ cũ trước nâng cấp AES-256-GCM (chưa lưu ciphertext)';
      }
    }
  }

  if (!phonePlain) return null;

  const auditLog = await recordAdminAuditLog({
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'VIEW_LEAD_PHONE',
    targetType,
    targetId: leadId,
    metadata: { fullName },
  });

  return { phonePlain, auditLog };
}

export async function syncLeadToOneCenterCrm(
  leadId: string,
  actor: AdminUser,
): Promise<{ crmSyncStatus: 'synced'; crmSyncedAt: string; auditLog: AdminAuditRecord } | null> {
  const pool = getAdminPool();
  const res = await pool.query<{ id: string; full_name: string; crm_synced_at: Date | string }>(
    `UPDATE admin_demo_leads
        SET crm_sync_status = 'synced',
            crm_synced_at = COALESCE(crm_synced_at, now())
      WHERE id = $1
      RETURNING id, full_name, crm_synced_at`,
    [leadId],
  );

  let syncedAt: string | null = res.rows[0]?.crm_synced_at
    ? new Date(res.rows[0].crm_synced_at).toISOString()
    : null;
  let targetType = 'admin_demo_leads';
  let fullName = res.rows[0]?.full_name ?? 'Học viên';

  if (!syncedAt) {
    const liveRes = await pool.query<{ id: string; learner_id: string; full_name: string }>(
      `SELECT ld.id, ld.learner_id, lr.full_name
         FROM leads ld
         JOIN learners lr ON lr.id = ld.learner_id
        WHERE ld.id = $1`,
      [leadId],
    );
    if (!liveRes.rows[0]) return null;
    targetType = 'leads';
    fullName = liveRes.rows[0].full_name;
    syncedAt = new Date().toISOString();
    await pool.query(
      `INSERT INTO crm_links (learner_id, one_center_student_id, crm_status, synced_at)
       VALUES ($1, $2, 'synced', now())
       ON CONFLICT (learner_id) DO UPDATE SET
         crm_status = 'synced',
         synced_at = now()`,
      [liveRes.rows[0].learner_id, `OC-DEMO-${leadId.slice(0, 8).toUpperCase()}`],
    );
  }

  const auditLog = await recordAdminAuditLog({
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'SYNC_LEAD_CRM',
    targetType,
    targetId: leadId,
    metadata: { crm: 'One Center CRM', fullName },
  });

  return {
    crmSyncStatus: 'synced',
    crmSyncedAt: syncedAt,
    auditLog,
  };
}
