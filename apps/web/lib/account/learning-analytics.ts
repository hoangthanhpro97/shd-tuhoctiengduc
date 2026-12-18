import type { ActiveGiftPass, AccountGoalSnapshot } from '@shd/contracts';

export type HubPracticeKind = 'full_test' | 'skill_practice';

export interface HubAttemptItem {
  attemptId: string;
  examSlug: string;
  examTitle: string;
  providerFormat: string;
  cefrLevel: string;
  mode: 'exam' | 'practice';
  sectionFilter: 'all' | 'lesen' | 'hoeren';
  practiceKind: HubPracticeKind;
  status: 'in_progress' | 'submitted' | 'graded';
  startedAt: string;
  submittedAt: string | null;
  answeredCount: number;
  totalQuestions: number;
  totalScore: number | null;
  maxPossibleScore: number | null;
  percentage: number | null;
  cefrEstimateCode: string | null;
  benchmarkStatusCode: 'pass' | 'near_pass' | 'not_pass' | null;
  fullSolutionUnlocked: boolean;
}

export interface RawHubSectionScore {
  attemptId: string;
  examSlug: string;
  examTitle: string;
  providerFormat: string;
  cefrLevel: string;
  practiceKind: HubPracticeKind;
  skillCode: string;
  sectionId: string;
  sourceSectionId: string;
  sectionOrder: number;
  sectionTitle: string;
  score: number;
  maxScore: number;
  percentage: number;
  cefrCode: string;
  gradedAt: string | null;
}

export interface SkillCompetencyItem {
  skillCode: 'Lesen' | 'Hoeren';
  label: string;
  attemptsCount: number;
  totalScore: number;
  maxScore: number;
  avgPercentage: number;
}

export interface TeilCompetencyItem {
  key: string;
  skillCode: 'Lesen' | 'Hoeren';
  sectionTitle: string;
  attemptsCount: number;
  totalScore: number;
  maxScore: number;
  avgPercentage: number;
}

export interface ScopeCompetencyProfile {
  attemptsCount: number;
  skills: SkillCompetencyItem[];
  sections: TeilCompetencyItem[];
  weakestSkill: SkillCompetencyItem | null;
  weakestSection: TeilCompetencyItem | null;
}

export interface LearningStreakMetrics {
  todayVn: string;
  studiedToday: boolean;
  currentStreakDays: number;
  longestStreakDays: number;
  activeDaysLast7Days: number;
  activeDaysLast30Days: number;
  totalActiveDays: number;
  recentActiveDatesVn: string[];
}

export interface StudentRecommendationItem {
  id: string;
  kind: 'exam' | 'hoeren' | 'lesen' | 'diktat';
  title: string;
  level: string;
  badge: string;
  reason: string;
  href: string;
}

export interface StudentLearningHubPayload {
  hasVisitor: boolean;
  hasAnyActivity: boolean;
  dataOrigin: 'production' | 'demo' | 'test' | 'legacy_unclassified';
  goal: AccountGoalSnapshot | null;
  activeGiftPass: ActiveGiftPass | null;
  summary: {
    completedExamsCount: number;
    inProgressExamsCount: number;
    lessonCompletionsCount: number;
    diktatCompletionsCount: number;
    totalCompletedActivities: number;
    activeStudySeconds: number;
    activeStudyMinutes: number;
    activeStudyLabel: string;
    avgExamPercentage: number | null;
  };
  streak: LearningStreakMetrics;
  competency: {
    all: ScopeCompetencyProfile;
    fullTest: ScopeCompetencyProfile;
    skillPractice: ScopeCompetencyProfile;
  };
  recommendations: StudentRecommendationItem[];
  attempts: HubAttemptItem[];
}

const VALID_ISO_DAY = /^\d{4}-\d{2}-\d{2}$/u;

export function getTodayVnDateString(now: Date = new Date()): string {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const formatted = formatter.format(now);
  return VALID_ISO_DAY.test(formatted) ? formatted : now.toISOString().slice(0, 10);
}

