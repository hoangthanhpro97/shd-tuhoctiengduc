'use client';

import {
  Activity,
  CheckCircle2,
  Flame,
  TrendingUp,
  Users,
} from 'lucide-react';
import Link from 'next/link';
import { canAccessRoute, type AdminUser } from '../lib/roles';
import type { DashboardKpiData } from '../lib/server/kpi-service';

export function DashboardClient({
  data,
  user,
}: {
  data: DashboardKpiData;
  user: AdminUser;
}) {
  const maxFunnelCount = Math.max(1, data.funnel[0]?.count ?? 1);
  const canViewLeads = canAccessRoute(user.role, 'leads');

  const kpiCards = [
    {
      label: 'Tổng lượt làm bài',
      value: data.kpis.totalAttempts.toLocaleString('vi-VN'),
      sub: `${data.kpis.realDbAttempts} lượt thực trên Neon DB`,
      icon: Activity,
      tone: 'bg-sky-50 text-sky-700',
    },
    {
      label: 'Tỷ lệ hoàn thành',
      value: `${data.kpis.completionRatePct}%`,
      sub: 'Nộp bài & chấm điểm hoàn tất',
      icon: CheckCircle2,
      tone: 'bg-emerald-50 text-emerald-700',
    },
    {
      label: 'Tổng Lead thu được',
      value: data.kpis.totalLeads.toLocaleString('vi-VN'),
      sub: `${data.kpis.syncedCrmCount} Lead đã đẩy One Center CRM`,
      icon: Users,
      tone: 'bg-amber-50 text-amber-700',
    },
    {
      label: 'Hot Lead Nghề / §18b',
      value: data.kpis.hotProgramLeads.toLocaleString('vi-VN'),
      sub: 'Sẵn sàng tư vấn Du học nghề & §18b',
      icon: Flame,
      tone: 'bg-rose-50 text-[#da2527]',
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-[#da2527]">
            Tổng quan vận hành · Neon PostgreSQL
          </p>
          <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
            Dashboard KPI, Phễu SEO &amp; Bẫy Tư Duy
          </h1>
        </div>
        {canViewLeads && (
          <Link
            href="/leads"
            className="inline-flex items-center gap-2 rounded-xl bg-[#da2527] px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-[#b81e20]"
          >
            <TrendingUp className="h-4 w-4" />
            <span>Mở Lead CRM &amp; Đồng bộ</span>
          </Link>
        )}
      </div>

      {/* 4 KPI Cards */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {kpiCards.map((card) => {
          const Icon = card.icon;
          return (
            <article
              key={card.label}
              className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-bold text-slate-500">{card.label}</p>
                  <p className="mt-2 text-3xl font-black tracking-tight text-slate-900">
                    {card.value}
                  </p>
                </div>
                <span className={`flex h-10 w-10 items-center justify-center rounded-xl ${card.tone}`}>
                  <Icon className="h-5 w-5" />
                </span>
              </div>
              <p className="mt-3 text-xs font-medium text-slate-500">{card.sub}</p>
            </article>
          );
        })}
      </section>

      {/* Conversion Funnel & Provider Distribution */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs lg:col-span-7">
          <div className="mb-5 flex items-center justify-between">
            <div>
              <h2 className="text-lg font-extrabold text-slate-900">
                Phễu chuyển đổi SEO → One Center CRM
              </h2>
              <p className="text-xs text-slate-500">
                Theo dõi hiệu suất từ lượt học viên vào làm đề miễn phí đến khi chốt Hot Lead.
              </p>
            </div>
          </div>

          <div className="space-y-4">
            {data.funnel.map((stage, index) => {
              const barPct = Math.max(8, Math.round((stage.count / maxFunnelCount) * 100));
              const colors = [
                'bg-slate-800',
                'bg-sky-600',
                'bg-emerald-600',
                'bg-amber-500',
                'bg-[#da2527]',
              ];
              return (
                <div key={stage.label} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span className="text-slate-700">
                      {index + 1}. {stage.label}
                    </span>
                    <span className="text-slate-900">
                      {stage.count.toLocaleString('vi-VN')}{' '}
                      <span className="ml-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-extrabold text-[#da2527]">
                        {stage.conversionPct}%
                      </span>
                    </span>
                  </div>
                  <div className="h-3 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${colors[index] ?? 'bg-[#da2527]'}`}
                      style={{ width: `${barPct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs lg:col-span-5">
          <h2 className="text-lg font-extrabold text-slate-900">
            Phân bổ theo chuẩn khảo thí
          </h2>
          <p className="text-xs text-slate-500">
            Tỷ trọng lượt làm bài &amp; năng lực kho đề hiện có.
          </p>

          <div className="mt-5 space-y-4">
            {data.distribution.map((item) => (
              <div
                key={item.label}
                className="rounded-xl border border-slate-100 bg-slate-50/70 p-3.5"
              >
                <div className="flex items-center justify-between text-xs font-bold">
                  <span className="text-slate-900">{item.label}</span>
                  <span className="text-slate-600">
                    {item.attempts} lượt ({item.sharePct}%)
                  </span>
                </div>
                <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-200">
                  <div
                    className={`h-full rounded-full ${item.toneClass}`}
                    style={{ width: `${Math.max(4, item.sharePct)}%` }}
                  />
                </div>
                <p className="mt-1.5 text-[11px] font-medium text-slate-500">{item.bankCount}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Top Most Missed Questions */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-extrabold text-slate-900">
              Top câu hỏi học viên hay sai nhất (Phân tích Bẫy Tư Duy)
            </h2>
            <p className="text-xs text-slate-500">
              Tổng hợp từ kết quả chấm điểm thực trong bảng <code className="rounded bg-slate-100 px-1 py-0.5">result_item_scores</code> (bảo toàn đáp án kín).
            </p>
          </div>
        </div>

        {data.topWrongQuestions.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-6 text-center text-sm text-slate-500">
            Chưa phát sinh câu trả lời sai trong bảng <code className="font-mono text-xs">result_item_scores</code>. Khi học viên nộp bài trên Web Tự Học, thống kê sẽ tự động cập nhật tại đây.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-bold uppercase tracking-wider text-slate-400">
                  <th className="py-3 pr-4">Đề thi &amp; Kỹ năng</th>
                  <th className="py-3 pr-4">Mã câu &amp; Nội dung</th>
                  <th className="py-3 pr-4 text-right">Lượt chấm</th>
                  <th className="py-3 pr-4 text-right">Số lượt sai</th>
                  <th className="py-3 text-right">Tỷ lệ sai</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.topWrongQuestions.map((row) => (
                  <tr key={`${row.examSlug}-${row.sourceQuestionId}`} className="hover:bg-slate-50/70">
                    <td className="py-3 pr-4 align-top">
                      <span className="inline-block rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-700">
                        {row.skill}
                      </span>
                      <p className="mt-1 text-xs font-bold text-slate-800">{row.examSlug}</p>
                      <p className="text-[11px] text-slate-500">{row.sectionTitle}</p>
                    </td>
                    <td className="max-w-md py-3 pr-4 align-top">
                      <p className="text-xs font-extrabold text-[#da2527]">{row.sourceQuestionId}</p>
                      <p className="mt-0.5 line-clamp-2 text-xs text-slate-700">{row.promptText}</p>
                    </td>
                    <td className="py-3 pr-4 text-right align-top font-semibold text-slate-700">
                      {row.attemptCount}
                    </td>
                    <td className="py-3 pr-4 text-right align-top font-bold text-slate-900">
                      {row.wrongCount}
                    </td>
                    <td className="py-3 text-right align-top">
                      <span className="inline-flex rounded-full bg-rose-50 px-2.5 py-0.5 text-xs font-extrabold text-[#da2527]">
                        {row.wrongRatePct}%
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
