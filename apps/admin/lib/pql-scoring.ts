import { PIPELINE_PRODUCT_ASSUMPTIONS } from './marketing-cost-contract';

export type PqlSegmentKey =
  | 'skill_gap_intensive'
  | 'urgent_sprint_prep'
  | 'b1_ready_ausbildung_18b'
  | 'dropoff_teacher_guided'
  | 'general_nurture';

export type PqlTier = 'hot' | 'warm' | 'nurture';

export interface PqlEvaluationInput {
  learnerId: string;
  ageGroup?: string | null;
  birthYear?: number | null;
  isUnder18?: boolean | null;
  hasVerifiedPhone?: boolean;
  lifecycleGroup?: string | null;
  leadTemperature?: string | null;
  learningTarget?: string | null;
  learningGoalCode?: string | null;
  examTimeline?: string | null;
  expectedGraduationYear?: number | null;
  hasRelativesInGermany?: boolean | null;
  guardianStatus?: string | null;
  marketingOptIn?: boolean;
  totalAttemptsCount?: number;
  completedAttemptsCount?: number;
  dropoffAttemptsCount?: number;
  recent7dAttemptsCount?: number;
  learningEventsCount?: number;
  latestLevelCode?: string | null;
  latestScorePercent?: number | null;
  lesenScorePercent?: number | null;
  hoerenScorePercent?: number | null;
  daysSinceLastActive?: number | null;
}

export interface ProfileRichnessLayerStatus {
  demographics: boolean;
  ability: boolean;
  goal: boolean;
  behavior: boolean;
  filledLayers: number;
  richnessPercent: number;
}

export interface PqlEvaluationResult {
  learnerId: string;
  pqlScore: number;
  pqlTier: PqlTier;
  isHotPql: boolean;
  segment: PqlSegmentKey;
  segmentLabel: string;
  recommendedProgram: string;
  productBucket: keyof typeof PIPELINE_PRODUCT_ASSUMPTIONS;
  estimatedValueVnd: number;
  reasons: string[];
  richness: ProfileRichnessLayerStatus;
}

export const PQL_SEGMENT_METADATA: Record<
  PqlSegmentKey,
  { label: string; recommendedProgram: string; description: string }
> = {
  skill_gap_intensive: {
    label: 'Lệch kỹ năng',
    recommendedProgram: 'Khóa Cấp tốc bù kỹ năng',
    description: 'Chênh lệch điểm Lesen và Hören >= 20 điểm phần trăm hoặc kỹ năng yếu < 55%.',
  },
  urgent_sprint_prep: {
    label: 'Học cấp tốc sát thi',
    recommendedProgram: 'Ôn nước rút trước kỳ thi',
    description: 'Mục tiêu cấp tốc/khung thi <= 1 tháng hoặc tần suất luyện dày gần đây.',
  },
  b1_ready_ausbildung_18b: {
    label: 'Đạt >=65% B1',
    recommendedProgram: 'Tư vấn Du học nghề / §18b',
    description: 'Đã đạt >= 65% ở trình độ B1/B2, sẵn sàng bước vào hồ sơ nghề hoặc §18b.',
  },
  dropoff_teacher_guided: {
    label: 'Rời bỏ / Chững tiến độ',
    recommendedProgram: 'Lộ trình có giáo viên kèm',
    description: 'Có bài bỏ dở hoặc ngưng hoạt động >= 7 ngày kèm điểm < 55%.',
  },
  general_nurture: {
    label: 'Nuôi dưỡng chuẩn',
    recommendedProgram: 'Luyện đề & Bài mẫu miễn phí',
    description: 'Đang xây nền tảng, tiếp tục bồi đắp dữ liệu hành vi và năng lực.',
  },
};

export function computeProfileRichness(input: PqlEvaluationInput): ProfileRichnessLayerStatus {
  const demographics = Boolean(
    input.ageGroup &&
      (input.birthYear != null ||
        (input.lifecycleGroup != null && input.lifecycleGroup !== 'unclassified') ||
        input.hasVerifiedPhone)
  );
  const ability = Boolean(
    (input.completedAttemptsCount ?? 0) > 0 &&
      (input.latestScorePercent != null ||
        input.lesenScorePercent != null ||
        input.hoerenScorePercent != null)
  );
  const goal = Boolean(
    (input.learningGoalCode && input.learningGoalCode !== 'certificate') ||
      (input.learningTarget && input.learningTarget.trim().length >= 2) ||
      input.expectedGraduationYear != null ||
      input.hasRelativesInGermany != null
  );
  const behavior = Boolean(
    (input.totalAttemptsCount ?? 0) >= 2 || (input.learningEventsCount ?? 0) >= 2
  );

  const filledLayers = [demographics, ability, goal, behavior].filter(Boolean).length;
  return {
    demographics,
    ability,
    goal,
    behavior,
    filledLayers,
    richnessPercent: filledLayers * 25,
  };
}

