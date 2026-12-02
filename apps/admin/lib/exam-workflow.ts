import { validateExamFixture, type NormalizeRule, type QuestionDisplayMode } from '@shd/contracts';
import { z } from 'zod';

export type ExamWorkflowStatus = 'draft' | 'ai_checked' | 'teacher_approved' | 'published';
export type DraftCefrLevel = 'A1' | 'A2' | 'B1' | 'B2';
export type DraftProviderFormat = 'ÖSD' | 'Goethe' | 'TELC';
export type EditorQuestionType =
  | 'multiple_choice'
  | 'binary'
  | 'matching'
  | 'multiple_select'
  | 'fill_in_blank';

export interface EditableQuestionOption {
  id: string;
  text: string;
}

export interface EditableQuestion {
  id: string;
  order: number;
  part: number;
  questionType: EditorQuestionType;
  prompt: string;
  options: EditableQuestionOption[];
  correctOption: string;
  acceptedAnswers: string[];
  normalizeRule: NormalizeRule;
  points: number;
  citation: string;
  trapExplanationVi: string;
  tags: string[];
  publicExplanation: string;
  maxLength?: number;
  displayMode?: QuestionDisplayMode;
  tableRowLabel?: string;
  entityColumn?: string;
  exampleAnswer?: string;
}

export interface EditableSection {
  sectionId: string;
  skill: 'Lesen' | 'Hoeren';
  title: string;
  durationMinutes: number;
  stimulusType: 'text' | 'audio';
  stimulusTitle: string;
  stimulusContent: string;
  audioUrl: string;
  audioIncludesRepetition: boolean;
  questions: EditableQuestion[];
}

export interface EditableExamPayload {
  examMetadata: {
    examId: string;
    slug: string;
    title: string;
    cefrLevel: DraftCefrLevel;
    providerFormat: string;
    disclaimer: string;
    totalDurationMinutes: number;
    passPercentage: number;
    scoringPolicy: {
      lesenMaxPoints: number;
      hoerenMaxPoints: number;
      minPassingScorePerSkill: number;
    };
  };
  sections: Array<{
    sectionId: string;
    skill: 'Lesen' | 'Hoeren';
    title: string;
    durationMinutes: number;
    totalQuestions: number;
    tableMatrix?: {
      columns: string[];
      rows?: Array<{ label: string; questionIds: string[] }>;
    };
    stimulus?: {
      type: 'text' | 'audio';
      title?: string;
      content?: string;
      audioUrl?: string;
      audioIncludesRepetition?: boolean;
      tableMatrix?: {
        columns: string[];
        rows?: Array<{ label: string; questionIds: string[] }>;
      };
    };
    questions: Array<{
      id: string;
      order: number;
      part: number;
      questionType: EditorQuestionType;
      prompt: string;
      options: EditableQuestionOption[];
      publicExplanation?: string;
      maxLength?: number;
      displayMode?: QuestionDisplayMode;
      tableRowLabel?: string;
      entityColumn?: string;
      exampleAnswer?: string;
    }>;
  }>;
  serverGradingKeys: Array<{
    questionId: string;
    correctOption: string;
    acceptedAnswers?: string[];
    normalizeRule?: NormalizeRule;
    points: number;
    citation: string;
    trapExplanationVi: string;
    tags: string[];
  }>;
}

export interface AiCheckItem {
  id: 'schema' | 'sections' | 'seo' | 'scoring_policy' | 'audio';
  label: string;
  status: 'pass' | 'warning' | 'error';
  detail: string;
}

export interface AiCheckReport {
  passed: boolean;
  checkedAt: string;
  errors: string[];
  warnings: string[];
  checks: AiCheckItem[];
  summary: {
    totalSections: number;
    totalQuestions: number;
    lesenPoints: number;
    hoerenPoints: number;
    fillInBlankCount: number;
    multipleSelectCount: number;
  };
}

