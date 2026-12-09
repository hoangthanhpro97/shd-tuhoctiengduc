'use client';

import {
  AlertCircle,
  ArrowLeft,
  Award,
  BookOpenCheck,
  Clock3,
  FileCheck2,
  History,
  Save,
  ShieldCheck,
  Target,
} from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { hasPermission } from '../lib/permissions';
import type { AnyAdminRole } from '../lib/roles';
import type {
  StudentAttemptResultItem,
  StudentDetailResult,
} from '../lib/server/students-service';
import {
  AuditHistoryDrawer,
  type AuditHistoryItem,
  EmptyState,
  ErrorBanner,
  InitialsAvatar,
  MetricStrip,
  StatusBadge,
  type StatusTone,
} from './ui';

export type StudentDetailTab = 'overview' | 'history' | 'results' | 'goals';

const BENCHMARK_META: Record<
  NonNullable<StudentAttemptResultItem['benchmarkStatusCode']>,
  { label: string; tone: StatusTone }
> = {
  pass: { label: 'Đạt chuẩn', tone: 'success' },
  near_pass: { label: 'Cận đạt', tone: 'warning' },
  not_pass: { label: 'Chưa đạt', tone: 'danger' },
};

const AGE_GROUP_LABELS: Record<StudentDetailResult['student']['ageGroup'], string> = {
  student_under18: 'Học sinh <18 tuổi',
  university: 'Sinh viên',
  worker: 'Người đi làm',
  parent: 'Phụ huynh',
};

function formatDateTime(value: string | null): string {
  if (!value) return '—';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return '—';
  return parsed.toLocaleString('vi-VN', {
    dateStyle: 'short',
    timeStyle: 'short',
  });
}

