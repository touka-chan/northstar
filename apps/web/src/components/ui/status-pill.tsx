import { cn } from "@/lib/utils";
import type { PoStatus } from "@/lib/data";

/**
 * Transaction status pill. The mapping mirrors the SRS §8.2 state machines:
 * Draft/Submitted/Approved → flow states; Received/Closed → terminal; etc.
 */
const STATUS_STYLES: Record<PoStatus, string> = {
  Draft: "bg-line-soft text-ink-2",
  Submitted: "bg-peach text-primary",
  Approved: "bg-info-soft text-info",
  "Partially Received": "bg-warning-soft text-warning",
  Received: "bg-success-soft text-success",
  Closed: "bg-line-soft text-ink-2",
  Rejected: "bg-danger-soft text-danger",
  Overdue: "bg-danger-soft text-danger",
};

export function StatusPill({
  status,
  size = "md",
  className,
}: {
  status: PoStatus;
  size?: "sm" | "md";
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full font-bold",
        size === "md" ? "h-[26px] px-2.5 text-xs" : "h-5 px-2 text-[10.5px]",
        STATUS_STYLES[status],
        className
      )}
    >
      <span className="size-1.5 rounded-full bg-current" aria-hidden="true" />
      {status}
    </span>
  );
}

/** Initial-avatar tone mapping shared by tables and lists. */
export const AVATAR_TONE = {
  orange: "bg-primary-soft text-primary",
  purple: "bg-accent-soft text-accent",
  blue: "bg-info-soft text-info",
  green: "bg-success-soft text-success",
  gray: "bg-line-soft text-ink-2",
} as const;
