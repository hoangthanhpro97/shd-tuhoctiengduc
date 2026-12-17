'use client';

import { ArrowRight, Layers, Sparkles } from 'lucide-react';
import Link from 'next/link';
import type {
  PqlHotSampleRow,
  PqlSegmentSummaryItem,
  ProfileRichnessSummary,
} from '../../lib/server/pql-analytics-service';
import { EmptyState, StatusBadge } from '../ui';

export function LearnerPqlPanel({
  profileRichness,
  pqlSummary,
  isTeacher = false,
  isReadOnlyAuditor,
}: {
  profileRichness?: ProfileRichnessSummary;
  pqlSummary?: {
    totalEvaluated: number;
    hotPqlCount: number;
    warmPqlCount: number;
    nurtureCount: number;
    segments: PqlSegmentSummaryItem[];
    topHotPqlSamples: PqlHotSampleRow[];
  };
  isTeacher?: boolean;
  isReadOnlyAuditor: boolean;
}) {
  if (isTeacher) return null;
  if (!profileRichness && !pqlSummary) return null;

  return (
    <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
      {/* 4-Layer Data Asset Richness */}
      {profileRichness && (
        <section
          aria-label="Tài sản dữ liệu và độ giàu hồ sơ 4 lớp"
          className="space-y-4 rounded-lg border border-[#E5E7EB] bg-white p-5 lg:col-span-5"
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h3 className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#111827]">
                <Layers className="h-4 w-4 text-[#DA2527]" aria-hidden="true" />
                <span>Độ giàu Hồ sơ Dữ liệu 4 Lớp</span>
              </h3>
              <p className="mt-0.5 text-xs text-[#6B7280]">
                Đo độ đầy đủ 4 tầng dữ liệu trên {profileRichness.totalProfiles} hồ sơ định danh.
              </p>
            </div>
            <span className="rounded-md border border-[#E5E7EB] bg-[#FAFAFA] px-2.5 py-1 text-xs font-bold text-[#111827] tabular-nums">
              TB: {profileRichness.avgRichnessPercent ?? 0}%
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] p-3">
              <p className="text-[11px] font-medium text-[#6B7280]">Hồ sơ đủ 4/4 lớp</p>
              <p className="mt-1 text-lg font-bold text-emerald-700 tabular-nums">
                {profileRichness.full4LayerCount.toLocaleString('vi-VN')}
              </p>
            </div>
            <div className="rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] p-3">
              <p className="text-[11px] font-medium text-[#6B7280]">Tỷ lệ đạt chuẩn 4/4</p>
              <p className="mt-1 text-lg font-bold text-[#111827] tabular-nums">
                {profileRichness.full4LayerRatePct ?? 0}%
              </p>
            </div>
          </div>

          <div className="space-y-2.5 border-t border-[#E5E7EB] pt-3">
            {profileRichness.layers.map((layer) => (
              <div key={layer.key} className="space-y-1 text-xs">
                <div className="flex items-center justify-between tabular-nums">
                  <span className="font-medium text-[#374151]">{layer.label}</span>
                  <span className="font-semibold text-[#111827]">
                    {layer.count}/{profileRichness.totalProfiles} ({layer.pct ?? 0}%)
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full bg-[#111827]"
                    style={{ width: `${Math.min(100, layer.pct ?? 0)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Explainable Rule-based PQL Engine */}
      {pqlSummary && (
        <section
          aria-label="Bộ chấm điểm PQL tự động giải thích được"
          className="space-y-4 rounded-lg border border-[#E5E7EB] bg-white p-5 lg:col-span-7"
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h3 className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#111827]">
                <Sparkles className="h-4 w-4 text-[#DA2527]" aria-hidden="true" />
                <span>Bộ Chấm điểm PQL Tự động (Rule-based, Giải thích được)</span>
              </h3>
              <p className="mt-0.5 text-xs text-[#6B7280]">
                Phân loại 4 nhóm hành động tư vấn &amp; học tập kèm đường dẫn drill-down sang Danh bạ Học viên &amp; Lead CRM.
              </p>
            </div>
            <div className="flex items-center gap-1.5 text-xs tabular-nums">
              <StatusBadge dot tone="danger" label={`Hot PQL: ${pqlSummary.hotPqlCount}`} />
              <StatusBadge dot tone="warning" label={`Warm: ${pqlSummary.warmPqlCount}`} />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {pqlSummary.segments
              .filter((seg) => seg.key !== 'general_nurture' || seg.count > 0)
              .map((seg) => (
                <div
                  key={seg.key}
                  className="flex flex-col justify-between rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] p-3"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-semibold text-[#111827]">{seg.label}</p>
                      <span className="rounded bg-white px-2 py-0.5 text-xs font-bold text-[#DA2527] ring-1 ring-[#E5E7EB] tabular-nums">
                        {seg.count} ({seg.hotCount} Hot)
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] font-medium text-indigo-700">
                      Gợi ý: {seg.recommendedProgram}
                    </p>
                    <p className="mt-1 text-[11px] text-[#6B7280]">{seg.description}</p>
                  </div>

                  {!isReadOnlyAuditor && (
                    <div className="mt-2.5 flex items-center gap-3 border-t border-[#E5E7EB] pt-2 text-[11px] font-semibold">
                      <Link
                        href={seg.drilldownStudentsHref}
                        className="inline-flex items-center gap-0.5 text-[#111827] hover:text-[#DA2527]"
                      >
                        <span>Học viên</span>
                        <ArrowRight className="h-3 w-3" aria-hidden="true" />
                      </Link>
                      <Link
                        href={seg.drilldownLeadsHref}
                        className="inline-flex items-center gap-0.5 text-[#DA2527] hover:underline"
                      >
                        <span>Lead CRM</span>
                        <ArrowRight className="h-3 w-3" aria-hidden="true" />
                      </Link>
                    </div>
                  )}
                </div>
              ))}
          </div>

          {pqlSummary.topHotPqlSamples.length === 0 ? (
            <EmptyState
              title="Chưa có hồ sơ đạt ngưỡng PQL cao"
              description="Khi học viên hoàn thành bài thi và để lại mục tiêu/hành vi học rõ ràng, hệ thống sẽ chấm điểm PQL tự động."
            />
          ) : (
            <div className="overflow-x-auto rounded-lg border border-[#E5E7EB]">
              <table className="min-w-full divide-y divide-[#E5E7EB] text-left text-xs">
                <thead className="bg-[#FAFAFA] text-[11px] font-semibold uppercase tracking-wide text-[#6B7280]">
                  <tr>
                    <th className="px-3 py-2">Mã HV</th>
                    <th className="px-3 py-2">Nhóm PQL &amp; Gợi ý</th>
                    <th className="px-3 py-2 text-right">Điểm PQL</th>
                    <th className="px-3 py-2">Lý do giải thích</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E7EB] bg-white">
                  {pqlSummary.topHotPqlSamples.slice(0, 5).map((item) => (
                    <tr key={item.learnerId} className="hover:bg-[#FAFAFA]">
                      <td className="whitespace-nowrap px-3 py-2 font-mono font-semibold text-[#111827]">
                        {item.studentCode}
                      </td>
                      <td className="px-3 py-2">
                        <p className="font-semibold text-[#111827]">{item.segmentLabel}</p>
                        <p className="text-[11px] text-[#6B7280]">{item.recommendedProgram}</p>
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-right font-bold text-[#DA2527] tabular-nums">
                        {item.pqlScore}/100 ({item.richnessPercent}%)
                      </td>
                      <td className="px-3 py-2 text-[11px] text-[#374151]">
                        {item.reasons.join(' · ')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
