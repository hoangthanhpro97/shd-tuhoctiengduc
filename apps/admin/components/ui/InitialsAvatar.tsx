export function getNameInitials(name: string): string {
  const cleaned = name
    .replace(/\([^)]*\)/gu, ' ')
    .replace(/\*+/gu, '')
    .trim();
  const parts = cleaned
    .split(/\s+/u)
    .map((p) => p.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ''))
    .filter(Boolean);
  if (parts.length === 0) return 'SH';
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ''}${parts[parts.length - 1]![0] ?? ''}`.toUpperCase();
}

/**
 * Neutral gray initials avatar matching Linear / HubSpot Minimal Enterprise UI.
 */
export function InitialsAvatar({
  name,
  size = 'sm',
  className = '',
}: {
  name: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}) {
  const sizeClass =
    size === 'lg'
      ? 'h-12 w-12 text-sm'
      : size === 'md'
        ? 'h-9 w-9 text-xs'
        : 'h-8 w-8 text-[11px]';

  return (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 items-center justify-center rounded-full bg-slate-200/80 font-semibold text-[#111827] ${sizeClass} ${className}`.trim()}
    >
      {getNameInitials(name)}
    </span>
  );
}
