import 'server-only';
import {
  SpeakingTaskSchema,
  WritingTaskSchema,
  type LearningLessonLevelCode,
  type LearningLessonType,
  type SpeakingTask,
  type WritingTask,
} from '@shd/contracts';
import {
  importedDiktatPackages,
  type DiktatExercisePackage,
  type DiktatSentenceItem,
} from '../../data/diktat-imported';
import { diktatExercises } from '../../data/learning-fixtures';
import { speakingTasks } from '../../data/speaking-fixtures';
import { writingTasks } from '../../data/writing-fixtures';
import { getAppPool } from './db';
import { getSkillExercises, type SkillExercise } from './exam-content-loader';

export type PublicDiktatCatalogEntry = {
  slug: string;
  title: string;
  level: LearningLessonLevelCode;
  questions: number;
  duration: string;
  subtitle: string;
  mode: 'diktat' | 'shadowing';
  displayOrder: number;
};

export type PublicCefrRoadmapItem = {
  slug: string;
  title: string;
  lessonType: LearningLessonType;
  level: LearningLessonLevelCode;
  summary: string;
  href: string;
  displayOrder: number;
  source: 'db' | 'static';
};

export type PublicCefrRoadmapGroup = {
  level: LearningLessonLevelCode;
  items: PublicCefrRoadmapItem[];
};

interface DbLearningLessonRow {
  slug: string;
  lesson_type: LearningLessonType;
  level_code: LearningLessonLevelCode;
  exam_standard_code: string | null;
  title: string;
  summary: string;
  status: string;
  display_order: number;
  payload: Record<string, unknown>;
  updated_at: Date | string;
}

interface PublishedDbSnapshot {
  publishedRows: DbLearningLessonRow[];
  archivedSlugs: Set<string>;
}

async function queryPublishedLearningLessons(): Promise<PublishedDbSnapshot> {
  try {
    const res = await getAppPool().query<DbLearningLessonRow>(
      `SELECT slug,
              lesson_type,
              level_code,
              exam_standard_code,
              title,
              summary,
              status,
              display_order,
              payload,
              updated_at
         FROM learning_lessons
        WHERE status IN ('published', 'archived')
        ORDER BY display_order ASC, updated_at DESC`,
    );

    const archivedSlugs = new Set<string>();
    const publishedRows: DbLearningLessonRow[] = [];
    for (const row of res.rows) {
      if (row.status === 'archived') {
        archivedSlugs.add(row.slug);
        continue;
      }
      // Strictly never expose draft or archived rows
      if (row.status === 'published') {
        publishedRows.push(row);
      }
    }
    return { publishedRows, archivedSlugs };
  } catch (error) {
    console.warn(
      'Unable to query learning_lessons from DB, falling back to static fixtures:',
      error instanceof Error ? error.message : error,
    );
    return { publishedRows: [], archivedSlugs: new Set() };
  }
}

export async function listNonPublishedLearningSlugsFromDatabase(): Promise<Set<string>> {
  try {
    const res = await getAppPool().query<{ slug: string }>(
      `SELECT DISTINCT ll.slug
         FROM learning_lessons ll
        WHERE ll.status IN ('draft', 'archived')
          AND NOT EXISTS (
            SELECT 1
              FROM learning_lessons pub
             WHERE pub.slug = ll.slug
               AND pub.status = 'published'
          )`,
    );
    return new Set(res.rows.map((row) => row.slug).filter(Boolean));
  } catch (error) {
    console.warn(
      'Unable to query non-published learning_lessons slugs from DB:',
      error instanceof Error ? error.message : error,
    );
    return new Set();
  }
}

