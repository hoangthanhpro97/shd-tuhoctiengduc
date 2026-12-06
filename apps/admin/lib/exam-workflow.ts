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

export const UpdateDraftMetadataSchema = DraftMetadataSchema.partial()
  .extend({
    expectedUpdatedAt: z
      .string()
      .trim()
      .min(10, 'expectedUpdatedAt không hợp lệ.')
      .max(64, 'expectedUpdatedAt không hợp lệ.')
      .optional(),
  })
  .strict();

export function collectDraftAudioUrls(rawPayload: unknown): string[] {
  const payloadObj =
    rawPayload && typeof rawPayload === 'object' && !Array.isArray(rawPayload)
      ? (rawPayload as Record<string, unknown>)
      : {};
  const sections = Array.isArray(payloadObj.sections)
    ? (payloadObj.sections as Array<Record<string, unknown>>)
    : [];
  const urls = new Set<string>();
  for (const section of sections) {
    for (const unit of extractSectionUnits(section)) {
      const audioUrl = unit.stimulus?.audioUrl;
      if (typeof audioUrl === 'string' && audioUrl.trim().length > 0) {
        urls.add(audioUrl.trim());
      }
    }
  }
  return [...urls];
}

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

interface ExtractedSectionUnit {
  sectionId: string;
  skill: unknown;
  title: unknown;
  stimulus: Record<string, unknown> | undefined;
  questions: Array<Record<string, unknown>>;
}

