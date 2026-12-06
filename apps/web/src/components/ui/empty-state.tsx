import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: {
  icon?: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col items-center justify-center px-6 py-12 text-center", className)}>
      {icon ? (
        <span className="grid size-11 place-items-center rounded-2xl bg-primary-soft text-primary">{icon}</span>
      ) : null}
      <h3 className="mt-3 text-[15px] font-extrabold tracking-tight">{title}</h3>
      <p className="mt-1 max-w-sm text-[12.5px] font-medium leading-relaxed text-ink-3">{description}</p>
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}