function mapRowToWritingTask(row: DbLearningLessonRow): WritingTask | null {
  try {
    const p = row.payload ?? {};
    const provider = String(p.examProvider ?? 'goethe_b1') as WritingTask['examProvider'];
    const level = row.level_code === 'B2' ? 'B2' : 'B1';
    const rawRubric = p.rubric && typeof p.rubric === 'object' ? (p.rubric as WritingTask['rubric']) : {
      rubricId: `${provider}-${level.toLowerCase()}`,
      provider,
      criteria: [
        {
          key: 'content',
          labelDe: 'Aufgabenerfüllung',
          explanationVi: 'Đáp ứng đầy đủ yêu cầu của đề bài.',
          maxPoints: 10,
        },
      ],
    };
    const rawSource = p.source && typeof p.source === 'object' ? (p.source as WritingTask['source']) : {
      contentOrigin: 'SHD_AUTHORED' as const,
      isOfficialExamTask: false,
    };

    return WritingTaskSchema.parse({
      id: `writing-${row.slug}`,
      slug: row.slug,
      examProvider: provider,
      level,
      part: Number(p.part ?? 1),
      partLabel: String(p.partLabel ?? 'Aufgabe 1'),
      taskType: p.taskType ?? 'INFORMAL_EMAIL',
      title: row.title,
      topic: String(p.topic ?? (row.summary || 'Tự học Schreiben')),
      durationSeconds: Number(p.durationSeconds ?? 1200),
      durationScope: p.durationScope ?? 'TASK',
      instructionDe: String(p.instructionDe ?? row.title),
      instructionVi: String(p.instructionVi ?? row.summary ?? ''),
      bulletPoints: Array.isArray(p.bulletPoints) ? p.bulletPoints : [],
      requirements: Array.isArray(p.requirements) ? p.requirements : [],
      writingTarget: p.writingTarget ?? {
        approximateWords: 80,
        register: 'informal',
        textTypeLabel: 'E-Mail',
      },
      outline: Array.isArray(p.outline) ? p.outline : [],
      modelAnswer: p.modelAnswer ?? { textDe: row.title, textVi: row.summary ?? '' },
      redemittel: Array.isArray(p.redemittel) ? p.redemittel : [],
      ...(p.exercise ? { exercise: p.exercise } : {}),
      rubric: rawRubric,
      source: rawSource,
    });
  } catch {
    return null;
  }
}

function mapRowToSpeakingTask(row: DbLearningLessonRow): SpeakingTask | null {
  try {
    const p = row.payload ?? {};
    const providerRaw = String(p.examProvider ?? 'goethe_b1');
    const examProvider: SpeakingTask['examProvider'] =
      providerRaw === 'osd_zb1' || providerRaw === 'osd_zdo_b1' ? providerRaw : 'goethe_b1';

    return SpeakingTaskSchema.parse({
      id: `speaking-${row.slug}`,
      slug: row.slug,
      examProvider,
      level: 'B1',
      part: Number(p.part ?? 1),
      taskType: p.taskType ?? 'PLAN_DIALOG',
      title: row.title,
      topic: String(p.topic ?? (row.summary || 'Sprechen')),
      durationSeconds: Number(p.durationSeconds ?? 180),
      instructionDe: String(p.instructionDe ?? row.title),
      instructionVi: String(p.instructionVi ?? row.summary ?? ''),
      bulletPoints: Array.isArray(p.bulletPoints) ? p.bulletPoints : [],
      ...(Array.isArray(p.dialogueTurns) ? { dialogueTurns: p.dialogueTurns } : {}),
      ...(Array.isArray(p.slides) ? { slides: p.slides } : {}),
      ...(Array.isArray(p.feedbackCards) ? { feedbackCards: p.feedbackCards } : {}),
      redemittel: Array.isArray(p.redemittel) ? p.redemittel : [],
      ...(typeof p.audioUrl === 'string' && p.audioUrl.trim() ? { audioUrl: p.audioUrl.trim() } : {}),
    });
  } catch {
    return null;
  }
}

function mapRowToDiktatPackage(row: DbLearningLessonRow): {
  pkg: DiktatExercisePackage;
  catalog: PublicDiktatCatalogEntry;
} | null {
  const p = row.payload ?? {};
  const rawItems = Array.isArray(p.items) ? (p.items as Array<Record<string, unknown>>) : [];
  if (rawItems.length === 0) return null;

  const items: DiktatSentenceItem[] = rawItems.map((item, idx) => {
    const textDe = String(item.textDe ?? '').trim();
    return {
      id: String(item.id ?? `${row.slug}-item-${idx + 1}`),
      textDe,
      textVi: String(item.textVi ?? ''),
      ...(item.voice === 'male' || item.voice === 'female' ? { voice: item.voice } : {}),
      audioUrlMale: typeof item.audioUrlMale === 'string' ? item.audioUrlMale : null,
      audioUrlFemale: typeof item.audioUrlFemale === 'string' ? item.audioUrlFemale : null,
      audioUrl: String(item.audioUrl ?? (typeof p.audioUrl === 'string' ? p.audioUrl : '')),
      wordCount: Number(item.wordCount ?? (textDe ? textDe.split(/\s+/u).filter(Boolean).length : 0)),
      vocabulary: Array.isArray(item.vocabulary)
        ? (item.vocabulary as DiktatSentenceItem['vocabulary'])
        : [],
    };
  });

  const subtitle = String(p.subtitle ?? row.summary ?? '');
  const pkg: DiktatExercisePackage = {
    slug: row.slug,
    title: row.title,
    subtitle,
    level: 'B1',
    questionCount: items.length,
    items,
  };

  const catalog: PublicDiktatCatalogEntry = {
    slug: row.slug,
    title: row.title,
    level: row.level_code,
    questions: items.length,
    duration: `${String(Math.max(1, Math.ceil(items.length * 0.75))).padStart(2, '0')}:00`,
    subtitle,
    mode: row.lesson_type === 'shadowing' || p.mode === 'shadowing' ? 'shadowing' : 'diktat',
    displayOrder: row.display_order,
  };

  return { pkg, catalog };
}