function extractSectionUnits(section: Record<string, unknown>): ExtractedSectionUnit[] {
  const sectionId = String(section.sectionId ?? '');
  const skill = section.skill;
  const parentStimulus =
    section.stimulus && typeof section.stimulus === 'object'
      ? (section.stimulus as Record<string, unknown>)
      : undefined;

  if (Array.isArray(section.parts) && section.parts.length > 0) {
    return (section.parts as Array<Record<string, unknown>>).map((part, idx) => {
      const partStim =
        part.stimulus && typeof part.stimulus === 'object'
          ? (part.stimulus as Record<string, unknown>)
          : parentStimulus;
      return {
        sectionId: `${sectionId}-part-${String(part.part ?? idx + 1)}`,
        skill,
        title: part.title ?? section.title ?? sectionId,
        stimulus: partStim,
        questions: Array.isArray(part.questions)
          ? (part.questions as Array<Record<string, unknown>>)
          : [],
      };
    });
  }

  return [
    {
      sectionId,
      skill,
      title: section.title ?? sectionId,
      stimulus: parentStimulus,
      questions: Array.isArray(section.questions)
        ? (section.questions as Array<Record<string, unknown>>)
        : [],
    },
  ];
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
    const units = extractSectionUnits(section);
    for (const unit of units) {
      const skill = unit.skill;
      for (const q of unit.questions) {
        totalQuestions += 1;
        const qType = String(q.questionType ?? q.taskType ?? 'multiple_choice');
        if (qType === 'fill_in_blank' || qType === 'short_text') fillInBlankCount += 1;
        if (qType === 'multiple_select') multipleSelectCount += 1;
        const qId = typeof q.id === 'string' ? q.id : '';
        const pts = Number(keyMap.get(qId)?.points ?? 0);
        if (Number.isFinite(pts)) {
          if (skill === 'Lesen') lesenPoints += pts;
          if (skill === 'Hoeren') hoerenPoints += pts;
        }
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

export interface RunAiTechnicalCheckOptions {
  assetStatusesByPath?: ReadonlyMap<string, string>;
  requireRegisteredAssets?: boolean;
}

/**
 * Chạy kiểm định kỹ thuật phía server dùng validateExamFixture() từ @shd/contracts
 * theo 5 tiêu chí: Schema strict, Section >= 1, SEO câu 1-2, Thang điểm policy, Audio Hören (+ đối chiếu DB assets nếu có).
 */
export function runAiTechnicalCheck(
  rawPayload: unknown,
  options?: RunAiTechnicalCheckOptions,
): AiCheckReport {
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

  // (b) Ít nhất 1 section & mỗi section/part có >= 1 câu hỏi
  const rawSections = Array.isArray(payloadObj.sections)
    ? (payloadObj.sections as Array<Record<string, unknown>>)
    : [];
  const extractedUnits = rawSections.flatMap((section) => extractSectionUnits(section));
  const emptyUnits = extractedUnits.filter((unit) => unit.questions.length === 0);

  if (rawSections.length === 0) {
    const msg = 'Đề thi phải có ít nhất 1 phần thi (Lesen hoặc Hoeren).';
    errors.push(msg);
    checks.push({ id: 'sections', label: '(b) Phần thi & câu hỏi', status: 'error', detail: msg });
  } else if (emptyUnits.length > 0) {
    const msg = `Phần thi [${emptyUnits.map((u) => String(u.title ?? u.sectionId)).join(', ')}] chưa có câu hỏi.`;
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

  // (c) Câu 1-2 mỗi section/part có publicExplanation cho SEO
  const missingSeoSections: string[] = [];
  for (const unit of extractedUnits) {
    const previewRequired = unit.questions.filter((q) => Number(q.order ?? 0) <= 2);
    const missing = previewRequired.filter(
      (q) => typeof q.publicExplanation !== 'string' || q.publicExplanation.trim().length === 0,
    );
    if (previewRequired.length > 0 && missing.length > 0) {
      missingSeoSections.push(String(unit.title ?? unit.sectionId));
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

  // (e) Section/part Hoeren phải có audioUrl hợp lệ & xác minh trạng thái trong R2 Vault nếu truyền assetStatusesByPath
  const hoerenUnits = extractedUnits.filter((unit) => unit.skill === 'Hoeren');
  const badAudioUnits = hoerenUnits.filter((unit) => !isValidAudioUrl(unit.stimulus?.audioUrl));
  const brokenAssetMessages: string[] = [];
  const unverifiedAssetWarnings: string[] = [];

  if (options?.assetStatusesByPath) {
    for (const unit of hoerenUnits) {
      const rawUrl = unit.stimulus?.audioUrl;
      if (!isValidAudioUrl(rawUrl) || typeof rawUrl !== 'string') continue;
      const cleanUrl = rawUrl.trim();
      const status = options.assetStatusesByPath.get(cleanUrl);
      if (status === 'missing' || status === 'failed') {
        brokenAssetMessages.push(
          `Tài nguyên audio [${cleanUrl}] đang ở trạng thái "${status}" trên R2 Media Vault (/media).`,
        );
      } else if (status === 'pending') {
        brokenAssetMessages.push(
          `Tài nguyên audio [${cleanUrl}] chưa hoàn tất confirm-upload trên R2 Media Vault (pending).`,
        );
      } else if (!status) {
        if (options.requireRegisteredAssets || /^https?:\/\//iu.test(cleanUrl)) {
          brokenAssetMessages.push(
            `Tài nguyên audio [${cleanUrl}] chưa được đăng ký trong Kho R2 Vault (/media).`,
          );
        } else {
          unverifiedAssetWarnings.push(
            `Audio [${cleanUrl}] chưa có bản ghi xác minh trong bảng assets (/media).`,
          );
        }
      }
    }
  }

  if (badAudioUnits.length > 0) {
    const msg = `Section Hoeren [${badAudioUnits.map((u) => String(u.title ?? u.sectionId)).join(', ')}] chưa có đường dẫn audioUrl (.mp3) hợp lệ.`;
    errors.push(msg);
    checks.push({
      id: 'audio',
      label: '(e) Audio Cloudflare R2 cho phần Hören',
      status: 'error',
      detail: msg,
    });
  } else if (brokenAssetMessages.length > 0) {
    for (const msg of brokenAssetMessages) {
      errors.push(msg);
    }
    checks.push({
      id: 'audio',
      label: '(e) Audio Cloudflare R2 cho phần Hören',
      status: 'error',
      detail: brokenAssetMessages.join(' '),
    });
  } else if (hoerenUnits.length === 0) {
    checks.push({
      id: 'audio',
      label: '(e) Audio Cloudflare R2 cho phần Hören',
      status: 'pass',
      detail: 'Đề thi không có phần Hören (chỉ kiểm tra Lesen).',
    });
  } else if (unverifiedAssetWarnings.length > 0) {
    for (const warn of unverifiedAssetWarnings) {
      warnings.push(warn);
    }
    checks.push({
      id: 'audio',
      label: '(e) Audio Cloudflare R2 cho phần Hören',
      status: 'warning',
      detail: `${unverifiedAssetWarnings.join(' ')} (Vẫn cho phép duyệt đề B1 cục bộ.)`,
    });
  } else {
    checks.push({
      id: 'audio',
      label: '(e) Audio Cloudflare R2 cho phần Hören',
      status: 'pass',
      detail: `Tất cả ${hoerenUnits.length} phần nghe Hören đều đã gắn đường dẫn audio hợp lệ${options?.assetStatusesByPath ? ' và xác minh trên R2 Vault' : ''}.`,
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

export interface JsonValidationIssue {
  path: string;
  message: string;
}

export interface ExtractedJsonMetadata {
  examCode: string;
  slug: string;
  title: string;
  cefrLevel: DraftCefrLevel;
  providerFormat: DraftProviderFormat;
}

export interface RawJsonValidationResult {
  valid: boolean;
  errors: JsonValidationIssue[];
  metadata: ExtractedJsonMetadata | null;
  report: AiCheckReport;
}

export function extractDraftMetadataFromPayload(
  rawPayload: Record<string, unknown>,
): ExtractedJsonMetadata | null {
  const meta =
    rawPayload.examMetadata &&
    typeof rawPayload.examMetadata === 'object' &&
    !Array.isArray(rawPayload.examMetadata)
      ? (rawPayload.examMetadata as Record<string, unknown>)
      : null;
  if (!meta) return null;

  const rawTitle = String(meta.title ?? '').trim() || 'Đề thi nhập từ JSON';
  const rawSlug = slugifyExamCode(String(meta.slug ?? meta.examId ?? rawTitle)) || 'de-thi-moi';
  const rawCode =
    String(meta.examId ?? rawSlug)
      .trim()
      .replace(/[^a-zA-Z0-9_-]+/gu, '-')
      .replace(/^-+|-+$/gu, '') || rawSlug;

  const rawLevel = String(meta.cefrLevel ?? 'B2').toUpperCase();
  const cefrLevel: DraftCefrLevel =
    rawLevel === 'A1' || rawLevel === 'A2' || rawLevel === 'B1' || rawLevel === 'B2'
      ? rawLevel
      : 'B2';

  const rawProvider = String(meta.providerFormat ?? 'ÖSD').toLowerCase();
  const providerFormat: DraftProviderFormat = rawProvider.includes('goethe')
    ? 'Goethe'
    : rawProvider.includes('telc')
      ? 'TELC'
      : 'ÖSD';

  return {
    examCode: rawCode.slice(0, 120),
    slug: rawSlug.slice(0, 140),
    title: rawTitle.slice(0, 240),
    cefrLevel,
    providerFormat,
  };
}

export function validateRawExamJson(rawPayload: unknown): RawJsonValidationResult {
  const payloadObj =
    rawPayload && typeof rawPayload === 'object' && !Array.isArray(rawPayload)
      ? (rawPayload as Record<string, unknown>)
      : {};
  const report = runAiTechnicalCheck(rawPayload);
  const metadata = extractDraftMetadataFromPayload(payloadObj);

  if (!rawPayload || typeof rawPayload !== 'object' || Array.isArray(rawPayload)) {
    return {
      valid: false,
      errors: [{ path: '(root)', message: 'Payload JSON phải là một Object hợp lệ.' }],
      metadata: null,
      report,
    };
  }

  try {
    validateExamFixture(rawPayload);
    return {
      valid: true,
      errors: [],
      metadata,
      report,
    };
  } catch (err) {
    if (err instanceof z.ZodError) {
      return {
        valid: false,
        errors: err.issues.map((issue) => ({
          path: issue.path.length > 0 ? issue.path.join('.') : '(root)',
          message: issue.message,
        })),
        metadata,
        report,
      };
    }

    const message = err instanceof Error ? err.message : 'Lỗi kiểm định cấu trúc đề thi.';
    let guessedPath = '(root)';
    if (/(?:Lesen|Hoeren) points mismatch|Passing score exceeds/iu.test(message)) {
      guessedPath = 'examMetadata.scoringPolicy';
    } else if (/question\s+([^\s:]+)/iu.test(message)) {
      const qId = message.match(/question\s+([^\s:]+)/iu)?.[1];
      guessedPath = qId ? `serverGradingKeys[questionId=${qId}]` : 'serverGradingKeys';
    } else if (/Duplicate server grading key/iu.test(message) || /Question\/key count/iu.test(message)) {
      guessedPath = 'serverGradingKeys';
    } else if (/Duplicate question IDs/iu.test(message)) {
      guessedPath = 'sections';
    }

    return {
      valid: false,
      errors: [{ path: guessedPath, message }],
      metadata,
      report,
    };
  }
}