export const DraftMetadataSchema = z
  .object({
    examCode: z
      .string()
      .trim()
      .min(2, 'Mã đề tối thiểu 2 ký tự.')
      .max(120, 'Mã đề tối đa 120 ký tự.')
      .regex(/^[a-zA-Z0-9_-]+$/u, 'Mã đề chỉ chứa chữ cái, số, dấu gạch ngang và gạch dưới.'),
    slug: z
      .string()
      .trim()
      .min(2, 'Slug tối thiểu 2 ký tự.')
      .max(140, 'Slug tối đa 140 ký tự.')
      .regex(/^[a-z0-9-]+$/u, 'Slug chỉ dùng chữ thường, số và dấu gạch ngang.'),
    title: z.string().trim().min(3, 'Tiêu đề tối thiểu 3 ký tự.').max(240),
    cefrLevel: z.enum(['A1', 'A2', 'B1', 'B2']),
    providerFormat: z.enum(['ÖSD', 'Goethe', 'TELC']),
    seoPublicQuestionOrders: z.array(z.number().int().positive()).default([1, 2]),
    payload: z.record(z.string(), z.unknown()),
  })
  .strict();

export function slugifyExamCode(input: string): string {
  return input
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/gu, '')
    .replace(/[đĐ]/gu, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, '-')
    .replace(/^-+|-+$/gu, '');
}