function mapRowToSkillExercise(row: DbLearningLessonRow): SkillExercise {
  const p = row.payload ?? {};
  const skill = row.lesson_type === 'hoeren' ? 'Hoeren' : 'Lesen';
  const providerRaw = String(p.provider ?? row.exam_standard_code ?? 'ÖSD').toLowerCase();
  const provider: SkillExercise['provider'] = providerRaw.includes('goethe')
    ? 'Goethe'
    : providerRaw.includes('telc')
      ? 'TELC'
      : 'ÖSD';

  const rawTranscript = Array.isArray(p.transcript)
    ? (p.transcript as Array<Record<string, unknown>>)
    : [];
  const rawQuestions = Array.isArray(p.questions)
    ? (p.questions as Array<Record<string, unknown>>)
    : [];
  const rawVocab = Array.isArray(p.vocabulary)
    ? (p.vocabulary as Array<Record<string, unknown>>)
    : [];

  return {
    slug: row.slug,
    title: row.title,
    level: row.level_code,
    provider,
    teil: String(p.teil ?? 'Teil 1'),
    skill,
    questions: rawQuestions.length > 0 ? rawQuestions.length : Math.max(1, Number(p.questionsCount ?? 1)),
    attempts: 0,
    description: String(p.description ?? row.summary ?? ''),
    topic: String(p.topic ?? row.summary ?? ''),
    sourceExamSlug: '',
    sectionId: `lesson-${row.slug}`,
    durationMinutes: Number(p.durationMinutes ?? 15),
    parts: [1],
    ...(typeof p.audioUrl === 'string' && p.audioUrl.trim() ? { audioUrl: p.audioUrl.trim() } : {}),
    ...(typeof p.content === 'string' && p.content.trim() ? { content: p.content } : {}),
    transcript: rawTranscript.map((t, idx) => ({
      id: String(t.id ?? `turn-${idx + 1}`),
      speaker: String(t.speaker ?? 'A'),
      de: String(t.textDe ?? t.de ?? ''),
      vi: String(t.textVi ?? t.vi ?? ''),
      startMs: Number(t.startMs ?? idx * 4000),
      endMs: Number(t.endMs ?? (idx + 1) * 4000),
    })),
    vocabulary: rawVocab.map((v, idx) => ({
      id: String(v.id ?? `v-${idx + 1}`),
      term: String(v.term ?? ''),
      ...(v.article === 'der' || v.article === 'die' || v.article === 'das'
        ? { article: v.article }
        : {}),
      partOfSpeech: String(v.partOfSpeech ?? 'Nomen'),
      ipa: String(v.ipa ?? ''),
      definitionVi: String(v.definitionVi ?? ''),
      contextVi: String(v.contextVi ?? ''),
      exampleDe: String(v.exampleDe ?? ''),
      exampleVi: String(v.exampleVi ?? ''),
    })),
    reviewQuestions: rawQuestions.map((q, idx) => ({
      id: String(q.id ?? `${row.slug}-q${idx + 1}`),
      prompt: String(q.prompt ?? ''),
      options: Array.isArray(q.options) ? (q.options as Array<{ id: string; text: string }>) : [],
      explanation: String(q.explanation ?? ''),
      keywords: Array.isArray(q.keywords) ? (q.keywords as string[]) : [],
      paraphrases: [],
      steps: [
        {
          title: 'Phân tích',
          content: String(q.explanation ?? 'Xem từ khóa trọng tâm trong bài.'),
        },
      ],
    })),
  };
}

