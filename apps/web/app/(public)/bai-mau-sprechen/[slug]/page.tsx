import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { LearningEventTracker } from '../../../../components/analytics/LearningEventTracker';
import { SpeakingDialogViewer } from '../../../../components/model-answers/speaking/SpeakingDialogViewer';
import { SpeakingFeedbackViewer } from '../../../../components/model-answers/speaking/SpeakingFeedbackViewer';
import { SpeakingPracticeWorkspace } from '../../../../components/model-answers/speaking/SpeakingPracticeWorkspace';
import { SpeakingSlidesViewer } from '../../../../components/model-answers/speaking/SpeakingSlidesViewer';
import { RedemittelGrid } from '../../../../components/model-answers/speaking/RedemittelGrid';
import { TeacherSpeakingCta } from '../../../../components/model-answers/speaking/TeacherSpeakingCta';
import { JsonLd } from '../../../../components/seo/JsonLd';
import { speakingProviderLabels, speakingTaskTypeLabels } from '../../../../data/speaking-fixtures';
import { buildPublicMetadata } from '../../../../lib/seo/metadata';
import {
  buildBreadcrumbJsonLd,
  buildLearningResourceJsonLd,
} from '../../../../lib/seo/structured-data';
import { listPublishedSpeakingTasks } from '../../../../lib/server/learning-content-service';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

function resolveAudioSrc(rawUrl: string): string {
  if (rawUrl.startsWith('/audio/')) {
    return `/api/v1/media/stream?path=${encodeURIComponent(rawUrl)}`;
  }
  return rawUrl;
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const allTasks = await listPublishedSpeakingTasks();
  const task = allTasks.find((candidate) => candidate.slug === slug);
  if (!task) {
    return buildPublicMetadata({
      title: 'Không tìm thấy bài mẫu Sprechen',
      description: 'Bài mẫu Sprechen bạn yêu cầu không tồn tại hoặc chưa được xuất bản.',
      path: `/bai-mau-sprechen/${slug}`,
      noIndex: true,
    });
  }
  const providerLabel = speakingProviderLabels[task.examProvider];
  return buildPublicMetadata({
    title: `${task.title} — Bài mẫu Sprechen B1`,
    description: `Bài mẫu nói ${task.title} (${providerLabel}, ${speakingTaskTypeLabels[task.taskType]}) miễn phí kèm dàn ý song ngữ, mẫu câu Redemittel và audio tham khảo.`,
    path: `/bai-mau-sprechen/${task.slug}`,
    type: 'article',
    keywords: [task.title, 'Sprechen B1', providerLabel, 'Redemittel'],
  });
}