function shiftIsoDay(isoDay: string, deltaDays: number): string {
  const [y, m, d] = isoDay.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  const year = dt.getUTCFullYear();
  const month = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const day = String(dt.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function computeLearningStreak(
  activityDatesVn: string[],
  todayVn: string = getTodayVnDateString(),
): LearningStreakMetrics {
  const normalizedDays = [...new Set(activityDatesVn.filter((d) => VALID_ISO_DAY.test(d)))].sort();
  const dateSet = new Set(normalizedDays);

  const studiedToday = dateSet.has(todayVn);
  const yesterdayVn = shiftIsoDay(todayVn, -1);

  let currentStreakDays = 0;
  let cursor = studiedToday ? todayVn : dateSet.has(yesterdayVn) ? yesterdayVn : null;
  while (cursor && dateSet.has(cursor)) {
    currentStreakDays += 1;
    cursor = shiftIsoDay(cursor, -1);
  }

  let longestStreakDays = 0;
  let run = 0;
  let prevDay: string | null = null;
  for (const day of normalizedDays) {
    if (prevDay && shiftIsoDay(prevDay, 1) === day) {
      run += 1;
    } else {
      run = 1;
    }
    if (run > longestStreakDays) {
      longestStreakDays = run;
    }
    prevDay = day;
  }

  const cutoff7 = shiftIsoDay(todayVn, -6);
  const cutoff30 = shiftIsoDay(todayVn, -29);
  const activeDaysLast7Days = normalizedDays.filter((d) => d >= cutoff7 && d <= todayVn).length;
  const activeDaysLast30Days = normalizedDays.filter((d) => d >= cutoff30 && d <= todayVn).length;

  return {
    todayVn,
    studiedToday,
    currentStreakDays,
    longestStreakDays,
    activeDaysLast7Days,
    activeDaysLast30Days,
    totalActiveDays: normalizedDays.length,
    recentActiveDatesVn: normalizedDays.slice(-14).reverse(),
  };
}

export function formatActiveStudyDuration(totalSeconds: number): string {
  const safeSeconds = Math.max(0, Math.round(totalSeconds));
  if (safeSeconds === 0) return '0 phút';
  if (safeSeconds < 3600) {
    return `${Math.max(1, Math.round(safeSeconds / 60))} phút`;
  }
  const hours = safeSeconds / 3600;
  return `${hours.toFixed(1).replace('.', ',')} giờ`;
}

function normalizeSkillCode(rawSkill: string): 'Lesen' | 'Hoeren' {
  return rawSkill.toLowerCase().includes('hoer') ? 'Hoeren' : 'Lesen';
}

function skillDisplayLabel(skillCode: 'Lesen' | 'Hoeren'): string {
  return skillCode === 'Hoeren' ? 'Hören (Nghe hiểu)' : 'Lesen (Đọc hiểu)';
}

function roundPct(score: number, maxScore: number): number {
  if (maxScore <= 0) return 0;
  return Math.round((score / maxScore) * 1000) / 10;
}

function computeScopeCompetency(rows: RawHubSectionScore[]): ScopeCompetencyProfile {
  const attemptIds = new Set(rows.map((r) => r.attemptId));
  const skillBuckets = new Map<
    'Lesen' | 'Hoeren',
    { attempts: Set<string>; totalScore: number; maxScore: number }
  >();
  const sectionBuckets = new Map<
    string,
    {
      skillCode: 'Lesen' | 'Hoeren';
      sectionTitle: string;
      attempts: Set<string>;
      totalScore: number;
      maxScore: number;
    }
  >();

  for (const row of rows) {
    if (row.maxScore <= 0) continue;
    const skillCode = normalizeSkillCode(row.skillCode);

    const skillEntry = skillBuckets.get(skillCode) ?? {
      attempts: new Set<string>(),
      totalScore: 0,
      maxScore: 0,
    };
    skillEntry.attempts.add(row.attemptId);
    skillEntry.totalScore += row.score;
    skillEntry.maxScore += row.maxScore;
    skillBuckets.set(skillCode, skillEntry);

    const normalizedTitle = row.sectionTitle.trim() || `Phần ${row.sectionOrder}`;
    const teilKey = `${skillCode}::${normalizedTitle.toLowerCase()}`;
    const teilEntry = sectionBuckets.get(teilKey) ?? {
      skillCode,
      sectionTitle: normalizedTitle,
      attempts: new Set<string>(),
      totalScore: 0,
      maxScore: 0,
    };
    teilEntry.attempts.add(row.attemptId);
    teilEntry.totalScore += row.score;
    teilEntry.maxScore += row.maxScore;
    sectionBuckets.set(teilKey, teilEntry);
  }

  const skills: SkillCompetencyItem[] = [...skillBuckets.entries()]
    .map(([skillCode, entry]) => ({
      skillCode,
      label: skillDisplayLabel(skillCode),
      attemptsCount: entry.attempts.size,
      totalScore: Math.round(entry.totalScore * 100) / 100,
      maxScore: Math.round(entry.maxScore * 100) / 100,
      avgPercentage: roundPct(entry.totalScore, entry.maxScore),
    }))
    .sort((a, b) => a.avgPercentage - b.avgPercentage);

  const sections: TeilCompetencyItem[] = [...sectionBuckets.entries()]
    .map(([key, entry]) => ({
      key,
      skillCode: entry.skillCode,
      sectionTitle: entry.sectionTitle,
      attemptsCount: entry.attempts.size,
      totalScore: Math.round(entry.totalScore * 100) / 100,
      maxScore: Math.round(entry.maxScore * 100) / 100,
      avgPercentage: roundPct(entry.totalScore, entry.maxScore),
    }))
    .sort((a, b) => a.avgPercentage - b.avgPercentage || b.attemptsCount - a.attemptsCount);

  return {
    attemptsCount: attemptIds.size,
    skills,
    sections,
    weakestSkill: skills[0] ?? null,
    weakestSection: sections[0] ?? null,
  };
}

export function aggregateSkillAndSectionCompetency(rows: RawHubSectionScore[]): {
  all: ScopeCompetencyProfile;
  fullTest: ScopeCompetencyProfile;
  skillPractice: ScopeCompetencyProfile;
} {
  return {
    all: computeScopeCompetency(rows),
    fullTest: computeScopeCompetency(rows.filter((r) => r.practiceKind === 'full_test')),
    skillPractice: computeScopeCompetency(rows.filter((r) => r.practiceKind === 'skill_practice')),
  };
}

export interface CatalogCandidateExam {
  slug: string;
  title: string;
  providerFormat: string;
  cefrLevel: string;
}

export interface CatalogCandidateSkillExercise {
  slug: string;
  title: string;
  level: string;
  provider: string;
  teil: string;
  skill: 'Lesen' | 'Hoeren';
}

export interface CatalogCandidateDiktat {
  slug: string;
  title: string;
  level: string;
  subtitle: string;
  mode: 'diktat' | 'shadowing';
}

function normalizeProviderText(value: string): string {
  return value.normalize('NFKD').replace(/[\u0300-\u036f]/gu, '').toLowerCase();
}

function matchesPreferredStandard(providerText: string, standardCode: string | null | undefined): boolean {
  if (!standardCode) return false;
  const norm = normalizeProviderText(providerText);
  if (standardCode === 'oesd') return norm.includes('osd') || norm.includes('oesd');
  return norm.includes(standardCode.toLowerCase());
}

function pickBestCandidate<T extends { slug: string }>(
  items: T[],
  scorer: (item: T) => number,
  excludedSlugs: Set<string>,
): T | null {
  if (items.length === 0) return null;
  const sorted = [...items].sort((a, b) => {
    const aEx = excludedSlugs.has(a.slug) ? 1 : 0;
    const bEx = excludedSlugs.has(b.slug) ? 1 : 0;
    if (aEx !== bEx) return aEx - bEx;
    return scorer(b) - scorer(a);
  });
  return sorted[0] ?? null;
}

export function buildStudentRecommendations(input: {
  goal: AccountGoalSnapshot | null;
  weakestSkill: SkillCompetencyItem | null;
  weakestSection: TeilCompetencyItem | null;
  attemptedExamSlugs: string[];
  publicExams: CatalogCandidateExam[];
  hoerenExercises: CatalogCandidateSkillExercise[];
  lesenExercises: CatalogCandidateSkillExercise[];
  diktatCatalog: CatalogCandidateDiktat[];
}): StudentRecommendationItem[] {
  const preferredLevel = input.goal?.targetLevelCode ?? input.goal?.currentLevelCode ?? 'B1';
  const preferredStandard = input.goal?.preferredExamStandardCode ?? null;
  const attemptedSet = new Set(input.attemptedExamSlugs);
  const pickedHrefs = new Set<string>();
  const recommendations: StudentRecommendationItem[] = [];

  const pushUnique = (item: StudentRecommendationItem | null) => {
    if (!item || pickedHrefs.has(item.href) || recommendations.length >= 3) return;
    pickedHrefs.add(item.href);
    recommendations.push(item);
  };

  const weakTeilLower = input.weakestSection?.sectionTitle.toLowerCase() ?? '';

  const pickHoeren = (reason: string): StudentRecommendationItem | null => {
    const chosen = pickBestCandidate(
      input.hoerenExercises,
      (ex) => {
        let score = 0;
        if (ex.level === preferredLevel) score += 20;
        if (matchesPreferredStandard(ex.provider, preferredStandard)) score += 10;
        if (weakTeilLower && ex.teil && weakTeilLower.includes(ex.teil.toLowerCase())) score += 15;
        return score;
      },
      new Set(),
    );
    if (!chosen) return null;
    return {
      id: `rec-hoeren-${chosen.slug}`,
      kind: 'hoeren',
      title: chosen.title,
      level: chosen.level,
      badge: `Hören · ${chosen.teil}`,
      reason,
      href: `/luyen-nghe/${chosen.slug}`,
    };
  };

  const pickLesen = (reason: string): StudentRecommendationItem | null => {
    const chosen = pickBestCandidate(
      input.lesenExercises,
      (ex) => {
        let score = 0;
        if (ex.level === preferredLevel) score += 20;
        if (matchesPreferredStandard(ex.provider, preferredStandard)) score += 10;
        if (weakTeilLower && ex.teil && weakTeilLower.includes(ex.teil.toLowerCase())) score += 15;
        return score;
      },
      new Set(),
    );
    if (!chosen) return null;
    return {
      id: `rec-lesen-${chosen.slug}`,
      kind: 'lesen',
      title: chosen.title,
      level: chosen.level,
      badge: `Lesen · ${chosen.teil}`,
      reason,
      href: `/luyen-doc/${chosen.slug}`,
    };
  };

  const pickDiktat = (reason: string): StudentRecommendationItem | null => {
    const chosen = pickBestCandidate(
      input.diktatCatalog,
      (dk) => (dk.level === preferredLevel ? 20 : dk.level === 'B1' ? 5 : 0),
      new Set(),
    );
    if (!chosen) return null;
    return {
      id: `rec-diktat-${chosen.slug}`,
      kind: 'diktat',
      title: chosen.title,
      level: chosen.level,
      badge: chosen.mode === 'shadowing' ? 'Shadowing' : 'Diktat',
      reason,
      href: `/chep-chinh-ta/${chosen.slug}`,
    };
  };

  const pickExam = (reason: string): StudentRecommendationItem | null => {
    const chosen = pickBestCandidate(
      input.publicExams,
      (ex) => {
        let score = 0;
        if (ex.cefrLevel === preferredLevel) score += 20;
        if (matchesPreferredStandard(ex.providerFormat, preferredStandard)) score += 12;
        if (!attemptedSet.has(ex.slug)) score += 8;
        return score;
      },
      attemptedSet,
    );
    if (!chosen) return null;
    return {
      id: `rec-exam-${chosen.slug}`,
      kind: 'exam',
      title: chosen.title,
      level: chosen.cefrLevel,
      badge: `${chosen.providerFormat} · Full Test`,
      reason,
      href: `/de-thi/${chosen.slug}`,
    };
  };

  if (input.weakestSkill?.skillCode === 'Hoeren') {
    const weakReason = input.weakestSection
      ? `Ưu tiên ôn ${input.weakestSection.sectionTitle} (${input.weakestSection.avgPercentage}%)`
      : `Cải thiện kỹ năng Hören (${input.weakestSkill.avgPercentage}%)`;
    pushUnique(pickHoeren(weakReason));
    pushUnique(pickDiktat(`Luyện nghe chép phản xạ chuẩn ${preferredLevel}`));
    pushUnique(pickExam(`Kiểm tra lại với đề mô phỏng ${preferredLevel}`));
  } else if (input.weakestSkill?.skillCode === 'Lesen') {
    const weakReason = input.weakestSection
      ? `Ưu tiên ôn ${input.weakestSection.sectionTitle} (${input.weakestSection.avgPercentage}%)`
      : `Cải thiện kỹ năng Lesen (${input.weakestSkill.avgPercentage}%)`;
    pushUnique(pickLesen(weakReason));
    pushUnique(pickExam(`Đề mô phỏng tổng hợp kỹ năng ${preferredLevel}`));
    pushUnique(pickDiktat(`Bổ trợ từ vựng & chính tả ${preferredLevel}`));
  } else {
    const goalReason = input.goal?.targetLevelCode
      ? `Phù hợp mục tiêu ${preferredStandard ? preferredStandard.toUpperCase() + ' ' : ''}${preferredLevel}`
      : `Đề thi mô phỏng chuẩn ${preferredLevel} để đo năng lực đầu vào`;
    pushUnique(pickExam(goalReason));
    pushUnique(pickHoeren(`Luyện nghe hiểu từng phần trình độ ${preferredLevel}`));
    pushUnique(pickDiktat(`Chép chính tả phản xạ trình độ ${preferredLevel}`));
  }

  return recommendations.slice(0, 3);
}
