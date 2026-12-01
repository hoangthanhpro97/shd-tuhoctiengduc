'use client';

import { BookOpen, Clock3, Database, FileJson, Search } from 'lucide-react';
import { useState } from 'react';
import type { AdminExamCatalogSummary } from '../lib/server/exams-catalog-service';

export function ExamsCatalogClient({ catalog }: { catalog: AdminExamCatalogSummary }) {
  const [query, setQuery] = useState('');
  const [storageFilter, setStorageFilter] = useState<'all' | 'Seeded DB' | 'JSON Fallback'>('all');

  const filtered = catalog.items.filter((exam) => {
    if (storageFilter !== 'all' && exam.storageStatus !== storageFilter) return false;
    if (query.trim()) {
      const needle = query.trim().toLowerCase();
      return (
        exam.slug.toLowerCase().includes(needle) ||
        exam.title.toLowerCase().includes(needle) ||
        exam.providerFormat.toLowerCase().includes(needle)
      );
    }
    return true;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-[#da2527]">
            Ngân hàng Đề (Chế độ Chỉ đọc)
          </p>
          <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
            Tổng quan 37 bộ đề ÖSD &amp; Goethe
          </h1>
        </div>

        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs font-bold text-amber-900">
          Đợt 2: Soạn đề No-Code, duyệt 4 bước &amp; Upload Audio R2
        </div>
      </div>

      {/* Summary Cards */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-bold text-slate-500">Tổng số bộ đề</p>
          <p className="mt-1.5 text-2xl font-black text-slate-900">{catalog.totalExams}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-bold text-slate-500">Lưu trên Neon DB (Seeded DB)</p>
          <p className="mt-1.5 text-2xl font-black text-emerald-700">{catalog.seededCount}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-bold text-slate-500">Chạy JSON Fallback</p>
          <p className="mt-1.5 text-2xl font-black text-amber-700">{catalog.jsonFallbackCount}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-bold text-slate-500">Tổng số câu hỏi</p>
          <p className="mt-1.5 text-2xl font-black text-slate-900">
            {catalog.totalQuestions.toLocaleString('vi-VN')}
          </p>
        </div>
      </section>

      {/* Filters */}
      <section className="grid grid-cols-1 gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:grid-cols-12">
        <div className="relative sm:col-span-8">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Tìm theo slug, tiêu đề hoặc chuẩn thi (ÖSD / Goethe)..."
            className="h-10 w-full rounded-xl border border-slate-200 pl-9 pr-3 text-sm outline-none focus:border-[#da2527]"
          />
        </div>
        <div className="sm:col-span-4">
          <select
            aria-label="Lọc trạng thái lưu trữ"
            value={storageFilter}
            onChange={(e) =>
              setStorageFilter(e.target.value as 'all' | 'Seeded DB' | 'JSON Fallback')
            }
            className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-medium outline-none focus:border-[#da2527]"
          >
            <option value="all">Tất cả trạng thái DB</option>
            <option value="Seeded DB">Seeded DB</option>
            <option value="JSON Fallback">JSON Fallback</option>
          </select>
        </div>
      </section>

      {/* Catalog Table */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[780px] text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <th className="px-4 py-3">Bộ đề</th>
                <th className="px-4 py-3">Chuẩn thi</th>
                <th className="px-4 py-3">Cấp độ</th>
                <th className="px-4 py-3">Số câu (Lesen / Hören)</th>
                <th className="px-4 py-3">Thời lượng</th>
                <th className="px-4 py-3">Trạng thái lưu</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((exam) => (
                <tr key={exam.slug} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <BookOpen className="h-4 w-4 shrink-0 text-slate-400" />
                      <div>
                        <p className="font-bold text-slate-900">{exam.title}</p>
                        <p className="font-mono text-xs text-slate-500">{exam.slug}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3 font-semibold text-slate-700">{exam.providerFormat}</td>
                  <td className="px-4 py-3">
                    <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-extrabold text-slate-800">
                      {exam.cefrLevel}
                    </span>
                  </td>
                  <td className="px-4 py-3 font-mono text-xs text-slate-700">
                    <strong>{exam.totalQuestions} câu</strong> (L: {exam.lesenCount} · H:{' '}
                    {exam.hoerenCount})
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600">
                    <span className="inline-flex items-center gap-1">
                      <Clock3 className="h-3.5 w-3.5 text-slate-400" />
                      <span>{exam.durationMinutes} phút</span>
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    {exam.storageStatus === 'Seeded DB' ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-bold text-emerald-700 ring-1 ring-emerald-200">
                        <Database className="h-3 w-3" />
                        <span>Seeded DB</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-bold text-amber-800 ring-1 ring-amber-200">
                        <FileJson className="h-3 w-3" />
                        <span>JSON Fallback</span>
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
