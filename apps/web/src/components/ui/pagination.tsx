"use client";

import { cn } from "@/lib/utils";
import { IconChevronRight } from "./icons";

export function Pagination({
  page,
  pageCount,
  total,
  pageSize,
  onChange,
}: {
  page: number;
  pageCount: number;
  total: number;
  pageSize: number;
  onChange: (page: number) => void;
}) {
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, total);

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line-soft px-4 py-3">
      <p className="text-[11.5px] font-medium text-ink-3">
        Showing <b className="text-ink-2">{from}</b>–<b className="text-ink-2">{to}</b> of{" "}
        <b className="text-ink-2">{total}</b>
      </p>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => onChange(page - 1)}
          disabled={page <= 1}
          className="inline-flex h-8 items-center rounded-lg border border-line bg-card px-2.5 text-[11.5px] font-bold text-ink-2 transition-colors hover:bg-line-soft disabled:pointer-events-none disabled:opacity-40"
        >
          Previous
        </button>
        {Array.from({ length: pageCount }, (_, index) => index + 1).map((entry) => (
          <button
            key={entry}
            type="button"
            onClick={() => onChange(entry)}
            aria-current={entry === page ? "page" : undefined}
            className={cn(
              "size-8 rounded-lg text-[11.5px] font-bold transition-colors",
              entry === page
                ? "bg-primary text-on-primary"
                : "border border-line bg-card text-ink-2 hover:bg-line-soft"
            )}
          >
            {entry}
          </button>
        ))}
        <button
          type="button"
          onClick={() => onChange(page + 1)}
          disabled={page >= pageCount}
          className="inline-flex h-8 items-center gap-0.5 rounded-lg border border-line bg-card px-2.5 text-[11.5px] font-bold text-ink-2 transition-colors hover:bg-line-soft disabled:pointer-events-none disabled:opacity-40"
        >
          Next
          <IconChevronRight className="size-3" />
        </button>
      </div>
    </div>
  );
}
