import 'server-only';
import { hasAnyPermission, hasPermission, type AdminPermission } from '../permissions';
import type { AnyAdminRole } from '../roles';
import { getAdminPool } from './db';
import { getAdminEnv } from './env';

export type DashboardDateRange = '7d' | '30d' | 'all';
export type DashboardExamStandard = 'all' | 'osd' | 'goethe';

export interface DashboardFilters {
  range: DashboardDateRange;
  standard: DashboardExamStandard;
}

export interface FunnelStage {
  label: string;
  count: number;
  conversionPct: number;
}

export interface ProviderDistributionItem {
  label: string;
  attempts: number;
  publishedExams: number;
  sharePct: number;
  toneClass: string;
}

export interface WrongQuestionItem {
  sourceQuestionId: string;
  promptText: string;
  skill: string;
  sectionTitle: string;
  examSlug: string;
  examTitle: string;
  attemptCount: number;
  wrongCount: number;
  wrongRatePct: number;
}

export interface AcademicKpiBlock {
  totalAttempts: number;
  completedAttempts: number;
  completionRatePct: number;
  gradedCount: number;
  averageScorePct: number | null;
  passRatePct: number | null;
  distribution: ProviderDistributionItem[];
  topWrongQuestions: WrongQuestionItem[];
}

export interface UnconnectedMetric {
  label: string;
  value: null;
  displayValue: 'N/A';
  reason: string;
}

export interface ConversionKpiBlock {
  totalLeads: number;
  verifiedLeads: number;
  validConsentLeads: number;
  hotProgramLeads: number;
  under18PendingGuardianLeads: number;
  syncedCrmCount: number;
  crmConversionRatePct: number | null;
  funnel: FunnelStage[];
  unconnectedMetrics: {
    seoVisits: UnconnectedMetric;
    cac: UnconnectedMetric;
    roi: UnconnectedMetric;
  };
}

export interface OperationsKpiBlock {
  database: {
    status: 'connected' | 'error';
  };
  r2Storage: {
    status: 'configured' | 'not_configured';
  };
  draftPipeline: {
    draft: number;
    aiChecked: number;
    approved: number;
    rejected: number;
    published: number;
    stalePendingOver48h: number;
  } | null;
  crmOutbox: {
    pending: number;
    processing: number;
    delivered: number;
    failed: number;
    deadLetter: number;
  } | null;
  runtime: {
    stage: 'development' | 'test' | 'demo' | 'production';
    isDemoMode: boolean;
    piiKeyConfigured: boolean;
    asOf: string;
  };
}

export interface DashboardAlertItem {
  id: string;
  severity: 'danger' | 'warning' | 'info';
  category: 'academic' | 'leads_crm' | 'compliance' | 'system';
  title: string;
  detail: string;
  count: number;
  actionLabel: string;
  actionHref: '/exams' | '/leads' | '/staff' | '/settings';
}

export interface DemoIsolationContext {
  isDemoEnvironment: true;
  isolatedDemoLeadsCount: number;
  note: string;
}

export interface DashboardKpiData {
  filters: DashboardFilters;
  academic: AcademicKpiBlock;
  conversion: ConversionKpiBlock | null;
  operations: OperationsKpiBlock;
  alerts: DashboardAlertItem[];
  demoContext: DemoIsolationContext | null;
  generatedAt: string;
}

export function normalizeDashboardFilters(raw?: {
  range?: string | null;
  standard?: string | null;
}): DashboardFilters {
  const range: DashboardDateRange =
    raw?.range === '7d' || raw?.range === '30d' || raw?.range === 'all' ? raw.range : 'all';
  const standard: DashboardExamStandard =
    raw?.standard === 'osd' || raw?.standard === 'goethe' || raw?.standard === 'all'
      ? raw.standard
      : 'all';
  return { range, standard };
}

function resolveRangeCutoff(range: DashboardDateRange): Date | null {
  if (range === '7d') return new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  if (range === '30d') return new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  return null;
}

