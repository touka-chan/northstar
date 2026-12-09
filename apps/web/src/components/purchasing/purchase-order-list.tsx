"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import {
  poDocuments,
  poOrdered,
  poReceived,
  poTotal,
  type PoStatus,
} from "@/lib/documents";
import { formatInt, formatPHP } from "@/lib/format";
import { cn } from "@/lib/utils";
import { StatusBadge } from "@/components/ui/status-badge";
import { ProgressBar } from "@/components/ui/progress";
import { Select } from "@/components/ui/field";
import { useSession } from "@/components/session-provider";
import { useScope } from "@/components/scope-provider";
import { ApiPurchaseOrderList } from "./purchasing-api";
import {
  IconChevronDown,
  IconChevronUp,
  IconChevronsUpDown,
  IconPlus,
  IconSearch,
} from "@/components/ui/icons";

type TabId = "All" | PoStatus;
type SortKey = "no" | "supplier" | "amount" | "expected";

const TABS: TabId[] = [
  "All",
  "Draft",
  "Submitted",
  "Approved",
  "Partially Received",
  "Received",
  "Closed",
  "Rejected",
  "Overdue",
];

const OPEN_STATUSES: PoStatus[] = ["Submitted", "Approved", "Partially Received", "Overdue"];

export function PurchaseOrderList() {
  const { apiUser, token } = useSession();
  if (apiUser && token) return <ApiPurchaseOrderList />;
  return <DemoPurchaseOrderList />;
}

