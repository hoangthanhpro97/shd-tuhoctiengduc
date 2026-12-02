'use client';

import type { QuestionDisplayMode } from '@shd/contracts';
import { Plus, Trash2 } from 'lucide-react';
import type { EditableQuestion, EditorQuestionType } from '../../lib/exam-workflow';

const QUESTION_TYPE_LABELS: Record<EditorQuestionType, string> = {
  multiple_choice: 'Trắc nghiệm 1 đáp án (multiple_choice)',
  binary: 'Đúng / Sai (binary)',
  matching: 'Ghép nối tiêu đề / người nói (matching)',
  multiple_select: 'Chọn nhiều đáp án ĐÚNG chuẩn B2 (multiple_select)',
  fill_in_blank: 'Điền từ / Hậu tố ÖSD B2 (fill_in_blank)',
};

export function QuestionEditorCard({
  question,
  index,
  onChange,
  onDelete,
}: {
  question: EditableQuestion;
  index: number;
  onChange: (next: EditableQuestion) => void;
  onDelete: () => void;
}) {
  const isFill = question.questionType === 'fill_in_blank';
  const isMultiSelect = question.questionType === 'multiple_select';
  const selectedTokens = question.correctOption
    .split(/[,;]/u)
    .map((s) => s.trim())
    .filter(Boolean);

  function handleTypeChange(nextType: EditorQuestionType) {
    if (nextType === 'fill_in_blank') {
      onChange({
        ...question,
        questionType: nextType,
        options: [],
        displayMode: question.displayMode ?? 'inline',
        maxLength: question.maxLength ?? 24,
        normalizeRule: {
          trimWhitespace: true,
          caseInsensitive: true,
          ...question.normalizeRule,
        },
      });
      return;
    }

    if (nextType === 'binary') {
      const nextOpts =
        question.options.length === 2
          ? question.options
          : [
              { id: 'R', text: 'Richtig' },
              { id: 'F', text: 'Falsch' },
            ];
      onChange({
        ...question,
        questionType: nextType,
        options: nextOpts,
        correctOption: nextOpts.some((o) => o.id === question.correctOption)
          ? question.correctOption
          : nextOpts[0]!.id,
      });
      return;
    }

    const defaultOpts =
      question.options.length >= 2
        ? question.options
        : nextType === 'multiple_select'
          ? [
              { id: 'A', text: 'Aussage A' },
              { id: 'B', text: 'Aussage B' },
              { id: 'C', text: 'Aussage C' },
              { id: 'D', text: 'Aussage D' },
            ]
          : [
              { id: 'A', text: 'Lựa chọn A' },
              { id: 'B', text: 'Lựa chọn B' },
              { id: 'C', text: 'Lựa chọn C' },
            ];

    onChange({
      ...question,
      questionType: nextType,
      options: defaultOpts,
      correctOption:
        nextType === 'multiple_select'
          ? question.correctOption || `${defaultOpts[0]!.id},${defaultOpts[1]!.id}`
          : defaultOpts.some((o) => o.id === question.correctOption)
            ? question.correctOption
            : defaultOpts[0]!.id,
    });
  }

  function toggleMultiSelectOption(optId: string) {
    const nextSet = new Set(selectedTokens);
    if (nextSet.has(optId)) {
      nextSet.delete(optId);
    } else {
      nextSet.add(optId);
    }
    const sorted = [...nextSet].sort((a, b) => a.localeCompare(b));
    onChange({ ...question, correctOption: sorted.join(',') });
  }

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex h-7 items-center rounded-lg bg-slate-900 px-2.5 text-xs font-extrabold text-white">
            Câu #{index + 1} (Order {question.order})
          </span>
          <span className="font-mono text-xs text-slate-500">{question.id}</span>
          {question.order <= 2 && (
            <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 ring-1 ring-emerald-200">
              Preview SEO công khai
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={onDelete}
          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-bold text-slate-500 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700"
        >
          <Trash2 className="h-3.5 w-3.5" />
          <span>Xóa câu</span>
        </button>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-12">
        <div className="md:col-span-5">
          <label className="mb-1 block text-xs font-bold text-slate-700">Định dạng câu hỏi</label>
          <select
            value={question.questionType}
            onChange={(e) => handleTypeChange(e.target.value as EditorQuestionType)}
            className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold outline-none focus:border-[#da2527]"
          >
            {Object.entries(QUESTION_TYPE_LABELS).map(([val, label]) => (
              <option key={val} value={val}>
                {label}
              </option>
            ))}
          </select>
        </div>

        <div className="md:col-span-3">
          <label className="mb-1 block text-xs font-bold text-slate-700">Mã câu hỏi (ID)</label>
          <input
            value={question.id}
            onChange={(e) => onChange({ ...question, id: e.target.value })}
            className="h-10 w-full rounded-xl border border-slate-200 px-3 font-mono text-xs outline-none focus:border-[#da2527]"
          />
        </div>

        <div className="md:col-span-2">
          <label className="mb-1 block text-xs font-bold text-slate-700">Aufgabe / Teil</label>
          <input
            type="number"
            min={1}
            value={question.part}
            onChange={(e) => onChange({ ...question, part: Number(e.target.value) || 1 })}
            className="h-10 w-full rounded-xl border border-slate-200 px-3 text-xs font-bold outline-none focus:border-[#da2527]"
          />
        </div>

        <div className="md:col-span-2">
          <label className="mb-1 block text-xs font-bold text-slate-700">Điểm số</label>
          <input
            type="number"
            step="0.25"
            min="0.25"
            value={question.points}
            onChange={(e) => onChange({ ...question, points: Number(e.target.value) || 0.25 })}
            className="h-10 w-full rounded-xl border border-slate-200 px-3 text-xs font-extrabold outline-none focus:border-[#da2527]"
          />
          <div className="mt-1 flex gap-1">
            {[0.25, 0.5, 1, 2].map((pt) => (
              <button
                key={pt}
                type="button"
                onClick={() => onChange({ ...question, points: pt })}
                className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                  question.points === pt
                    ? 'bg-[#da2527] text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {pt}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="mt-3">
        <label className="mb-1 block text-xs font-bold text-slate-700">
          Nội dung câu hỏi (tiếng Đức)
        </label>
        <textarea
          rows={2}
          value={question.prompt}
          onChange={(e) => onChange({ ...question, prompt: e.target.value })}
          className="w-full rounded-xl border border-slate-200 p-3 text-sm outline-none focus:border-[#da2527]"
        />
      </div>

      {isFill ? (
        <div className="mt-4 space-y-4 rounded-xl border border-indigo-200 bg-indigo-50/50 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-extrabold uppercase tracking-wider text-indigo-800">
              Cấu hình chuyên biệt ÖSD B2 · Điền từ / Hậu tố (Đã tự ẩn danh sách Options A/B/C)
            </p>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">Kiểu hiển thị</label>
              <select
                value={question.displayMode ?? 'inline'}
                onChange={(e) =>
                  onChange({ ...question, displayMode: e.target.value as QuestionDisplayMode })
                }
                className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold outline-none focus:border-[#da2527]"
              >
                <option value="standard">standard (Ô tiêu chuẩn)</option>
                <option value="suffix">suffix (Điền đuôi từ ví dụ -ung)</option>
                <option value="inline">inline (Điền trực tiếp trong câu)</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">Độ dài tối đa (maxLength)</label>
              <input
                type="number"
                min={1}
                max={200}
                value={question.maxLength ?? ''}
                placeholder="3 hoặc 24"
                onChange={(e) =>
                  onChange({
                    ...question,
                    maxLength: e.target.value ? Number(e.target.value) : undefined,
                  })
                }
                className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold outline-none focus:border-[#da2527]"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">Đáp án chuẩn chính</label>
              <input
                value={question.correctOption}
                placeholder="ung / 18:45 / im"
                onChange={(e) => onChange({ ...question, correctOption: e.target.value })}
                className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 font-mono text-xs font-bold outline-none focus:border-[#da2527]"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">
                Các đáp án tương đương (dấu phẩy)
              </label>
              <input
                value={question.acceptedAnswers.join(', ')}
                placeholder="im, pro"
                onChange={(e) =>
                  onChange({
                    ...question,
                    acceptedAnswers: e.target.value
                      .split(',')
                      .map((s) => s.trim())
                      .filter(Boolean),
                  })
                }
                className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 font-mono text-xs outline-none focus:border-[#da2527]"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-4 text-xs font-semibold text-slate-700">
            <label className="inline-flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={question.normalizeRule.caseInsensitive ?? true}
                onChange={(e) =>
                  onChange({
                    ...question,
                    normalizeRule: { ...question.normalizeRule, caseInsensitive: e.target.checked },
                  })
                }
                className="h-4 w-4 accent-[#da2527]"
              />
              <span>caseInsensitive (Không phân biệt HOA/thường)</span>
            </label>
            <label className="inline-flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={question.normalizeRule.trimHyphen ?? false}
                onChange={(e) =>
                  onChange({
                    ...question,
                    normalizeRule: { ...question.normalizeRule, trimHyphen: e.target.checked },
                  })
                }
                className="h-4 w-4 accent-[#da2527]"
              />
              <span>trimHyphen (Bỏ dấu - ở đầu/cuối như -ung ↔ ung)</span>
            </label>
            <label className="inline-flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={question.normalizeRule.normalizeTimeOrNumber ?? false}
                onChange={(e) =>
                  onChange({
                    ...question,
                    normalizeRule: {
                      ...question.normalizeRule,
                      normalizeTimeOrNumber: e.target.checked,
                    },
                  })
                }
                className="h-4 w-4 accent-[#da2527]"
              />
              <span>normalizeTimeOrNumber (18.45 ↔ 18:45, 15,50 € ↔ 15.50 Euro)</span>
            </label>
          </div>
        </div>
      ) : (
        <div className="mt-4 space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
          <div className="flex items-center justify-between">
            <p className="text-xs font-extrabold uppercase tracking-wider text-slate-600">
              Danh sách lựa chọn &amp; Đáp án đúng
            </p>
            <button
              type="button"
              onClick={() => {
                const nextLetter = String.fromCharCode(65 + question.options.length);
                onChange({
                  ...question,
                  options: [
                    ...question.options,
                    { id: nextLetter, text: `Lựa chọn ${nextLetter}` },
                  ],
                });
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-bold text-slate-700 hover:bg-slate-100"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Thêm option</span>
            </button>
          </div>

          <div className="space-y-2">
            {question.options.map((opt, optIdx) => {
              const checked = isMultiSelect
                ? selectedTokens.includes(opt.id)
                : question.correctOption === opt.id;
              return (
                <div key={`${opt.id}-${optIdx}`} className="flex items-center gap-2">
                  {isMultiSelect ? (
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleMultiSelectOption(opt.id)}
                      className="h-4 w-4 accent-[#da2527]"
                      title="Tick các đáp án đúng"
                    />
                  ) : (
                    <input
                      type="radio"
                      name={`correct-${question.id}-${index}`}
                      checked={checked}
                      onChange={() => onChange({ ...question, correctOption: opt.id })}
                      className="h-4 w-4 accent-[#da2527]"
                      title="Chọn đáp án đúng"
                    />
                  )}
                  <input
                    value={opt.id}
                    onChange={(e) => {
                      const nextOpts = question.options.map((o, i) =>
                        i === optIdx ? { ...o, id: e.target.value } : o,
                      );
                      onChange({ ...question, options: nextOpts });
                    }}
                    className="h-9 w-16 rounded-lg border border-slate-200 bg-white px-2 text-center font-mono text-xs font-bold outline-none focus:border-[#da2527]"
                  />
                  <input
                    value={opt.text}
                    onChange={(e) => {
                      const nextOpts = question.options.map((o, i) =>
                        i === optIdx ? { ...o, text: e.target.value } : o,
                      );
                      onChange({ ...question, options: nextOpts });
                    }}
                    className="h-9 flex-1 rounded-lg border border-slate-200 bg-white px-3 text-xs outline-none focus:border-[#da2527]"
                  />
                  {question.options.length > 2 && (
                    <button
                      type="button"
                      onClick={() =>
                        onChange({
                          ...question,
                          options: question.options.filter((_, i) => i !== optIdx),
                        })
                      }
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          <p className="text-xs text-slate-600">
            Đáp án đúng đang chọn:{' '}
            <strong className="font-mono text-[#da2527]">{question.correctOption || '(chưa chọn)'}</strong>
          </p>
        </div>
      )}

      <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
        <div>
          <label className="mb-1 block text-xs font-bold text-slate-700">
            Trích dẫn bằng chứng (citation)
          </label>
          <input
            value={question.citation}
            onChange={(e) => onChange({ ...question, citation: e.target.value })}
            placeholder="Đoạn 2 / Audio 01:15..."
            className="h-9 w-full rounded-xl border border-slate-200 px-3 text-xs outline-none focus:border-[#da2527]"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-bold text-slate-700">
            Giải thích bẫy tư duy (trapExplanationVi)
          </label>
          <input
            value={question.trapExplanationVi}
            onChange={(e) => onChange({ ...question, trapExplanationVi: e.target.value })}
            placeholder="Phân tích bẫy paraphrase và đáp án nhiễu..."
            className="h-9 w-full rounded-xl border border-slate-200 px-3 text-xs outline-none focus:border-[#da2527]"
          />
        </div>
      </div>

      <div className="mt-3">
        <label className="mb-1 block text-xs font-bold text-slate-700">
          Hiển thị công khai cho SEO ở Câu 1–2 (`publicExplanation`)
        </label>
        <input
          value={question.publicExplanation}
          onChange={(e) => onChange({ ...question, publicExplanation: e.target.value })}
          placeholder={
            question.order <= 2
              ? 'Nhập đoạn tóm tắt hiển thị công khai trên Google / Preview...'
              : 'Chỉ dùng làm preview công khai ở Câu 1–2 (các câu sau sẽ giữ riêng tư sau khi mở khóa)'
          }
          className="h-9 w-full rounded-xl border border-slate-200 px-3 text-xs outline-none focus:border-[#da2527]"
        />
      </div>
    </div>
  );
}