export function StudentDetailClient({
  initialDetail,
  initialTab = 'overview',
  userRole,
}: {
  initialDetail: StudentDetailResult;
  initialTab?: StudentDetailTab;
  userRole: AnyAdminRole;
}) {
  const [detail, setDetail] = useState<StudentDetailResult>(initialDetail);
  const [activeTab, setActiveTab] = useState<StudentDetailTab>(initialTab);
  const [auditOpen, setAuditOpen] = useState(false);

  const [goalCode, setGoalCode] = useState(initialDetail.student.learningGoalCode ?? '');
  const [targetLevelCode, setTargetLevelCode] = useState(initialDetail.student.targetLevelCode ?? '');
  const [academicNotes, setAcademicNotes] = useState(initialDetail.student.academicNotes ?? '');
  const [savingGoal, setSavingGoal] = useState(false);
  const [goalNotice, setGoalNotice] = useState<string | null>(null);
  const [goalError, setGoalError] = useState<string | null>(null);

  const canManageGoals = hasPermission(userRole, 'students:manage');
  const isTeacher = detail.student.piiPolicy === 'teacher_academic_only';
  const { student, progress } = detail;

  async function handleSaveGoal(event: React.FormEvent) {
    event.preventDefault();
    if (!canManageGoals) return;
    setSavingGoal(true);
    setGoalNotice(null);
    setGoalError(null);
    try {
      const res = await fetch(`/api/v1/students/${student.id}/goal`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          learningGoalCode: goalCode.trim() ? goalCode.trim() : null,
          targetLevelCode: targetLevelCode.trim() ? targetLevelCode.trim() : null,
          academicNotes: academicNotes.trim() ? academicNotes.trim() : null,
        }),
      });
      const payload = (await res.json().catch(() => null)) as {
        detail?: string;
        learningGoalCode?: string | null;
        targetLevelCode?: string | null;
        academicNotes?: string | null;
        goalUpdatedAt?: string;
        goalUpdatedBy?: string;
        auditLog?: StudentDetailResult['auditLogs'][number];
      } | null;

      if (!res.ok) {
        throw new Error(payload?.detail ?? 'Không thể cập nhật mục tiêu học tập.');
      }

      const goalOption = detail.goalOptions.find((g) => g.code === payload?.learningGoalCode);
      const levelOption = detail.levelOptions.find((l) => l.code === payload?.targetLevelCode);

      setDetail((prev) => ({
        ...prev,
        student: {
          ...prev.student,
          learningGoalCode: payload?.learningGoalCode ?? null,
          learningGoalName: goalOption?.name ?? null,
          targetLevelCode: payload?.targetLevelCode ?? null,
          targetLevelName: levelOption?.name ?? null,
          academicNotes: payload?.academicNotes ?? null,
          goalUpdatedAt: payload?.goalUpdatedAt ?? new Date().toISOString(),
          goalUpdatedBy: payload?.goalUpdatedBy ?? null,
        },
        auditLogs: payload?.auditLog ? [payload.auditLog, ...prev.auditLogs] : prev.auditLogs,
      }));
      setGoalNotice('Đã lưu mục tiêu học tập và ghi Audit Log thành công.');
    } catch (err) {
      setGoalError(err instanceof Error ? err.message : 'Lỗi cập nhật mục tiêu.');
    } finally {
      setSavingGoal(false);
    }
  }

  const auditItems: AuditHistoryItem[] = detail.auditLogs.map((log) => ({
    id: log.id,
    action: log.action,
    actorEmail: log.actorEmail,
    actorRole: log.actorRole,
    createdAt: log.createdAt,
    targetType: log.targetType,
    targetId: log.targetId,
    summary:
      typeof log.metadata?.learningGoalCode === 'string' ||
      typeof log.metadata?.targetLevelCode === 'string'
        ? `Mục tiêu: ${String(log.metadata?.learningGoalCode ?? '—')} · Trình độ: ${String(log.metadata?.targetLevelCode ?? '—')}`
        : null,
  }));

  const tabs: Array<{ id: StudentDetailTab; label: string; count?: number }> = [
    { id: 'overview', label: 'Hồ sơ & Năng lực' },
    { id: 'history', label: 'Dòng hoạt động', count: detail.timeline.length },
    { id: 'results', label: 'Kết quả theo phiên bản', count: detail.examResults.length },
    { id: 'goals', label: 'Mục tiêu & Tiến độ' },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E5E7EB] pb-4">
        <Link
          href="/students"
          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-3.5 text-sm font-medium text-[#374151] hover:bg-[#FAFAFA] hover:text-[#111827]"
        >
          <ArrowLeft className="h-4 w-4 text-[#6B7280]" aria-hidden="true" />
          <span>Quay lại Danh bạ Học viên</span>
        </Link>

        <button
          type="button"
          onClick={() => setAuditOpen(true)}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-3.5 text-sm font-medium text-[#374151] hover:bg-[#FAFAFA] hover:text-[#111827]"
        >
          <History className="h-4 w-4 text-[#6B7280]" aria-hidden="true" />
          <span className="tabular-nums">Nhật ký thay đổi ({auditItems.length})</span>
        </button>
      </div>

      {/* HubSpot 2-Column Record Page Layout */}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        {/* Left Record Column: Identity, PII & Goal Controls */}
        <aside className="space-y-4 lg:col-span-4">
          <section className="rounded-lg border border-[#E5E7EB] bg-white p-5 space-y-4">
            <div className="flex items-start gap-3">
              <InitialsAvatar name={student.displayName} size="lg" />
              <div className="min-w-0 space-y-1">
                <h1 className="text-lg font-semibold tracking-tight text-[#111827] truncate">
                  {student.displayName}
                </h1>
                <p className="font-mono text-xs font-medium text-[#6B7280] tabular-nums">
                  {student.studentCode}
                </p>
                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  {student.isUnder18 && <StatusBadge label="Học viên <18t" tone="warning" />}
                  {student.isAnonymized && <StatusBadge label="Đã ẩn danh PII" tone="neutral" />}
                  {isTeacher && (
                    <StatusBadge label="Giảng viên · Ẩn PII cá nhân" tone="warning" dot={true} />
                  )}
                </div>
              </div>
            </div>

            <dl className="divide-y divide-[#E5E7EB] border-t border-[#E5E7EB] pt-3 text-xs">
              <div className="flex justify-between gap-3 py-2">
                <dt className="text-[#6B7280]">Nhóm đối tượng</dt>
                <dd className="font-medium text-[#111827]">{AGE_GROUP_LABELS[student.ageGroup]}</dd>
              </div>
              <div className="flex justify-between gap-3 py-2">
                <dt className="text-[#6B7280]">Ngày tham gia</dt>
                <dd className="font-medium text-[#111827] tabular-nums">
                  {formatDateTime(student.createdAt)}
                </dd>
              </div>
            </dl>
          </section>

          <section className="rounded-lg border border-[#E5E7EB] bg-white p-5">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-[#111827]">
              <ShieldCheck className="h-4 w-4 text-[#6B7280]" aria-hidden="true" />
              <span>Định danh &amp; Quyền xem liên hệ</span>
            </h2>
            {isTeacher ? (
              <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50/50 p-3 text-xs text-amber-900">
                <p className="font-semibold">Chính sách ẩn PII cho Giảng viên</p>
                <p className="mt-1 leading-relaxed text-[#374151]">
                  Số điện thoại, email gốc và dữ liệu liên hệ được loại bỏ hoàn toàn ở tầng API. Giảng viên chỉ thao tác trên mã học thuật{' '}
                  <strong className="font-mono">{student.studentCode}</strong>.
                </p>
              </div>
            ) : (
              <dl className="mt-3 divide-y divide-[#E5E7EB] text-xs">
                <div className="flex justify-between gap-3 py-2">
                  <dt className="text-[#6B7280]">Số điện thoại</dt>
                  <dd className="font-mono font-medium text-[#111827] tabular-nums">
                    {student.phoneMasked ?? '—'}
                  </dd>
                </div>
                <div className="flex justify-between gap-3 py-2">
                  <dt className="text-[#6B7280]">Email</dt>
                  <dd className="truncate font-medium text-[#111827]">
                    {student.email ?? 'Chưa cung cấp'}
                  </dd>
                </div>
                <div className="flex justify-between gap-3 py-2">
                  <dt className="text-[#6B7280]">Xác minh OTP</dt>
                  <dd className="font-medium text-[#111827] tabular-nums">
                    {student.phoneVerifiedAt ? formatDateTime(student.phoneVerifiedAt) : 'Chưa xác minh'}
                  </dd>
                </div>
                <div className="flex justify-between gap-3 pt-2">
                  <dt className="text-[#6B7280]">Phụ huynh (&lt;18)</dt>
                  <dd className="font-medium text-[#111827]">
                    {student.isUnder18 ? (student.guardianStatus ?? 'pending') : 'Không yêu cầu'}
                  </dd>
                </div>
              </dl>
            )}
          </section>

          <form
            onSubmit={handleSaveGoal}
            className="space-y-3.5 rounded-lg border border-[#E5E7EB] bg-white p-5"
          >
            <div className="flex items-center justify-between gap-2 border-b border-[#E5E7EB] pb-3">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-[#111827]">
                <Target className="h-4 w-4 text-[#6B7280]" aria-hidden="true" />
                <span>Mục tiêu học &amp; Ghi chú</span>
              </h2>
              {!canManageGoals && <StatusBadge label="Chỉ đọc (RBAC)" tone="neutral" />}
            </div>

            {goalError && <ErrorBanner message={goalError} />}
            {goalNotice && (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 px-3 py-2 text-xs font-medium text-emerald-800">
                {goalNotice}
              </div>
            )}

            <label className="block space-y-1 text-xs font-medium text-[#374151]">
              <span>Mục tiêu học tập</span>
              <select
                value={goalCode}
                onChange={(e) => setGoalCode(e.target.value)}
                disabled={!canManageGoals || savingGoal}
                className="h-9 w-full rounded-lg border border-[#E5E7EB] bg-white px-3 text-xs text-[#111827] disabled:cursor-not-allowed disabled:bg-[#FAFAFA] disabled:opacity-75"
              >
                <option value="">— Chưa chọn mục tiêu —</option>
                {detail.goalOptions.map((g) => (
                  <option key={g.code} value={g.code}>
                    {g.name} ({g.code})
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1 text-xs font-medium text-[#374151]">
              <span>Trình độ CEFR mục tiêu</span>
              <select
                value={targetLevelCode}
                onChange={(e) => setTargetLevelCode(e.target.value)}
                disabled={!canManageGoals || savingGoal}
                className="h-9 w-full rounded-lg border border-[#E5E7EB] bg-white px-3 text-xs text-[#111827] disabled:cursor-not-allowed disabled:bg-[#FAFAFA] disabled:opacity-75"
              >
                <option value="">— Chưa đặt trình độ mục tiêu —</option>
                {detail.levelOptions.map((lv) => (
                  <option key={lv.code} value={lv.code}>
                    {lv.code} · {lv.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1 text-xs font-medium text-[#374151]">
              <span>Ghi chú học thuật</span>
              <textarea
                rows={3}
                value={academicNotes}
                onChange={(e) => setAcademicNotes(e.target.value)}
                disabled={!canManageGoals || savingGoal}
                placeholder="Ghi nhận kỹ năng cần kèm thêm hoặc lộ trình mục tiêu..."
                className="w-full rounded-lg border border-[#E5E7EB] bg-white p-2.5 text-xs text-[#111827] disabled:cursor-not-allowed disabled:bg-[#FAFAFA] disabled:opacity-75"
              />
            </label>

            {student.goalUpdatedAt && (
              <p className="text-[11px] text-[#6B7280] tabular-nums">
                Cập nhật gần nhất: {formatDateTime(student.goalUpdatedAt)}
                {student.goalUpdatedBy ? ` bởi ${student.goalUpdatedBy}` : ''}
              </p>
            )}

            {canManageGoals && (
              <button
                type="submit"
                disabled={savingGoal}
                className="inline-flex h-9 w-full items-center justify-center gap-2 rounded-lg bg-[#da2527] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#b91c1c] disabled:opacity-60"
              >
                <Save className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{savingGoal ? 'Đang lưu...' : 'Lưu mục tiêu & Ghi Audit'}</span>
              </button>
            )}
          </form>
        </aside>

        {/* Right Activity & Record Tabs Column */}
        <main className="space-y-5 lg:col-span-8">
          <MetricStrip
            colsClass="grid-cols-2 sm:grid-cols-4"
            items={[
              { label: 'Tổng lượt thi', value: progress.attemptsCount },
              { label: 'Đã chấm điểm', value: progress.gradedCount },
              { label: 'Đạt chuẩn', value: progress.passCount, tone: 'success' },
              {
                label: 'Tiến độ thực',
                value: progress.hasVerifiedScoreData ? progress.progressLabel : 'Chưa có dữ liệu',
              },
            ]}
          />

          <nav className="flex flex-wrap gap-6 border-b border-[#E5E7EB]" aria-label="Tab hồ sơ học viên">
            {tabs.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex items-center gap-2 border-b-2 pb-3 text-sm transition-colors ${
                    active
                      ? 'border-[#da2527] font-semibold text-[#111827]'
                      : 'border-transparent font-medium text-[#6B7280] hover:text-[#111827]'
                  }`}
                >
                  <span>{tab.label}</span>
                  {typeof tab.count === 'number' && (
                    <span className="rounded-md bg-[#FAFAFA] px-1.5 py-0.5 text-[11px] font-medium text-[#6B7280] tabular-nums">
                      {tab.count}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {activeTab === 'overview' && (
            <div className="space-y-4">
              <section className="rounded-lg border border-[#E5E7EB] bg-white p-5">
                <h2 className="flex items-center gap-2 text-sm font-semibold text-[#111827]">
                  <Target className="h-4 w-4 text-[#6B7280]" aria-hidden="true" />
                  <span>Tóm tắt mục tiêu &amp; Năng lực thực tế</span>
                </h2>
                <dl className="mt-3 divide-y divide-[#E5E7EB] text-sm">
                  <div className="flex justify-between gap-4 py-2.5">
                    <dt className="text-[#6B7280]">Mục tiêu học tập</dt>
                    <dd className="font-semibold text-[#111827]">
                      {student.learningGoalName ?? 'Chưa thiết lập'}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-4 py-2.5">
                    <dt className="text-[#6B7280]">Trình độ mục tiêu</dt>
                    <dd className="font-semibold text-[#111827]">
                      {student.targetLevelCode
                        ? `${student.targetLevelCode}${student.targetLevelName ? ` (${student.targetLevelName})` : ''}`
                        : 'Chưa thiết lập'}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-4 py-2.5">
                    <dt className="text-[#6B7280]">Kết quả theo đề đã thi</dt>
                    <dd className="font-semibold text-[#111827] tabular-nums">
                      {progress.hasVerifiedScoreData
                        ? `${progress.examOutcomeLabel} (${Math.round(progress.latestPercentage ?? 0)}%)`
                        : 'Chưa có dữ liệu / N/A'}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-4 py-2.5">
                    <dt className="text-[#6B7280]">Đánh giá CEFR chính thức</dt>
                    <dd className="text-right font-medium text-amber-800">
                      {progress.officialCefrStatus}
                    </dd>
                  </div>
                  {progress.weakSkills.length > 0 && (
                    <div className="flex justify-between gap-4 py-2.5">
                      <dt className="text-[#6B7280]">Kỹ năng yếu</dt>
                      <dd className="text-right font-medium text-[#da2527]">
                        {progress.weakSkills.join(', ')}
                      </dd>
                    </div>
                  )}
                  <div className="flex justify-between gap-4 pt-2.5">
                    <dt className="text-[#6B7280]">Ghi chú học thuật</dt>
                    <dd className="max-w-xs text-right text-[#374151]">
                      {student.academicNotes ?? 'Chưa có ghi chú'}
                    </dd>
                  </div>
                </dl>
              </section>

              <section className="rounded-lg border border-[#E5E7EB] bg-white p-5">
                <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-[#111827]">
                  <Clock3 className="h-4 w-4 text-[#6B7280]" aria-hidden="true" />
                  <span>Hoạt động gần đây</span>
                </h2>
                {detail.timeline.length === 0 ? (
                  <EmptyState
                    title="Chưa ghi nhận hoạt động học tập"
                    description="Học viên chưa có sự kiện học tập hay lượt thi nào được lưu."
                    icon={<Clock3 className="h-5 w-5" aria-hidden="true" />}
                  />
                ) : (
                  <ol className="divide-y divide-[#E5E7EB]">
                    {detail.timeline.slice(0, 6).map((item) => (
                      <li key={item.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <StatusBadge
                              label={item.source === 'exam_attempt' ? 'Bài thi' : item.eventName}
                              tone={item.source === 'exam_attempt' ? 'info' : 'neutral'}
                              dot={true}
                            />
                            <span className="text-sm font-medium text-[#111827]">{item.title}</span>
                          </div>
                          {item.detail && <p className="text-xs text-[#6B7280]">{item.detail}</p>}
                        </div>
                        <time className="text-xs text-[#6B7280] tabular-nums" dateTime={item.occurredAt}>
                          {formatDateTime(item.occurredAt)}
                        </time>
                      </li>
                    ))}
                  </ol>
                )}
              </section>
            </div>
          )}

          {activeTab === 'history' && (
            <section className="rounded-lg border border-[#E5E7EB] bg-white p-5">
              <div className="mb-4 flex items-center justify-between gap-2 border-b border-[#E5E7EB] pb-3">
                <div>
                  <h2 className="text-sm font-semibold text-[#111827]">
                    Dòng thời gian Lịch sử học tập
                  </h2>
                  <p className="text-xs text-[#6B7280]">
                    Tổng hợp quá trình rèn luyện và các lượt làm bài thi đã lưu trên hệ thống.
                  </p>
                </div>
              </div>

              {detail.timeline.length === 0 ? (
                <EmptyState
                  title="Chưa ghi nhận hoạt động học tập"
                  description="Học viên chưa có sự kiện học tập hay lượt thi nào được lưu trong cơ sở dữ liệu."
                  icon={<Clock3 className="h-5 w-5" aria-hidden="true" />}
                />
              ) : (
                <ol className="divide-y divide-[#E5E7EB]">
                  {detail.timeline.map((item) => (
                    <li
                      key={item.id}
                      className="flex flex-wrap items-start justify-between gap-3 py-3"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <StatusBadge
                            label={item.source === 'exam_attempt' ? 'Bài thi / Luyện tập' : item.eventName}
                            tone={item.source === 'exam_attempt' ? 'info' : 'neutral'}
                            dot={true}
                          />
                          <span className="text-sm font-semibold text-[#111827]">{item.title}</span>
                        </div>
                        {item.detail && <p className="text-xs text-[#6B7280]">{item.detail}</p>}
                      </div>
                      <time className="text-xs font-medium text-[#6B7280] tabular-nums" dateTime={item.occurredAt}>
                        {formatDateTime(item.occurredAt)}
                      </time>
                    </li>
                  ))}
                </ol>
              )}
            </section>
          )}

          {activeTab === 'results' && (
            <section className="space-y-4">
              {detail.examResults.length === 0 ? (
                <EmptyState
                  title="Chưa có lượt thi nào"
                  description="Học viên chưa thực hiện bài thi mô phỏng hoặc bài luyện tập có chấm điểm."
                  icon={<FileCheck2 className="h-5 w-5" aria-hidden="true" />}
                />
              ) : (
                detail.examResults.map((attempt) => {
                  const benchMeta = attempt.benchmarkStatusCode
                    ? BENCHMARK_META[attempt.benchmarkStatusCode]
                    : null;
                  return (
                    <article
                      key={attempt.attemptId}
                      className="rounded-lg border border-[#E5E7EB] bg-white p-5"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E5E7EB] pb-3">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <StatusBadge
                              label={`Phiên bản v${attempt.versionNumber} (${attempt.versionStatus})`}
                              tone={attempt.versionStatus === 'published' ? 'success' : 'neutral'}
                            />
                            {attempt.examLevelCode && (
                              <StatusBadge label={attempt.examLevelCode} tone="info" />
                            )}
                            {benchMeta && <StatusBadge label={benchMeta.label} tone={benchMeta.tone} />}
                          </div>
                          <h3 className="text-base font-semibold text-[#111827]">{attempt.examTitle}</h3>
                          <p className="text-xs text-[#6B7280] tabular-nums">
                            Chế độ: <strong className="text-[#374151]">{attempt.mode}</strong> · Kỹ năng:{' '}
                            <strong className="text-[#374151]">{attempt.sectionFilter}</strong> · Bắt đầu:{' '}
                            {formatDateTime(attempt.startedAt)}
                            {attempt.gradedAt ? ` · Chấm lúc: ${formatDateTime(attempt.gradedAt)}` : ''}
                          </p>
                        </div>

                        <div className="text-right tabular-nums">
                          {attempt.resultId && attempt.percentage !== null ? (
                            <>
                              <p className="text-lg font-semibold text-[#111827]">
                                {attempt.totalScore}/{attempt.maxPossibleScore}đ (
                                {Math.round(attempt.percentage)}%)
                              </p>
                              <p className="text-xs font-semibold text-[#da2527]">
                                {attempt.examOutcomeLabel}
                              </p>
                              <p className="text-[11px] text-[#6B7280]">
                                {attempt.officialCefrStatus}
                              </p>
                              {attempt.weakSkills.length > 0 && (
                                <p className="text-[11px] font-medium text-amber-700">
                                  Kỹ năng yếu: {attempt.weakSkills.join(', ')}
                                </p>
                              )}
                            </>
                          ) : (
                            <StatusBadge label={`Trạng thái: ${attempt.status} (N/A)`} tone="warning" />
                          )}
                        </div>
                      </div>

                      {attempt.sectionScores.length > 0 && (
                        <div className="mt-4">
                          <h4 className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#6B7280]">
                            <BookOpenCheck className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Điểm từng kỹ năng / phần thi</span>
                          </h4>
                          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                            {attempt.sectionScores.map((sec) => (
                              <div
                                key={sec.sectionId}
                                className="rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] px-3 py-2 text-xs"
                              >
                                <div className="flex items-center justify-between gap-2 font-semibold text-[#111827]">
                                  <span>
                                    {sec.skillCode} · {sec.sectionTitle}
                                  </span>
                                  <StatusBadge label={sec.cefrCode} tone="info" />
                                </div>
                                <p className="mt-1 font-mono text-[#374151] tabular-nums">
                                  Điểm: <strong>{sec.score}</strong> / {sec.maxScore}
                                </p>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {attempt.resultId && (
                        <div className="mt-4">
                          <h4 className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#6B7280]">
                            <AlertCircle className="h-3.5 w-3.5 text-[#da2527]" aria-hidden="true" />
                            <span>
                              Phân tích câu làm sai ({attempt.incorrectCount}/{attempt.totalItemCount} câu) —
                              luôn ẩn đáp án gốc
                            </span>
                          </h4>
                          {attempt.incorrectItems.length === 0 ? (
                            <p className="rounded-lg border border-emerald-200 bg-emerald-50/50 px-3 py-2 text-xs font-medium text-emerald-800">
                              Không ghi nhận câu làm sai ở lần thi này.
                            </p>
                          ) : (
                            <ul className="divide-y divide-[#E5E7EB] rounded-lg border border-[#E5E7EB]">
                              {attempt.incorrectItems.map((item) => (
                                <li
                                  key={item.questionId}
                                  className="p-3 text-xs"
                                >
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <span className="font-semibold text-[#111827]">
                                      Câu {item.questionOrder} ({item.skillCode} · {item.sectionTitle})
                                    </span>
                                    <span className="font-mono font-medium text-[#da2527] tabular-nums">
                                      Đã chọn: {item.selectedOptionLabel ?? 'Bỏ trống'} ({item.earnedPoints}/
                                      {item.maxPoints}đ)
                                    </span>
                                  </div>
                                  <p className="mt-1 line-clamp-2 text-[#6B7280]">{item.promptText}</p>
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      )}
                    </article>
                  );
                })
              )}
            </section>
          )}

          {activeTab === 'goals' && (
            <section className="rounded-lg border border-[#E5E7EB] bg-white p-5">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-[#111827]">
                <Award className="h-4 w-4 text-[#6B7280]" aria-hidden="true" />
                <span>Tiến độ thực tế từ kết quả thi</span>
              </h2>

              {!progress.hasVerifiedScoreData ? (
                <div className="mt-4 rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] p-4 text-sm text-[#374151]">
                  <p className="font-semibold text-[#111827]">Chưa có dữ liệu / N/A</p>
                  <p className="mt-1 text-xs text-[#6B7280]">
                    Học viên chưa có lượt thi nào đã chấm điểm chính thức. Hệ thống không tự suy diễn trình độ CEFR hoặc giả lập phần trăm tiến độ.
                  </p>
                </div>
              ) : (
                <dl className="mt-4 divide-y divide-[#E5E7EB] text-sm">
                  <div className="flex justify-between py-2.5">
                    <dt className="text-[#6B7280]">Kết quả theo đề gần nhất</dt>
                    <dd className="font-semibold text-[#da2527]">
                      {progress.examOutcomeLabel}
                    </dd>
                  </div>
                  <div className="flex justify-between py-2.5">
                    <dt className="text-[#6B7280]">Đánh giá CEFR chính thức</dt>
                    <dd className="text-right font-medium text-amber-800">
                      {progress.officialCefrStatus}
                    </dd>
                  </div>
                  {progress.weakSkills.length > 0 && (
                    <div className="flex justify-between py-2.5">
                      <dt className="text-[#6B7280]">Kỹ năng yếu</dt>
                      <dd className="text-right font-medium text-[#da2527]">
                        {progress.weakSkills.join(', ')}
                      </dd>
                    </div>
                  )}
                  <div className="flex justify-between py-2.5">
                    <dt className="text-[#6B7280]">Điểm % gần nhất</dt>
                    <dd className="font-semibold text-[#111827] tabular-nums">{progress.latestPercentage}%</dd>
                  </div>
                  <div className="flex justify-between py-2.5">
                    <dt className="text-[#6B7280]">Điểm % trung bình các bài đã chấm</dt>
                    <dd className="font-semibold text-[#111827] tabular-nums">{progress.averagePercentage}%</dd>
                  </div>
                  <div className="flex justify-between pt-2.5">
                    <dt className="text-[#6B7280]">Số bài đạt chuẩn / đã chấm</dt>
                    <dd className="font-semibold text-emerald-700 tabular-nums">
                      {progress.passCount} / {progress.gradedCount}
                    </dd>
                  </div>
                </dl>
              )}
            </section>
          )}
        </main>
      </div>

      <AuditHistoryDrawer
        open={auditOpen}
        title="Nhật ký cập nhật mục tiêu học viên"
        subtitle={`Mã hồ sơ ${student.studentCode}`}
        items={auditItems}
        onClose={() => setAuditOpen(false)}
      />
    </div>
  );
}