export function evaluatePqlCandidate(input: PqlEvaluationInput): PqlEvaluationResult {
  const richness = computeProfileRichness(input);
  const currentYear = new Date().getFullYear();
  const age = input.birthYear != null ? currentYear - input.birthYear : null;
  const isMinor =
    Boolean(input.isUnder18) ||
    input.ageGroup === 'student_under18' ||
    input.lifecycleGroup === 'seed_under18' ||
    (age !== null && age < 18);

  const lesen = input.lesenScorePercent ?? null;
  const hoeren = input.hoerenScorePercent ?? null;
  const skillGap = lesen !== null && hoeren !== null ? Math.abs(lesen - hoeren) : null;

  const latestScore =
    input.latestScorePercent ??
    (lesen !== null && hoeren !== null ? Math.round((lesen + hoeren) / 2) : lesen ?? hoeren);

  const levelUpper = (input.latestLevelCode ?? input.learningTarget ?? '').toUpperCase();
  const isB1OrHigher = levelUpper.includes('B1') || levelUpper.includes('B2') || levelUpper.includes('C1');
  const targetLower = (input.learningTarget ?? '').toLowerCase();
  const goalCode = (input.learningGoalCode ?? '').toLowerCase();
  const timelineLower = (input.examTimeline ?? '').toLowerCase();

  const hasExplicitUrgentGoal =
    goalCode === 'intensive' ||
    targetLower.includes('cấp tốc') ||
    targetLower.includes('cap toc') ||
    targetLower.includes('sát thi') ||
    targetLower.includes('nước rút') ||
    timelineLower === 'immediate' ||
    timelineLower === 'lt_1m' ||
    timelineLower === '1m';

  const isUrgentSprint =
    hasExplicitUrgentGoal ||
    ((input.recent7dAttemptsCount ?? 0) >= 2 &&
      (input.dropoffAttemptsCount ?? 0) === 0 &&
      (latestScore ?? 100) < 75);

  const hasSkillGap =
    skillGap !== null &&
    (skillGap >= 20 || (skillGap >= 15 && Math.min(lesen ?? 100, hoeren ?? 100) < 55));

  const isB1ReadyForCareer =
    !isMinor && isB1OrHigher && latestScore !== null && latestScore >= 65;

  const isDropoffRisk =
    ((input.dropoffAttemptsCount ?? 0) > 0 || (input.daysSinceLastActive ?? 0) >= 7) &&
    (latestScore === null || latestScore < 55);

  const reasons: string[] = [];
  let segment: PqlSegmentKey = 'general_nurture';

  if (isB1ReadyForCareer && (!hasSkillGap || (latestScore ?? 0) >= 70)) {
    segment = 'b1_ready_ausbildung_18b';
    reasons.push(`Đạt ${latestScore}% ${isB1OrHigher ? input.latestLevelCode ?? 'B1' : ''} (>=65%)`);
  } else if (hasSkillGap) {
    segment = 'skill_gap_intensive';
    reasons.push(`Lệch ${Math.round(skillGap ?? 0)} điểm giữa Lesen (${lesen}%) & Hören (${hoeren}%)`);
  } else if (hasExplicitUrgentGoal) {
    segment = 'urgent_sprint_prep';
    reasons.push('Nhu cầu học cấp tốc / sát lịch thi');
  } else if (isDropoffRisk) {
    segment = 'dropoff_teacher_guided';
    reasons.push(
      (input.dropoffAttemptsCount ?? 0) > 0
        ? `Có ${input.dropoffAttemptsCount} lượt bỏ dở & điểm nền ${latestScore ?? 0}%`
        : `Giảm hoạt động ${input.daysSinceLastActive ?? 7} ngày, cần kèm sát`
    );
  } else if (isUrgentSprint) {
    segment = 'urgent_sprint_prep';
    reasons.push('Tần suất luyện dày trong 7 ngày cần ôn nước rút');
  } else {
    reasons.push('Hồ sơ đang trong giai đoạn luyện nền & tích lũy tín hiệu');
  }

  // Điểm PQL rule-based minh bạch 0-100
  let pqlScore = 15;
  if (richness.filledLayers >= 3) {
    pqlScore += 20;
    reasons.push(`Độ giàu hồ sơ ${richness.filledLayers}/4 lớp`);
  } else if (richness.filledLayers === 2) {
    pqlScore += 10;
  }

  if (!isMinor) {
    pqlScore += 10;
  } else if (input.guardianStatus === 'approved') {
    pqlScore += 5;
  }

  if (goalCode === 'ausbildung' || goalCode === 'career_18b' || input.lifecycleGroup === 'ausbildung_ready' || input.lifecycleGroup === 'skilled_worker_18b' || input.lifecycleGroup === 'university_18b') {
    pqlScore += 25;
    reasons.push('Định hướng rõ sang Ausbildung / §18b');
  } else if (goalCode === 'intensive' || isUrgentSprint) {
    pqlScore += 20;
  } else if (richness.goal) {
    pqlScore += 10;
  }

  if (isB1ReadyForCareer) {
    pqlScore += 25;
  } else if (hasSkillGap || isUrgentSprint) {
    pqlScore += 20;
  } else if (isDropoffRisk) {
    pqlScore += 12;
  }

  if ((input.totalAttemptsCount ?? 0) >= 2 || (input.learningEventsCount ?? 0) >= 3) {
    pqlScore += 10;
    reasons.push('Hành vi học lặp lại trên nền tảng');
  }

  if (input.marketingOptIn) {
    pqlScore += 5;
  }

  pqlScore = Math.max(0, Math.min(100, pqlScore));

  // Vị thành niên (<18) giữ ở ngưỡng tối đa warm (không xếp Hot PQL thương mại)
  const resolvedTier: PqlTier = isMinor
    ? pqlScore >= 55
      ? 'warm'
      : 'nurture'
    : pqlScore >= 70 || segment === 'b1_ready_ausbildung_18b' || input.leadTemperature === 'hot'
      ? 'hot'
      : pqlScore >= 45 || segment === 'skill_gap_intensive' || segment === 'urgent_sprint_prep'
        ? 'warm'
        : 'nurture';

  const isHotPql = resolvedTier === 'hot' && !isMinor;

  // Nhóm sản phẩm phục vụ Pipeline ước tính nội bộ
  let productBucket: keyof typeof PIPELINE_PRODUCT_ASSUMPTIONS = 'vang_lai';
  if (
    !isMinor &&
    (input.lifecycleGroup === 'skilled_worker_18b' ||
      input.lifecycleGroup === 'university_18b' ||
      goalCode === 'career_18b' ||
      targetLower.includes('18b'))
  ) {
    productBucket = 'section_18b';
  } else if (
    !isMinor &&
    (segment === 'b1_ready_ausbildung_18b' ||
      input.lifecycleGroup === 'ausbildung_ready' ||
      goalCode === 'ausbildung' ||
      targetLower.includes('ausbildung') ||
      targetLower.includes('nghề'))
  ) {
    productBucket = 'ausbildung';
  } else if (
    segment === 'skill_gap_intensive' ||
    segment === 'urgent_sprint_prep' ||
    segment === 'dropoff_teacher_guided'
  ) {
    productBucket = 'online_a1_a2';
  }

  const assumption = PIPELINE_PRODUCT_ASSUMPTIONS[productBucket];
  const weightMultiplier = resolvedTier === 'hot' ? 1 : resolvedTier === 'warm' ? 0.55 : 0.25;
  const estimatedValueVnd = isMinor
    ? 0
    : Math.round(assumption.unitTicketVnd * assumption.conversionRate * weightMultiplier);

  return {
    learnerId: input.learnerId,
    pqlScore,
    pqlTier: resolvedTier,
    isHotPql,
    segment,
    segmentLabel: PQL_SEGMENT_METADATA[segment].label,
    recommendedProgram: PQL_SEGMENT_METADATA[segment].recommendedProgram,
    productBucket,
    estimatedValueVnd,
    reasons,
    richness,
  };
}
