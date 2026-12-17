import 'server-only';
import {
  formatVnDateKey,
  type DashboardDataOriginFilter,
  type DashboardDateRange,
  type DashboardExamStandard,
} from '../dashboard-analytics';

function formatVnShortLabel(dayVn: string): string {
  const parts = dayVn.split('-');
  if (parts.length === 3) {
    return `${parts[2]}/${parts[1]}`;
  }
  return dayVn;
}
import {
  MARKETING_CHANNEL_LABELS,
  type MarketingCostCategory,
  type MarketingCostLedgerItem,
  type MarketingLedgerChannel,
} from '../marketing-cost-contract';
import { evaluatePqlCandidate, type PqlEvaluationInput } from '../pql-scoring';
import { buildCrmEligibleSql, type AdminQueryExecutor } from './lead-reconciliation';

export interface MacroChannelPerformance {
  key: 'organic' | 'paid';
  label: string;
  visitorsCount: number;
  activatedVisitorsCount: number;
  activationRatePct: number | null;
  leadsCount: number;
  eligibleLeadsCount: number;
  hotPqlCount: number;
  leadConversionRatePct: number | null;
}

export interface AttributionChannelGroupItem {
  key: Exclude<MarketingLedgerChannel, 'all_channels'>;
  label: string;
  macroGroup: 'organic' | 'paid';
  visitorsCount: number;
  activatedVisitorsCount: number;
  activationRatePct: number | null;
  leadsCount: number;
  eligibleLeadsCount: number;
  hotPqlCount: number;
}

export interface AttributionDeviceItem {
  key: 'mobile' | 'desktop' | 'tablet' | 'unknown';
  label: string;
  visitorsCount: number;
  leadsCount: number;
  pctVisitors: number | null;
}

export interface AttributionDailyChannelPoint {
  dayVn: string;
  label: string;
  organicVisitors: number;
  paidVisitors: number;
  organicLeads: number;
  paidLeads: number;
}

export interface OrganicPaidFunnelStep {
  key: 'visitors' | 'activated' | 'leads' | 'eligible' | 'hot_pql';
  label: string;
  organicCount: number;
  paidCount: number;
  totalCount: number;
}

export interface SessionDepthSummary {
  totalSessions: number;
  avgPagesPerSession: number | null;
  organicPagesPerSession: number | null;
  paidPagesPerSession: number | null;
}

export interface ThreeTierCplSummary {
  totalCostVnd: number;
  mediaAdsCostVnd: number;
  contentSeoCostVnd: number;
  infraOpsCostVnd: number;
  staffOpsCostVnd: number;
  otherFixedCostVnd: number;
  totalOpsCostVnd: number;
  paidLeadsCount: number;
  paidEligibleLeadsCount: number;
  organicLeadsCount: number;
  totalLeadsAllCount: number;
  mediaCplVnd: number | null;
  mediaCpqlVnd: number | null;
  blendedCplVnd: number | null;
  fullyLoadedCplVnd: number | null;
}

export interface MonthlyCplTrendPoint {
  periodMonth: string;
  totalLeads: number;
  paidLeads: number;
  mediaCostVnd: number;
  blendedCostVnd: number;
  totalCostVnd: number;
  mediaCplVnd: number | null;
  blendedCplVnd: number | null;
  fullyLoadedCplVnd: number | null;
}

export interface CampaignScorecardRow {
  utmCampaign: string;
  channelGroup: string;
  utmSource: string | null;
  costVnd: number;
  visitorsCount: number;
  activatedVisitorsCount: number;
  activationRatePct: number | null;
  leadsCount: number;
  firstTouchLeadsCount: number;
  lastTouchLeadsCount: number;
  eligibleLeadsCount: number;
  cplVnd: number | null;
  cpqlVnd: number | null;
  hotPqlCount: number;
  hotPqlRatePct: number | null;
}

export interface GrowthAttributionAndCostBundle {
  organicPaidBreakdown: {
    organic: MacroChannelPerformance;
    paid: MacroChannelPerformance;
  };
  channelGroupBreakdown: AttributionChannelGroupItem[];
  deviceBreakdown: AttributionDeviceItem[];
  sessionDepth: SessionDepthSummary;
  dailyChannelTrend: AttributionDailyChannelPoint[];
  organicPaidFunnel: OrganicPaidFunnelStep[];
  cplSummary: ThreeTierCplSummary;
  monthlyCplTrend: MonthlyCplTrendPoint[];
  campaignScorecard: CampaignScorecardRow[];
  recentCostEntries: MarketingCostLedgerItem[];
}

const CHANNEL_ORDER: ReadonlyArray<Exclude<MarketingLedgerChannel, 'all_channels'>> = [
  'paid_ads',
  'organic_seo',
  'organic_geo',
  'social_organic',
  'referral',
  'direct',
];

const LEARNING_ACT_EVENTS = [
  'lesson_started',
  'lesson_completed',
  'diktat_completed',
  'audio_played',
  'explanation_viewed',
  'exam_started',
  'exam_submitted',
];

