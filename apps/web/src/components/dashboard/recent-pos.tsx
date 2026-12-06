"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { cn } from "@/lib/utils";
import { formatInt, formatPHP } from "@/lib/format";
import { purchaseOrders, type PoStatus, type PurchaseOrder } from "@/lib/data";
import { AVATAR_TONE, StatusPill } from "@/components/ui/status-pill";
import {
  IconChevronDown,
  IconChevronUp,
  IconChevronsUpDown,
  IconSearch,
} from "@/components/ui/icons";

type SortKey = "no" | "supplier" | "dest" | "received" | "amount" | "status" | "expected";

/** Pipeline order from SRS §8.2 so status sorting is meaningful, not alphabetical. */
const STATUS_ORDER: Record<PoStatus, number> = {
  Draft: 0,
  Submitted: 1,
  Approved: 2,
  "Partially Received": 3,
  Received: 4,
  Closed: 5,
  Rejected: 6,
  Overdue: 7,
};

const COLUMNS: { key: SortKey; label: string; numeric?: boolean }[] = [
  { key: "no", label: "PO No." },
  { key: "supplier", label: "Supplier" },
  { key: "dest", label: "Dest." },
  { key: "received", label: "Recv." },
  { key: "amount", label: "Amount", numeric: true },
  { key: "status", label: "Status" },
  { key: "expected", label: "Expected", numeric: true },
];

function sortValue(po: PurchaseOrder, key: SortKey): string | number {
  switch (key) {
    case "received":
      return po.ordered === 0 ? 0 : po.received / po.ordered;
    case "amount":
      return po.amount;
    case "status":
      return STATUS_ORDER[po.status];
    case "expected":
      return po.expectedISO;
    default:
      return po[key].toLowerCase();
  }
}

export function RecentPOs({ className }: { className?: string }) {
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<{ key: SortKey; dir: "asc" | "desc" }>({ key: "expected", dir: "asc" });

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = purchaseOrders.filter((po) =>
      `${po.no} ${po.supplier} ${po.dest}`.toLowerCase().includes(q)
    );
    const dir = sort.dir === "asc" ? 1 : -1;
    return [...filtered].sort((a, b) => {
      const va = sortValue(a, sort.key);
      const vb = sortValue(b, sort.key);
      if (typeof va === "number" && typeof vb === "number") return (va - vb) * dir;
      return String(va).localeCompare(String(vb)) * dir;
    });
  }, [query, sort]);

  function toggleSort(key: SortKey) {
    setSort((s) => (s.key === key ? { key, dir: s.dir === "asc" ? "desc" : "asc" } : { key, dir: "asc" }));
  }

  return (
    <article className={cn("card overflow-hidden p-0", className)}>
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
        <h2 className="text-[16px] font-extrabold tracking-tight">Recent Purchase Orders</h2>
        <div className="relative">
          <IconSearch className="pointer-events-none absolute left-2.5 top-2.5 size-[15px] text-ink-4" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search orders"
            aria-label="Search purchase orders"
            className="h-9 w-44 rounded-[10px] border border-line bg-app/60 pl-8 pr-3 text-[12.5px] font-semibold placeholder:font-medium placeholder:text-ink-4 focus:bg-card"
          />
        </div>
      </div>

      <div className="no-scrollbar overflow-x-auto">
        <table className="w-full min-w-[620px] border-collapse">
          <caption className="sr-only">
            Recent purchase orders with supplier, destination warehouse, received quantity, amount, status and expected date
          </caption>
          <thead>
            <tr>
              {COLUMNS.map((col) => {
                const active = sort.key === col.key;
                const SortIcon = !active ? IconChevronsUpDown : sort.dir === "asc" ? IconChevronUp : IconChevronDown;
                return (
                  <th
                    key={col.key}
                    scope="col"
                    aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : undefined}
                    className={cn(
                      "border-y border-line-soft bg-app/50 px-2.5 py-2.5 text-left text-[10.5px] font-bold uppercase tracking-[0.04em] text-ink-3",
                      col.numeric && "text-right"
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => toggleSort(col.key)}
                      aria-label={`Sort by ${col.label}`}
                      className={cn(
                        "inline-flex items-center gap-1 whitespace-nowrap transition-colors hover:text-ink",
                        active && "text-primary"
                      )}
                    >
                      {col.label}
                      <SortIcon className="size-3" />
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={COLUMNS.length} className="px-5 py-10 text-center text-[13px] font-medium text-ink-3">
                  No purchase orders match “{query.trim()}”.
                </td>
              </tr>
            )}
            {rows.map((po) => (
              <tr key={po.no} className="transition-colors hover:bg-line-soft/50">
                <td className="border-b border-line-soft px-2.5 py-2.5 last:border-b-0">
                  <Link href={`/purchase-orders/${po.no}`} className="whitespace-nowrap text-[12px] font-bold hover:text-primary">
                    {po.no}
                  </Link>
                </td>
                <td className="border-b border-line-soft px-2.5 py-2.5 last:border-b-0">
                  <span className="flex items-center gap-2">
                    <span
                      aria-hidden="true"
                      className={cn(
                        "grid size-6 shrink-0 place-items-center rounded-full text-[9px] font-extrabold",
                        AVATAR_TONE[po.tone]
                      )}
                    >
                      {po.initials}
                    </span>
                    <span className="max-w-[150px] truncate text-[12.5px] font-semibold">{po.supplier}</span>
                  </span>
                </td>
                <td className="whitespace-nowrap border-b border-line-soft px-2.5 py-2.5 text-[11px] font-bold text-ink-2 last:border-b-0">
                  {po.dest}
                </td>
                <td className="border-b border-line-soft px-2.5 py-2.5 text-[12px] font-semibold last:border-b-0">
                  {formatInt(po.received)}/{formatInt(po.ordered)}
                </td>
                <td className="border-b border-line-soft px-2.5 py-2.5 text-right text-[12px] font-extrabold last:border-b-0">
                  {formatPHP(po.amount)}
                </td>
                <td className="border-b border-line-soft px-2.5 py-2.5 last:border-b-0">
                  <StatusPill status={po.status} size="sm" />
                </td>
                <td className="whitespace-nowrap border-b border-line-soft px-2.5 py-2.5 text-right text-[12px] font-semibold text-ink-2 last:border-b-0">
                  {po.expected}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </article>
  );
}