export async function listPublishedWritingTasks(): Promise<WritingTask[]> {
  const { publishedRows, archivedSlugs } = await queryPublishedLearningLessons();
  const ordered = new Map<string, { task: WritingTask; order: number }>();

  const dbWriting = publishedRows.filter((r) => r.lesson_type === 'schreiben');
  for (const row of dbWriting) {
    const mapped = mapRowToWritingTask(row);
    if (mapped) {
      ordered.set(mapped.slug, { task: mapped, order: row.display_order });
    }
  }

  for (const [idx, staticTask] of writingTasks.entries()) {
    if (archivedSlugs.has(staticTask.slug)) continue;
    if (!ordered.has(staticTask.slug)) {
      ordered.set(staticTask.slug, { task: staticTask, order: 10000 + idx });
    }
  }

  return [...ordered.values()].sort((a, b) => a.order - b.order).map((v) => v.task);
}

export async function getPublishedWritingTaskBySlug(slug: string): Promise<WritingTask | null> {
  const all = await listPublishedWritingTasks();
  return all.find((t) => t.slug === slug) ?? null;
}

export async function listPublishedSpeakingTasks(): Promise<SpeakingTask[]> {
  const { publishedRows, archivedSlugs } = await queryPublishedLearningLessons();
  const ordered = new Map<string, { task: SpeakingTask; order: number }>();

  const dbSpeaking = publishedRows.filter((r) => r.lesson_type === 'sprechen');
  for (const row of dbSpeaking) {
    const mapped = mapRowToSpeakingTask(row);
    if (mapped) {
      ordered.set(mapped.slug, { task: mapped, order: row.display_order });
    }
  }

  for (const [idx, staticTask] of speakingTasks.entries()) {
    if (archivedSlugs.has(staticTask.slug)) continue;
    if (!ordered.has(staticTask.slug)) {
      ordered.set(staticTask.slug, { task: staticTask, order: 10000 + idx });
    }
  }

  return [...ordered.values()].sort((a, b) => a.order - b.order).map((v) => v.task);
}

export async function getPublishedSpeakingTaskBySlug(slug: string): Promise<SpeakingTask | null> {
  const all = await listPublishedSpeakingTasks();
  return all.find((t) => t.slug === slug) ?? null;
}

export async function listPublishedDiktatCatalog(): Promise<PublicDiktatCatalogEntry[]> {
  const { publishedRows, archivedSlugs } = await queryPublishedLearningLessons();
  const ordered = new Map<string, PublicDiktatCatalogEntry>();

  const dbDiktat = publishedRows.filter(
    (r) => r.lesson_type === 'diktat' || r.lesson_type === 'shadowing',
  );
  for (const row of dbDiktat) {
    const mapped = mapRowToDiktatPackage(row);
    if (mapped) {
      ordered.set(mapped.catalog.slug, mapped.catalog);
    }
  }

  for (const [idx, pkg] of importedDiktatPackages.entries()) {
    if (archivedSlugs.has(pkg.slug)) continue;
    if (!ordered.has(pkg.slug)) {
      ordered.set(pkg.slug, {
        slug: pkg.slug,
        title: pkg.title,
        level: pkg.level,
        questions: pkg.questionCount,
        duration: `${String(Math.ceil(pkg.questionCount * 0.75)).padStart(2, '0')}:00`,
        subtitle: pkg.subtitle,
        mode: 'diktat',
        displayOrder: 10000 + idx,
      });
    }
  }

  for (const [idx, d] of diktatExercises.entries()) {
    if (archivedSlugs.has(d.slug)) continue;
    if (!ordered.has(d.slug)) {
      ordered.set(d.slug, {
        slug: d.slug,
        title: d.title,
        level: d.level,
        questions: d.questions,
        duration: d.duration,
        subtitle:
          d.slug === 'diktat-a1-im-alltag'
            ? 'Giao tiếp & sinh hoạt hằng ngày'
            : d.slug === 'diktat-a2-am-arbeitsplatz'
              ? 'Môi trường công sở & trao đổi công việc'
              : 'Thói quen học tập & phát triển bản thân',
        mode: 'diktat',
        displayOrder: 11000 + idx,
      });
    }
  }

  return [...ordered.values()].sort((a, b) => a.displayOrder - b.displayOrder);
}

