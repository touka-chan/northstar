import Link from "next/link";
import { cn } from "@/lib/utils";
import { formatInt, formatPHP0 } from "@/lib/format";
import type { Kpi } from "@/lib/data";
import { Sparkline } from "./sparkline";
import {
  IconArrowUpRight,
  IconBox,
  IconChartBars,
  IconFileText,
  IconTriangleDown,
  IconTriangleUp,
} from "@/components/ui/icons";

const ICON = {
  sales: IconChartBars,
  orders: IconFileText,
  stock: IconBox,
} as const;

export function KpiCard({ kpi }: { kpi: Kpi }) {
  const Icon = ICON[kpi.id === "sales-today" ? "sales" : kpi.id === "open-po" ? "orders" : "stock"];
  const DeltaIcon = kpi.delta.dir === "up" ? IconTriangleUp : IconTriangleDown;

  return (
    <article className="card p-5">
      <div className="flex items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-[12.5px] font-semibold text-ink-3">
          <Icon className="size-4 text-ink-4" />
          {kpi.title}
        </p>
        <Link
          href={kpi.reportHref}
          aria-label={`Open ${kpi.title} report`}
          className="grid size-7 shrink-0 place-items-center rounded-full text-ink-4 transition-colors hover:bg-line-soft hover:text-ink"
        >
          <IconArrowUpRight className="size-3.5" />
        </Link>
      </div>

      <div className="mt-3 flex items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[30px] font-extrabold leading-none tracking-tight">
            {kpi.isCurrency ? formatPHP0(kpi.value) : formatInt(kpi.value)}
          </p>
          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            <span
              className={cn(
                "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold",
                kpi.delta.good ? "bg-success-soft text-success" : "bg-danger-soft text-danger"
              )}
            >
              <DeltaIcon className="size-2.5" />
              {kpi.delta.text}
            </span>
            <span className="text-[11px] font-medium text-ink-3">{kpi.vs}</span>
          </div>
        </div>
        <Sparkline values={kpi.trend} className="text-primary" />
      </div>
    </article>
  );
}