function pctOrNull(num: number, den: number): number | null {
  if (den <= 0) return null;
  return Math.round((num / den) * 100);
}

function macroBucketForChannel(channelGroup: string | null | undefined): 'organic' | 'paid' {
  return channelGroup === 'paid_ads' ? 'paid' : 'organic';
}

function toIsoDate(val: string | Date): string {
  if (val instanceof Date) return val.toISOString().slice(0, 10);
  return String(val).slice(0, 10);
}

function toIsoTs(val: string | Date): string {
  if (val instanceof Date) return val.toISOString();
  return new Date(val).toISOString();
}

function isMissing0047SchemaError(err: unknown): boolean {
  const code = (err as { code?: string })?.code;
  return code === '42P01' || code === '42703';
}

export async function fetchGrowthAttributionCostAndScorecard(input: {
  executor: AdminQueryExecutor;
  range: DashboardDateRange;
  standard: DashboardExamStandard;
  dataOrigin: DashboardDataOriginFilter;
  cutoff: Date | null;
  now: Date;
  buildStandardFilterSql: (paramIndex: number, standardAlias?: string, examAlias?: string) => string;
}): Promise<GrowthAttributionAndCostBundle> {
  const { executor, standard, dataOrigin, cutoff, now, buildStandardFilterSql } = input;
  const standardFilter2 = buildStandardFilterSql(2, 'es', 'e');
  const isCrmEligibleSql = buildCrmEligibleSql('ld', 'lr', 'gd');
  const cutoffVnDate = cutoff ? formatVnDateKey(cutoff) : null;

  const [
    visitorChannelsRes,
    activatedVisitorRes,
    sessionDepthRes,
    leadRowsRes,
    costRowsRes,
    monthlyLeadsRes,
    dailyVisitorChannelRes,
    dailyLeadChannelRes,
  ] = await Promise.all([
    executor
      .query<{
        channel_group: string;
        device_type: string | null;
        first_utm_campaign: string | null;
        last_utm_campaign: string | null;
        first_utm_source: string | null;
        last_utm_source: string | null;
        visitors_cnt: number;
      }>(
        `SELECT
           COALESCE(channel_group, 'direct') AS channel_group,
           device_type,
           first_utm_campaign,
           last_utm_campaign,
           first_utm_source,
           last_utm_source,
           COUNT(*)::int AS visitors_cnt
         FROM v_staff_visitor_analytics
         WHERE data_origin = $1
           AND ($2::timestamptz IS NULL OR first_seen_at >= $2)
         GROUP BY 1, 2, 3, 4, 5, 6`,
        [dataOrigin, cutoff],
      )
      .catch((err) => {
        if (isMissing0047SchemaError(err)) return { rows: [] };
        throw err;
      }),
    executor
      .query<{
        channel_group: string;
        utm_campaign: string | null;
        activated_cnt: number;
      }>(
        `SELECT
           COALESCE(le.channel_group, v.channel_group, 'direct') AS channel_group,
           NULLIF(COALESCE(le.last_utm_campaign, le.first_utm_campaign, v.last_utm_campaign, v.first_utm_campaign), '') AS utm_campaign,
           COUNT(DISTINCT le.visitor_id)::int AS activated_cnt
         FROM v_staff_learning_event_analytics le
         JOIN v_staff_visitor_analytics v ON v.visitor_id = le.visitor_id
         WHERE le.data_origin = $1
           AND v.data_origin = $1
           AND le.event_name = ANY($2::text[])
           AND ($3::timestamptz IS NULL OR le.created_at >= $3)
         GROUP BY 1, 2`,
        [dataOrigin, LEARNING_ACT_EVENTS, cutoff],
      )
      .catch((err) => {
        if (isMissing0047SchemaError(err)) return { rows: [] };
        throw err;
      }),
    executor
      .query<{
        total_sessions: number;
        avg_pages: string | null;
        organic_avg_pages: string | null;
        paid_avg_pages: string | null;
      }>(
        `WITH per_session AS (
           SELECT
             le.session_id,
             COALESCE(MAX(le.channel_group) FILTER (WHERE le.channel_group IS NOT NULL), 'direct') AS channel_group,
             GREATEST(
               1,
               COUNT(DISTINCT COALESCE(le.page_path, CASE WHEN le.exam_slug IS NOT NULL THEN '/c/' || le.exam_slug ELSE NULL END, le.module_key))
             )::numeric AS page_count
           FROM v_staff_learning_event_analytics le
           WHERE le.data_origin = $1
             AND le.session_id IS NOT NULL
             AND ($2::timestamptz IS NULL OR le.created_at >= $2)
           GROUP BY le.session_id
         )
         SELECT
           COUNT(*)::int AS total_sessions,
           ROUND(AVG(page_count)::numeric, 2)::text AS avg_pages,
           ROUND(AVG(page_count) FILTER (WHERE channel_group <> 'paid_ads')::numeric, 2)::text AS organic_avg_pages,
           ROUND(AVG(page_count) FILTER (WHERE channel_group = 'paid_ads')::numeric, 2)::text AS paid_avg_pages
         FROM per_session`,
        [dataOrigin, cutoff],
      )
      .catch((err) => {
        if (isMissing0047SchemaError(err)) return { rows: [] };
        throw err;
      }),
    executor
      .query<{
        lead_id: string;
        learner_id: string;
        age_group: string;
        is_under_18: boolean;
        has_verified_phone: boolean;
        lifecycle_group: string | null;
        lead_temperature: string | null;
        learning_goal_code: string | null;
        exam_timeline: string | null;
        expected_graduation_year: number | null;
        has_relatives_in_germany: boolean | null;
        guardian_status: string | null;
        marketing_opt_in: boolean;
        total_attempts_count: number;
        completed_attempts_count: number;
        dropoff_attempts_count: number;
        latest_level_code: string | null;
        latest_score_pct: string | null;
        lesen_score_pct: string | null;
        hoeren_score_pct: string | null;
        is_crm_eligible: boolean;
        channel_group: string;
        device_type: string | null;
        first_utm_campaign: string | null;
        last_utm_campaign: string | null;
        first_utm_source: string | null;
        last_utm_source: string | null;
      }>(
        `WITH skill_scores AS (
           SELECT
             r.attempt_id,
             MAX(CASE WHEN lower(sk.code) = 'lesen' AND rss.max_score > 0 THEN ROUND((rss.score::numeric / rss.max_score) * 100, 1) END) AS lesen_pct,
             MAX(CASE WHEN lower(sk.code) = 'hoeren' AND rss.max_score > 0 THEN ROUND((rss.score::numeric / rss.max_score) * 100, 1) END) AS hoeren_pct
           FROM results r
           JOIN result_section_scores rss ON rss.result_id = r.id
           JOIN sections sec ON sec.id = rss.section_id
           JOIN skills sk ON sk.id = sec.skill_id
           GROUP BY r.attempt_id
         )
         SELECT
           ld.id AS lead_id,
           lr.id AS learner_id,
           lr.age_group,
           lr.is_under_18,
           (lr.phone_verified_at IS NOT NULL) AS has_verified_phone,
           ld.lifecycle_group,
           ld.lead_temperature,
           lg.code AS learning_goal_code,
           ld.exam_timeline,
           ld.expected_graduation_year,
           ld.has_relatives_in_germany,
           gd.verification_status AS guardian_status,
           (ld.marketing_opt_out_at IS NULL) AS marketing_opt_in,
           COALESCE(ld.total_attempts_count, 1)::int AS total_attempts_count,
           (SELECT COUNT(*)::int FROM exam_attempts ea_c WHERE ea_c.learner_id = lr.id AND ea_c.status IN ('submitted', 'graded')) AS completed_attempts_count,
           (SELECT COUNT(*)::int FROM exam_attempts ea_d WHERE ea_d.learner_id = lr.id AND ea_d.status = 'in_progress' AND ea_d.started_at < clock_timestamp() - interval '24 hours') AS dropoff_attempts_count,
           lv.code AS latest_level_code,
           res.percentage::text AS latest_score_pct,
           ss.lesen_pct::text AS lesen_score_pct,
           ss.hoeren_pct::text AS hoeren_score_pct,
           (${isCrmEligibleSql}) AS is_crm_eligible,
           COALESCE(ld.channel_group, 'direct') AS channel_group,
           ld.device_type,
           ld.first_utm_campaign,
           ld.last_utm_campaign,
           ld.first_utm_source,
           ld.last_utm_source
         FROM leads ld
         JOIN v_masked_learners lr ON lr.id = ld.learner_id
         LEFT JOIN v_masked_guardians gd ON gd.learner_id = lr.id
         LEFT JOIN learning_goals lg ON lg.id = ld.learning_goal_id
         LEFT JOIN exam_attempts ea ON ea.id = ld.latest_attempt_id
         LEFT JOIN exam_versions ev ON ev.id = ea.version_id
         LEFT JOIN exams e ON e.id = ev.exam_id
         LEFT JOIN exam_standards es ON es.id = e.standard_id
         LEFT JOIN levels lv ON lv.id = e.level_id
         LEFT JOIN results res ON res.attempt_id = ea.id
         LEFT JOIN skill_scores ss ON ss.attempt_id = ea.id
         WHERE ld.data_origin = $1
           AND ($2::text = 'all' OR (es.id IS NOT NULL AND ${standardFilter2}))
           AND ($3::timestamptz IS NULL OR COALESCE(ea.started_at, ld.created_at) >= $3)`,
        [dataOrigin, standard, cutoff],
      )
      .catch((err) => {
        if (isMissing0047SchemaError(err)) return { rows: [] };
        throw err;
      }),
    executor
      .query<{
        id: string;
        period_month: string;
        period_start: string | Date;
        period_end: string | Date;
        data_origin: string;
        cost_category: string;
        channel_group: string;
        utm_campaign: string | null;
        utm_source: string | null;
        title: string;
        amount_vnd: string | number;
        notes: string | null;
        created_by: string;
        updated_by: string;
        created_at: string | Date;
        updated_at: string | Date;
      }>(
        `SELECT
           id, period_month, period_start, period_end, data_origin, cost_category,
           channel_group, utm_campaign, utm_source, title, amount_vnd, notes,
           created_by, updated_by, created_at, updated_at
         FROM marketing_cost_ledger
         WHERE data_origin = $1
         ORDER BY period_month DESC, created_at DESC`,
        [dataOrigin],
      )
      .catch((err) => {
        if (isMissing0047SchemaError(err)) return { rows: [] };
        throw err;
      }),
    executor
      .query<{
        period_month: string;
        total_leads: number;
        paid_leads: number;
      }>(
        `SELECT
           to_char(created_at AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM') AS period_month,
           COUNT(*)::int AS total_leads,
           COUNT(*) FILTER (WHERE channel_group = 'paid_ads')::int AS paid_leads
         FROM leads
         WHERE data_origin = $1
         GROUP BY 1
         ORDER BY 1 ASC`,
        [dataOrigin],
      )
      .catch((err) => {
        if (isMissing0047SchemaError(err)) return { rows: [] };
        throw err;
      }),
    executor
      .query<{
        day_vn: string;
        organic_visitors: number;
        paid_visitors: number;
      }>(
        `SELECT
           to_char(first_seen_day_vn, 'YYYY-MM-DD') AS day_vn,
           COUNT(*) FILTER (WHERE COALESCE(channel_group, 'direct') <> 'paid_ads')::int AS organic_visitors,
           COUNT(*) FILTER (WHERE channel_group = 'paid_ads')::int AS paid_visitors
         FROM v_staff_visitor_analytics
         WHERE data_origin = $1
           AND ($2::timestamptz IS NULL OR first_seen_at >= $2)
         GROUP BY 1
         ORDER BY 1 ASC`,
        [dataOrigin, cutoff],
      )
      .catch((err) => {
        if (isMissing0047SchemaError(err)) return { rows: [] };
        throw err;
      }),
    executor
      .query<{
        day_vn: string;
        organic_leads: number;
        paid_leads: number;
      }>(
        `SELECT
           to_char((COALESCE(ea.started_at, ld.created_at) AT TIME ZONE 'Asia/Ho_Chi_Minh')::date, 'YYYY-MM-DD') AS day_vn,
           COUNT(DISTINCT ld.id) FILTER (WHERE COALESCE(ld.channel_group, 'direct') <> 'paid_ads')::int AS organic_leads,
           COUNT(DISTINCT ld.id) FILTER (WHERE ld.channel_group = 'paid_ads')::int AS paid_leads
         FROM leads ld
         LEFT JOIN exam_attempts ea ON ea.id = ld.latest_attempt_id
         LEFT JOIN exam_versions ev ON ev.id = ea.version_id
         LEFT JOIN exams e ON e.id = ev.exam_id
         LEFT JOIN exam_standards es ON es.id = e.standard_id
         WHERE ld.data_origin = $1
           AND ($2::text = 'all' OR (es.id IS NOT NULL AND ${standardFilter2}))
           AND ($3::timestamptz IS NULL OR COALESCE(ea.started_at, ld.created_at) >= $3)
         GROUP BY 1
         ORDER BY 1 ASC`,
        [dataOrigin, standard, cutoff],
      )
      .catch((err) => {
        if (isMissing0047SchemaError(err)) return { rows: [] };
        throw err;
      }),
  ]);

  // 1. Visitor & Device & Channel accumulation
  const channelStatsMap = new Map<
    Exclude<MarketingLedgerChannel, 'all_channels'>,
    {
      visitors: number;
      activated: number;
      leads: number;
      eligible: number;
      hotPql: number;
    }
  >();
  for (const ch of CHANNEL_ORDER) {
    channelStatsMap.set(ch, { visitors: 0, activated: 0, leads: 0, eligible: 0, hotPql: 0 });
  }

  const deviceStatsMap = new Map<'mobile' | 'desktop' | 'tablet' | 'unknown', { visitors: number; leads: number }>([
    ['mobile', { visitors: 0, leads: 0 }],
    ['desktop', { visitors: 0, leads: 0 }],
    ['tablet', { visitors: 0, leads: 0 }],
    ['unknown', { visitors: 0, leads: 0 }],
  ]);

  const campaignMap = new Map<
    string,
    {
      utmCampaign: string;
      channelGroup: string;
      utmSource: string | null;
      costVnd: number;
      visitorsCount: number;
      activatedVisitorsCount: number;
      leadsCount: number;
      firstTouchLeadsCount: number;
      lastTouchLeadsCount: number;
      eligibleLeadsCount: number;
      hotPqlCount: number;
    }
  >();

  const ensureCampaign = (name: string, channelGroup = 'paid_ads', utmSource: string | null = null) => {
    const existing = campaignMap.get(name);
    if (existing) {
      if (!existing.utmSource && utmSource) existing.utmSource = utmSource;
      if (existing.channelGroup === 'direct' && channelGroup !== 'direct') existing.channelGroup = channelGroup;
      return existing;
    }
    const created = {
      utmCampaign: name,
      channelGroup,
      utmSource,
      costVnd: 0,
      visitorsCount: 0,
      activatedVisitorsCount: 0,
      leadsCount: 0,
      firstTouchLeadsCount: 0,
      lastTouchLeadsCount: 0,
      eligibleLeadsCount: 0,
      hotPqlCount: 0,
    };
    campaignMap.set(name, created);
    return created;
  };

  for (const row of visitorChannelsRes.rows) {
    if (!row || row.visitors_cnt === undefined) continue;
    const cnt = Number(row.visitors_cnt ?? 0);
    const chKey = CHANNEL_ORDER.includes(row.channel_group as Exclude<MarketingLedgerChannel, 'all_channels'>)
      ? (row.channel_group as Exclude<MarketingLedgerChannel, 'all_channels'>)
      : 'direct';
    const chBucket = channelStatsMap.get(chKey)!;
    chBucket.visitors += cnt;

    const devKey =
      row.device_type === 'mobile' || row.device_type === 'desktop' || row.device_type === 'tablet'
        ? row.device_type
        : 'unknown';
    deviceStatsMap.get(devKey)!.visitors += cnt;

    const campaignName = row.last_utm_campaign || row.first_utm_campaign;
    if (campaignName) {
      const entry = ensureCampaign(campaignName, chKey, row.last_utm_source || row.first_utm_source);
      entry.visitorsCount += cnt;
    }
  }

  for (const row of activatedVisitorRes.rows) {
    if (!row || row.activated_cnt === undefined) continue;
    const cnt = Number(row.activated_cnt ?? 0);
    const chKey = CHANNEL_ORDER.includes(row.channel_group as Exclude<MarketingLedgerChannel, 'all_channels'>)
      ? (row.channel_group as Exclude<MarketingLedgerChannel, 'all_channels'>)
      : 'direct';
    channelStatsMap.get(chKey)!.activated += cnt;

    if (row.utm_campaign) {
      const entry = ensureCampaign(row.utm_campaign, chKey);
      entry.activatedVisitorsCount += cnt;
    }
  }

  // 2. Leads + PQL evaluation per channel & campaign
  for (const ld of leadRowsRes.rows) {
    if (!ld?.lead_id || !ld?.learner_id) continue;
    const chKey = CHANNEL_ORDER.includes(ld.channel_group as Exclude<MarketingLedgerChannel, 'all_channels'>)
      ? (ld.channel_group as Exclude<MarketingLedgerChannel, 'all_channels'>)
      : 'direct';
    const chBucket = channelStatsMap.get(chKey)!;
    chBucket.leads += 1;
    if (ld.is_crm_eligible) {
      chBucket.eligible += 1;
    }

    const devKey =
      ld.device_type === 'mobile' || ld.device_type === 'desktop' || ld.device_type === 'tablet'
        ? ld.device_type
        : 'unknown';
    deviceStatsMap.get(devKey)!.leads += 1;

    const pqlInput: PqlEvaluationInput = {
      learnerId: ld.learner_id,
      ageGroup: ld.age_group,
      isUnder18: ld.is_under_18,
      hasVerifiedPhone: ld.has_verified_phone,
      lifecycleGroup: ld.lifecycle_group,
      leadTemperature: ld.lead_temperature,
      learningGoalCode: ld.learning_goal_code,
      examTimeline: ld.exam_timeline,
      expectedGraduationYear: ld.expected_graduation_year,
      hasRelativesInGermany: ld.has_relatives_in_germany,
      guardianStatus: ld.guardian_status,
      marketingOptIn: ld.marketing_opt_in,
      totalAttemptsCount: Number(ld.total_attempts_count ?? 1),
      completedAttemptsCount: Number(ld.completed_attempts_count ?? 0),
      dropoffAttemptsCount: Number(ld.dropoff_attempts_count ?? 0),
      latestLevelCode: ld.latest_level_code,
      latestScorePercent: ld.latest_score_pct != null ? Number(ld.latest_score_pct) : null,
      lesenScorePercent: ld.lesen_score_pct != null ? Number(ld.lesen_score_pct) : null,
      hoerenScorePercent: ld.hoeren_score_pct != null ? Number(ld.hoeren_score_pct) : null,
    };
    const pqlResult = evaluatePqlCandidate(pqlInput);
    if (pqlResult.isHotPql) {
      chBucket.hotPql += 1;
    }

    if (ld.first_utm_campaign) {
      const fEntry = ensureCampaign(ld.first_utm_campaign, chKey, ld.first_utm_source);
      fEntry.firstTouchLeadsCount += 1;
    }
    if (ld.last_utm_campaign) {
      const lEntry = ensureCampaign(ld.last_utm_campaign, chKey, ld.last_utm_source);
      lEntry.lastTouchLeadsCount += 1;
    }
    const attributedCampaign = ld.last_utm_campaign || ld.first_utm_campaign;
    if (attributedCampaign) {
      const cEntry = ensureCampaign(
        attributedCampaign,
        chKey,
        ld.last_utm_source || ld.first_utm_source,
      );
      cEntry.leadsCount += 1;
      if (ld.is_crm_eligible) cEntry.eligibleLeadsCount += 1;
      if (pqlResult.isHotPql) cEntry.hotPqlCount += 1;
    }
  }

  // 3. Organic vs Paid aggregation
  const buildMacro = (macro: 'organic' | 'paid'): MacroChannelPerformance => {
    const matching = CHANNEL_ORDER.filter((ch) => macroBucketForChannel(ch) === macro);
    let visitorsCount = 0;
    let activatedVisitorsCount = 0;
    let leadsCount = 0;
    let eligibleLeadsCount = 0;
    let hotPqlCount = 0;
    for (const ch of matching) {
      const bucket = channelStatsMap.get(ch)!;
      visitorsCount += bucket.visitors;
      activatedVisitorsCount += bucket.activated;
      leadsCount += bucket.leads;
      eligibleLeadsCount += bucket.eligible;
      hotPqlCount += bucket.hotPql;
    }
    return {
      key: macro,
      label: macro === 'paid' ? 'Trả phí (Paid/Ads)' : 'Tự nhiên (Organic/GEO)',
      visitorsCount,
      activatedVisitorsCount,
      activationRatePct: pctOrNull(activatedVisitorsCount, visitorsCount),
      leadsCount,
      eligibleLeadsCount,
      hotPqlCount,
      leadConversionRatePct: pctOrNull(leadsCount, visitorsCount),
    };
  };

  const organicMacro = buildMacro('organic');
  const paidMacro = buildMacro('paid');

  const channelGroupBreakdown: AttributionChannelGroupItem[] = CHANNEL_ORDER.map((ch) => {
    const bucket = channelStatsMap.get(ch)!;
    return {
      key: ch,
      label: MARKETING_CHANNEL_LABELS[ch],
      macroGroup: macroBucketForChannel(ch),
      visitorsCount: bucket.visitors,
      activatedVisitorsCount: bucket.activated,
      activationRatePct: pctOrNull(bucket.activated, bucket.visitors),
      leadsCount: bucket.leads,
      eligibleLeadsCount: bucket.eligible,
      hotPqlCount: bucket.hotPql,
    };
  });

  const totalDeviceVisitors = [...deviceStatsMap.values()].reduce((s, d) => s + d.visitors, 0);
  const DEVICE_LABELS: Record<'mobile' | 'desktop' | 'tablet' | 'unknown', string> = {
    mobile: 'Điện thoại (Mobile)',
    desktop: 'Máy tính (Desktop)',
    tablet: 'Máy tính bảng (Tablet)',
    unknown: 'Chưa phân loại',
  };
  const deviceBreakdown: AttributionDeviceItem[] = (['mobile', 'desktop', 'tablet', 'unknown'] as const).map(
    (key) => {
      const d = deviceStatsMap.get(key)!;
      return {
        key,
        label: DEVICE_LABELS[key],
        visitorsCount: d.visitors,
        leadsCount: d.leads,
        pctVisitors: pctOrNull(d.visitors, totalDeviceVisitors),
      };
    },
  );

  const sdRow = sessionDepthRes.rows[0];
  const sessionDepth: SessionDepthSummary = {
    totalSessions: Number(sdRow?.total_sessions ?? 0),
    avgPagesPerSession: sdRow?.avg_pages != null ? Number(sdRow.avg_pages) : null,
    organicPagesPerSession: sdRow?.organic_avg_pages != null ? Number(sdRow.organic_avg_pages) : null,
    paidPagesPerSession: sdRow?.paid_avg_pages != null ? Number(sdRow.paid_avg_pages) : null,
  };

  // 4. Daily Organic vs Paid series
  const dailyMap = new Map<string, AttributionDailyChannelPoint>();
  for (const row of dailyVisitorChannelRes.rows) {
    if (!row?.day_vn || row.organic_visitors === undefined) continue;
    dailyMap.set(row.day_vn, {
      dayVn: row.day_vn,
      label: formatVnShortLabel(row.day_vn),
      organicVisitors: Number(row.organic_visitors ?? 0),
      paidVisitors: Number(row.paid_visitors ?? 0),
      organicLeads: 0,
      paidLeads: 0,
    });
  }
  for (const row of dailyLeadChannelRes.rows) {
    if (!row?.day_vn || row.organic_leads === undefined) continue;
    const prev = dailyMap.get(row.day_vn);
    if (prev) {
      prev.organicLeads = Number(row.organic_leads ?? 0);
      prev.paidLeads = Number(row.paid_leads ?? 0);
    } else {
      dailyMap.set(row.day_vn, {
        dayVn: row.day_vn,
        label: formatVnShortLabel(row.day_vn),
        organicVisitors: 0,
        paidVisitors: 0,
        organicLeads: Number(row.organic_leads ?? 0),
        paidLeads: Number(row.paid_leads ?? 0),
      });
    }
  }
  const dailyChannelTrend = [...dailyMap.values()].sort((a, b) => a.dayVn.localeCompare(b.dayVn));
  if (dailyChannelTrend.length === 0) {
    const todayKey = formatVnDateKey(now);
    dailyChannelTrend.push({
      dayVn: todayKey,
      label: formatVnShortLabel(todayKey),
      organicVisitors: 0,
      paidVisitors: 0,
      organicLeads: 0,
      paidLeads: 0,
    });
  }

  const organicPaidFunnel: OrganicPaidFunnelStep[] = [
    {
      key: 'visitors',
      label: 'Khách truy cập',
      organicCount: organicMacro.visitorsCount,
      paidCount: paidMacro.visitorsCount,
      totalCount: organicMacro.visitorsCount + paidMacro.visitorsCount,
    },
    {
      key: 'activated',
      label: 'Kích hoạt học thật',
      organicCount: organicMacro.activatedVisitorsCount,
      paidCount: paidMacro.activatedVisitorsCount,
      totalCount: organicMacro.activatedVisitorsCount + paidMacro.activatedVisitorsCount,
    },
    {
      key: 'leads',
      label: 'Lead định danh',
      organicCount: organicMacro.leadsCount,
      paidCount: paidMacro.leadsCount,
      totalCount: organicMacro.leadsCount + paidMacro.leadsCount,
    },
    {
      key: 'eligible',
      label: 'Đủ ĐK đồng bộ CRM',
      organicCount: organicMacro.eligibleLeadsCount,
      paidCount: paidMacro.eligibleLeadsCount,
      totalCount: organicMacro.eligibleLeadsCount + paidMacro.eligibleLeadsCount,
    },
    {
      key: 'hot_pql',
      label: 'Hot PQL tiềm năng',
      organicCount: organicMacro.hotPqlCount,
      paidCount: paidMacro.hotPqlCount,
      totalCount: organicMacro.hotPqlCount + paidMacro.hotPqlCount,
    },
  ];

  // 5. Cost Ledger & 3-tier CPL + Monthly trend
  const recentCostEntries: MarketingCostLedgerItem[] = costRowsRes.rows
    .filter((r) => Boolean(r?.id && r?.period_month && r?.amount_vnd !== undefined))
    .map((r) => ({
    id: r.id,
    periodMonth: r.period_month,
    periodStart: toIsoDate(r.period_start),
    periodEnd: toIsoDate(r.period_end),
    dataOrigin: r.data_origin as MarketingCostLedgerItem['dataOrigin'],
    costCategory: r.cost_category as MarketingCostCategory,
    channelGroup: r.channel_group as MarketingLedgerChannel,
    utmCampaign: r.utm_campaign,
    utmSource: r.utm_source,
    title: r.title,
    amountVnd: Number(r.amount_vnd ?? 0),
    notes: r.notes,
    createdBy: r.created_by,
    updatedBy: r.updated_by,
    createdAt: toIsoTs(r.created_at),
    updatedAt: toIsoTs(r.updated_at),
  }));

  let mediaAdsCostVnd = 0;
  let contentSeoCostVnd = 0;
  let infraOpsCostVnd = 0;
  let staffOpsCostVnd = 0;
  let otherFixedCostVnd = 0;

  const monthlyCostBuckets = new Map<
    string,
    { mediaCostVnd: number; contentCostVnd: number; totalCostVnd: number }
  >();

  for (const item of recentCostEntries) {
    // Monthly chart accumulates across all recorded months
    const mBucket = monthlyCostBuckets.get(item.periodMonth) ?? {
      mediaCostVnd: 0,
      contentCostVnd: 0,
      totalCostVnd: 0,
    };
    mBucket.totalCostVnd += item.amountVnd;
    if (item.costCategory === 'media_ads') mBucket.mediaCostVnd += item.amountVnd;
    if (item.costCategory === 'content_seo') mBucket.contentCostVnd += item.amountVnd;
    monthlyCostBuckets.set(item.periodMonth, mBucket);

    // Filter period cost window
    if (cutoffVnDate && item.periodEnd < cutoffVnDate) {
      continue;
    }

    if (item.costCategory === 'media_ads') {
      mediaAdsCostVnd += item.amountVnd;
      if (item.utmCampaign) {
        const cEntry = ensureCampaign(item.utmCampaign, item.channelGroup, item.utmSource);
        cEntry.costVnd += item.amountVnd;
      }
    } else if (item.costCategory === 'content_seo') {
      contentSeoCostVnd += item.amountVnd;
    } else if (item.costCategory === 'infra_ops') {
      infraOpsCostVnd += item.amountVnd;
    } else if (item.costCategory === 'staff_ops') {
      staffOpsCostVnd += item.amountVnd;
    } else {
      otherFixedCostVnd += item.amountVnd;
    }
  }

  const totalOpsCostVnd = infraOpsCostVnd + staffOpsCostVnd + otherFixedCostVnd;
  const totalCostVnd = mediaAdsCostVnd + contentSeoCostVnd + totalOpsCostVnd;
  const paidLeadsCount = paidMacro.leadsCount;
  const paidEligibleLeadsCount = paidMacro.eligibleLeadsCount;
  const organicLeadsCount = organicMacro.leadsCount;
  const totalLeadsAllCount = organicLeadsCount + paidLeadsCount;

  const cplSummary: ThreeTierCplSummary = {
    totalCostVnd,
    mediaAdsCostVnd,
    contentSeoCostVnd,
    infraOpsCostVnd,
    staffOpsCostVnd,
    otherFixedCostVnd,
    totalOpsCostVnd,
    paidLeadsCount,
    paidEligibleLeadsCount,
    organicLeadsCount,
    totalLeadsAllCount,
    mediaCplVnd: paidLeadsCount > 0 ? Math.round(mediaAdsCostVnd / paidLeadsCount) : null,
    mediaCpqlVnd:
      paidEligibleLeadsCount > 0 ? Math.round(mediaAdsCostVnd / paidEligibleLeadsCount) : null,
    blendedCplVnd:
      totalLeadsAllCount > 0
        ? Math.round((mediaAdsCostVnd + contentSeoCostVnd) / totalLeadsAllCount)
        : null,
    fullyLoadedCplVnd:
      totalLeadsAllCount > 0 ? Math.round(totalCostVnd / totalLeadsAllCount) : null,
  };

  const monthLeadMap = new Map(
    monthlyLeadsRes.rows
      .filter((r) => Boolean(r?.period_month && r?.total_leads !== undefined))
      .map((r) => [
        r.period_month,
        { totalLeads: Number(r.total_leads ?? 0), paidLeads: Number(r.paid_leads ?? 0) },
      ]),
  );
  const allMonths = new Set<string>([...monthlyCostBuckets.keys(), ...monthLeadMap.keys()]);
  const monthlyCplTrend: MonthlyCplTrendPoint[] = [...allMonths]
    .sort((a, b) => a.localeCompare(b))
    .map((periodMonth) => {
      const c = monthlyCostBuckets.get(periodMonth) ?? {
        mediaCostVnd: 0,
        contentCostVnd: 0,
        totalCostVnd: 0,
      };
      const l = monthLeadMap.get(periodMonth) ?? { totalLeads: 0, paidLeads: 0 };
      const blendedCostVnd = c.mediaCostVnd + c.contentCostVnd;
      return {
        periodMonth,
        totalLeads: l.totalLeads,
        paidLeads: l.paidLeads,
        mediaCostVnd: c.mediaCostVnd,
        blendedCostVnd,
        totalCostVnd: c.totalCostVnd,
        mediaCplVnd: l.paidLeads > 0 ? Math.round(c.mediaCostVnd / l.paidLeads) : null,
        blendedCplVnd: l.totalLeads > 0 ? Math.round(blendedCostVnd / l.totalLeads) : null,
        fullyLoadedCplVnd: l.totalLeads > 0 ? Math.round(c.totalCostVnd / l.totalLeads) : null,
      };
    });

  // 6. Campaign Scorecard
  const campaignScorecard: CampaignScorecardRow[] = [...campaignMap.values()]
    .map((c) => {
      const cplVnd = c.leadsCount > 0 && c.costVnd > 0 ? Math.round(c.costVnd / c.leadsCount) : null;
      const cpqlVnd =
        c.eligibleLeadsCount > 0 && c.costVnd > 0
          ? Math.round(c.costVnd / c.eligibleLeadsCount)
          : cplVnd;
      return {
        utmCampaign: c.utmCampaign,
        channelGroup: c.channelGroup,
        utmSource: c.utmSource,
        costVnd: c.costVnd,
        visitorsCount: c.visitorsCount,
        activatedVisitorsCount: c.activatedVisitorsCount,
        activationRatePct: pctOrNull(c.activatedVisitorsCount, c.visitorsCount),
        leadsCount: c.leadsCount,
        firstTouchLeadsCount: c.firstTouchLeadsCount,
        lastTouchLeadsCount: c.lastTouchLeadsCount,
        eligibleLeadsCount: c.eligibleLeadsCount,
        cplVnd,
        cpqlVnd,
        hotPqlCount: c.hotPqlCount,
        hotPqlRatePct: pctOrNull(c.hotPqlCount, c.leadsCount),
      };
    })
    .sort(
      (a, b) =>
        b.costVnd - a.costVnd ||
        b.leadsCount - a.leadsCount ||
        b.visitorsCount - a.visitorsCount ||
        a.utmCampaign.localeCompare(b.utmCampaign),
    );

  return {
    organicPaidBreakdown: {
      organic: organicMacro,
      paid: paidMacro,
    },
    channelGroupBreakdown,
    deviceBreakdown,
    sessionDepth,
    dailyChannelTrend,
    organicPaidFunnel,
    cplSummary,
    monthlyCplTrend,
    campaignScorecard,
    recentCostEntries: recentCostEntries.slice(0, 60),
  };
}
