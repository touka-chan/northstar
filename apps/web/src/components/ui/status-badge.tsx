import { cn } from "@/lib/utils";

/**
 * Generic status badge for any document or master-record state.
 * Keeps the SRS §8.2 colour language: green = done, blue = approved/info,
 * amber = partial/in-progress, red = rejected/overdue, gray = draft/closed.
 */
function toneFor(status: string): string {
  const value = status.toLowerCase();
  if (/out of stock/.test(value)) return "bg-danger-soft text-danger";
  if (/low stock/.test(value)) return "bg-warning-soft text-warning";
  if (/in stock/.test(value)) return "bg-success-soft text-success";
  if (/(rejected|overdue|void|cancel|inactive|failed|error|missing)/.test(value)) {
    return "bg-danger-soft text-danger";
  }
  if (/(received|approved|paid|posted|active|fulfilled|complete|resolved|closed)/.test(value)) {
    return value.includes("closed") ? "bg-line-soft text-ink-2" : "bg-success-soft text-success";
  }
  if (/(partial|transit|progress|counting|review|hold|scheduled|pending|disputed)/.test(value)) {
    return "bg-warning-soft text-warning";
  }
  if (/(submitted|issued|confirmed|sent|open|in stock)/.test(value)) {
    return value.includes("submitted") ? "bg-peach text-primary" : "bg-info-soft text-info";
  }
  return "bg-line-soft text-ink-2";
}

export function StatusBadge({
  status,
  size = "md",
  className,
}: {
  status: string;
  size?: "sm" | "md";
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full font-bold",
        size === "md" ? "h-[26px] px-2.5 text-xs" : "h-5 px-2 text-[10.5px]",
        toneFor(status),
        className
      )}
    >
      <span className="size-1.5 rounded-full bg-current" aria-hidden="true" />
      {status}
    </span>
  );
}
