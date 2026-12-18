'use client';

import type {
  AccountCefrLevel,
  AccountExamStandardCode,
  AccountLearningGoalCode,
} from '@shd/contracts';
import {
  ArrowRight,
  Award,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  Clock3,
  Flame,
  LoaderCircle,
  LogOut,
  PlayCircle,
  ShieldAlert,
  ShieldCheck,
  Target,
  UserCheck,
} from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { AccountSecurityCard } from '../../../components/account/AccountSecurityCard';
import { GiftCodeCard } from '../../../components/account/GiftCodeCard';
import { AuthModal } from '../../../components/auth/AuthModal';
import { useAuth } from '../../../components/auth/AuthProvider';
import type { StudentLearningHubPayload } from '../../../lib/account/learning-analytics';
import type { StudentAccountProfilePayload } from '../../../lib/server/student-account-service';

const GUARDIAN_STATUS_MAP: Record<string, { label: string; badgeClass: string }> = {
  approved: {
    label: 'Phụ huynh đã xác nhận đồng ý',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  pending: {
    label: 'Đang chờ phụ huynh xác nhận (<18 tuổi)',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  rejected: {
    label: 'Phụ huynh từ chối đồng ý tư vấn',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
  },
  expired: {
    label: 'Yêu cầu xác nhận phụ huynh đã hết hạn',
    badgeClass: 'bg-slate-100 text-slate-600 border-slate-200',
  },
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

export default function AccountPage() {
  const { user, ready, signOut } = useAuth();
  const [authOpen, setAuthOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<'overview' | 'history'>('overview');

  const [profile, setProfile] = useState<StudentAccountProfilePayload | null>(null);
  const [hub, setHub] = useState<StudentLearningHubPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Form Mục tiêu học tập
  const [currentLevel, setCurrentLevel] = useState<string>('');
  const [targetLevel, setTargetLevel] = useState<string>('');
  const [learningGoalCode, setLearningGoalCode] = useState<string>('');
  const [preferredStandard, setPreferredStandard] = useState<string>('');
  const [expectedExamDate, setExpectedExamDate] = useState<string>('');
  const [savingGoal, setSavingGoal] = useState(false);
  const [goalFeedback, setGoalFeedback] = useState<{
    tone: 'success' | 'error';
    text: string;
  } | null>(null);

  // Privacy opt-out state
  const [revokeReason, setRevokeReason] = useState('');
  const [revokingConsent, setRevokingConsent] = useState(false);
  const [consentFeedback, setConsentFeedback] = useState<{
    tone: 'success' | 'error';
    text: string;
  } | null>(null);

  const loadAccountData = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [profileRes, hubRes] = await Promise.all([
        fetch('/api/v1/account/profile', { cache: 'no-store' }),
        fetch('/api/v1/account/learning-hub', { cache: 'no-store' }),
      ]);
      if (!profileRes.ok || !hubRes.ok) {
        throw new Error('Không thể tải thông tin tài khoản từ máy chủ.');
      }
      const [profileJson, hubJson] = (await Promise.all([
        profileRes.json(),
        hubRes.json(),
      ])) as [StudentAccountProfilePayload, StudentLearningHubPayload];

      setProfile(profileJson);
      setHub(hubJson);
      setCurrentLevel(profileJson.goal.currentLevelCode ?? '');
      setTargetLevel(profileJson.goal.targetLevelCode ?? '');
      setLearningGoalCode(profileJson.goal.learningGoalCode ?? '');
      setPreferredStandard(profileJson.goal.preferredExamStandardCode ?? '');
      setExpectedExamDate(profileJson.goal.expectedExamDate ?? '');
    } catch (cause) {
      setLoadError(cause instanceof Error ? cause.message : 'Lỗi kết nối máy chủ.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAccountData();
  }, [loadAccountData]);

  useEffect(() => {
    if (typeof window !== 'undefined' && window.location.hash === '#history') {
      setActiveTab('history');
    }
  }, []);

  async function handleSaveGoal(event: React.FormEvent) {
    event.preventDefault();
    setSavingGoal(true);
    setGoalFeedback(null);
    try {
      const payload = {
        currentLevelCode: currentLevel ? (currentLevel as AccountCefrLevel) : null,
        targetLevelCode: targetLevel ? (targetLevel as AccountCefrLevel) : null,
        learningGoalCode: learningGoalCode ? (learningGoalCode as AccountLearningGoalCode) : null,
        preferredExamStandardCode: preferredStandard
          ? (preferredStandard as AccountExamStandardCode)
          : null,
        expectedExamDate: expectedExamDate.trim() ? expectedExamDate.trim() : null,
      };
      const res = await fetch('/api/v1/account/profile', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = (await res.json().catch(() => ({}))) as StudentAccountProfilePayload & {
        detail?: string;
      };
      if (!res.ok) {
        throw new Error(json.detail ?? 'Không thể lưu mục tiêu học tập.');
      }
      setProfile(json);
      setGoalFeedback({
        tone: 'success',
        text: 'Đã lưu mục tiêu học tập xuống hệ thống. Gợi ý ôn tập tại Góc học tập sẽ tự động đồng bộ.',
      });
    } catch (cause) {
      setGoalFeedback({
        tone: 'error',
        text: cause instanceof Error ? cause.message : 'Có lỗi khi cập nhật mục tiêu.',
      });
    } finally {
      setSavingGoal(false);
    }
  }

  async function handleRevokeCareerConsent() {
    setRevokingConsent(true);
    setConsentFeedback(null);
    try {
      const bodyPayload: { action: 'revoke_career_consent'; reason?: string } = {
        action: 'revoke_career_consent',
        ...(revokeReason.trim().length >= 3 ? { reason: revokeReason.trim() } : {}),
      };
      const res = await fetch('/api/v1/account/consents', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(bodyPayload),
      });
      const json = (await res.json().catch(() => ({}))) as {
        detail?: string;
        revokedAt?: string;
      };
      if (!res.ok) {
        throw new Error(json.detail ?? 'Không thể thu hồi đồng ý vào lúc này.');
      }
      setRevokeReason('');
      setConsentFeedback({
        tone: 'success',
        text: `Đã ghi nhận rút lại đồng ý tư vấn/tiếp thị lúc ${formatDateVi(json.revokedAt)} theo Luật 91/2025/QH15.`,
      });
      await loadAccountData();
    } catch (cause) {
      setConsentFeedback({
        tone: 'error',
        text: cause instanceof Error ? cause.message : 'Không thể thực hiện opt-out.',
      });
    } finally {
      setRevokingConsent(false);
    }
  }

  const hasGoalInDb = Boolean(
    profile?.goal.currentLevelCode ||
      profile?.goal.targetLevelCode ||
      profile?.goal.learningGoalCode ||
      profile?.goal.preferredExamStandardCode ||
      profile?.goal.expectedExamDate,
  );
  const hasServerSession = Boolean(
    profile?.hasLearnerProfile ||
      hub?.hasAnyActivity ||
      hasGoalInDb ||
      (profile?.giftRedemptions?.length ?? 0) > 0,
  );

  const showWorkspace = Boolean(user || hasServerSession);
  const careerConsent = profile?.consents.find((c) => c.purposeCode === 'shd_career');
  const canRevokeCareerConsent = Boolean(
    profile?.hasLearnerProfile && !profile.marketingOptedOut && careerConsent?.status !== 'revoked',
  );

  const displayName = profile?.identity?.fullNameMasked
    ? profile.identity.fullNameMasked
    : user?.name
      ? user.name.split(' ').slice(-1)[0]
      : 'Học viên SHD';

  const displayInitials = user?.initials || 'SH';

  return (
    <main className="min-h-[calc(100vh-72px)] overflow-x-hidden bg-slate-50 pb-16 pt-8 sm:pt-10">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        {loading && !profile ? (
          <div className="flex min-h-[360px] flex-col items-center justify-center gap-3 rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
            <LoaderCircle className="animate-spin text-[#da2527]" size={28} />
            <p className="text-sm font-semibold text-slate-600">
              Đang tải thông tin tài khoản và quyền riêng tư từ máy chủ...
            </p>
          </div>
        ) : loadError ? (
          <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-rose-900">
            <h1 className="text-lg font-extrabold">Không thể tải trang Tài khoản</h1>
            <p className="mt-1 text-sm text-rose-700">{loadError}</p>
            <button
              type="button"
              onClick={() => void loadAccountData()}
              className="mt-4 inline-flex min-h-10 items-center rounded-xl bg-[#da2527] px-4 text-xs font-bold text-white"
            >
              Tải lại
            </button>
          </div>
        ) : !ready && !profile ? null : !showWorkspace ? (
          <div className="account-guest mx-auto max-w-xl rounded-2xl border border-slate-200 bg-white px-6 py-12 text-center shadow-sm">
            <div className="account-guest-art mx-auto">
              <span className="account-orb orb-one" />
              <span className="account-orb orb-two" />
              <BookOpen size={44} />
            </div>
            <div className="eyebrow">Không gian học tập cá nhân</div>
            <h1>
              Lưu lại mọi bước tiến
              <br />
              <span>của bạn.</span>
            </h1>
            <p>
              Đăng nhập hoặc bắt đầu bài thi đầu vào để đồng bộ tiến độ, đặt mục tiêu CEFR, kích hoạt Gift Code và quản lý quyền riêng tư dữ liệu.
            </p>
            <div className="account-guest-actions">
              <button
                className="button button-primary"
                type="button"
                onClick={() => setAuthOpen(true)}
              >
                Đăng nhập hoặc thiết lập hồ sơ <ArrowRight size={15} />
              </button>
              <Link className="button button-quiet" href="/de-thi">
                Khám phá đề thi trước
              </Link>
            </div>
            <div className="account-benefits">
              <span>
                <CheckCircle2 size={15} /> Lưu tiến độ từ DB thật
              </span>
              <span>
                <CheckCircle2 size={15} /> Mục tiêu &amp; Gift Code
              </span>
              <span>
                <CheckCircle2 size={15} /> Minh bạch Luật 91/2025
              </span>
            </div>
          </div>
        ) : (
          <div className="space-y-6">
            {/* Hero Header */}
            <header className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:flex-row sm:items-center sm:p-6">
              <div className="flex min-w-0 items-center gap-3.5">
                <span className="inline-flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-[#da2527] text-base font-extrabold text-white">
                  {displayInitials}
                </span>
                <div className="min-w-0">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[#da2527]">
                    Hồ sơ học viên SHD
                  </p>
                  <h1 className="mt-0.5 truncate text-2xl font-black tracking-tight text-slate-900">
                    {displayName}
                  </h1>
                  <p className="mt-0.5 truncate text-xs text-slate-500">
                    {profile?.identity?.phoneMasked
                      ? `SĐT ${profile.identity.phoneMasked}`
                      : 'Phiên tự học ẩn danh'}
                    {profile?.memberSince ? ` · Tham gia từ ${formatDateVi(profile.memberSince)}` : ''}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-700">
                  <Award size={14} />
                  {profile?.activeGiftPass
                    ? `Gift Code · còn ${profile.activeGiftPass.daysRemaining} ngày`
                    : 'Cộng đồng · Miễn phí 100%'}
                </span>
                {user && (
                  <button
                    type="button"
                    onClick={signOut}
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 transition hover:border-[#da2527] hover:text-[#da2527]"
                  >
                    <LogOut size={14} /> Đăng xuất
                  </button>
                )}
              </div>
            </header>

            {/* Tabs */}
            <nav
              className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3"
              aria-label="Nội dung tài khoản"
            >
              <button
                type="button"
                onClick={() => setActiveTab('overview')}
                className={`rounded-xl px-4 py-2 text-xs font-extrabold transition ${
                  activeTab === 'overview'
                    ? 'bg-[#da2527] text-white'
                    : 'bg-white text-slate-600 hover:text-slate-900'
                }`}
              >
                Tổng quan &amp; Mục tiêu
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('history')}
                className={`rounded-xl px-4 py-2 text-xs font-extrabold transition ${
                  activeTab === 'history'
                    ? 'bg-[#da2527] text-white'
                    : 'bg-white text-slate-600 hover:text-slate-900'
                }`}
              >
                Lịch sử làm bài ({hub?.attempts.length ?? 0})
              </button>
              <Link
                href="/hoc-tap"
                className="ml-auto inline-flex items-center gap-1 text-xs font-bold text-[#da2527] hover:underline"
              >
                Mở Không gian Học tập <ArrowRight size={14} />
              </Link>
            </nav>

            {activeTab === 'overview' ? (
              <>
                {/* 4 KPI thật */}
                <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <article className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                    <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-red-50 text-[#da2527]">
                      <Flame size={18} />
                    </span>
                    <div>
                      <small className="block text-xs text-slate-500">Chuỗi ngày học</small>
                      <strong className="mt-0.5 block text-lg font-black text-slate-900">
                        {hub?.streak.currentStreakDays ?? 0} ngày
                      </strong>
                      <em className="text-[11px] not-italic text-slate-500">
                        {hub && hub.streak.longestStreakDays > 0
                          ? `Kỷ lục ${hub.streak.longestStreakDays} ngày`
                          : 'Bắt đầu từ hôm nay'}
                      </em>
                    </div>
                  </article>

                  <article className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                    <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-700">
                      <Target size={18} />
                    </span>
                    <div>
                      <small className="block text-xs text-slate-500">Bài thi đã nộp</small>
                      <strong className="mt-0.5 block text-lg font-black text-slate-900">
                        {hub?.summary.completedExamsCount ?? 0} bài
                      </strong>
                      <em className="text-[11px] not-italic text-slate-500">
                        {hub?.summary.inProgressExamsCount ?? 0} bài đang làm dở
                      </em>
                    </div>
                  </article>

                  <article className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                    <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-700">
                      <Award size={18} />
                    </span>
                    <div>
                      <small className="block text-xs text-slate-500">Điểm TB bài thi</small>
                      <strong className="mt-0.5 block text-lg font-black text-slate-900">
                        {hub?.summary.avgExamPercentage !== null &&
                        hub?.summary.avgExamPercentage !== undefined
                          ? `${hub.summary.avgExamPercentage}%`
                          : 'Chưa có'}
                      </strong>
                      <em className="text-[11px] not-italic text-slate-500">
                        Tổng hợp từ hệ thống chấm điểm
                      </em>
                    </div>
                  </article>

                  <article className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                    <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                      <Clock3 size={18} />
                    </span>
                    <div>
                      <small className="block text-xs text-slate-500">Thời gian học chủ động</small>
                      <strong className="mt-0.5 block text-lg font-black text-slate-900">
                        {hub?.summary.activeStudyLabel ?? '0 phút'}
                      </strong>
                      <em className="text-[11px] not-italic text-slate-500">
                        {hub?.streak.activeDaysLast30Days ?? 0} ngày học trong 30 ngày
                      </em>
                    </div>
                  </article>
                </section>

                {/* Form Hồ sơ & Mục tiêu học tập (learning_goals) + Định danh */}
                <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                  <form
                    onSubmit={(e) => void handleSaveGoal(e)}
                    className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-7 sm:p-6"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="text-[11px] font-bold uppercase tracking-wider text-[#da2527]">
                          Mục tiêu học tập cá nhân
                        </p>
                        <h2 className="mt-1 text-lg font-extrabold text-slate-900">
                          Thiết lập lộ trình CEFR &amp; ngày thi dự kiến
                        </h2>
                      </div>
                      {profile?.goal.goalUpdatedAt && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-600">
                          <CalendarDays size={12} /> Lưu lần cuối:{' '}
                          {formatDateVi(profile.goal.goalUpdatedAt)}
                        </span>
                      )}
                    </div>

                    <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <label className="grid gap-1.5 text-xs font-bold text-slate-700">
                        <span>Trình độ hiện tại</span>
                        <select
                          value={currentLevel}
                          onChange={(e) => setCurrentLevel(e.target.value)}
                          className="min-h-10 rounded-xl border border-slate-300 bg-white px-3 text-sm font-medium text-slate-900 outline-none focus:border-[#da2527]"
                        >
                          <option value="">-- Chọn trình độ hiện tại --</option>
                          {(profile?.catalog.levels ?? []).map((lv) => (
                            <option key={lv.code} value={lv.code}>
                              {lv.name}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="grid gap-1.5 text-xs font-bold text-slate-700">
                        <span>Trình độ mục tiêu (CEFR)</span>
                        <select
                          value={targetLevel}
                          onChange={(e) => setTargetLevel(e.target.value)}
                          className="min-h-10 rounded-xl border border-slate-300 bg-white px-3 text-sm font-medium text-slate-900 outline-none focus:border-[#da2527]"
                        >
                          <option value="">-- Chọn trình độ mục tiêu --</option>
                          {(profile?.catalog.levels ?? []).map((lv) => (
                            <option key={lv.code} value={lv.code}>
                              {lv.name}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="grid gap-1.5 text-xs font-bold text-slate-700">
                        <span>Chuẩn thi mục tiêu</span>
                        <select
                          value={preferredStandard}
                          onChange={(e) => setPreferredStandard(e.target.value)}
                          className="min-h-10 rounded-xl border border-slate-300 bg-white px-3 text-sm font-medium text-slate-900 outline-none focus:border-[#da2527]"
                        >
                          <option value="">-- Chọn chuẩn thi (ÖSD/Goethe/TELC) --</option>
                          {(profile?.catalog.examStandards ?? []).map((std) => (
                            <option key={std.code} value={std.code}>
                              {std.name}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="grid gap-1.5 text-xs font-bold text-slate-700">
                        <span>Mục đích học tập</span>
                        <select
                          value={learningGoalCode}
                          onChange={(e) => setLearningGoalCode(e.target.value)}
                          className="min-h-10 rounded-xl border border-slate-300 bg-white px-3 text-sm font-medium text-slate-900 outline-none focus:border-[#da2527]"
                        >
                          <option value="">-- Chọn mục đích học tập --</option>
                          {(profile?.catalog.learningGoals ?? []).map((g) => (
                            <option key={g.code} value={g.code}>
                              {g.name}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="grid gap-1.5 text-xs font-bold text-slate-700 sm:col-span-2">
                        <span>Ngày dự kiến thi</span>
                        <input
                          type="date"
                          min="2020-01-01"
                          max="2040-12-31"
                          value={expectedExamDate}
                          onChange={(e) => setExpectedExamDate(e.target.value)}
                          className="min-h-10 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-medium text-slate-900 outline-none focus:border-[#da2527]"
                        />
                      </label>
                    </div>

                    {goalFeedback && (
                      <p
                        className={`mt-4 rounded-xl border px-3 py-2 text-xs font-semibold ${
                          goalFeedback.tone === 'success'
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                            : 'border-rose-200 bg-rose-50 text-rose-800'
                        }`}
                      >
                        {goalFeedback.text}
                      </p>
                    )}

                    <div className="mt-5 flex flex-wrap items-center gap-3">
                      <button
                        type="submit"
                        disabled={savingGoal}
                        className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-[#da2527] px-5 text-xs font-bold text-white transition hover:bg-[#b81e20] disabled:opacity-60"
                      >
                        {savingGoal ? (
                          <LoaderCircle size={15} className="animate-spin" />
                        ) : (
                          'Lưu mục tiêu học tập'
                        )}
                      </button>
                      <Link
                        href="/hoc-tap"
                        className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 text-xs font-bold text-slate-700 hover:border-[#da2527] hover:text-[#da2527]"
                      >
                        Xem lộ trình gợi ý <ArrowRight size={14} />
                      </Link>
                    </div>
                  </form>

                  <div className="lg:col-span-5">
                    <AccountSecurityCard
                      identity={profile?.identity ?? null}
                      hasVisitor={Boolean(profile?.hasVisitor)}
                      memberSince={profile?.memberSince}
                      browserEmail={user?.email ?? null}
                    />
                  </div>
                </section>

                {/* Quyền lợi Gift Code + Trung tâm Quyền riêng tư (Luật 91/2025/QH15) */}
                <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                  <div className="lg:col-span-6">
                    <GiftCodeCard
                      redemptions={profile?.giftRedemptions ?? []}
                      activeGiftPass={profile?.activeGiftPass ?? null}
                      onRedeemed={loadAccountData}
                    />
                  </div>

                  {/* Trung tâm Quyền riêng tư (Luật 91/2025/QH15) */}
                  <section
                    id="privacy-center"
                    className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-6 sm:p-6"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-[11px] font-bold uppercase tracking-wider text-[#da2527]">
                          Trung tâm Quyền riêng tư · Luật 91/2025/QH15
                        </p>
                        <h2 className="mt-1 text-lg font-extrabold text-slate-900">
                          Quản lý đồng ý &amp; Dữ liệu cá nhân
                        </h2>
                      </div>
                      <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
                        <ShieldCheck size={18} />
                      </span>
                    </div>

                    {profile?.guardian && (
                      <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 font-extrabold text-slate-800">
                            <UserCheck size={15} className="text-[#da2527]" />
                            Xác nhận Phụ huynh / Người giám hộ (&lt;18 tuổi)
                          </span>
                          <span
                            className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                              (
                                GUARDIAN_STATUS_MAP[profile.guardian.verificationStatus] ??
                                GUARDIAN_STATUS_MAP.pending
                              ).badgeClass
                            }`}
                          >
                            {
                              (
                                GUARDIAN_STATUS_MAP[profile.guardian.verificationStatus] ??
                                GUARDIAN_STATUS_MAP.pending
                              ).label
                            }
                          </span>
                        </div>
                        <p className="mt-1 text-[11px] text-slate-500">
                          Yêu cầu lúc: {formatDateVi(profile.guardian.requestedAt)}
                          {profile.guardian.verifiedAt
                            ? ` · Xác nhận lúc: ${formatDateVi(profile.guardian.verifiedAt)}`
                            : ''}
                        </p>
                      </div>
                    )}

                    <div className="mt-4 space-y-3">
                      {(profile?.consents ?? []).map((item) => {
                        const statusMeta =
                          item.status === 'granted'
                            ? {
                                label: 'Đang đồng ý',
                                className: 'bg-emerald-50 text-emerald-700 border-emerald-200',
                              }
                            : item.status === 'revoked'
                              ? {
                                  label: 'Đã rút lại (Opt-out)',
                                  className: 'bg-rose-50 text-rose-700 border-rose-200',
                                }
                              : {
                                  label: 'Chưa ghi nhận',
                                  className: 'bg-slate-100 text-slate-600 border-slate-200',
                                };
                        return (
                          <article
                            key={item.purposeCode}
                            className="rounded-xl border border-slate-200 p-3.5 text-xs"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <strong className="font-extrabold text-slate-900">
                                {item.purposeName}
                                <span className="ml-1.5 text-[10px] font-bold uppercase text-slate-500">
                                  ({item.isMandatory ? 'Bắt buộc' : 'Tự nguyện'})
                                </span>
                              </strong>
                              <span
                                className={`rounded-full border px-2 py-0.5 text-[11px] font-bold ${statusMeta.className}`}
                              >
                                {statusMeta.label}
                              </span>
                            </div>
                            {item.legalContent && (
                              <p className="mt-1.5 leading-relaxed text-slate-600">
                                {item.legalContent}
                              </p>
                            )}
                            <p className="mt-1.5 text-[11px] text-slate-500">
                              Pháp nhân tiếp nhận:{' '}
                              <strong className="text-slate-700">
                                {item.recipientEntities ?? 'SHD Education'}
                              </strong>
                              {item.versionNumber ? ` · Phiên bản v${item.versionNumber}` : ''}
                              {item.recordedAt ? ` · Cập nhật ${formatDateVi(item.recordedAt)}` : ''}
                            </p>
                          </article>
                        );
                      })}
                    </div>

                    <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                      {profile?.marketingOptedOut || careerConsent?.status === 'revoked' ? (
                        <div className="flex items-start gap-2 text-xs text-slate-700">
                          <ShieldAlert size={16} className="mt-0.5 shrink-0 text-rose-600" />
                          <div>
                            <strong className="font-extrabold text-rose-800">
                              Bạn đã rút lại đồng ý tư vấn &amp; tiếp thị (Opt-out)
                            </strong>
                            <p className="mt-0.5 text-slate-600">
                              Ghi nhận lúc{' '}
                              {formatDateVi(profile?.marketingOptOutAt ?? careerConsent?.recordedAt)}.
                              Hệ thống không chuyển dữ liệu sang tư vấn thương mại và bạn vẫn học miễn phí bình thường.
                            </p>
                          </div>
                        </div>
                      ) : canRevokeCareerConsent ? (
                        <div className="space-y-2.5">
                          <p className="text-xs font-bold text-slate-800">
                            Rút lại đồng ý tư vấn lộ trình / tiếp thị (SHD Career Opt-out)
                          </p>
                          <input
                            type="text"
                            value={revokeReason}
                            onChange={(e) => setRevokeReason(e.target.value)}
                            placeholder="Lý do thu hồi (tùy chọn, ví dụ: Tự ôn luyện)"
                            className="min-h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 outline-none focus:border-[#da2527]"
                          />
                          <button
                            type="button"
                            disabled={revokingConsent}
                            onClick={() => void handleRevokeCareerConsent()}
                            className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg border border-rose-300 bg-white px-3.5 text-xs font-bold text-rose-700 transition hover:bg-rose-50 disabled:opacity-60"
                          >
                            {revokingConsent ? (
                              <LoaderCircle size={14} className="animate-spin" />
                            ) : (
                              'Rút lại đồng ý tư vấn / tiếp thị'
                            )}
                          </button>
                        </div>
                      ) : (
                        <p className="text-xs text-slate-600">
                          {profile?.hasLearnerProfile
                            ? 'Phiên hiện tại chưa kích hoạt đồng ý tư vấn tự nguyện SHD Career.'
                            : 'Bạn chưa thực hiện Lead Gate OTP nên hệ thống chưa ghi nhận thông tin định danh cần xử lý tư vấn.'}
                        </p>
                      )}

                      {consentFeedback && (
                        <p
                          className={`mt-2.5 text-xs font-semibold ${
                            consentFeedback.tone === 'success'
                              ? 'text-emerald-700'
                              : 'text-rose-700'
                          }`}
                        >
                          {consentFeedback.text}
                        </p>
                      )}
                    </div>
                  </section>
                </section>
              </>
            ) : (
              /* Tab Lịch sử làm bài thật */
              <section
                id="history"
                className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-wider text-[#da2527]">
                      Dữ liệu từ DB thực tế
                    </p>
                    <h2 className="mt-1 text-lg font-extrabold text-slate-900">
                      Lịch sử làm bài của bạn
                    </h2>
                  </div>
                  <Link
                    href="/de-thi"
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-[#da2527] px-4 text-xs font-bold text-white"
                  >
                    Làm đề thi mới <ArrowRight size={14} />
                  </Link>
                </div>

                {!hub || hub.attempts.length === 0 ? (
                  <div className="mt-5 rounded-xl border border-dashed border-slate-200 bg-slate-50 p-8 text-center">
                    <p className="text-sm font-bold text-slate-800">
                      Chưa có lịch sử làm bài thi trên phiên này
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      Hoàn thành 1 đề thi thử hoặc bài luyện đọc/nghe để kết quả và giải thích chi tiết được lưu tại đây.
                    </p>
                  </div>
                ) : (
                  <div className="mt-5 space-y-2.5">
                    {hub.attempts.map((attempt) => {
                      const isFinished = attempt.status !== 'in_progress';
                      return (
                        <article
                          key={attempt.attemptId}
                          className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 p-4 sm:flex-row sm:items-center"
                        >
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
                              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-700">
                                {attempt.practiceKind === 'full_test'
                                  ? 'Full Test'
                                  : attempt.sectionFilter === 'hoeren'
                                    ? 'Luyện Hören'
                                    : attempt.sectionFilter === 'lesen'
                                      ? 'Luyện Lesen'
                                      : 'Luyện kỹ năng'}
                              </span>
                              <span className="text-slate-500">
                                {formatDateVi(attempt.startedAt)}
                              </span>
                            </div>
                            <h3 className="mt-1 text-sm font-extrabold text-slate-900">
                              {attempt.examTitle}
                            </h3>
                            <p className="mt-0.5 text-xs text-slate-600">
                              {isFinished && attempt.totalScore !== null
                                ? `Điểm: ${attempt.totalScore}/${attempt.maxPossibleScore} (${attempt.percentage}%)`
                                : `Đang làm dở: ${attempt.answeredCount}/${attempt.totalQuestions} câu`}
                            </p>
                          </div>

                          <Link
                            href={
                              isFinished
                                ? `/ket-qua/${attempt.attemptId}`
                                : `/lam-bai/${attempt.attemptId}`
                            }
                            className="inline-flex min-h-9 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#da2527] px-4 text-xs font-bold text-white transition hover:bg-[#b81e20]"
                          >
                            {isFinished ? (
                              <>
                                Xem kết quả <ArrowRight size={14} />
                              </>
                            ) : (
                              <>
                                <PlayCircle size={14} /> Tiếp tục
                              </>
                            )}
                          </Link>
                        </article>
                      );
                    })}
                  </div>
                )}
              </section>
            )}
          </div>
        )}
      </div>

      {authOpen && (
        <AuthModal
          onClose={() => setAuthOpen(false)}
          onAuthenticated={() => void loadAccountData()}
        />
      )}
    </main>
  );
}
