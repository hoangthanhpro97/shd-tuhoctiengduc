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

  const sections: EditableSection[] = rawSections.map((sec, sIdx) => {
    const skill: 'Lesen' | 'Hoeren' = sec.skill === 'Hoeren' ? 'Hoeren' : 'Lesen';
    const stimulus =
      sec.stimulus && typeof sec.stimulus === 'object'
        ? (sec.stimulus as Record<string, unknown>)
        : {};
    const rawQuestions = Array.isArray(sec.questions)
      ? (sec.questions as Array<Record<string, unknown>>)
      : [];

    const questions: EditableQuestion[] = rawQuestions.map((q, qIdx) => {
      const id = String(q.id ?? `Q_${sIdx + 1}_${qIdx + 1}`);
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
        part: Number(q.part ?? 1),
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

    return {
      sectionId: String(sec.sectionId ?? `${skill.toLowerCase()}-${sIdx + 1}`),
      skill,
      title: String(sec.title ?? `Phần thi ${sIdx + 1}`),
      durationMinutes: Number(sec.durationMinutes ?? (skill === 'Lesen' ? 65 : 30)),
      stimulusType: skill === 'Hoeren' ? 'audio' : 'text',
      stimulusTitle: String(stimulus.title ?? ''),
      stimulusContent: String(stimulus.content ?? ''),
      audioUrl: String(stimulus.audioUrl ?? ''),
      audioIncludesRepetition: Boolean(stimulus.audioIncludesRepetition ?? true),
      questions,
    };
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

export function resolveDefaultAudioFolder(
  providerFormat: DraftProviderFormat,
  cefrLevel: DraftCefrLevel,
): AllowedAudioFolder {
  if (providerFormat === 'ÖSD' && cefrLevel === 'B2') return 'osd-b2';
  if (providerFormat === 'ÖSD') return 'osd-b1';
  if (providerFormat === 'Goethe') return 'goethe-b1';
  return 'custom';
}
