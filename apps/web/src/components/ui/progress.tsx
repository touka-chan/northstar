import { cn } from "@/lib/utils";

const TONES = {
  primary: "bg-primary",
  success: "bg-success",
  warning: "bg-warning",
  danger: "bg-danger",
} as const;

export function ProgressBar({
  value,
  max = 100,
  tone = "primary",
  label,
  showPercent = true,
  className,
}: {
  value: number;
  max?: number;
  tone?: keyof typeof TONES;
  label: string;
  showPercent?: boolean;
  className?: string;
}) {
  const pct = max <= 0 ? 0 : Math.min(100, Math.round((value / max) * 100));
  return (
    <span className={cn("flex items-center gap-2", className)}>
      <span
        role="progressbar"
        aria-label={label}
        aria-valuenow={pct}
        aria-valuemin={0}
        aria-valuemax={100}
        className="h-1.5 w-16 shrink-0 overflow-hidden rounded-full bg-line-soft"
      >
        <span className={cn("block h-full rounded-full", TONES[tone])} style={{ width: `${pct}%` }} />
      </span>
      {showPercent ? <span className="text-[10.5px] font-bold text-ink-3">{pct}%</span> : null}
    </span>
  );
}