export default async function SprechenDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const allTasks = await listPublishedSpeakingTasks();
  const legacy = /^(goethe|osd)(?:-zdo)?-(b1|b2)(?:-.*)?$/i.exec(slug);
  if (legacy && !allTasks.some((candidate) => candidate.slug === slug)) {
    redirect(`/bai-mau/${legacy[1].toLowerCase()}#sprechen-${legacy[2].toLowerCase()}`);
  }
  const task = allTasks.find((candidate) => candidate.slug === slug);
  if (!task) notFound();
  const providerTasks = allTasks.filter((candidate) => candidate.examProvider === task.examProvider);
  const providerLabel = speakingProviderLabels[task.examProvider];
  const durationMinutes = Math.max(1, Math.ceil(task.durationSeconds / 60));

  return (
    <>
      <JsonLd
        id="shd-sprechen-detail-jsonld"
        data={[
          buildBreadcrumbJsonLd([
            { name: 'Trang chủ', path: '/' },
            { name: 'Bài mẫu Sprechen', path: '/bai-mau-sprechen' },
            { name: task.title, path: `/bai-mau-sprechen/${task.slug}` },
          ]),
          buildLearningResourceJsonLd({
            path: `/bai-mau-sprechen/${task.slug}`,
            title: `${task.title} (${providerLabel})`,
            description: `${task.topic}. Dạng bài ${speakingTaskTypeLabels[task.taskType]} kèm bài mẫu song ngữ, mẫu câu Redemittel và luyện tập tự học.`,
            learningResourceType: `Sprechen · ${speakingTaskTypeLabels[task.taskType]}`,
            cefrLevel: 'B1',
            durationMinutes,
            keywords: ['Sprechen B1', providerLabel, 'Redemittel', task.topic],
          }),
        ]}
      />
      <LearningEventTracker
        module="sprechen"
        lessonType="sprechen"
        skill="sprechen"
        slug={task.slug}
        levelCode="B1"
        entryEventName="lesson_started"
        trackAudioElements
      >
        <div className="min-h-screen overflow-x-clip bg-slate-50 px-4 py-6 font-sans sm:px-6 sm:py-8 lg:px-8">
        <div className="mx-auto max-w-7xl">
          <nav className="mb-4 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs font-semibold text-slate-500" aria-label="Breadcrumb">
            <Link href="/" className="hover:text-[#da2527]">Trang chủ</Link>
            <span aria-hidden="true">&gt;</span>
            <Link href="/bai-mau-sprechen" className="hover:text-[#da2527]">Bài mẫu Sprechen</Link>
            <span aria-hidden="true">&gt;</span>
            <span className="min-w-0 truncate font-bold text-slate-900" aria-current="page">{task.title}</span>
          </nav>
        </div>
        <div className="mx-auto grid max-w-7xl grid-cols-1 items-start gap-6 lg:grid-cols-[240px_minmax(0,1fr)_320px] lg:gap-8">
          <aside className="min-w-0 space-y-4 lg:sticky lg:top-24">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
              <div className="mb-2 text-xs font-bold uppercase tracking-wider text-[#da2527]">Sprechen Hub</div>
              <h2 className="mb-1 text-lg font-bold text-slate-900">{task.title}</h2>
              <p className="mb-4 text-xs text-slate-500">{task.topic}</p>
              <div className="flex flex-col gap-2 border-t border-slate-100 pt-3">
                <span className="text-xs font-semibold text-slate-600">Thời lượng: ~{durationMinutes} phút</span>
                <span className="text-xs font-semibold text-slate-600">Định dạng: {speakingTaskTypeLabels[task.taskType]}</span>
                <span className="text-xs font-semibold text-slate-600">Kỳ thi: {providerLabel}</span>
              </div>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
              <div className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-400">Các phần trong bài</div>
              <nav className="flex flex-col gap-2" aria-label="Các phần Sprechen">
                {providerTasks.map((candidate) => (
                  <a
                    className={`flex min-h-[44px] items-center rounded-xl border px-3 py-2.5 text-xs font-semibold transition-all sm:min-h-0 ${candidate.slug === task.slug ? 'border-red-200 bg-red-50 text-[#da2527]' : 'border-transparent text-slate-600 hover:border-slate-200 hover:bg-slate-50'}`}
                    href={`/bai-mau-sprechen/${candidate.slug}`}
                    key={candidate.slug}
                  >
                    Teil {candidate.part} · {candidate.title}
                  </a>
                ))}
              </nav>
            </div>
          </aside>

          <main className="min-w-0 space-y-6">
            <div>
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <span className="rounded-md bg-red-50 px-2.5 py-1 text-xs font-bold uppercase tracking-wider text-[#da2527]">B1 · Sprechen</span>
                <span className="rounded-md bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-500">{providerLabel}</span>
              </div>
              <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-4xl">{task.title}</h1>
              <p className="mt-3 text-sm leading-relaxed text-slate-600">Luyện nói theo dạng đề {providerLabel} với bài mẫu song ngữ và mẫu câu tự học (không tự động chấm giọng nói bằng AI).</p>
            </div>

            {task.audioUrl && (
              <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
                <p className="mb-2 text-xs font-bold uppercase tracking-wider text-[#da2527]">Audio mẫu phát âm &amp; ngữ điệu</p>
                <audio controls preload="none" src={resolveAudioSrc(task.audioUrl)} className="w-full" />
              </div>
            )}

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <span className="rounded-md bg-red-50 px-2.5 py-1 text-xs font-bold uppercase tracking-wider text-[#da2527]">Aufgabenstellung · Teil {task.part}</span>
                <span className="text-xs font-medium text-slate-400">CEFR B1</span>
              </div>
              <h3 className="mb-2 break-words text-base font-bold text-slate-900 sm:text-lg" lang="de">{task.instructionDe}</h3>
              <p className="mb-4 text-sm text-slate-600">{task.instructionVi}</p>
              <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-2">
                {task.bulletPoints.map((point, index) => (
                  <span className="break-words rounded-lg border border-slate-200 bg-slate-100 px-3 py-1.5 text-xs font-medium text-slate-700" key={`${point}-${index}`}>{point}</span>
                ))}
              </div>
            </div>

            <div className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
              {task.taskType === 'PRESENTATION_SLIDES' && <SpeakingSlidesViewer task={task} />}
              {task.taskType === 'PLAN_DIALOG' && <SpeakingDialogViewer task={task} />}
              {task.taskType === 'FEEDBACK_QA' && <SpeakingFeedbackViewer task={task} />}
            </div>
          </main>

          <aside className="min-w-0 space-y-6 lg:sticky lg:top-24">
            <SpeakingPracticeWorkspace task={task} />
            <RedemittelGrid redemittel={task.redemittel} />
            <TeacherSpeakingCta />
          </aside>
        </div>
      </div>
      </LearningEventTracker>
    </>
  );
}
