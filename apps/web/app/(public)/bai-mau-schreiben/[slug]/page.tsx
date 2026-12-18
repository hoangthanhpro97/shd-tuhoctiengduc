import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { LearningEventTracker } from '../../../../components/analytics/LearningEventTracker';
import { WritingModelSample } from '../../../../components/model-answers/writing/WritingModelSample';
import { WritingOutlineViewer } from '../../../../components/model-answers/writing/WritingOutlineViewer';
import { WritingPromptCard } from '../../../../components/model-answers/writing/WritingPromptCard';
import { WritingSidebarRail } from '../../../../components/model-answers/writing/WritingSidebarRail';
import { WritingWorkspace } from '../../../../components/model-answers/writing/WritingWorkspace';
import { JsonLd } from '../../../../components/seo/JsonLd';
import { writingProviderLabels, writingTaskTypeLabels } from '../../../../data/writing-fixtures';
import { buildPublicMetadata } from '../../../../lib/seo/metadata';
import {
  buildBreadcrumbJsonLd,
  buildLearningResourceJsonLd,
} from '../../../../lib/seo/structured-data';
import { listPublishedWritingTasks } from '../../../../lib/server/learning-content-service';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const allTasks = await listPublishedWritingTasks();
  const task = allTasks.find((candidate) => candidate.slug === slug);
  if (!task) {
    return buildPublicMetadata({
      title: 'Không tìm thấy bài mẫu Schreiben',
      description: 'Bài mẫu Schreiben bạn yêu cầu không tồn tại hoặc chưa được xuất bản.',
      path: `/bai-mau-schreiben/${slug}`,
      noIndex: true,
    });
  }
  const providerLabel = writingProviderLabels[task.examProvider];
  return buildPublicMetadata({
    title: `${task.title} — Bài mẫu Schreiben ${task.level}`,
    description: `Bài mẫu viết ${task.title} (${providerLabel}, ${writingTaskTypeLabels[task.taskType]}) miễn phí kèm dàn ý chi tiết, bản dịch song ngữ và mẫu câu Redemittel.`,
    path: `/bai-mau-schreiben/${task.slug}`,
    type: 'article',
    keywords: [task.title, `Schreiben ${task.level}`, providerLabel, 'Redemittel', 'Musterantwort'],
  });
}

