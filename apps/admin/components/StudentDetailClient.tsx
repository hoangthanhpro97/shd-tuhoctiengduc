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
    { id: 'overview', label: 'M07.01 · Hồ sơ' },
    { id: 'history', label: 'M07.02 · Lịch sử học tập', count: detail.timeline.length },
    { id: 'results', label: 'M07.03 · Kết quả theo phiên bản', count: detail.examResults.length },
    { id: 'goals', label: 'M07.04 · Mục tiêu & Tiến độ' },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/students"
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Quay lại Danh sách Học viên</span>
        </Link>

        <button
          type="button"
          onClick={() => setAuditOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:border-rose-200 hover:bg-rose-50 hover:text-[#da2527]"
        >
          <History className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Nhật ký thay đổi ({auditItems.length})</span>
        </button>
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs font-extrabold text-[#da2527]">
                {student.studentCode}
              </span>
              {student.isUnder18 && <StatusBadge label="Học viên <18t" tone="warning" />}
              {student.isAnonymized && <StatusBadge label="Đã ẩn danh PII" tone="neutral" />}
              {isTeacher && (
                <StatusBadge label="Giảng viên · Đã khóa PII cá nhân" tone="warning" dot={true} />
              )}
            </div>
            <h1 className="text-xl font-black text-slate-900">{student.displayName}</h1>
            <p className="text-xs text-slate-500">
              Nhóm đối tượng: <strong>{AGE_GROUP_LABELS[student.ageGroup]}</strong> · Tham gia:{' '}
              {formatDateTime(student.createdAt)}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2">
              <span className="text-[11px] font-semibold text-slate-500">Tổng lượt thi</span>
              <p className="mt-0.5 text-base font-black text-slate-900">{progress.attemptsCount}</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2">
              <span className="text-[11px] font-semibold text-slate-500">Đã chấm điểm</span>
              <p className="mt-0.5 text-base font-black text-slate-900">{progress.gradedCount}</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2">
              <span className="text-[11px] font-semibold text-slate-500">Đạt chuẩn</span>
              <p className="mt-0.5 text-base font-black text-emerald-700">{progress.passCount}</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2">
              <span className="text-[11px] font-semibold text-slate-500">Tiến độ thực</span>
              <p className="mt-0.5 text-base font-black text-slate-900">
                {progress.hasVerifiedScoreData ? progress.progressLabel : 'Chưa có dữ liệu'}
              </p>
            </div>
          </div>
        </div>

        <nav className="mt-5 flex flex-wrap gap-2 border-t border-slate-100 pt-4" aria-label="Tab hồ sơ học viên">
          {tabs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition-colors ${
                  active
                    ? 'bg-[#da2527] text-white shadow-xs'
                    : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <span>{tab.label}</span>
                {typeof tab.count === 'number' && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-extrabold ${
                      active ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </section>

      {activeTab === 'overview' && (
        <section className="grid gap-4 md:grid-cols-2">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <h2 className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
              <ShieldCheck className="h-4 w-4 text-[#da2527]" aria-hidden="true" />
              <span>Thông tin định danh & Quyền xem PII</span>
            </h2>
            {isTeacher ? (
              <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50/70 p-4 text-xs text-amber-900">
                <p className="font-bold">Chính sách ẩn PII cho Giảng viên (PERMISSION_MATRIX.md)</p>
                <p className="mt-1">
                  Số điện thoại, email gốc và payload mã hóa đã được loại bỏ hoàn toàn ở tầng API. Giảng viên chỉ thao tác trên mã định danh học thuật{' '}
                  <strong className="font-mono">{student.studentCode}</strong>.
                </p>
              </div>
            ) : (
              <dl className="mt-4 space-y-3 text-sm">
                <div className="flex justify-between gap-4 border-b border-slate-100 pb-2">
                  <dt className="text-slate-500">Số điện thoại (che ẩn)</dt>
                  <dd className="font-mono font-bold text-slate-800">{student.phoneMasked ?? '—'}</dd>
                </div>
                <div className="flex justify-between gap-4 border-b border-slate-100 pb-2">
                  <dt className="text-slate-500">Email</dt>
                  <dd className="font-medium text-slate-800">{student.email ?? 'Chưa cung cấp'}</dd>
                </div>
                <div className="flex justify-between gap-4 border-b border-slate-100 pb-2">
                  <dt className="text-slate-500">Xác minh OTP</dt>
                  <dd className="text-slate-800">
                    {student.phoneVerifiedAt ? formatDateTime(student.phoneVerifiedAt) : 'Chưa xác minh'}
                  </dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-slate-500">Xác minh phụ huynh (&lt;18)</dt>
                  <dd className="text-slate-800">
                    {student.isUnder18 ? (student.guardianStatus ?? 'pending') : 'Không yêu cầu'}
                  </dd>
                </div>
              </dl>
            )}
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <h2 className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
              <Target className="h-4 w-4 text-[#da2527]" aria-hidden="true" />
              <span>Tóm tắt mục tiêu & Năng lực thực tế</span>
            </h2>
            <dl className="mt-4 space-y-3 text-sm">
              <div className="flex justify-between gap-4 border-b border-slate-100 pb-2">
                <dt className="text-slate-500">Mục tiêu học tập</dt>
                <dd className="font-bold text-slate-900">
                  {student.learningGoalName ?? 'Chưa thiết lập'}
                </dd>
              </div>
              <div className="flex justify-between gap-4 border-b border-slate-100 pb-2">
                <dt className="text-slate-500">Trình độ mục tiêu</dt>
                <dd className="font-bold text-slate-900">
                  {student.targetLevelCode
                    ? `${student.targetLevelCode}${student.targetLevelName ? ` (${student.targetLevelName})` : ''}`
                    : 'Chưa thiết lập'}
                </dd>
              </div>
              <div className="flex justify-between gap-4 border-b border-slate-100 pb-2">
                <dt className="text-slate-500">Kết quả theo đề đã thi</dt>
                <dd className="font-bold text-slate-900">
                  {progress.hasVerifiedScoreData
                    ? `${progress.examOutcomeLabel} (${Math.round(progress.latestPercentage ?? 0)}%)`
                    : 'Chưa có dữ liệu (N/A)'}
                </dd>
              </div>
              <div className="flex justify-between gap-4 border-b border-slate-100 pb-2">
                <dt className="text-slate-500">Đánh giá CEFR chính thức</dt>
                <dd className="text-right font-semibold text-amber-800">
                  {progress.officialCefrStatus}
                </dd>
              </div>
              {progress.weakSkills.length > 0 && (
                <div className="flex justify-between gap-4 border-b border-slate-100 pb-2">
                  <dt className="text-slate-500">Kỹ năng yếu</dt>
                  <dd className="text-right font-semibold text-[#da2527]">
                    {progress.weakSkills.join(', ')}
                  </dd>
                </div>
              )}
              <div className="flex justify-between gap-4">
                <dt className="text-slate-500">Ghi chú học thuật</dt>
                <dd className="max-w-xs text-right text-slate-700">
                  {student.academicNotes ?? 'Chưa có ghi chú'}
                </dd>
              </div>
            </dl>
          </div>
        </section>
      )}

      {activeTab === 'history' && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-extrabold text-slate-900">
                M07.02 · Dòng thời gian Lịch sử học tập (PostgreSQL)
              </h2>
              <p className="text-xs text-slate-500">
                Tổng hợp từ <code>learning_events</code> và <code>exam_attempts</code>, lưu trữ bền vững trên DB.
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
            <ol className="space-y-3">
              {detail.timeline.map((item) => (
                <li
                  key={item.id}
                  className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge
                        label={item.source === 'exam_attempt' ? 'Bài thi / Luyện tập' : item.eventName}
                        tone={item.source === 'exam_attempt' ? 'info' : 'neutral'}
                      />
                      <span className="text-sm font-bold text-slate-900">{item.title}</span>
                    </div>
                    {item.detail && <p className="text-xs text-slate-600">{item.detail}</p>}
                  </div>
                  <time className="text-xs font-semibold text-slate-500" dateTime={item.occurredAt}>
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
                  className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3">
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
                      <h3 className="text-base font-extrabold text-slate-900">{attempt.examTitle}</h3>
                      <p className="text-xs text-slate-500">
                        Chế độ: <strong>{attempt.mode}</strong> · Kỹ năng:{' '}
                        <strong>{attempt.sectionFilter}</strong> · Bắt đầu:{' '}
                        {formatDateTime(attempt.startedAt)}
                        {attempt.gradedAt ? ` · Chấm lúc: ${formatDateTime(attempt.gradedAt)}` : ''}
                      </p>
                    </div>

                    <div className="text-right">
                      {attempt.resultId && attempt.percentage !== null ? (
                        <>
                          <p className="text-lg font-black text-slate-900">
                            {attempt.totalScore}/{attempt.maxPossibleScore}đ (
                            {Math.round(attempt.percentage)}%)
                          </p>
                          <p className="text-xs font-bold text-[#da2527]">
                            {attempt.examOutcomeLabel}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {attempt.officialCefrStatus}
                          </p>
                          {attempt.weakSkills.length > 0 && (
                            <p className="text-[11px] font-semibold text-amber-700">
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
                      <h4 className="mb-2 flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-slate-500">
                        <BookOpenCheck className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Điểm từng kỹ năng / phần thi (result_section_scores)</span>
                      </h4>
                      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                        {attempt.sectionScores.map((sec) => (
                          <div
                            key={sec.sectionId}
                            className="rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs"
                          >
                            <div className="flex items-center justify-between gap-2 font-bold text-slate-800">
                              <span>
                                {sec.skillCode} · {sec.sectionTitle}
                              </span>
                              <StatusBadge label={sec.cefrCode} tone="info" />
                            </div>
                            <p className="mt-1 font-mono text-slate-700">
                              Điểm: <strong>{sec.score}</strong> / {sec.maxScore}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {attempt.resultId && (
                    <div className="mt-4">
                      <h4 className="mb-2 flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-slate-500">
                        <AlertCircle className="h-3.5 w-3.5 text-[#da2527]" aria-hidden="true" />
                        <span>
                          Phân tích câu làm sai ({attempt.incorrectCount}/{attempt.totalItemCount} câu) —
                          không xuất answer_keys
                        </span>
                      </h4>
                      {attempt.incorrectItems.length === 0 ? (
                        <p className="rounded-xl border border-emerald-200 bg-emerald-50/60 px-3 py-2 text-xs font-semibold text-emerald-800">
                          Không ghi nhận câu làm sai ở lần thi này.
                        </p>
                      ) : (
                        <ul className="space-y-2">
                          {attempt.incorrectItems.map((item) => (
                            <li
                              key={item.questionId}
                              className="rounded-xl border border-rose-100 bg-rose-50/40 p-3 text-xs"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="font-bold text-slate-900">
                                  Câu {item.questionOrder} ({item.skillCode} · {item.sectionTitle})
                                </span>
                                <span className="font-mono font-bold text-[#da2527]">
                                  Đã chọn: {item.selectedOptionLabel ?? 'Bỏ trống'} ({item.earnedPoints}/
                                  {item.maxPoints}đ)
                                </span>
                              </div>
                              <p className="mt-1 line-clamp-2 text-slate-600">{item.promptText}</p>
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
        <section className="grid gap-4 lg:grid-cols-2">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <h2 className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
              <Award className="h-4 w-4 text-[#da2527]" aria-hidden="true" />
              <span>Tiến độ thực tế từ kết quả thi (M07.04)</span>
            </h2>

            {!progress.hasVerifiedScoreData ? (
              <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">
                <p className="font-bold text-slate-900">Chưa có dữ liệu / N/A</p>
                <p className="mt-1 text-xs text-slate-500">
                  Học viên chưa có lượt thi nào đã chấm điểm (<code>results</code>). Hệ thống không tự suy
                  diễn trình độ CEFR hoặc giả lập phần trăm tiến độ.
                </p>
              </div>
            ) : (
              <dl className="mt-4 space-y-3 text-sm">
                <div className="flex justify-between border-b border-slate-100 pb-2">
                  <dt className="text-slate-500">Kết quả theo đề gần nhất</dt>
                  <dd className="font-extrabold text-[#da2527]">
                    {progress.examOutcomeLabel}
                  </dd>
                </div>
                <div className="flex justify-between border-b border-slate-100 pb-2">
                  <dt className="text-slate-500">Đánh giá CEFR chính thức</dt>
                  <dd className="text-right font-semibold text-amber-800">
                    {progress.officialCefrStatus}
                  </dd>
                </div>
                {progress.weakSkills.length > 0 && (
                  <div className="flex justify-between border-b border-slate-100 pb-2">
                    <dt className="text-slate-500">Kỹ năng yếu</dt>
                    <dd className="text-right font-semibold text-[#da2527]">
                      {progress.weakSkills.join(', ')}
                    </dd>
                  </div>
                )}
                <div className="flex justify-between border-b border-slate-100 pb-2">
                  <dt className="text-slate-500">Điểm % gần nhất</dt>
                  <dd className="font-bold text-slate-900">{progress.latestPercentage}%</dd>
                </div>
                <div className="flex justify-between border-b border-slate-100 pb-2">
                  <dt className="text-slate-500">Điểm % trung bình các bài đã chấm</dt>
                  <dd className="font-bold text-slate-900">{progress.averagePercentage}%</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-500">Số bài đạt chuẩn / đã chấm</dt>
                  <dd className="font-bold text-emerald-700">
                    {progress.passCount} / {progress.gradedCount}
                  </dd>
                </div>
              </dl>
            )}
          </div>

          <form
            onSubmit={handleSaveGoal}
            className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-extrabold text-slate-900">
                Cập nhật Mục tiêu học & Trình độ mục tiêu
              </h2>
              {!canManageGoals && <StatusBadge label="Chỉ đọc (RBAC)" tone="neutral" />}
            </div>

            {goalError && <ErrorBanner message={goalError} />}
            {goalNotice && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-bold text-emerald-800">
                {goalNotice}
              </div>
            )}

            <label className="block space-y-1.5 text-xs font-bold text-slate-700">
              <span>Mục tiêu học tập</span>
              <select
                value={goalCode}
                onChange={(e) => setGoalCode(e.target.value)}
                disabled={!canManageGoals || savingGoal}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-800 disabled:cursor-not-allowed disabled:opacity-70"
              >
                <option value="">— Chưa chọn mục tiêu —</option>
                {detail.goalOptions.map((g) => (
                  <option key={g.code} value={g.code}>
                    {g.name} ({g.code})
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1.5 text-xs font-bold text-slate-700">
              <span>Trình độ CEFR mục tiêu</span>
              <select
                value={targetLevelCode}
                onChange={(e) => setTargetLevelCode(e.target.value)}
                disabled={!canManageGoals || savingGoal}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-800 disabled:cursor-not-allowed disabled:opacity-70"
              >
                <option value="">— Chưa đặt trình độ mục tiêu —</option>
                {detail.levelOptions.map((lv) => (
                  <option key={lv.code} value={lv.code}>
                    {lv.code} · {lv.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1.5 text-xs font-bold text-slate-700">
              <span>Ghi chú học thuật</span>
              <textarea
                rows={3}
                value={academicNotes}
                onChange={(e) => setAcademicNotes(e.target.value)}
                disabled={!canManageGoals || savingGoal}
                placeholder="Ghi nhận kỹ năng cần kèm thêm hoặc lộ trình mục tiêu..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-800 disabled:cursor-not-allowed disabled:opacity-70"
              />
            </label>

            {student.goalUpdatedAt && (
              <p className="text-[11px] text-slate-500">
                Cập nhật gần nhất: {formatDateTime(student.goalUpdatedAt)}
                {student.goalUpdatedBy ? ` bởi ${student.goalUpdatedBy}` : ''}
              </p>
            )}

            {canManageGoals && (
              <button
                type="submit"
                disabled={savingGoal}
                className="inline-flex items-center gap-2 rounded-xl bg-[#da2527] px-4 py-2.5 text-xs font-bold text-white shadow-xs transition-colors hover:bg-rose-700 disabled:opacity-60"
              >
                <Save className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{savingGoal ? 'Đang lưu...' : 'Lưu mục tiêu & Ghi Audit'}</span>
              </button>
            )}
          </form>
        </section>
      )}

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