function isR2Configured(): boolean {
  return Boolean(
    process.env.R2_S3_ENDPOINT?.trim() &&
      process.env.R2_ACCESS_KEY_ID?.trim() &&
      process.env.R2_SECRET_ACCESS_KEY?.trim(),
  );
}

export async function getDashboardKpiData(options?: {
  range?: string | null;
  standard?: string | null;
  actorRole?: AnyAdminRole;
}): Promise<DashboardKpiData> {
  const pool = getAdminPool();
  const env = getAdminEnv();
  const filters = normalizeDashboardFilters({
    range: options?.range,
    standard: options?.standard,
  });
  const actorRole: AnyAdminRole = options?.actorRole ?? 'admin';
  const cutoff = resolveRangeCutoff(filters.range);
  const canViewLeads = hasPermission(actorRole, 'leads:read');
  const canViewAcademicOps = hasAnyPermission(actorRole, ['exams:read', 'exams:approve', 'exams:publish', 'system:read']);
  const canViewCrmOps = hasAnyPermission(actorRole, ['leads:read', 'leads:sync_crm', 'system:read']);

  const [
    attemptStatsRes,
    providerAttemptsRes,
    publishedBanksRes,
    wrongQuestionsRes,
    conversionStatsRes,
    draftStatsRes,
    outboxStatsRes,
  ] = await Promise.all([
    pool.query<{
      total_attempts: number;
      completed_attempts: number;
      graded_count: number;
      avg_percentage: string | null;
      passed_count: number;
    }>(
      `SELECT
         COUNT(DISTINCT ea.id)::int AS total_attempts,
         COUNT(DISTINCT ea.id) FILTER (WHERE ea.status IN ('submitted', 'graded'))::int AS completed_attempts,
         COUNT(DISTINCT r.id)::int AS graded_count,
         ROUND(AVG(r.percentage), 1)::text AS avg_percentage,
         COUNT(DISTINCT r.id) FILTER (WHERE r.benchmark_status_code = 'pass')::int AS passed_count
       FROM exam_attempts ea
       JOIN exam_versions ev ON ev.id = ea.version_id
       JOIN exams e ON e.id = ev.exam_id
       LEFT JOIN results r ON r.attempt_id = ea.id
       WHERE ($1::timestamptz IS NULL OR ea.started_at >= $1)
         AND (
           $2::text = 'all'
           OR ($2::text = 'osd' AND (e.provider_format ILIKE '%osd%' OR e.provider_format ILIKE '%ösd%' OR e.slug LIKE 'osd-%'))
           OR ($2::text = 'goethe' AND (e.provider_format ILIKE '%goethe%' OR e.slug LIKE 'goethe-%'))
         )`,
      [cutoff, filters.standard],
    ),
    pool.query<{ bucket: string; cnt: number }>(
      `SELECT
         CASE
           WHEN e.provider_format ILIKE '%goethe%' OR e.slug LIKE 'goethe-%' THEN 'Goethe B1'
           WHEN l.code = 'B2' THEN 'ÖSD B2'
           ELSE 'ÖSD B1'
         END AS bucket,
         COUNT(DISTINCT ea.id)::int AS cnt
       FROM exam_attempts ea
       JOIN exam_versions ev ON ev.id = ea.version_id
       JOIN exams e ON e.id = ev.exam_id
       JOIN levels l ON l.id = e.level_id
       WHERE ($1::timestamptz IS NULL OR ea.started_at >= $1)
         AND (
           $2::text = 'all'
           OR ($2::text = 'osd' AND (e.provider_format ILIKE '%osd%' OR e.provider_format ILIKE '%ösd%' OR e.slug LIKE 'osd-%'))
           OR ($2::text = 'goethe' AND (e.provider_format ILIKE '%goethe%' OR e.slug LIKE 'goethe-%'))
         )
       GROUP BY 1`,
      [cutoff, filters.standard],
    ),
    pool.query<{ bucket: string; exam_count: number }>(
      `SELECT
         CASE
           WHEN e.provider_format ILIKE '%goethe%' OR e.slug LIKE 'goethe-%' THEN 'Goethe B1'
           WHEN l.code = 'B2' THEN 'ÖSD B2'
           ELSE 'ÖSD B1'
         END AS bucket,
         COUNT(DISTINCT e.id)::int AS exam_count
       FROM exams e
       JOIN levels l ON l.id = e.level_id
       JOIN exam_versions ev ON ev.exam_id = e.id AND ev.status = 'published'
       WHERE (
         $1::text = 'all'
         OR ($1::text = 'osd' AND (e.provider_format ILIKE '%osd%' OR e.provider_format ILIKE '%ösd%' OR e.slug LIKE 'osd-%'))
         OR ($1::text = 'goethe' AND (e.provider_format ILIKE '%goethe%' OR e.slug LIKE 'goethe-%'))
       )
       GROUP BY 1`,
      [filters.standard],
    ),
    pool.query<{
      source_question_id: string;
      prompt_text: string;
      skill: string;
      section_title: string;
      exam_slug: string;
      exam_title: string;
      attempt_count: number;
      wrong_count: number;
    }>(
      `SELECT
         q.source_question_id,
         q.prompt_text,
         sk.code AS skill,
         s.title AS section_title,
         e.slug AS exam_slug,
         e.title AS exam_title,
         COUNT(*)::int AS attempt_count,
         COUNT(*) FILTER (WHERE NOT ris.is_correct)::int AS wrong_count
       FROM result_item_scores ris
       JOIN results r ON r.id = ris.result_id
       JOIN questions q ON q.id = ris.question_id
       JOIN sections s ON s.id = q.section_id
       JOIN skills sk ON sk.id = s.skill_id
       JOIN exam_versions ev ON ev.id = q.version_id
       JOIN exams e ON e.id = ev.exam_id
       WHERE ($1::timestamptz IS NULL OR r.graded_at >= $1)
         AND (
           $2::text = 'all'
           OR ($2::text = 'osd' AND (e.provider_format ILIKE '%osd%' OR e.provider_format ILIKE '%ösd%' OR e.slug LIKE 'osd-%'))
           OR ($2::text = 'goethe' AND (e.provider_format ILIKE '%goethe%' OR e.slug LIKE 'goethe-%'))
         )
       GROUP BY q.id, q.source_question_id, q.prompt_text, sk.code, s.title, e.slug, e.title
       HAVING COUNT(*) FILTER (WHERE NOT ris.is_correct) > 0
       ORDER BY wrong_count DESC, attempt_count DESC, q.question_order ASC
       LIMIT 8`,
      [cutoff, filters.standard],
    ),
    canViewLeads
      ? pool.query<{
          total_leads: number;
          verified_leads: number;
          valid_consent_leads: number;
          hot_leads: number;
          under18_pending_guardian: number;
          synced_crm_count: number;
        }>(
          `SELECT
             COUNT(DISTINCT ld.id)::int AS total_leads,
             COUNT(DISTINCT ld.id) FILTER (WHERE lr.phone_verified_at IS NOT NULL)::int AS verified_leads,
             COUNT(DISTINCT ld.id) FILTER (
               WHERE lr.phone_verified_at IS NOT NULL
                 AND (
                   SELECT c.action
                   FROM consents c
                   JOIN consent_texts ct ON ct.id = c.consent_text_id
                   JOIN consent_purposes cp ON cp.id = ct.purpose_id
                   WHERE c.learner_id = lr.id AND cp.code = 'shd_education'
                   ORDER BY c.recorded_at DESC, c.id DESC
                   LIMIT 1
                 ) = 'granted'
                 AND (NOT lr.is_under_18 OR COALESCE(g.verification_status, 'pending') = 'approved')
             )::int AS valid_consent_leads,
             COUNT(DISTINCT ld.id) FILTER (WHERE ld.lead_temperature = 'hot')::int AS hot_leads,
             COUNT(DISTINCT ld.id) FILTER (
               WHERE lr.is_under_18 = true AND COALESCE(g.verification_status, 'pending') <> 'approved'
             )::int AS under18_pending_guardian,
             COUNT(DISTINCT cl.id)::int AS synced_crm_count
           FROM leads ld
           JOIN learners lr ON lr.id = ld.learner_id
           LEFT JOIN guardians g ON g.learner_id = lr.id
           LEFT JOIN crm_links cl ON cl.learner_id = lr.id
           LEFT JOIN exam_attempts ea ON ea.id = ld.latest_attempt_id
           LEFT JOIN exam_versions ev ON ev.id = ea.version_id
           LEFT JOIN exams e ON e.id = ev.exam_id
           WHERE ($1::timestamptz IS NULL OR ld.created_at >= $1)
             AND (
               $2::text = 'all'
               OR (e.id IS NOT NULL AND $2::text = 'osd' AND (e.provider_format ILIKE '%osd%' OR e.provider_format ILIKE '%ösd%' OR e.slug LIKE 'osd-%'))
               OR (e.id IS NOT NULL AND $2::text = 'goethe' AND (e.provider_format ILIKE '%goethe%' OR e.slug LIKE 'goethe-%'))
             )`,
          [cutoff, filters.standard],
        )
      : Promise.resolve({
          rows: [],
        }),
    canViewAcademicOps
      ? pool.query<{
          draft_cnt: number;
          ai_checked_cnt: number;
          approved_cnt: number;
          rejected_cnt: number;
          published_cnt: number;
          stale_pending_cnt: number;
        }>(
          `SELECT
             COUNT(*) FILTER (WHERE workflow_status = 'draft')::int AS draft_cnt,
             COUNT(*) FILTER (WHERE workflow_status = 'ai_checked')::int AS ai_checked_cnt,
             COUNT(*) FILTER (WHERE workflow_status IN ('teacher_approved', 'approved'))::int AS approved_cnt,
             COUNT(*) FILTER (WHERE workflow_status = 'rejected')::int AS rejected_cnt,
             COUNT(*) FILTER (WHERE workflow_status = 'published')::int AS published_cnt,
             COUNT(*) FILTER (WHERE workflow_status IN ('draft', 'ai_checked') AND updated_at < now() - interval '48 hours')::int AS stale_pending_cnt
           FROM admin_exam_drafts`,
        )
      : Promise.resolve({ rows: [] }),
    canViewCrmOps
      ? pool.query<{
          pending_cnt: number;
          processing_cnt: number;
          delivered_cnt: number;
          failed_cnt: number;
          dead_letter_cnt: number;
        }>(
          `SELECT
             COUNT(*) FILTER (WHERE status = 'pending')::int AS pending_cnt,
             COUNT(*) FILTER (WHERE status = 'processing')::int AS processing_cnt,
             COUNT(*) FILTER (WHERE status = 'delivered')::int AS delivered_cnt,
             COUNT(*) FILTER (WHERE status = 'failed')::int AS failed_cnt,
             COUNT(*) FILTER (WHERE status = 'dead_letter')::int AS dead_letter_cnt
           FROM crm_outbox`,
        )
      : Promise.resolve({ rows: [] }),
  ]);

  // SEC-07: Tuyệt đối KHÔNG truy vấn admin_demo_leads trong Production và KHÔNG trộn vào KPI thật
  let demoContext: DemoIsolationContext | null = null;
  if (env.isDemoMode && env.runtimeStage !== 'production') {
    const demoRes = await pool
      .query<{ cnt: number }>(`SELECT COUNT(*)::int AS cnt FROM admin_demo_leads`)
      .catch(() => ({ rows: [{ cnt: 0 }] }));
    demoContext = {
      isDemoEnvironment: true,
      isolatedDemoLeadsCount: demoRes.rows[0]?.cnt ?? 0,
      note: 'Số liệu Demo từ admin_demo_leads được cô lập hoàn toàn, không cộng vào KPI thật bên dưới.',
    };
  }

  const attemptRow = attemptStatsRes.rows[0];
  const totalAttempts = attemptRow?.total_attempts ?? 0;
  const completedAttempts = attemptRow?.completed_attempts ?? 0;
  const completionRatePct =
    totalAttempts > 0 ? Math.min(100, Math.round((completedAttempts / totalAttempts) * 100)) : 0;
  const gradedCount = attemptRow?.graded_count ?? 0;
  const averageScorePct =
    gradedCount > 0 && attemptRow?.avg_percentage !== null && attemptRow?.avg_percentage !== undefined
      ? Number(attemptRow.avg_percentage)
      : null;
  const passRatePct =
    gradedCount > 0 ? Math.round(((attemptRow?.passed_count ?? 0) / gradedCount) * 100) : null;

  const attemptBucketMap = new Map(providerAttemptsRes.rows.map((r) => [r.bucket, r.cnt]));
  const bankBucketMap = new Map(publishedBanksRes.rows.map((r) => [r.bucket, r.exam_count]));

  const rawBuckets: Array<{ label: string; key: string; toneClass: string; show: boolean }> = [
    { label: 'ÖSD B1', key: 'ÖSD B1', toneClass: 'bg-[#da2527]', show: filters.standard !== 'goethe' },
    { label: 'Goethe B1', key: 'Goethe B1', toneClass: 'bg-emerald-600', show: filters.standard !== 'osd' },
    { label: 'ÖSD B2', key: 'ÖSD B2', toneClass: 'bg-indigo-600', show: filters.standard !== 'goethe' },
  ];

  const visibleBuckets = rawBuckets.filter((b) => b.show);
  const bucketAttemptTotal = visibleBuckets.reduce(
    (sum, b) => sum + (attemptBucketMap.get(b.key) ?? 0),
    0,
  );

  const distribution: ProviderDistributionItem[] = visibleBuckets.map((b) => {
    const attempts = attemptBucketMap.get(b.key) ?? 0;
    return {
      label: b.label,
      attempts,
      publishedExams: bankBucketMap.get(b.key) ?? 0,
      sharePct: bucketAttemptTotal > 0 ? Math.round((attempts / bucketAttemptTotal) * 100) : 0,
      toneClass: b.toneClass,
    };
  });

  const topWrongQuestions: WrongQuestionItem[] = wrongQuestionsRes.rows.map((row) => ({
    sourceQuestionId: row.source_question_id,
    promptText: row.prompt_text,
    skill: row.skill,
    sectionTitle: row.section_title,
    examSlug: row.exam_slug,
    examTitle: row.exam_title,
    attemptCount: row.attempt_count,
    wrongCount: row.wrong_count,
    wrongRatePct: row.attempt_count > 0 ? Math.round((row.wrong_count / row.attempt_count) * 100) : 0,
  }));

  let conversion: ConversionKpiBlock | null = null;
  let under18PendingGuardian = 0;
  if (canViewLeads) {
    const cRow = conversionStatsRes.rows[0];
    const totalLeads = cRow?.total_leads ?? 0;
    const verifiedLeads = cRow?.verified_leads ?? 0;
    const validConsentLeads = cRow?.valid_consent_leads ?? 0;
    const hotProgramLeads = cRow?.hot_leads ?? 0;
    under18PendingGuardian = cRow?.under18_pending_guardian ?? 0;
    const syncedCrmCount = cRow?.synced_crm_count ?? 0;

    const funnelBaseline = Math.max(1, totalAttempts);
    conversion = {
      totalLeads,
      verifiedLeads,
      validConsentLeads,
      hotProgramLeads,
      under18PendingGuardianLeads: under18PendingGuardian,
      syncedCrmCount,
      crmConversionRatePct:
        syncedCrmCount > 0 && totalLeads > 0 ? Math.round((syncedCrmCount / totalLeads) * 100) : null,
      funnel: [
        {
          label: 'Bắt đầu làm bài (DB thật)',
          count: totalAttempts,
          conversionPct: totalAttempts > 0 ? 100 : 0,
        },
        {
          label: 'Hoàn thành & nộp bài',
          count: completedAttempts,
          conversionPct: totalAttempts > 0 ? Math.round((completedAttempts / funnelBaseline) * 100) : 0,
        },
        {
          label: 'Lead định danh (Lead Gate)',
          count: totalLeads,
          conversionPct:
            completedAttempts > 0
              ? Math.min(100, Math.round((totalLeads / completedAttempts) * 100))
              : 0,
        },
        {
          label: 'Consent hợp lệ & SĐT xác thực',
          count: validConsentLeads,
          conversionPct:
            totalLeads > 0 ? Math.min(100, Math.round((validConsentLeads / totalLeads) * 100)) : 0,
        },
        {
          label: 'Đồng bộ One Center CRM (crm_links)',
          count: syncedCrmCount,
          conversionPct:
            totalLeads > 0 ? Math.min(100, Math.round((syncedCrmCount / totalLeads) * 100)) : 0,
        },
      ],
      unconnectedMetrics: {
        seoVisits: {
          label: 'Lượt truy cập SEO',
          value: null,
          displayValue: 'N/A',
          reason: 'Chưa kết nối Analytics SEO (GA4 / Plausible)',
        },
        cac: {
          label: 'Chi phí mỗi Lead (CAC)',
          value: null,
          displayValue: 'N/A',
          reason: 'Chưa có nguồn chi phí quảng cáo',
        },
        roi: {
          label: 'ROI / Doanh thu chuyển đổi',
          value: null,
          displayValue: 'N/A',
          reason: 'Chưa kết nối One Center CRM',
        },
      },
    };
  }

  const draftRow = draftStatsRes.rows[0];
  const draftPipeline = canViewAcademicOps
    ? {
        draft: draftRow?.draft_cnt ?? 0,
        aiChecked: draftRow?.ai_checked_cnt ?? 0,
        approved: draftRow?.approved_cnt ?? 0,
        rejected: draftRow?.rejected_cnt ?? 0,
        published: draftRow?.published_cnt ?? 0,
        stalePendingOver48h: draftRow?.stale_pending_cnt ?? 0,
      }
    : null;

  const outboxRow = outboxStatsRes.rows[0];
  const crmOutbox = canViewCrmOps
    ? {
        pending: outboxRow?.pending_cnt ?? 0,
        processing: outboxRow?.processing_cnt ?? 0,
        delivered: outboxRow?.delivered_cnt ?? 0,
        failed: outboxRow?.failed_cnt ?? 0,
        deadLetter: outboxRow?.dead_letter_cnt ?? 0,
      }
    : null;

  const r2Configured = isR2Configured();
  const piiKeyConfigured = Boolean(
    process.env.PII_ENCRYPTION_KEY && process.env.PII_ENCRYPTION_KEY.trim().length >= 32,
  );

  // M01.04 Actionable Alerts — luôn lọc chặt theo quyền RBAC của vai trò đang đăng nhập
  const candidateAlerts: Array<DashboardAlertItem & { requiredPermissions: readonly AdminPermission[] }> = [];

  if (draftPipeline && (draftPipeline.draft + draftPipeline.aiChecked + draftPipeline.approved > 0)) {
    const waitingCount = draftPipeline.draft + draftPipeline.aiChecked + draftPipeline.approved;
    candidateAlerts.push({
      id: 'drafts-pending-review',
      severity: draftPipeline.stalePendingOver48h > 0 ? 'danger' : 'warning',
      category: 'academic',
      title: 'Bản nháp đề thi đang chờ xử lý / duyệt xuất bản',
      detail: `${draftPipeline.draft} nháp mới · ${draftPipeline.aiChecked} đã AI-Check · ${draftPipeline.approved} chờ Admin xuất bản${draftPipeline.stalePendingOver48h > 0 ? ` (${draftPipeline.stalePendingOver48h} quá 48h)` : ''}.`,
      count: waitingCount,
      actionLabel: 'Mở hàng đợi Đề thi',
      actionHref: '/exams',
      requiredPermissions: ['exams:read', 'exams:approve', 'exams:publish'],
    });
  }

  if (crmOutbox && crmOutbox.failed + crmOutbox.deadLetter > 0) {
    const errorCount = crmOutbox.failed + crmOutbox.deadLetter;
    candidateAlerts.push({
      id: 'crm-outbox-errors',
      severity: crmOutbox.deadLetter > 0 ? 'danger' : 'warning',
      category: 'leads_crm',
      title: 'Sự kiện đồng bộ One Center CRM gặp lỗi',
      detail: `${crmOutbox.failed} failed · ${crmOutbox.deadLetter} dead_letter trong bảng crm_outbox cần kiểm tra.`,
      count: errorCount,
      actionLabel: 'Kiểm tra Lead & CRM',
      actionHref: '/leads',
      requiredPermissions: ['leads:read', 'leads:sync_crm'],
    });
  }

  if (canViewLeads && under18PendingGuardian > 0) {
    candidateAlerts.push({
      id: 'under18-guardian-pending',
      severity: 'warning',
      category: 'compliance',
      title: 'Lead dưới 18 tuổi đang chờ xác minh Phụ huynh',
      detail: `${under18PendingGuardian} hồ sơ học viên < 18 tuổi đang bị chặn chăm sóc tiếp thị/CRM theo SEC-04 cho tới khi phụ huynh duyệt.`,
      count: under18PendingGuardian,
      actionLabel: 'Xem hồ sơ Lead <18',
      actionHref: '/leads',
      requiredPermissions: ['leads:read', 'compliance:read'],
    });
  }

  if (!r2Configured) {
    candidateAlerts.push({
      id: 'r2-storage-unconfigured',
      severity: 'info',
      category: 'system',
      title: 'Cloudflare R2 Storage chưa cấu hình đầy đủ',
      detail: 'Thiếu biến môi trường R2_S3_ENDPOINT / R2_ACCESS_KEY_ID / R2_SECRET_ACCESS_KEY; presigned upload Audio đang tạm tắt.',
      count: 1,
      actionLabel: 'Kiểm tra Ngân hàng đề',
      actionHref: '/exams',
      requiredPermissions: ['media:presign', 'system:read'],
    });
  }

  if (env.runtimeStage === 'production' && !piiKeyConfigured) {
    candidateAlerts.push({
      id: 'pii-key-missing',
      severity: 'danger',
      category: 'system',
      title: 'Cảnh báo bảo mật: thiếu PII_ENCRYPTION_KEY đạt chuẩn',
      detail: 'Cần cấu hình khóa AES-256-GCM tối thiểu 32 ký tự để giải mã/mã hóa SĐT an toàn.',
      count: 1,
      actionLabel: 'Quản trị Nhân sự & Bảo mật',
      actionHref: '/staff',
      requiredPermissions: ['staff:read', 'system:read'],
    });
  }

  if (env.isDemoMode && env.runtimeStage === 'demo') {
    candidateAlerts.push({
      id: 'runtime-demo-isolation',
      severity: 'info',
      category: 'system',
      title: 'Hệ thống đang chạy ở chế độ Demo Cô lập',
      detail: 'Đăng nhập nhanh Demo đang bật; KPI thực ở trên tuyệt đối không cộng dữ liệu từ admin_demo_leads.',
      count: 1,
      actionLabel: 'Quản trị Nhân sự',
      actionHref: '/staff',
      requiredPermissions: ['staff:read', 'system:read'],
    });
  }

  const alerts: DashboardAlertItem[] = candidateAlerts
    .filter((alert) => hasAnyPermission(actorRole, alert.requiredPermissions))
    .map(({ requiredPermissions: _ignored, ...publicAlert }) => publicAlert);

  const nowIso = new Date().toISOString();

  return {
    filters,
    academic: {
      totalAttempts,
      completedAttempts,
      completionRatePct,
      gradedCount,
      averageScorePct,
      passRatePct,
      distribution,
      topWrongQuestions,
    },
    conversion,
    operations: {
      database: { status: 'connected' },
      r2Storage: { status: r2Configured ? 'configured' : 'not_configured' },
      draftPipeline,
      crmOutbox,
      runtime: {
        stage: env.runtimeStage,
        isDemoMode: env.isDemoMode,
        piiKeyConfigured,
        asOf: nowIso,
      },
    },
    alerts,
    demoContext,
    generatedAt: nowIso,
  };
}