function roundTwoDecimals(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function computeDraftMetrics(payload: Record<string, unknown>) {
  const sections = Array.isArray(payload.sections)
    ? (payload.sections as Array<Record<string, unknown>>)
    : [];
  const keys = Array.isArray(payload.serverGradingKeys)
    ? (payload.serverGradingKeys as Array<Record<string, unknown>>)
    : [];
  const keyMap = new Map<string, Record<string, unknown>>();
  for (const key of keys) {
    if (typeof key.questionId === 'string') {
      keyMap.set(key.questionId, key);
    }
  }

  let totalQuestions = 0;
  let lesenPoints = 0;
  let hoerenPoints = 0;
  let fillInBlankCount = 0;
  let multipleSelectCount = 0;

  for (const section of sections) {
    const skill = section.skill;
    const questions = Array.isArray(section.questions)
      ? (section.questions as Array<Record<string, unknown>>)
      : [];
    for (const q of questions) {
      totalQuestions += 1;
      const qType = String(q.questionType ?? q.taskType ?? 'multiple_choice');
      if (qType === 'fill_in_blank') fillInBlankCount += 1;
      if (qType === 'multiple_select') multipleSelectCount += 1;
      const qId = typeof q.id === 'string' ? q.id : '';
      const pts = Number(keyMap.get(qId)?.points ?? 0);
      if (Number.isFinite(pts)) {
        if (skill === 'Lesen') lesenPoints += pts;
        if (skill === 'Hoeren') hoerenPoints += pts;
      }
    }
  }

  return {
    totalSections: sections.length,
    totalQuestions,
    lesenPoints: roundTwoDecimals(lesenPoints),
    hoerenPoints: roundTwoDecimals(hoerenPoints),
    fillInBlankCount,
    multipleSelectCount,
  };
}

function isValidAudioUrl(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  return /^(\/audio\/.+\.mp3|https?:\/\/.+\.(mp3|m4a|wav|ogg)(\?.*)?)$/iu.test(trimmed);
}

/**
 * Chạy kiểm định kỹ thuật phía server dùng validateExamFixture() từ @shd/contracts
 * theo 5 tiêu chí: Schema strict, Section >= 1, SEO câu 1-2, Thang điểm policy, Audio Hören.
 */
export function runAiTechnicalCheck(rawPayload: unknown): AiCheckReport {
  const checkedAt = new Date().toISOString();
  const payloadObj =
    rawPayload && typeof rawPayload === 'object' && !Array.isArray(rawPayload)
      ? (rawPayload as Record<string, unknown>)
      : {};
  const metrics = computeDraftMetrics(payloadObj);

  const errors: string[] = [];
  const warnings: string[] = [];
  const checks: AiCheckItem[] = [];

  const meta =
    payloadObj.examMetadata && typeof payloadObj.examMetadata === 'object'
      ? (payloadObj.examMetadata as Record<string, unknown>)
      : {};
  const rawPolicy =
    meta.scoringPolicy && typeof meta.scoringPolicy === 'object'
      ? (meta.scoringPolicy as Record<string, unknown>)
      : {};
  const policyLesen = Number(rawPolicy.lesenMaxPoints ?? 0);
  const policyHoeren = Number(rawPolicy.hoerenMaxPoints ?? 0);

  // (a) Hợp lệ schema strict từ @shd/contracts
  let pointsMismatchOnly = false;
  try {
    validateExamFixture(rawPayload);
    checks.push({
      id: 'schema',
      label: '(a) Cấu trúc hợp đồng @shd/contracts',
      status: 'pass',
      detail: 'Đạt 100% validateExamFixture() (không trùng ID, đầy đủ đáp án và key chấm điểm).',
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Lỗi kiểm định cấu trúc đề thi.';
    if (/(?:Lesen|Hoeren) points mismatch/iu.test(message)) {
      const adjustedPayload = {
        ...payloadObj,
        examMetadata: {
          ...meta,
          scoringPolicy: {
            ...rawPolicy,
            lesenMaxPoints: metrics.lesenPoints > 0 ? metrics.lesenPoints : Math.max(policyLesen, 1),
            hoerenMaxPoints: metrics.hoerenPoints > 0 ? metrics.hoerenPoints : Math.max(policyHoeren, 1),
            minPassingScorePerSkill: Math.min(
              Number(rawPolicy.minPassingScorePerSkill ?? 0),
              metrics.lesenPoints > 0 ? metrics.lesenPoints : Number.POSITIVE_INFINITY,
              metrics.hoerenPoints > 0 ? metrics.hoerenPoints : Number.POSITIVE_INFINITY,
            ),
          },
        },
      };
      try {
        validateExamFixture(adjustedPayload);
        pointsMismatchOnly = true;
        checks.push({
          id: 'schema',
          label: '(a) Cấu trúc hợp đồng @shd/contracts',
          status: 'pass',
          detail: 'Cấu trúc JSON strict và đáp án từng câu hợp lệ (có chênh lệch tổng điểm ở mục d).',
        });
      } catch (innerErr) {
        const innerMsg = innerErr instanceof Error ? innerErr.message : message;
        errors.push(innerMsg);
        checks.push({
          id: 'schema',
          label: '(a) Cấu trúc hợp đồng @shd/contracts',
          status: 'error',
          detail: innerMsg,
        });
      }
    } else {
      errors.push(message);
      checks.push({
        id: 'schema',
        label: '(a) Cấu trúc hợp đồng @shd/contracts',
        status: 'error',
        detail: message,
      });
    }
  }

  // (b) Ít nhất 1 section & mỗi section có >= 1 câu hỏi
  const rawSections = Array.isArray(payloadObj.sections)
    ? (payloadObj.sections as Array<Record<string, unknown>>)
    : [];
  const emptySections = rawSections.filter(
    (s) => !Array.isArray(s.questions) || s.questions.length === 0,
  );
  if (rawSections.length === 0) {
    const msg = 'Đề thi phải có ít nhất 1 phần thi (Lesen hoặc Hoeren).';
    errors.push(msg);
    checks.push({ id: 'sections', label: '(b) Phần thi & câu hỏi', status: 'error', detail: msg });
  } else if (emptySections.length > 0) {
    const msg = `Phần thi [${emptySections.map((s) => String(s.title ?? s.sectionId)).join(', ')}] chưa có câu hỏi.`;
    errors.push(msg);
    checks.push({ id: 'sections', label: '(b) Phần thi & câu hỏi', status: 'error', detail: msg });
  } else {
    checks.push({
      id: 'sections',
      label: '(b) Phần thi & câu hỏi',
      status: 'pass',
      detail: `Có ${metrics.totalSections} phần thi với tổng cộng ${metrics.totalQuestions} câu hỏi.`,
    });
  }

  // (c) Câu 1-2 mỗi section có publicExplanation cho SEO
  const missingSeoSections: string[] = [];
  for (const section of rawSections) {
    const questions = Array.isArray(section.questions)
      ? (section.questions as Array<Record<string, unknown>>)
      : [];
    const previewRequired = questions.filter((q) => Number(q.order ?? 0) <= 2);
    const missing = previewRequired.filter(
      (q) => typeof q.publicExplanation !== 'string' || q.publicExplanation.trim().length === 0,
    );
    if (previewRequired.length > 0 && missing.length > 0) {
      missingSeoSections.push(String(section.title ?? section.sectionId));
    }
  }
  if (rawSections.length === 0) {
    checks.push({
      id: 'seo',
      label: '(c) SEO Câu 1–2 (publicExplanation)',
      status: 'warning',
      detail: 'Chưa có section để kiểm tra giải thích công khai SEO.',
    });
  } else if (missingSeoSections.length > 0) {
    const msg = `Thiếu publicExplanation cho Câu 1–2 tại: ${missingSeoSections.join(', ')}.`;
    warnings.push(msg);
    checks.push({
      id: 'seo',
      label: '(c) SEO Câu 1–2 (publicExplanation)',
      status: 'warning',
      detail: msg,
    });
  } else {
    checks.push({
      id: 'seo',
      label: '(c) SEO Câu 1–2 (publicExplanation)',
      status: 'pass',
      detail: 'Đầy đủ giải thích công khai ở Câu 1–2 để hiển thị preview SEO.',
    });
  }

  // (d) Tổng điểm các câu khớp scoringPolicy (hoặc ghi rõ cảnh báo sai lệch)
  const lesenHasQuestions = rawSections.some((s) => s.skill === 'Lesen');
  const hoerenHasQuestions = rawSections.some((s) => s.skill === 'Hoeren');
  const lesenDiff = lesenHasQuestions && Math.abs(metrics.lesenPoints - policyLesen) > 0.001;
  const hoerenDiff = hoerenHasQuestions && Math.abs(metrics.hoerenPoints - policyHoeren) > 0.001;
  if (pointsMismatchOnly || lesenDiff || hoerenDiff) {
    const parts: string[] = [];
    if (lesenDiff) parts.push(`Lesen thực tế ${metrics.lesenPoints}đ / policy ${policyLesen}đ`);
    if (hoerenDiff) parts.push(`Hören thực tế ${metrics.hoerenPoints}đ / policy ${policyHoeren}đ`);
    const msg = `Cảnh báo sai lệch thang điểm: ${parts.join('; ')}. (Vẫn cho phép duyệt nháp mẫu, nên bổ sung đủ câu trước khi xuất bản thật.)`;
    warnings.push(msg);
    checks.push({
      id: 'scoring_policy',
      label: '(d) Thang điểm scoringPolicy',
      status: 'warning',
      detail: msg,
    });
  } else {
    checks.push({
      id: 'scoring_policy',
      label: '(d) Thang điểm scoringPolicy',
      status: 'pass',
      detail: `Khớp thang điểm quy định (Lesen: ${metrics.lesenPoints}đ, Hören: ${metrics.hoerenPoints}đ).`,
    });
  }

  // (e) Section Hoeren phải có audioUrl hợp lệ
  const hoerenSections = rawSections.filter((s) => s.skill === 'Hoeren');
  const badAudioSections = hoerenSections.filter((s) => {
    const stim =
      s.stimulus && typeof s.stimulus === 'object'
        ? (s.stimulus as Record<string, unknown>)
        : undefined;
    return !isValidAudioUrl(stim?.audioUrl);
  });
  if (badAudioSections.length > 0) {
    const msg = `Section Hoeren [${badAudioSections.map((s) => String(s.title ?? s.sectionId)).join(', ')}] chưa có đường dẫn audioUrl (.mp3) hợp lệ.`;
    errors.push(msg);
    checks.push({
      id: 'audio',
      label: '(e) Audio Cloudflare R2 cho phần Hören',
      status: 'error',
      detail: msg,
    });
  } else if (hoerenSections.length === 0) {
    checks.push({
      id: 'audio',
      label: '(e) Audio Cloudflare R2 cho phần Hören',
      status: 'pass',
      detail: 'Đề thi không có phần Hören (chỉ kiểm tra Lesen).',
    });
  } else {
    checks.push({
      id: 'audio',
      label: '(e) Audio Cloudflare R2 cho phần Hören',
      status: 'pass',
      detail: `Tất cả ${hoerenSections.length} section Hören đều đã gắn đường dẫn audio hợp lệ.`,
    });
  }

  return {
    passed: errors.length === 0,
    checkedAt,
    errors,
    warnings,
    checks,
    summary: metrics,
  };
}
