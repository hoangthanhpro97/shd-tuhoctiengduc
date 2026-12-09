import { Inbox } from 'lucide-react';
import type { ReactNode } from 'react';

export interface EmptyStateProps {
  title: string;
  description?: string;
  icon?: ReactNode;
  action?: ReactNode;
  className?: string;
}

export function EmptyState({
  title,
  description,
  icon,
  action,
  className = '',
}: EmptyStateProps) {
  return (
    <div
      className={`flex flex-col items-center justify-center rounded-lg border border-dashed border-[#E5E7EB] bg-[#FAFAFA]/60 px-6 py-10 text-center ${className}`.trim()}
    >
      <div className="flex h-10 w-10 items-center justify-center rounded-full border border-[#E5E7EB] bg-white text-[#6B7280]">
        {icon ?? <Inbox className="h-4 w-4" aria-hidden="true" />}
      </div>
      <h3 className="mt-3 text-sm font-semibold text-[#111827]">{title}</h3>
      {description && <p className="mt-1.5 max-w-md text-xs leading-relaxed text-[#6B7280]">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
