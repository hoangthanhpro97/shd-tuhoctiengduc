'use client';

import {
  AlertTriangle,
  ArrowRight,
  Award,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  Clock3,
  Compass,
  Flame,
  Headphones,
  LoaderCircle,
  PenLine,
  PlayCircle,
  Sparkles,
  Target,
  TrendingUp,
} from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import type {
  ScopeCompetencyProfile,
  StudentLearningHubPayload,
} from '../../lib/account/learning-analytics';
import type { PublicCefrRoadmapGroup } from '../../lib/server/learning-content-service';
import { useAuth } from '../auth/AuthProvider';

const GOAL_LABELS: Record<string, string> = {
  ausbildung: 'Du học nghề Đức',
  career_18b: 'Chương trình §18b',
  certificate: 'Chứng chỉ B1/B2',
  intensive: 'Lớp Cấp tốc',
};

const STANDARD_LABELS: Record<string, string> = {
  oesd: 'ÖSD',
  goethe: 'Goethe-Institut',
  telc: 'TELC',
};

const BENCHMARK_LABELS: Record<string, { label: string; className: string }> = {
  pass: { label: 'Đạt ngưỡng tham khảo', className: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  near_pass: { label: 'Cận đạt (cần củng cố)', className: 'bg-amber-50 text-amber-800 border-amber-200' },
  not_pass: { label: 'Cần ôn tập thêm', className: 'bg-rose-50 text-rose-700 border-rose-200' },
};

function formatDateVi(value: string | null | undefined): string {
  if (!value) return '—';
  const dt = new Date(value);
  if (Number.isNaN(dt.getTime())) return '—';
  return dt.toLocaleDateString('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

function formatGoalSummary(hub: StudentLearningHubPayload | null): string {
  const goal = hub?.goal;
  if (!goal) return 'Chưa thiết lập mục tiêu';
  const parts: string[] = [];
  if (goal.learningGoalCode) {
    parts.push(GOAL_LABELS[goal.learningGoalCode] ?? goal.learningGoalName ?? goal.learningGoalCode);
  }
  if (goal.currentLevelCode || goal.targetLevelCode) {
    parts.push(`${goal.currentLevelCode ?? '?'} → ${goal.targetLevelCode ?? '?'}`);
  }
  if (goal.preferredExamStandardCode) {
    parts.push(STANDARD_LABELS[goal.preferredExamStandardCode] ?? goal.preferredExamStandardCode.toUpperCase());
  }
  return parts.length > 0 ? parts.join(' · ') : 'Chưa thiết lập mục tiêu';
}

export function LearningDashboardClient({
  roadmapGroups = [],
}: {
  roadmapGroups?: PublicCefrRoadmapGroup[];
}) {
  const { user, ready } = useAuth();
  const [hub, setHub] = useState<StudentLearningHubPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [scopeTab, setScopeTab] = useState<'all' | 'full_test' | 'skill_practice'>('all');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetch('/api/v1/account/learning-hub', { cache: 'no-store' })
      .then(async (res) => {
        if (!res.ok) {
          throw new Error('Không thể tải dữ liệu tiến độ học tập từ máy chủ.');
        }
        return (await res.json()) as StudentLearningHubPayload;
      })
      .then((payload) => {
        if (!cancelled) {
          setHub(payload);
          setError(null);
        }
      })
      .catch((cause) => {
        if (!cancelled) {
          setError(cause instanceof Error ? cause.message : 'Lỗi kết nối dữ liệu học tập.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const hasDynamicRoadmap = roadmapGroups.some((g) => g.items.length > 0);
  const hasServerGoal = Boolean(
    hub?.goal?.currentLevelCode ||
      hub?.goal?.targetLevelCode ||
      hub?.goal?.learningGoalCode ||
      hub?.goal?.preferredExamStandardCode ||
      hub?.goal?.expectedExamDate,
  );
  const hasPersonalWorkspace = Boolean(user || hub?.hasAnyActivity || hasServerGoal);

  const activeCompetency: ScopeCompetencyProfile | null = hub
    ? scopeTab === 'full_test'
      ? hub.competency.fullTest
      : scopeTab === 'skill_practice'
        ? hub.competency.skillPractice
        : hub.competency.all
    : null;

  const displayName = user?.name ? user.name.split(' ').slice(-1)[0] : 'bạn';
  const displayInitials = user?.initials || 'SH';

  return (
    <main className="min-h-[calc(100vh-72px)] overflow-x-hidden bg-slate-50 pb-16 pt-8 sm:pt-10">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        {loading && !hub ? (
          <div className="flex min-h-[360px] flex-col items-center justify-center gap-3 rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
            <LoaderCircle className="animate-spin text-[#da2527]" size={28} />
            <p className="text-sm font-semibold text-slate-600">
              Đang đồng bộ tiến độ học tập từ cơ sở dữ liệu...
            </p>
          </div>
        ) : error ? (
          <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-rose-900">
            <h1 className="text-lg font-extrabold">Không thể tải Không gian học tập</h1>
            <p className="mt-1 text-sm text-rose-700">{error}</p>
            <div className="mt-4 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="inline-flex min-h-10 items-center rounded-xl bg-[#da2527] px-4 text-xs font-bold text-white"
              >
                Thử lại
              </button>
              <Link
                href="/de-thi"
                className="inline-flex min-h-10 items-center rounded-xl border border-slate-300 bg-white px-4 text-xs font-bold text-slate-800"
              >
                Vào kho đề thi
              </Link>
            </div>
          </div>
        ) : !ready && !hub ? null : !hasPersonalWorkspace ? (
          <div className="mx-auto max-w-xl rounded-2xl border border-slate-200 bg-white px-6 py-12 text-center shadow-sm">
            <span className="mx-auto mb-5 inline-flex h-16 w-16 items-center justify-center rounded-2xl bg-red-50 text-[#da2527]">
              <BookOpen size={30} />
            </span>
            <p className="text-xs font-extrabold uppercase tracking-wider text-[#da2527]">
              SHD Learning Space
            </p>
            <h1 className="mt-2 text-2xl font-black tracking-tight text-slate-900 sm:text-3xl">
              Không gian học tập cá nhân hóa
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-slate-600">
              Hoàn thành bài kiểm tra đầu vào hoặc thiết lập mục tiêu tại Tài khoản để hệ thống theo dõi chuỗi ngày học (Streak), phân tích từng phần thi yếu và gợi ý bài luyện phù hợp.
            </p>
            <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
              <Link
                href="/tai-khoan"
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#da2527] px-5 text-xs font-bold text-white transition hover:bg-[#b81e20]"
              >
                Mở Tài khoản &amp; Mục tiêu <ArrowRight size={15} />
              </Link>
              <Link
                href="/de-thi"
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-5 text-xs font-bold text-slate-700 transition hover:border-[#da2527] hover:text-[#da2527]"
              >
                Làm bài thi thử ngay
              </Link>
            </div>
          </div>
        ) : (
          <div className="space-y-7">
            {/* 1. Header & Goal Snapshot */}
            <header className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:flex-row lg:items-center lg:p-6">
              <div className="flex min-w-0 items-center gap-4">
                <span className="inline-flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-[#da2527] text-base font-extrabold text-white">
                  {displayInitials}
                </span>
                <div className="min-w-0">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[#da2527]">
                    SHD Learning Space · Dữ liệu đồng bộ thực tế
                  </p>
                  <h1 className="mt-1 truncate text-2xl font-black tracking-tight text-slate-900 sm:text-3xl">
                    Chào {displayName}
                  </h1>
                  <p className="mt-1 text-xs text-slate-500">
                    {hub?.streak.studiedToday
                      ? 'Hôm nay bạn đã ghi nhận hoạt động học tập.'
                      : 'Hôm nay bạn chưa có lượt học nào — hoàn thành 1 bài luyện để duy trì chuỗi ngày học.'}
                  </p>
                </div>
              </div>

              <div className="flex flex-col gap-2 rounded-xl border border-amber-200 bg-amber-50/60 p-3.5 sm:flex-row sm:items-center sm:justify-between lg:min-w-[340px]">
                <div className="flex min-w-0 items-start gap-2.5">
                  <Target size={18} className="mt-0.5 shrink-0 text-[#da2527]" />
                  <div className="min-w-0">
                    <small className="block text-[11px] font-bold uppercase tracking-wider text-amber-800">
                      Mục tiêu cá nhân
                    </small>
                    <strong className="mt-0.5 block break-words text-xs font-extrabold text-slate-900 sm:text-sm">
                      {formatGoalSummary(hub)}
                    </strong>
                    {hub?.goal?.expectedExamDate && (
                      <span className="mt-0.5 inline-flex items-center gap-1 text-[11px] text-slate-600">
                        <CalendarDays size={12} /> Dự kiến thi: {formatDateVi(hub.goal.expectedExamDate)}
                      </span>
                    )}
                  </div>
                </div>
                <Link
                  href="/tai-khoan"
                  className="inline-flex min-h-9 shrink-0 items-center justify-center rounded-lg border border-amber-300 bg-white px-3 text-xs font-bold text-amber-900 transition hover:border-[#da2527] hover:text-[#da2527]"
                >
                  Chỉnh sửa
                </Link>
              </div>
            </header>

            {/* 2. KPI Cards (Streak, Hoàn thành, Thời gian học, Điểm TB) */}
            <section
              aria-label="Tổng quan tiến độ cá nhân"
              className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4"
            >
              <article className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-red-50 text-[#da2527]">
                  <Flame size={19} />
                </span>
                <div className="min-w-0">
                  <small className="block text-xs font-semibold text-slate-500">
                    Chuỗi ngày học (Streak)
                  </small>
                  <strong className="mt-1 block text-xl font-black text-slate-900">
                    {hub?.streak.currentStreakDays ?? 0} ngày
                  </strong>
                  <em className="mt-0.5 block text-[11px] not-italic text-slate-600">
                    {hub && hub.streak.longestStreakDays > 0
                      ? `Kỷ lục ${hub.streak.longestStreakDays} ngày · ${hub.streak.activeDaysLast7Days}/7 ngày qua`
                      : 'Chưa có chuỗi ngày liên tiếp'}
                  </em>
                </div>
              </article>

              <article className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-700">
                  <CheckCircle2 size={19} />
                </span>
                <div className="min-w-0">
                  <small className="block text-xs font-semibold text-slate-500">
                    Bài đã hoàn thành
                  </small>
                  <strong className="mt-1 block text-xl font-black text-slate-900">
                    {hub?.summary.totalCompletedActivities ?? 0} bài
                  </strong>
                  <em className="mt-0.5 block text-[11px] not-italic text-slate-600">
                    {hub?.summary.completedExamsCount ?? 0} đề thi ·{' '}
                    {hub?.summary.lessonCompletionsCount ?? 0} bài luyện
                    {hub && hub.summary.inProgressExamsCount > 0
                      ? ` · ${hub.summary.inProgressExamsCount} đang dở`
                      : ''}
                  </em>
                </div>
              </article>

              <article className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                  <Clock3 size={19} />
                </span>
                <div className="min-w-0">
                  <small className="block text-xs font-semibold text-slate-500">
                    Thời gian học chủ động
                  </small>
                  <strong className="mt-1 block text-xl font-black text-slate-900">
                    {hub?.summary.activeStudyLabel ?? '0 phút'}
                  </strong>
                  <em className="mt-0.5 block text-[11px] not-italic text-slate-600">
                    {hub?.streak.activeDaysLast30Days ?? 0} ngày hoạt động trong 30 ngày
                  </em>
                </div>
              </article>

              <article className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-700">
                  <Award size={19} />
                </span>
                <div className="min-w-0">
                  <small className="block text-xs font-semibold text-slate-500">
                    Điểm trung bình bài thi
                  </small>
                  <strong className="mt-1 block text-xl font-black text-slate-900">
                    {hub?.summary.avgExamPercentage !== null &&
                    hub?.summary.avgExamPercentage !== undefined
                      ? `${hub.summary.avgExamPercentage}%`
                      : 'Chưa có'}
                  </strong>
                  <em className="mt-0.5 block text-[11px] not-italic text-slate-600">
                    {hub && hub.summary.completedExamsCount > 0
                      ? `Tổng hợp từ ${hub.summary.completedExamsCount} bài đã chấm`
                      : 'Nộp bài thi đầu tiên để đo năng lực'}
                  </em>
                </div>
              </article>
            </section>

            {/* 3. Trạng thái gói Cộng đồng & Gift Pass thực tế (không niêm yết giá, không số ảo) */}
            <section className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:p-5">
              <div className="flex items-start gap-3">
                <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-red-50 text-[#da2527]">
                  <Sparkles size={18} />
                </span>
                <div className="min-w-0">
                  {hub?.activeGiftPass ? (
                    <>
                      <strong className="block text-sm font-extrabold text-slate-900">
                        Mã {hub.activeGiftPass.giftCode} đang hiệu lực · còn{' '}
                        {hub.activeGiftPass.daysRemaining} ngày
                      </strong>
                      <p className="mt-0.5 text-xs text-slate-600">
                        {hub.activeGiftPass.description || 'Quyền mở rộng học viên SHD Education'} · Hết hạn{' '}
                        {formatDateVi(hub.activeGiftPass.expiresAt)}.
                      </p>
                    </>
                  ) : (
                    <>
                      <strong className="block text-sm font-extrabold text-slate-900">
                        Tài khoản Tự học Cộng đồng · Miễn phí 100%
                      </strong>
                      <p className="mt-0.5 text-xs text-slate-600">
                        Kho đề mô phỏng và tự học 4 kỹ năng mở miễn phí. Học viên SHD Education có thể nhập Gift Code tại trang Tài khoản.
                      </p>
                    </>
                  )}
                </div>
              </div>
              <div className="flex shrink-0 flex-wrap gap-2">
                <Link
                  href="/tai-khoan"
                  className="inline-flex min-h-9 items-center justify-center rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-bold text-slate-700 transition hover:border-[#da2527] hover:text-[#da2527]"
                >
                  {hub?.activeGiftPass ? 'Xem lịch sử Gift Code' : 'Nhập Gift Code'}
                </Link>
                <Link
                  href="/tai-khoan-pro"
                  className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-xl bg-[#da2527] px-3.5 text-xs font-bold text-white transition hover:bg-[#b81e20]"
                >
                  Quyền lợi học viên <ArrowRight size={14} />
                </Link>
              </div>
            </section>

            {/* 4. Hồ sơ năng lực theo Kỹ năng & Teil + Gợi ý ôn tiếp */}
            <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-7 sm:p-6">
                <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-wider text-[#da2527]">
                      Hồ sơ năng lực thực tế
                    </p>
                    <h2 className="mt-1 text-lg font-extrabold text-slate-900">
                      Phân tích theo Kỹ năng &amp; Teil
                    </h2>
                  </div>

                  <div
                    role="tablist"
                    aria-label="Phân loại chế độ làm bài"
                    className="inline-flex flex-wrap rounded-xl border border-slate-200 bg-slate-50 p-1"
                  >
                    {(
                      [
                        ['all', `Tất cả (${hub?.competency.all.attemptsCount ?? 0})`],
                        ['full_test', `Full Test (${hub?.competency.fullTest.attemptsCount ?? 0})`],
                        ['skill_practice', `Luyện kỹ năng (${hub?.competency.skillPractice.attemptsCount ?? 0})`],
                      ] as const
                    ).map(([key, label]) => (
                      <button
                        key={key}
                        type="button"
                        role="tab"
                        aria-selected={scopeTab === key}
                        onClick={() => setScopeTab(key)}
                        className={`rounded-lg px-2.5 py-1.5 text-xs font-bold transition ${
                          scopeTab === key
                            ? 'bg-white text-[#da2527] shadow-sm'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                {!activeCompetency || activeCompetency.skills.length === 0 ? (
                  <div className="mt-5 rounded-xl border border-dashed border-slate-200 bg-slate-50 p-6 text-center">
                    <TrendingUp size={24} className="mx-auto text-slate-400" />
                    <p className="mt-2 text-sm font-bold text-slate-800">
                      Chưa có dữ liệu điểm theo kỹ năng cho nhóm này
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      Hãy hoàn thành và nộp ít nhất 1 bài thi mô phỏng hoặc bài luyện kỹ năng để hệ thống tổng hợp điểm từng Teil và phát hiện điểm yếu.
                    </p>
                    <Link
                      href="/de-thi"
                      className="mt-4 inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-[#da2527] px-4 text-xs font-bold text-white"
                    >
                      Làm bài kiểm tra ngay <ArrowRight size={14} />
                    </Link>
                  </div>
                ) : (
                  <div className="mt-5 space-y-5">
                    {activeCompetency.weakestSection && (
                      <div className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50/70 p-3.5 text-xs text-slate-800">
                        <AlertTriangle size={16} className="mt-0.5 shrink-0 text-[#da2527]" />
                        <div>
                          <strong className="font-extrabold text-[#b81e20]">
                            Cần ưu tiên cải thiện:{' '}
                            {activeCompetency.weakestSection.skillCode === 'Hoeren'
                              ? 'Hören'
                              : 'Lesen'}{' '}
                            · {activeCompetency.weakestSection.sectionTitle}
                          </strong>
                          <p className="mt-0.5 text-slate-600">
                            Đạt trung bình{' '}
                            <strong>{activeCompetency.weakestSection.avgPercentage}%</strong> (
                            {activeCompetency.weakestSection.totalScore}/
                            {activeCompetency.weakestSection.maxScore} điểm qua{' '}
                            {activeCompetency.weakestSection.attemptsCount} lượt).
                          </p>
                        </div>
                      </div>
                    )}

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      {activeCompetency.skills.map((sk) => (
                        <div
                          key={sk.skillCode}
                          className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-extrabold text-slate-900">
                              {sk.label}
                            </span>
                            <span className="text-sm font-black text-[#da2527]">
                              {sk.avgPercentage}%
                            </span>
                          </div>
                          <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-200">
                            <div
                              className="h-full rounded-full bg-[#da2527] transition-all"
                              style={{ width: `${Math.min(100, Math.max(0, sk.avgPercentage))}%` }}
                            />
                          </div>
                          <small className="mt-1.5 block text-[11px] text-slate-500">
                            {sk.totalScore}/{sk.maxScore} điểm · {sk.attemptsCount} lượt làm
                          </small>
                        </div>
                      ))}
                    </div>

                    <div>
                      <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                        Chi tiết từng Teil
                      </h3>
                      <div className="mt-2.5 divide-y divide-slate-100 rounded-xl border border-slate-200">
                        {activeCompetency.sections.map((sec) => (
                          <div
                            key={sec.key}
                            className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs"
                          >
                            <div className="min-w-0">
                              <span className="mr-2 inline-block rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-700">
                                {sec.skillCode === 'Hoeren' ? 'Hören' : 'Lesen'}
                              </span>
                              <span className="font-semibold text-slate-800">
                                {sec.sectionTitle}
                              </span>
                            </div>
                            <div className="shrink-0 text-right">
                              <strong className="text-slate-900">{sec.avgPercentage}%</strong>
                              <small className="ml-2 text-slate-500">
                                ({sec.totalScore}/{sec.maxScore})
                              </small>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Cột gợi ý bài học / đề thi tiếp theo */}
              <aside className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-5 sm:p-6">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-wider text-[#da2527]">
                      Đề xuất từ kết quả thật
                    </p>
                    <h2 className="mt-1 text-lg font-extrabold text-slate-900">
                      Gợi ý ôn luyện tiếp theo
                    </h2>
                  </div>
                  <Compass size={19} className="shrink-0 text-[#da2527]" />
                </div>

                <div className="mt-4 space-y-3">
                  {(hub?.recommendations ?? []).map((rec) => (
                    <article
                      key={rec.id}
                      className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 transition hover:border-[#da2527]"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2 py-0.5 text-[11px] font-bold text-[#da2527]">
                          {rec.kind === 'hoeren' ? (
                            <Headphones size={12} />
                          ) : rec.kind === 'diktat' ? (
                            <PenLine size={12} />
                          ) : (
                            <BookOpen size={12} />
                          )}
                          {rec.badge}
                        </span>
                        <span className="text-[11px] font-extrabold text-slate-600">
                          {rec.level}
                        </span>
                      </div>
                      <h3 className="mt-2 text-sm font-extrabold text-slate-900">{rec.title}</h3>
                      <p className="mt-1 text-xs text-slate-600">{rec.reason}</p>
                      <Link
                        href={rec.href}
                        className="mt-3 inline-flex items-center gap-1.5 text-xs font-extrabold text-[#da2527] hover:underline"
                      >
                        Bắt đầu ôn ngay <ArrowRight size={13} />
                      </Link>
                    </article>
                  ))}
                </div>
              </aside>
            </section>

            {/* 5. Lịch sử làm bài gần đây thật */}
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[#da2527]">
                    Nhật ký làm bài thực tế
                  </p>
                  <h2 className="mt-1 text-lg font-extrabold text-slate-900">
                    Lịch sử đề thi &amp; bài luyện gần đây
                  </h2>
                </div>
                <Link
                  href="/tai-khoan#history"
                  className="inline-flex items-center gap-1 text-xs font-bold text-[#da2527] hover:underline"
                >
                  Xem tại Tài khoản <ArrowRight size={14} />
                </Link>
              </div>

              {!hub || hub.attempts.length === 0 ? (
                <div className="mt-4 rounded-xl border border-dashed border-slate-200 bg-slate-50 p-6 text-center">
                  <p className="text-sm font-bold text-slate-800">
                    Bạn chưa có lượt làm bài thi nào trên phiên hiện tại
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    Chọn một đề mô phỏng hoặc bài nghe/đọc ngắn để bắt đầu lưu lịch sử và theo dõi điểm số.
                  </p>
                  <div className="mt-4 flex flex-wrap justify-center gap-2.5">
                    <Link
                      href="/de-thi"
                      className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-[#da2527] px-4 text-xs font-bold text-white"
                    >
                      Vào kho đề thi <ArrowRight size={14} />
                    </Link>
                    <Link
                      href="/chep-chinh-ta"
                      className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 text-xs font-bold text-slate-700"
                    >
                      Chép chính tả Diktat
                    </Link>
                  </div>
                </div>
              ) : (
                <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
                  {hub.attempts.slice(0, 9).map((attempt) => {
                    const isFinished = attempt.status !== 'in_progress';
                    const progressPct =
                      attempt.totalQuestions > 0
                        ? Math.round((attempt.answeredCount / attempt.totalQuestions) * 100)
                        : 0;
                    const bench = attempt.benchmarkStatusCode
                      ? BENCHMARK_LABELS[attempt.benchmarkStatusCode]
                      : null;

                    return (
                      <article
                        key={attempt.attemptId}
                        className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/50 p-4"
                      >
                        <div>
                          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold">
                            <span className="rounded-full bg-slate-200/80 px-2 py-0.5 text-slate-700">
                              {attempt.practiceKind === 'full_test'
                                ? 'Full Test'
                                : attempt.sectionFilter === 'hoeren'
                                  ? 'Luyện Hören'
                                  : attempt.sectionFilter === 'lesen'
                                    ? 'Luyện Lesen'
                                    : 'Luyện kỹ năng'}
                            </span>
                            <span className="text-slate-500">{formatDateVi(attempt.startedAt)}</span>
                          </div>
                          <h3 className="mt-2 line-clamp-2 text-sm font-extrabold text-slate-900">
                            {attempt.examTitle}
                          </h3>
                          {isFinished && attempt.totalScore !== null ? (
                            <div className="mt-2 flex flex-wrap items-center gap-2">
                              <span className="text-sm font-black text-[#da2527]">
                                {attempt.totalScore}/{attempt.maxPossibleScore} ({attempt.percentage}%)
                              </span>
                              {bench && (
                                <span
                                  className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${bench.className}`}
                                >
                                  {bench.label}
                                </span>
                              )}
                            </div>
                          ) : (
                            <div className="mt-2.5">
                              <div className="flex justify-between text-[11px] font-semibold text-slate-600">
                                <span>Đang làm dở</span>
                                <span>
                                  {attempt.answeredCount}/{attempt.totalQuestions} câu ({progressPct}%)
                                </span>
                              </div>
                              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-200">
                                <div
                                  className="h-full rounded-full bg-[#da2527]"
                                  style={{ width: `${Math.min(100, progressPct)}%` }}
                                />
                              </div>
                            </div>
                          )}
                        </div>

                        <Link
                          href={
                            isFinished
                              ? `/ket-qua/${attempt.attemptId}`
                              : `/lam-bai/${attempt.attemptId}`
                          }
                          className="mt-4 inline-flex min-h-9 items-center justify-center gap-1.5 rounded-xl bg-[#da2527] px-3 text-xs font-bold text-white transition hover:bg-[#b81e20]"
                        >
                          {isFinished ? (
                            <>
                              Xem kết quả <ArrowRight size={14} />
                            </>
                          ) : (
                            <>
                              <PlayCircle size={14} /> Tiếp tục làm bài
                            </>
                          )}
                        </Link>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        )}

        {/* Dynamic Published CEFR Roadmap */}
        {hasDynamicRoadmap && (
          <section className="mt-9">
            <div className="mb-4">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#da2527]">
                Lộ trình CEFR A1–B2
              </p>
              <h2 className="mt-1 text-xl font-extrabold text-slate-900">
                Bài học đã xuất bản từ Hệ thống Học thuật
              </h2>
            </div>
            <div className="space-y-5">
              {roadmapGroups
                .filter((group) => group.items.length > 0)
                .map((group) => (
                  <div
                    key={group.level}
                    className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
                  >
                    <h3 className="mb-3 text-base font-extrabold text-slate-900">
                      Trình độ {group.level} ({group.items.length} bài)
                    </h3>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                      {group.items.map((item) => (
                        <a
                          key={item.slug}
                          href={item.href}
                          className="rounded-xl border border-slate-200 p-3.5 text-sm transition hover:border-[#da2527]"
                        >
                          <div className="flex items-center justify-between gap-2 text-xs font-bold text-[#da2527]">
                            <span>{item.lessonType.toUpperCase()}</span>
                            <span>#{item.displayOrder}</span>
                          </div>
                          <p className="mt-1 font-bold text-slate-900">{item.title}</p>
                          <p className="mt-0.5 line-clamp-2 text-xs text-slate-500">
                            {item.summary}
                          </p>
                        </a>
                      ))}
                    </div>
                  </div>
                ))}
            </div>
          </section>
        )}
      </div>
    </main>
  );
}