function DemoPurchaseOrderList() {
  const { can } = useSession();
  const { inScope } = useScope();
  const [tab, setTab] = useState<TabId>("All");
  const [query, setQuery] = useState("");
  const [warehouse, setWarehouse] = useState("");
  const [sort, setSort] = useState<{ key: SortKey; dir: "asc" | "desc" }>({ key: "expected", dir: "asc" });

  const scopedDocs = poDocuments.filter((po) => inScope(po.destination));
  const warehouseOptions = Array.from(new Set(scopedDocs.map((po) => po.destination)));

  const rows = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const filtered = scopedDocs.filter(
      (po) =>
        (tab === "All" || po.status === tab) &&
        (!warehouse || po.destination === warehouse) &&
        (!needle || `${po.no} ${po.supplier} ${po.destination}`.toLowerCase().includes(needle))
    );
    const dir = sort.dir === "asc" ? 1 : -1;
    return [...filtered].sort((a, b) => {
      switch (sort.key) {
        case "amount":
          return (poTotal(a) - poTotal(b)) * dir;
        case "expected":
          return a.expectedISO.localeCompare(b.expectedISO) * dir;
        case "supplier":
          return a.supplier.localeCompare(b.supplier) * dir;
        default:
          return a.no.localeCompare(b.no) * dir;
      }
    });
  }, [scopedDocs, tab, query, warehouse, sort]);

  const open = scopedDocs.filter((po) => OPEN_STATUSES.includes(po.status)).length;
  const awaiting = scopedDocs.filter((po) => po.status === "Submitted").length;
  const overdue = scopedDocs.filter((po) => po.status === "Overdue").length;
  const visibleValue = rows.reduce((sum, po) => sum + poTotal(po), 0);

  function toggleSort(key: SortKey) {
    setSort((current) =>
      current.key === key ? { key, dir: current.dir === "asc" ? "desc" : "asc" } : { key, dir: "asc" }
    );
  }

  const SortIcon = ({ column }: { column: SortKey }) =>
    sort.key !== column ? (
      <IconChevronsUpDown className="size-3" />
    ) : sort.dir === "asc" ? (
      <IconChevronUp className="size-3" />
    ) : (
      <IconChevronDown className="size-3" />
    );

  return (
    <main id="main" className="flex flex-col gap-4">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-ink-4">Procurement</p>
          <h1 className="mt-1 text-[26px] font-extrabold leading-tight tracking-tight">Purchase Orders</h1>
          <p className="mt-1 text-[12.5px] font-medium text-ink-3">
            Supplier orders from draft to receipt. Creating or approving a PO never changes stock.
          </p>
        </div>
        {can("purchase_order.create") ? (
          <Link href="/purchase-orders/new" className="btn-primary">
            <IconPlus className="size-3.5" />
            New purchase order
          </Link>
        ) : null}
      </header>

      <section aria-label="Purchase order summary" className="grid gap-4 sm:grid-cols-3">
        {[
          { label: "Open orders", value: String(open), hint: "Awaiting receipt or closure" },
          { label: "Awaiting approval", value: String(awaiting), hint: "Submitted for decision" },
          { label: "Overdue deliveries", value: String(overdue), hint: "Past the expected date" },
        ].map((stat) => (
          <article key={stat.label} className="card p-4">
            <p className="text-[12px] font-semibold text-ink-3">{stat.label}</p>
            <p className="mt-1 text-[24px] font-extrabold leading-none tracking-tight">{stat.value}</p>
            <p className="mt-1.5 text-[11px] font-medium text-ink-4">{stat.hint}</p>
          </article>
        ))}
      </section>

      <section className="card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line-soft px-4 pt-3">
          <div className="no-scrollbar -mb-px flex max-w-full overflow-x-auto" role="tablist" aria-label="Filter by status">
            {TABS.map((entry) => {
              const count = entry === "All" ? poDocuments.length : poDocuments.filter((po) => po.status === entry).length;
              const selected = tab === entry;
              return (
                <button
                  key={entry}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setTab(entry)}
                  className={cn(
                    "inline-flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 px-2.5 text-[12px] font-bold transition-colors",
                    selected
                      ? "border-primary text-primary"
                      : "border-transparent text-ink-3 hover:border-line hover:text-ink"
                  )}
                >
                  {entry}
                  <span className="inline-grid h-4 min-w-4 place-items-center rounded bg-line-soft px-1 text-[10px] font-bold text-ink-2">
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-b border-line-soft px-4 py-3">
          <div className="relative">
            <IconSearch className="pointer-events-none absolute left-2.5 top-2.5 size-[15px] text-ink-4" />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search PO number or supplier"
              aria-label="Search purchase orders"
              className="h-9 w-full min-w-52 rounded-[10px] border border-line bg-app/60 pl-8 pr-3 text-[12.5px] font-semibold placeholder:font-medium placeholder:text-ink-4 focus:bg-card sm:w-64"
            />
          </div>
          <span className="w-36">
            <Select
              value={warehouse}
              onChange={(event) => setWarehouse(event.target.value)}
              aria-label="Filter by warehouse"
              className="h-9 text-[12px]"
            >
              <option value="">All warehouses</option>
              {warehouseOptions.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </Select>
          </span>
          <p className="ml-auto text-[11.5px] font-medium text-ink-3">
            <b className="text-ink-2">{rows.length}</b> orders · <b className="text-ink-2">{formatPHP(visibleValue)}</b>
          </p>
        </div>

        <div className="no-scrollbar overflow-x-auto">
          <table className="w-full min-w-[760px] border-collapse">
            <caption className="sr-only">Purchase orders with supplier, destination, receipt progress, amount, expected date and status</caption>
            <thead>
              <tr>
                {(
                  [
                    ["no", "PO No.", false],
                    ["supplier", "Supplier", false],
                    ["dest", "Dest.", false],
                    ["progress", "Recv.", false],
                    ["amount", "Amount", true],
                    ["expected", "Expected", true],
                  ] as const
                ).map(([key, label, numeric]) => (
                  <th
                    key={key}
                    scope="col"
                    aria-sort={sort.key === key ? (sort.dir === "asc" ? "ascending" : "descending") : undefined}
                    className={cn(
                      "border-y border-line-soft bg-app/50 px-3 py-2.5 text-left text-[10.5px] font-bold uppercase tracking-[0.04em] text-ink-3",
                      numeric && "text-right"
                    )}
                  >
                    {key === "dest" || key === "progress" ? (
                      label
                    ) : (
                      <button
                        type="button"
                        onClick={() => toggleSort(key as SortKey)}
                        aria-label={`Sort by ${label}`}
                        className={cn(
                          "inline-flex items-center gap-1 whitespace-nowrap transition-colors hover:text-ink",
                          sort.key === key && "text-primary"
                        )}
                      >
                        {label}
                        <SortIcon column={key as SortKey} />
                      </button>
                    )}
                  </th>
                ))}
                <th scope="col" className="border-y border-line-soft bg-app/50 px-3 py-2.5 text-left text-[10.5px] font-bold uppercase tracking-[0.04em] text-ink-3">
                  Status
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-5 py-12 text-center text-[13px] font-medium text-ink-3">
                    No purchase orders match the current filters.
                  </td>
                </tr>
              ) : (
                rows.map((po) => {
                  const ordered = poOrdered(po);
                  const received = poReceived(po);
                  return (
                    <tr key={po.no} className="transition-colors hover:bg-line-soft/50">
                      <td className="whitespace-nowrap border-b border-line-soft px-3 py-2.5">
                        <Link href={`/purchase-orders/${po.no}`} className="text-[12px] font-bold hover:text-primary">
                          {po.no}
                        </Link>
                      </td>
                      <td className="border-b border-line-soft px-3 py-2.5 text-[12.5px] font-semibold">
                        {po.supplier}
                      </td>
                      <td className="whitespace-nowrap border-b border-line-soft px-3 py-2.5 text-[11px] font-bold text-ink-2">
                        {po.destination}
                      </td>
                      <td className="whitespace-nowrap border-b border-line-soft px-3 py-2.5">
                        <span className="flex items-center gap-2">
                          <ProgressBar
                            value={received}
                            max={ordered}
                            tone={received >= ordered ? "success" : "primary"}
                            label={`${po.no} received quantity`}
                            showPercent={false}
                          />
                          <span className="text-[11px] font-bold text-ink-2">
                            {formatInt(received)}/{formatInt(ordered)}
                          </span>
                        </span>
                      </td>
                      <td className="whitespace-nowrap border-b border-line-soft px-3 py-2.5 text-right text-[12px] font-extrabold last:border-b-0">
                        {formatPHP(poTotal(po))}
                      </td>
                      <td className="whitespace-nowrap border-b border-line-soft px-3 py-2.5 text-right text-[12px] font-semibold text-ink-2">
                        {po.expectedLabel}
                      </td>
                      <td className="border-b border-line-soft px-3 py-2.5">
                        <StatusBadge status={po.status} size="sm" />
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      <p className="text-center text-[11px] font-medium text-ink-4">
        Northstar ERP · synthetic demo data · amounts in PHP · Asia/Manila (UTC+8)
      </p>
    </main>
  );
}
