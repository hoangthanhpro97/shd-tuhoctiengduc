import type {
  DraftCefrLevel,
  DraftProviderFormat,
  EditableExamPayload,
  EditableQuestion,
  EditableSection,
  EditorQuestionType,
} from './exam-workflow';
import type { AllowedAudioFolder } from './media-presign';

export interface ExamEditorState {
  examCode: string;
  slug: string;
  title: string;
  cefrLevel: DraftCefrLevel;
  providerFormat: DraftProviderFormat;
  disclaimer: string;
  totalDurationMinutes: number;
  passPercentage: number;
  lesenMaxPoints: number;
  hoerenMaxPoints: number;
  minPassingScorePerSkill: number;
  sections: EditableSection[];
}

export const SCORING_PRESETS = {
  b1: {
    label: 'Preset B1 (30/30đ · 60% = 18đ · 105 phút)',
    cefrLevel: 'B1' as DraftCefrLevel,
    totalDurationMinutes: 105,
    passPercentage: 60,
    lesenMaxPoints: 30,
    hoerenMaxPoints: 30,
    minPassingScorePerSkill: 18,
  },
  osd_b2: {
    label: 'Preset ÖSD B2 (20/20đ · 60% = 12đ · 120 phút)',
    cefrLevel: 'B2' as DraftCefrLevel,
    providerFormat: 'ÖSD' as DraftProviderFormat,
    totalDurationMinutes: 120,
    passPercentage: 60,
    lesenMaxPoints: 20,
    hoerenMaxPoints: 20,
    minPassingScorePerSkill: 12,
  },
};

export function createDefaultEditorState(): ExamEditorState {
  return {
    examCode: 'osd-b2-new-01',
    slug: 'osd-b2-new-01',
    title: 'Đề luyện thi ÖSD B2 Mới',
    cefrLevel: 'B2',
    providerFormat: 'ÖSD',
    disclaimer: 'Đề luyện tập biên soạn trên SHD Admin CMS.',
    totalDurationMinutes: 120,
    passPercentage: 60,
    lesenMaxPoints: 20,
    hoerenMaxPoints: 20,
    minPassingScorePerSkill: 12,
    sections: [
      {
        sectionId: 'lesen-part-1',
        skill: 'Lesen',
        title: 'Lesen – Phần đọc hiểu 1',
        durationMinutes: 90,
        stimulusType: 'text',
        stimulusTitle: 'Bài đọc tiếng Đức',
        stimulusContent: 'Nhập nội dung bài đọc tiếng Đức tại đây...',
        audioUrl: '',
        audioIncludesRepetition: false,
        questions: [
          {
            id: 'Q_L_01',
            order: 1,
            part: 1,
            questionType: 'multiple_choice',
            prompt: 'Welche Aussage ist richtig?',
            options: [
              { id: 'A', text: 'Lựa chọn A' },
              { id: 'B', text: 'Lựa chọn B' },
              { id: 'C', text: 'Lựa chọn C' },
            ],
            correctOption: 'A',
            acceptedAnswers: [],
            normalizeRule: { trimWhitespace: true, caseInsensitive: true },
            points: 1,
            citation: 'Đoạn 1 trong bài đọc',
            trapExplanationVi: 'Giải thích lý do chọn A và loại trừ B, C.',
            tags: ['Lesen', 'multiple_choice'],
            publicExplanation: 'Câu 1 hiển thị công khai phục vụ SEO.',
          },
        ],
      },
    ],
  };
}