export default async function SchreibenDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const allTasks = await listPublishedWritingTasks();
  const legacy = /^(goethe|osd)(?:-zdo)?-(b1|b2)(?:-.*)?$/i.exec(slug);
  if (legacy && !allTasks.some((candidate) => candidate.slug === slug)) {
    redirect(`/bai-mau/${legacy[1].toLowerCase()}#schreiben-${legacy[2].toLowerCase()}`);
  }
  const task = allTasks.find((candidate) => candidate.slug === slug);
  if (!task) notFound();
  const providerTasks = allTasks.filter((candidate) => candidate.examProvider === task.examProvider);
  const providerLabel = writingProviderLabels[task.examProvider];
  const durationMinutes = Math.max(1, Math.ceil(task.durationSeconds / 60));

  return (
    <>
      <JsonLd
        id="shd-schreiben-detail-jsonld"
        data={[
          buildBreadcrumbJsonLd([
            { name: 'Trang chủ', path: '/' },
            { name: 'Bài mẫu Schreiben', path: '/bai-mau-schreiben' },
            { name: task.title, path: `/bai-mau-schreiben/${task.slug}` },
          ]),
          buildLearningResourceJsonLd({
            path: `/bai-mau-schreiben/${task.slug}`,
            title: `${task.title} (${providerLabel})`,
            description: `${task.topic}. Dạng bài ${writingTaskTypeLabels[task.taskType]} kèm dàn ý, bài mẫu song ngữ và Redemittel.`,
            learningResourceType: `Schreiben · ${writingTaskTypeLabels[task.taskType]}`,
            cefrLevel: task.level,
            durationMinutes,
            keywords: [`Schreiben ${task.level}`, providerLabel, 'Redemittel', task.topic],
          }),
        ]}
      />
      <LearningEventTracker
        module="schreiben"
        lessonType="schreiben"
        skill="schreiben"
        slug={task.slug}
        levelCode={task.level}
        entryEventName="lesson_started"
      >
        <main className="min-h-screen overflow-x-clip bg-slate-50 font-sans">
        <div className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
          <nav className="mb-3 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs font-semibold text-slate-500" aria-label="Breadcrumb">
            <Link href="/" className="hover:text-[#da2527]">Trang chủ</Link>
            <span aria-hidden="true">&gt;</span>
            <Link href="/bai-mau-schreiben" className="hover:text-[#da2527]">Bài mẫu Schreiben</Link>
            <span aria-hidden="true">&gt;</span>
            <span className="min-w-0 truncate font-bold text-slate-900" aria-current="page">{task.title}</span>
          </nav>
          <div className="mb-6 flex flex-wrap items-center gap-2 text-xs font-semibold text-slate-500">
            <span className="rounded-full bg-red-50 px-3 py-1 text-[#da2527]">{task.level} · Schreiben</span>
            <span className="rounded-full bg-slate-100 px-3 py-1">{providerLabel}</span>
            <span className="rounded-full bg-emerald-50 px-3 py-1">{writingTaskTypeLabels[task.taskType]}</span>
          </div>
          <div className="grid items-start gap-6 xl:grid-cols-[240px_minmax(0,1fr)_320px]">
            <aside className="min-w-0 space-y-4 xl:sticky xl:top-24">
              <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
                <p className="text-xs font-bold uppercase tracking-wider text-[#da2527]">Schreiben Hub</p>
                <h1 className="mt-3 text-xl font-extrabold leading-tight text-slate-900">{task.title}</h1>
                <p className="mt-2 text-xs leading-relaxed text-slate-500">{task.topic}</p>
                <div className="mt-4 space-y-2 border-t border-slate-100 pt-3 text-xs font-semibold text-slate-600">
                  <span className="block">Thời lượng: {durationMinutes} phút{task.durationScope === 'MODULE' ? ' (toàn mô-đun)' : ''}</span>
                  <span className="block">Định dạng: {writingTaskTypeLabels[task.taskType]}</span>
                  <span className="block">Mục tiêu: {task.writingTarget.approximateWords ? `~${task.writingTarget.approximateWords} từ` : 'Theo đề bài'}</span>
                </div>
              </section>
              <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Các phần trong bài</p>
                <nav className="mt-3 space-y-1.5" aria-label="Các bài Schreiben cùng chuẩn">
                  {providerTasks.map((candidate) => (
                    <a
                      className={`flex min-h-[44px] items-center rounded-xl border px-3 py-2.5 text-xs font-semibold transition-all sm:min-h-0 ${candidate.slug === task.slug ? 'border-red-200 bg-red-50 text-[#da2527]' : 'border-transparent text-slate-600 hover:border-slate-200 hover:bg-slate-50'}`}
                      href={`/bai-mau-schreiben/${candidate.slug}`}
                      key={candidate.slug}
                    >
                      Aufgabe {candidate.part} · {candidate.title}
                    </a>
                  ))}
                </nav>
              </section>
            </aside>
            <section className="min-w-0 space-y-6">
              <div>
                <h2 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">{task.title}</h2>
                <p className="mt-3 max-w-3xl text-sm leading-relaxed text-slate-600">Luyện viết theo bài mẫu song ngữ, dàn ý rõ ràng và Redemittel có thể tái sử dụng. Hãy tự viết trước khi mở Musterantwort.</p>
              </div>
              <WritingPromptCard task={task} />
              <WritingOutlineViewer task={task} />
              <WritingModelSample task={task} />
              <WritingWorkspace task={task} />
            </section>
            <div className="min-w-0">
              <WritingSidebarRail task={task} />
            </div>
          </div>
        </div>
      </main>
      </LearningEventTracker>
    </>
  );
}