export async function getPublishedDiktatPackageBySlug(
  slug: string,
): Promise<DiktatExercisePackage | null> {
  const { publishedRows, archivedSlugs } = await queryPublishedLearningLessons();
  const dbMatch = publishedRows.find(
    (r) => r.slug === slug && (r.lesson_type === 'diktat' || r.lesson_type === 'shadowing'),
  );
  if (dbMatch) {
    const mapped = mapRowToDiktatPackage(dbMatch);
    if (mapped) return mapped.pkg;
  }
  if (archivedSlugs.has(slug)) {
    return null;
  }

  const staticPkg = importedDiktatPackages.find((pkg) => pkg.slug === slug);
  if (staticPkg) return staticPkg;

  const legacy = diktatExercises.find((candidate) => candidate.slug === slug);
  if (!legacy) return null;

  return {
    slug: legacy.slug,
    title: legacy.title,
    subtitle: 'Luyện nghe chép chính tả và phản xạ tiếng Đức',
    level: 'B1',
    questionCount: legacy.sentences.length,
    items: legacy.sentences.map((sentence, idx) => ({
      id: `legacy-${idx + 1}`,
      textDe: sentence,
      textVi: 'Bản dịch đang được cập nhật.',
      voice: 'male' as const,
      audioUrlMale: null,
      audioUrlFemale: null,
      audioUrl: '',
      wordCount: sentence.split(/\s+/u).filter(Boolean).length,
      vocabulary: [],
    })),
  };
}

export async function listPublishedSkillExercises(
  skill: 'Lesen' | 'Hoeren',
): Promise<SkillExercise[]> {
  const targetType: LearningLessonType = skill === 'Hoeren' ? 'hoeren' : 'lesen';
  const [{ publishedRows, archivedSlugs }, examExercises] = await Promise.all([
    queryPublishedLearningLessons(),
    getSkillExercises(skill),
  ]);

  const ordered = new Map<string, { item: SkillExercise; order: number }>();
  for (const row of publishedRows.filter((r) => r.lesson_type === targetType)) {
    ordered.set(row.slug, { item: mapRowToSkillExercise(row), order: row.display_order });
  }

  for (const [idx, item] of examExercises.entries()) {
    if (archivedSlugs.has(item.slug)) continue;
    if (!ordered.has(item.slug)) {
      ordered.set(item.slug, { item, order: 10000 + idx });
    }
  }

  return [...ordered.values()].sort((a, b) => a.order - b.order).map((v) => v.item);
}

export async function getPublishedSkillExercise(
  skill: 'Lesen' | 'Hoeren',
  slug: string,
): Promise<SkillExercise | null> {
  const all = await listPublishedSkillExercises(skill);
  return all.find((item) => item.slug === slug) ?? null;
}

function buildHrefForLessonType(lessonType: LearningLessonType, slug: string): string {
  switch (lessonType) {
    case 'hoeren':
      return `/luyen-nghe/${slug}`;
    case 'lesen':
      return `/luyen-doc/${slug}`;
    case 'schreiben':
      return `/bai-mau-schreiben/${slug}`;
    case 'sprechen':
      return `/bai-mau-sprechen/${slug}`;
    case 'diktat':
    case 'shadowing':
      return `/chep-chinh-ta/${slug}`;
  }
}

export async function listPublishedCefrRoadmap(): Promise<PublicCefrRoadmapGroup[]> {
  const { publishedRows } = await queryPublishedLearningLessons();
  const byLevel = new Map<LearningLessonLevelCode, PublicCefrRoadmapItem[]>([
    ['A1', []],
    ['A2', []],
    ['B1', []],
    ['B2', []],
  ]);

  for (const row of publishedRows) {
    const bucket = byLevel.get(row.level_code);
    if (!bucket) continue;
    bucket.push({
      slug: row.slug,
      title: row.title,
      lessonType: row.lesson_type,
      level: row.level_code,
      summary: row.summary || LESSON_SUMMARY_FALLBACK[row.lesson_type],
      href: buildHrefForLessonType(row.lesson_type, row.slug),
      displayOrder: row.display_order,
      source: 'db',
    });
  }

  const levels: LearningLessonLevelCode[] = ['A1', 'A2', 'B1', 'B2'];
  return levels.map((level) => ({
    level,
    items: (byLevel.get(level) ?? []).sort((a, b) => a.displayOrder - b.displayOrder),
  }));
}

const LESSON_SUMMARY_FALLBACK: Record<LearningLessonType, string> = {
  hoeren: 'Luyện nghe Hören',
  lesen: 'Luyện đọc Lesen',
  schreiben: 'Bài mẫu Schreiben',
  sprechen: 'Bài mẫu Sprechen tự học',
  diktat: 'Chép chính tả Diktat',
  shadowing: 'Luyện nói nhại Shadowing',
};