function normalizeEditorQuestionType(raw: unknown): EditorQuestionType {
  const val = String(raw ?? 'multiple_choice').toLowerCase();
  if (val === 'binary' || val === 'binary_opinion') return 'binary';
  if (val === 'matching' || val === 'dropdown_select') return 'matching';
  if (val === 'multiple_select') return 'multiple_select';
  if (val === 'fill_in_blank' || val === 'short_text') return 'fill_in_blank';
  return 'multiple_choice';
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function cloneJsonRecord<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function resolveProviderFamily(raw: unknown, fallback: DraftProviderFormat): DraftProviderFormat {
  const s = String(raw ?? '').toLowerCase();
  if (s.includes('goethe')) return 'Goethe';
  if (s.includes('telc')) return 'TELC';
  if (s.includes('ösd') || s.includes('osd') || s.includes('oesd')) return 'ÖSD';
  return fallback;
}

function mapRawQuestionsToEditable(
  rawQuestions: Array<Record<string, unknown>>,
  sectionIndex: number,
  skill: 'Lesen' | 'Hoeren',
  keyMap: Map<string, Record<string, unknown>>,
  defaultPart = 1,
): EditableQuestion[] {
  return rawQuestions.map((q, qIdx) => {
    const id = String(q.id ?? `Q_${sectionIndex + 1}_${qIdx + 1}`);
    const key = keyMap.get(id) ?? {};
    const qType = normalizeEditorQuestionType(q.questionType ?? q.taskType);
    const rawOptions = Array.isArray(q.options)
      ? (q.options as Array<Record<string, unknown>>)
      : [];
    const normRule =
      key.normalizeRule && typeof key.normalizeRule === 'object'
        ? (key.normalizeRule as EditableQuestion['normalizeRule'])
        : { trimWhitespace: true, caseInsensitive: true };

    return {
      id,
      order: Number(q.order ?? qIdx + 1),
      part: Number(q.part ?? defaultPart),
      questionType: qType,
      prompt: String(q.prompt ?? ''),
      options: rawOptions.map((opt) => ({
        id: String(opt.id ?? 'A'),
        text: String(opt.text ?? ''),
      })),
      correctOption: String(key.correctOption ?? (qType === 'fill_in_blank' ? '' : 'A')),
      acceptedAnswers: Array.isArray(key.acceptedAnswers)
        ? key.acceptedAnswers.map(String)
        : [],
      normalizeRule: normRule,
      points: Number(key.points ?? 1),
      citation: String(key.citation ?? ''),
      trapExplanationVi: String(key.trapExplanationVi ?? ''),
      tags: Array.isArray(key.tags) && key.tags.length > 0 ? key.tags.map(String) : [skill],
      publicExplanation: typeof q.publicExplanation === 'string' ? q.publicExplanation : '',
      maxLength: typeof q.maxLength === 'number' ? q.maxLength : undefined,
      displayMode:
        q.displayMode === 'suffix' || q.displayMode === 'inline' || q.displayMode === 'standard'
          ? q.displayMode
          : undefined,
      tableRowLabel: typeof q.tableRowLabel === 'string' ? q.tableRowLabel : undefined,
      entityColumn: typeof q.entityColumn === 'string' ? q.entityColumn : undefined,
      exampleAnswer: typeof q.exampleAnswer === 'string' ? q.exampleAnswer : undefined,
    };
  });
}

export function draftPayloadToEditorState(draft: {
  examCode: string;
  slug: string;
  title: string;
  cefrLevel: DraftCefrLevel;
  providerFormat: DraftProviderFormat;
  payload: Record<string, unknown>;
}): ExamEditorState {
  const payload = draft.payload ?? {};
  const meta = (payload.examMetadata ?? {}) as Record<string, unknown>;
  const policy = (meta.scoringPolicy ?? {}) as Record<string, unknown>;
  const rawSections = Array.isArray(payload.sections)
    ? (payload.sections as Array<Record<string, unknown>>)
    : [];
  const rawKeys = Array.isArray(payload.serverGradingKeys)
    ? (payload.serverGradingKeys as Array<Record<string, unknown>>)
    : [];
  const keyMap = new Map(rawKeys.map((k) => [String(k.questionId), k]));

  const sections: EditableSection[] = rawSections.flatMap((sec, sIdx) => {
    const skill: 'Lesen' | 'Hoeren' = sec.skill === 'Hoeren' ? 'Hoeren' : 'Lesen';
    const baseStimulus =
      sec.stimulus && typeof sec.stimulus === 'object'
        ? (sec.stimulus as Record<string, unknown>)
        : {};

    if (Array.isArray(sec.parts) && sec.parts.length > 0 && !Array.isArray(sec.questions)) {
      const parts = sec.parts as Array<Record<string, unknown>>;
      return parts.map((part, pIdx) => {
        const partNumber = Number(part.part ?? pIdx + 1);
        const partStimulus =
          part.stimulus && typeof part.stimulus === 'object'
            ? (part.stimulus as Record<string, unknown>)
            : baseStimulus;
        const rawPartQuestions = Array.isArray(part.questions)
          ? (part.questions as Array<Record<string, unknown>>)
          : [];
        return {
          sectionId: `${String(sec.sectionId ?? `${skill.toLowerCase()}-${sIdx + 1}`)}-part-${partNumber}`,
          skill,
          title: String(part.title ?? sec.title ?? `Phần thi ${sIdx + 1}.${partNumber}`),
          durationMinutes: Number(
            part.durationMinutes ??
              Math.max(1, Math.ceil(Number(sec.durationMinutes ?? 30) / parts.length)),
          ),
          stimulusType: skill === 'Hoeren' ? 'audio' : 'text',
          stimulusTitle: String(partStimulus.title ?? ''),
          stimulusContent: String(partStimulus.content ?? ''),
          audioUrl: String(partStimulus.audioUrl ?? ''),
          audioIncludesRepetition: Boolean(partStimulus.audioIncludesRepetition ?? true),
          questions: mapRawQuestionsToEditable(
            rawPartQuestions,
            sIdx,
            skill,
            keyMap,
            partNumber,
          ),
        };
      });
    }

    const rawQuestions = Array.isArray(sec.questions)
      ? (sec.questions as Array<Record<string, unknown>>)
      : [];

    return [
      {
        sectionId: String(sec.sectionId ?? `${skill.toLowerCase()}-${sIdx + 1}`),
        skill,
        title: String(sec.title ?? `Phần thi ${sIdx + 1}`),
        durationMinutes: Number(sec.durationMinutes ?? (skill === 'Lesen' ? 65 : 30)),
        stimulusType: skill === 'Hoeren' ? 'audio' : 'text',
        stimulusTitle: String(baseStimulus.title ?? ''),
        stimulusContent: String(baseStimulus.content ?? ''),
        audioUrl: String(baseStimulus.audioUrl ?? ''),
        audioIncludesRepetition: Boolean(baseStimulus.audioIncludesRepetition ?? true),
        questions: mapRawQuestionsToEditable(rawQuestions, sIdx, skill, keyMap),
      },
    ];
  });

  return {
    examCode: draft.examCode,
    slug: draft.slug,
    title: draft.title,
    cefrLevel: draft.cefrLevel,
    providerFormat: draft.providerFormat,
    disclaimer: String(meta.disclaimer ?? 'Đề luyện tập biên soạn trên SHD Admin CMS.'),
    totalDurationMinutes: Number(meta.totalDurationMinutes ?? 120),
    passPercentage: Number(meta.passPercentage ?? 60),
    lesenMaxPoints: Number(policy.lesenMaxPoints ?? 20),
    hoerenMaxPoints: Number(policy.hoerenMaxPoints ?? 20),
    minPassingScorePerSkill: Number(policy.minPassingScorePerSkill ?? 12),
    sections: sections.length > 0 ? sections : createDefaultEditorState().sections,
  };
}

export function editorStateToPayload(state: ExamEditorState): EditableExamPayload {
  const providerDisplay =
    state.cefrLevel && !state.providerFormat.includes(state.cefrLevel)
      ? `${state.providerFormat} ${state.cefrLevel}`
      : state.providerFormat;

  const sections: EditableExamPayload['sections'] = state.sections.map((section) => {
    const stimulus =
      section.skill === 'Hoeren'
        ? {
            type: 'audio' as const,
            ...(section.stimulusTitle.trim() ? { title: section.stimulusTitle.trim() } : {}),
            ...(section.audioUrl.trim() ? { audioUrl: section.audioUrl.trim() } : {}),
            audioIncludesRepetition: section.audioIncludesRepetition,
          }
        : {
            type: 'text' as const,
            ...(section.stimulusTitle.trim() ? { title: section.stimulusTitle.trim() } : {}),
            content: section.stimulusContent.trim() || 'Nội dung bài đọc tiếng Đức.',
          };

    return {
      sectionId: section.sectionId.trim(),
      skill: section.skill,
      title: section.title.trim(),
      durationMinutes: Math.max(1, Number(section.durationMinutes) || 1),
      totalQuestions: section.questions.length,
      stimulus,
      questions: section.questions.map((q) => {
        const isFill = q.questionType === 'fill_in_blank';
        return {
          id: q.id.trim(),
          order: q.order,
          part: Math.max(1, q.part),
          questionType: q.questionType,
          prompt: q.prompt.trim(),
          options: isFill ? [] : q.options,
          ...(q.publicExplanation.trim() && q.order <= 2
            ? { publicExplanation: q.publicExplanation.trim() }
            : {}),
          ...(isFill && q.maxLength ? { maxLength: q.maxLength } : {}),
          ...(isFill && q.displayMode ? { displayMode: q.displayMode } : {}),
          ...(q.tableRowLabel?.trim() ? { tableRowLabel: q.tableRowLabel.trim() } : {}),
          ...(q.entityColumn?.trim() ? { entityColumn: q.entityColumn.trim() } : {}),
          ...(q.exampleAnswer?.trim() ? { exampleAnswer: q.exampleAnswer.trim() } : {}),
        };
      }),
    };
  });

  const serverGradingKeys: EditableExamPayload['serverGradingKeys'] = state.sections.flatMap(
    (section) =>
      section.questions.map((q) => {
        const isFill = q.questionType === 'fill_in_blank';
        const cleanAccepted = q.acceptedAnswers.map((a) => a.trim()).filter(Boolean);
        return {
          questionId: q.id.trim(),
          correctOption: q.correctOption.trim(),
          ...(isFill && cleanAccepted.length > 0 ? { acceptedAnswers: cleanAccepted } : {}),
          ...(isFill ? { normalizeRule: q.normalizeRule } : {}),
          points: Math.max(0.25, Number(q.points) || 1),
          citation: q.citation.trim() || `Phần ${section.title}`,
          trapExplanationVi: q.trapExplanationVi.trim() || 'Đối chiếu ngữ liệu để chọn đáp án đúng.',
          tags: q.tags.length > 0 ? q.tags : [section.skill, q.questionType],
        };
      }),
  );

  return {
    examMetadata: {
      examId: state.examCode.trim(),
      slug: state.slug.trim(),
      title: state.title.trim(),
      cefrLevel: state.cefrLevel,
      providerFormat: providerDisplay,
      disclaimer: state.disclaimer.trim() || 'Đề luyện tập SHD Education.',
      totalDurationMinutes: Math.max(1, Number(state.totalDurationMinutes) || 60),
      passPercentage: Math.min(100, Math.max(1, Number(state.passPercentage) || 60)),
      scoringPolicy: {
        lesenMaxPoints: Math.max(0, Number(state.lesenMaxPoints) || 0),
        hoerenMaxPoints: Math.max(0, Number(state.hoerenMaxPoints) || 0),
        minPassingScorePerSkill: Math.max(0, Number(state.minPassingScorePerSkill) || 0),
      },
    },
    sections,
    serverGradingKeys,
  };
}

function mergeQuestionRecord(
  baseQ: Record<string, unknown> | undefined,
  formQ: EditableQuestion,
): Record<string, unknown> {
  const next: Record<string, unknown> = baseQ ? cloneJsonRecord(baseQ) : {};
  const baseWasShortText = baseQ?.questionType === 'short_text';
  const resolvedType =
    baseWasShortText && formQ.questionType === 'fill_in_blank'
      ? 'short_text'
      : formQ.questionType;
  const isFreeText = resolvedType === 'fill_in_blank' || resolvedType === 'short_text';

  next.id = formQ.id.trim();
  next.order = formQ.order;
  next.part = Math.max(1, formQ.part);
  next.questionType = resolvedType;
  next.prompt = formQ.prompt.trim();
  next.options = isFreeText ? [] : cloneJsonRecord(formQ.options);

  if (
    next.taskType !== undefined &&
    normalizeEditorQuestionType(next.taskType) !== formQ.questionType
  ) {
    delete next.taskType;
  }

  const trimmedPublic = formQ.publicExplanation.trim();
  if (trimmedPublic && (formQ.order <= 2 || typeof baseQ?.publicExplanation === 'string')) {
    next.publicExplanation = trimmedPublic;
  } else {
    delete next.publicExplanation;
  }

  if (isFreeText && formQ.maxLength) {
    next.maxLength = formQ.maxLength;
  } else if (formQ.maxLength === undefined) {
    delete next.maxLength;
  }

  if (isFreeText && formQ.displayMode) {
    next.displayMode = formQ.displayMode;
  } else if (formQ.displayMode === undefined) {
    delete next.displayMode;
  }

  if (formQ.tableRowLabel?.trim()) next.tableRowLabel = formQ.tableRowLabel.trim();
  else delete next.tableRowLabel;

  if (formQ.entityColumn?.trim()) next.entityColumn = formQ.entityColumn.trim();
  else delete next.entityColumn;

  if (formQ.exampleAnswer?.trim()) next.exampleAnswer = formQ.exampleAnswer.trim();
  else delete next.exampleAnswer;

  return next;
}

function mergeStimulusRecord(
  baseStimulus: Record<string, unknown> | undefined,
  formSec: EditableSection,
): Record<string, unknown> {
  const next: Record<string, unknown> = baseStimulus ? cloneJsonRecord(baseStimulus) : {};
  next.type = formSec.skill === 'Hoeren' ? 'audio' : 'text';

  if (formSec.stimulusTitle.trim()) {
    next.title = formSec.stimulusTitle.trim();
  } else {
    delete next.title;
  }

  if (formSec.skill === 'Hoeren') {
    if (formSec.audioUrl.trim()) {
      next.audioUrl = formSec.audioUrl.trim();
    } else {
      delete next.audioUrl;
    }
    next.audioIncludesRepetition = formSec.audioIncludesRepetition;
  } else {
    next.content =
      formSec.stimulusContent.trim() ||
      (typeof baseStimulus?.content === 'string' && baseStimulus.content.trim()
        ? baseStimulus.content
        : 'Nội dung bài đọc tiếng Đức.');
  }

  return next;
}

function buildFreshSectionRecord(section: EditableSection): Record<string, unknown> {
  return {
    sectionId: section.sectionId.trim(),
    skill: section.skill,
    title: section.title.trim(),
    durationMinutes: Math.max(1, Number(section.durationMinutes) || 1),
    totalQuestions: section.questions.length,
    stimulus: mergeStimulusRecord(undefined, section),
    questions: section.questions.map((q) => mergeQuestionRecord(undefined, q)),
  };
}

/**
 * Gộp dữ liệu chỉnh sửa từ Form trực quan vào payload gốc để bảo toàn 100%
 * trường nâng cao (parts[], dialogueTranscript, tableMatrix, annotations, tags...).
 */
export function mergeFormIntoCanonicalPayload(
  basePayload: Record<string, unknown> | null | undefined,
  formState: ExamEditorState,
): Record<string, unknown> {
  if (!isPlainRecord(basePayload) || Object.keys(basePayload).length === 0) {
    return cloneJsonRecord(editorStateToPayload(formState)) as unknown as Record<string, unknown>;
  }

  const nextPayload = cloneJsonRecord(basePayload);
  const baseMeta = isPlainRecord(nextPayload.examMetadata) ? nextPayload.examMetadata : {};
  const basePolicy = isPlainRecord(baseMeta.scoringPolicy) ? baseMeta.scoringPolicy : {};

  const existingProviderStr =
    typeof baseMeta.providerFormat === 'string' ? baseMeta.providerFormat.trim() : '';
  const sameProviderFamily =
    existingProviderStr.length > 0 &&
    resolveProviderFamily(existingProviderStr, formState.providerFormat) ===
      formState.providerFormat;
  const sameLevelInProvider =
    existingProviderStr.length === 0 ||
    String(baseMeta.cefrLevel ?? '').toUpperCase() === formState.cefrLevel;
  const providerDisplay =
    sameProviderFamily && sameLevelInProvider
      ? existingProviderStr
      : formState.cefrLevel && !formState.providerFormat.includes(formState.cefrLevel)
        ? `${formState.providerFormat} ${formState.cefrLevel}`
        : formState.providerFormat;

  nextPayload.examMetadata = {
    ...baseMeta,
    examId: formState.examCode.trim(),
    slug: formState.slug.trim(),
    title: formState.title.trim(),
    cefrLevel: formState.cefrLevel,
    providerFormat: providerDisplay,
    disclaimer:
      formState.disclaimer.trim() ||
      (typeof baseMeta.disclaimer === 'string' && baseMeta.disclaimer.trim()
        ? baseMeta.disclaimer
        : 'Đề luyện tập SHD Education.'),
    totalDurationMinutes: Math.max(1, Number(formState.totalDurationMinutes) || 60),
    passPercentage: Math.min(100, Math.max(1, Number(formState.passPercentage) || 60)),
    scoringPolicy: {
      ...basePolicy,
      lesenMaxPoints: Math.max(0, Number(formState.lesenMaxPoints) || 0),
      hoerenMaxPoints: Math.max(0, Number(formState.hoerenMaxPoints) || 0),
      minPassingScorePerSkill: Math.max(0, Number(formState.minPassingScorePerSkill) || 0),
    },
  };

  const baseSections = Array.isArray(nextPayload.sections)
    ? (nextPayload.sections as Array<Record<string, unknown>>)
    : [];
  const baseQuestionById = new Map<string, Record<string, unknown>>();
  for (const sec of baseSections) {
    const units = Array.isArray(sec.parts)
      ? (sec.parts as Array<Record<string, unknown>>).flatMap((p) =>
          Array.isArray(p.questions) ? (p.questions as Array<Record<string, unknown>>) : [],
        )
      : Array.isArray(sec.questions)
        ? (sec.questions as Array<Record<string, unknown>>)
        : [];
    for (const q of units) {
      if (typeof q.id === 'string') {
        baseQuestionById.set(q.id, q);
      }
    }
  }

  const formBySectionId = new Map<string, { sec: EditableSection; idx: number }>();
  formState.sections.forEach((sec, idx) => {
    formBySectionId.set(sec.sectionId.trim(), { sec, idx });
  });
  const consumedFormIndices = new Set<number>();
  const mergedSections: Array<Record<string, unknown>> = [];

  baseSections.forEach((baseSec, baseIdx) => {
    if (Array.isArray(baseSec.parts) && baseSec.parts.length > 0 && !Array.isArray(baseSec.questions)) {
      const baseParts = baseSec.parts as Array<Record<string, unknown>>;
      const mergedParts: Array<Record<string, unknown>> = [];
      for (const part of baseParts) {
        const expectedPartSectionId = `${String(baseSec.sectionId)}-part-${String(part.part)}`;
        const match = formBySectionId.get(expectedPartSectionId);
        if (!match) continue;
        consumedFormIndices.add(match.idx);
        const formSec = match.sec;
        const partQuestions = Array.isArray(part.questions)
          ? (part.questions as Array<Record<string, unknown>>)
          : [];
        mergedParts.push({
          ...part,
          title: formSec.title.trim(),
          durationMinutes: Math.max(1, Number(formSec.durationMinutes) || 1),
          totalQuestions: formSec.questions.length,
          stimulus: mergeStimulusRecord(
            isPlainRecord(part.stimulus)
              ? part.stimulus
              : isPlainRecord(baseSec.stimulus)
                ? baseSec.stimulus
                : undefined,
            formSec,
          ),
          questions: formSec.questions.map((q, qIdx) =>
            mergeQuestionRecord(baseQuestionById.get(q.id.trim()) ?? partQuestions[qIdx], q),
          ),
        });
      }
      if (mergedParts.length > 0) {
        mergedSections.push({
          ...baseSec,
          parts: mergedParts,
          totalQuestions: mergedParts.reduce(
            (sum, p) => sum + (Array.isArray(p.questions) ? p.questions.length : 0),
            0,
          ),
        });
      }
      return;
    }

    const baseSectionId = String(baseSec.sectionId ?? '');
    let match = formBySectionId.get(baseSectionId);
    if (!match && formState.sections[baseIdx] && !consumedFormIndices.has(baseIdx)) {
      match = { sec: formState.sections[baseIdx], idx: baseIdx };
    }
    if (!match || consumedFormIndices.has(match.idx)) {
      return;
    }
    consumedFormIndices.add(match.idx);
    const formSec = match.sec;
    const baseQuestions = Array.isArray(baseSec.questions)
      ? (baseSec.questions as Array<Record<string, unknown>>)
      : [];

    mergedSections.push({
      ...baseSec,
      sectionId: formSec.sectionId.trim(),
      skill: formSec.skill,
      title: formSec.title.trim(),
      durationMinutes: Math.max(1, Number(formSec.durationMinutes) || 1),
      totalQuestions: formSec.questions.length,
      stimulus: mergeStimulusRecord(
        isPlainRecord(baseSec.stimulus) ? baseSec.stimulus : undefined,
        formSec,
      ),
      questions: formSec.questions.map((q, qIdx) =>
        mergeQuestionRecord(baseQuestionById.get(q.id.trim()) ?? baseQuestions[qIdx], q),
      ),
    });
  });

  formState.sections.forEach((sec, idx) => {
    if (!consumedFormIndices.has(idx)) {
      mergedSections.push(buildFreshSectionRecord(sec));
    }
  });

  nextPayload.sections = mergedSections;

  const baseKeys = Array.isArray(nextPayload.serverGradingKeys)
    ? (nextPayload.serverGradingKeys as Array<Record<string, unknown>>)
    : [];
  const baseKeyById = new Map<string, Record<string, unknown>>();
  for (const key of baseKeys) {
    if (typeof key.questionId === 'string') {
      baseKeyById.set(key.questionId, key);
    }
  }

  nextPayload.serverGradingKeys = formState.sections.flatMap((section) =>
    section.questions.map((q) => {
      const qId = q.id.trim();
      const baseKey = baseKeyById.get(qId);
      const isFreeText = q.questionType === 'fill_in_blank' || baseKey?.questionType === 'short_text';
      const cleanAccepted = q.acceptedAnswers.map((a) => a.trim()).filter(Boolean);
      const nextKey: Record<string, unknown> = {
        ...(baseKey ? cloneJsonRecord(baseKey) : {}),
        questionId: qId,
        correctOption: q.correctOption.trim(),
        points: Math.max(0.25, Number(q.points) || 1),
        citation:
          q.citation.trim() ||
          (typeof baseKey?.citation === 'string' && baseKey.citation.trim()
            ? baseKey.citation
            : `Phần ${section.title}`),
        trapExplanationVi:
          q.trapExplanationVi.trim() ||
          (typeof baseKey?.trapExplanationVi === 'string' && baseKey.trapExplanationVi.trim()
            ? baseKey.trapExplanationVi
            : 'Đối chiếu ngữ liệu để chọn đáp án đúng.'),
        tags:
          q.tags.length > 0
            ? [...q.tags]
            : Array.isArray(baseKey?.tags) && baseKey.tags.length > 0
              ? (baseKey.tags as string[])
              : [section.skill, q.questionType],
      };

      if (cleanAccepted.length > 0) {
        nextKey.acceptedAnswers = cleanAccepted;
      } else {
        delete nextKey.acceptedAnswers;
      }

      if (isFreeText || isPlainRecord(baseKey?.normalizeRule)) {
        nextKey.normalizeRule = cloneJsonRecord(q.normalizeRule);
      } else {
        delete nextKey.normalizeRule;
      }

      return nextKey;
    }),
  );

  return nextPayload;
}

export function resolveDefaultAudioFolder(
  providerFormat: DraftProviderFormat,
  cefrLevel: DraftCefrLevel,
): AllowedAudioFolder {
  if (providerFormat === 'ÖSD' && cefrLevel === 'B2') return 'osd-b2';
  if (providerFormat === 'ÖSD') return 'osd-b1';
  if (providerFormat === 'Goethe') return 'goethe-b1';
  return 'custom';
}
