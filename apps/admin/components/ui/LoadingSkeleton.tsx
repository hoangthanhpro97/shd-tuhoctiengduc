export interface LoadingSkeletonProps {
  lines?: number;
  className?: string;
}

export function LoadingSkeleton({ lines = 3, className = '' }: LoadingSkeletonProps) {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Đang tải dữ liệu"
      className={`animate-pulse space-y-2.5 rounded-2xl border border-slate-200 bg-white p-5 ${className}`.trim()}
    >
      {Array.from({ length: Math.max(1, lines) }, (_, idx) => (
        <div
          key={idx}
          className={`h-3.5 rounded-lg bg-slate-200/80 ${
            idx === lines - 1 && lines > 1 ? 'w-2/3' : 'w-full'
          }`}
        />
      ))}
    </div>
  );
}

export function TableLoadingSkeleton({
  rows = 5,
  columns = 5,
}: {
  rows?: number;
  columns?: number;
}) {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Đang tải bảng dữ liệu"
      className="animate-pulse overflow-hidden rounded-2xl border border-slate-200 bg-white"
    >
      <div className="border-b border-slate-200 bg-slate-50 px-4 py-3">
        <div className="h-4 w-1/3 rounded bg-slate-200" />
      </div>
      <div className="divide-y divide-slate-100">
        {Array.from({ length: Math.max(1, rows) }, (_, rIdx) => (
          <div key={rIdx} className="grid gap-4 px-4 py-3.5" style={{ gridTemplateColumns: `repeat(${Math.max(1, columns)}, minmax(0, 1fr))` }}>
            {Array.from({ length: Math.max(1, columns) }, (_, cIdx) => (
              <div key={cIdx} className="h-3.5 rounded bg-slate-200/75" />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
