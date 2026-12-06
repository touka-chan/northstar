import { cn } from "@/lib/utils";

export function Skeleton({ className }: { className?: string }) {
  return <span aria-hidden="true" className={cn("block animate-pulse rounded-lg bg-line-soft", className)} />;
}

export function SkeletonTable({ rows = 6, columns = 5 }: { rows?: number; columns?: number }) {
  return (
    <div className="card overflow-hidden" aria-hidden="true">
      <div className="flex items-center justify-between gap-3 px-5 py-4">
        <Skeleton className="h-5 w-44" />
        <Skeleton className="h-9 w-52" />
      </div>
      <div className="border-t border-line-soft">
        {Array.from({ length: rows }, (_, row) => (
          <div key={row} className="flex items-center gap-4 border-b border-line-soft px-5 py-3.5 last:border-b-0">
            {Array.from({ length: columns }, (_, column) => (
              <Skeleton key={column} className={cn("h-4", column === 0 ? "w-28" : "w-full max-w-40")} />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
