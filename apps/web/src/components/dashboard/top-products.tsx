import Link from "next/link";
import { cn } from "@/lib/utils";
import { formatInt, formatPHP0 } from "@/lib/format";
import { topProducts, topProductsStats } from "@/lib/data";
import { AVATAR_TONE } from "@/components/ui/status-pill";
import { IconArrowUpRight } from "@/components/ui/icons";

const TILE = AVATAR_TONE;

export function TopProducts({ className }: { className?: string }) {
  return (
    <article className={cn("card p-5", className)}>
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-[16px] font-extrabold tracking-tight">Top Products — 7 Days</h2>
        <Link
          href="/reports/products"
          aria-label="Open full product report"
          className="grid size-8 shrink-0 place-items-center rounded-full text-ink-4 transition-colors hover:bg-line-soft hover:text-ink"
        >
          <IconArrowUpRight className="size-4" />
        </Link>
      </div>

      <ul className="mt-2">
        {topProducts.map((p) => (
          <li
            key={p.sku}
            className="flex items-center gap-2.5 border-b border-line-soft py-2.5 last:border-b-0"
          >
            <span
              aria-hidden="true"
              className={cn("grid size-9 shrink-0 place-items-center rounded-tile text-[11px] font-extrabold", TILE[p.tone])}
            >
              {p.name.slice(0, 2).toUpperCase()}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13px] font-bold leading-snug">{p.name}</span>
              <span className="block text-[11px] font-medium leading-snug text-ink-3">{p.sku}</span>
            </span>
            <span className="shrink-0 text-right">
              <span className="block text-[13px] font-extrabold leading-snug">{formatPHP0(p.revenue)}</span>
              <span className="block text-[11px] font-medium leading-snug text-ink-3">{formatInt(p.units)} units</span>
            </span>
          </li>
        ))}
      </ul>

      <div className="mt-3.5 flex border-t border-line-soft pt-3.5">
        <div className="min-w-0 flex-1 border-l border-line-soft pl-3 first:border-l-0 first:pl-0">
          <b className="block text-[16px] font-extrabold leading-tight tracking-tight">{formatPHP0(topProductsStats.revenue)}</b>
          <span className="mt-0.5 block text-[11px] font-medium text-ink-3">Revenue</span>
        </div>
        <div className="min-w-0 flex-1 border-l border-line-soft pl-3">
          <b className="block text-[16px] font-extrabold leading-tight tracking-tight">{formatInt(topProductsStats.units)}</b>
          <span className="mt-0.5 block text-[11px] font-medium text-ink-3">Units sold</span>
        </div>
        <div className="min-w-0 flex-1 border-l border-line-soft pl-3">
          <b className="block text-[16px] font-extrabold leading-tight tracking-tight">{topProductsStats.returnRate}</b>
          <span className="mt-0.5 block text-[11px] font-medium text-ink-3">Return rate</span>
        </div>
      </div>
    </article>
  );
}
