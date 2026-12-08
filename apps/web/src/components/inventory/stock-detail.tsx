"use client";

"use client";

import Link from "next/link";
import { findStock, movementsFor, stockStatus } from "@/lib/inventory";
import { branchOf } from "@/lib/scope";
import { formatInt, formatPHP } from "@/lib/format";
import { cn } from "@/lib/utils";
import { StatusBadge } from "@/components/ui/status-badge";
import { IconArrowLeft } from "@/components/ui/icons";
import { RecordMissing } from "@/components/module/record-missing";
import { OutsideScope } from "@/components/module/outside-scope";
import { useScope } from "@/components/scope-provider";
import { useSession } from "@/components/session-provider";
import { ApiStockDetail } from "./inventory-api";

export function StockDetail({ id }: { id: string }) {
  const { apiUser, token } = useSession();
  if (apiUser && token) return <ApiStockDetail id={id} />;
  return <DemoStockDetail id={id} />;
}

function DemoStockDetail({ id }: { id: string }) {
  const { inScope } = useScope();
  const entry = findStock(id);
  if (!entry) {
    return <RecordMissing backHref="/inventory" backLabel="Back to Inventory" />;
  }
  if (!inScope(entry.warehouse)) {
    return (
      <OutsideScope
        record={`${entry.product} · ${entry.warehouse}`}
        branch={branchOf(entry.warehouse)}
        backHref="/inventory"
        backLabel="Inventory"
      />
    );
  }

  const movements = movementsFor(entry);
  const status = stockStatus(entry);
  const value = entry.onHand * entry.unitCost;

  return (
    <main id="main" className="flex flex-col gap-4">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <Link
            href="/inventory"
            className="inline-flex items-center gap-1.5 text-[12px] font-bold text-ink-3 transition-colors hover:text-ink"
          >
            <IconArrowLeft className="size-3.5" />
            Back to Inventory
          </Link>
          <div className="mt-2 flex flex-wrap items-center gap-2.5">
            <h1 className="text-[26px] font-extrabold leading-tight tracking-tight">{entry.product}</h1>
            <StatusBadge status={status} />
          </div>
          <p className="mt-1 text-[12.5px] font-medium text-ink-3">
            {entry.sku} · {entry.warehouse} · reorder level {formatInt(entry.reorder)}
          </p>
        </div>
      </header>

      <section aria-label="Stock breakdown" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { label: "On hand", value: formatInt(entry.onHand), hint: "Physical stock" },
          { label: "Reserved", value: formatInt(entry.reserved), hint: "Allocated, not dispatched" },
          { label: "Available", value: formatInt(entry.available), hint: "On hand − reserved" },
          { label: "Stock value", value: formatPHP(value), hint: `At ${formatPHP(entry.unitCost)} per unit` },
        ].map((stat) => (
          <article key={stat.label} className="card p-4">
            <p className="text-[12px] font-semibold text-ink-3">{stat.label}</p>
            <p className="mt-1 text-[22px] font-extrabold leading-none tracking-tight">{stat.value}</p>
            <p className="mt-1.5 text-[11px] font-medium text-ink-4">{stat.hint}</p>
          </article>
        ))}
      </section>

      <section className="card overflow-hidden" aria-label="Stock movement ledger">
        <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-4">
          <h2 className="text-[16px] font-extrabold tracking-tight">Movement history</h2>
          <p className="text-[11.5px] font-medium text-ink-3">
            Posted movements are append-only; corrections use reversals (BR-010).
          </p>
        </div>
        <div className="no-scrollbar overflow-x-auto">
          <table className="w-full min-w-[600px] border-collapse">
            <caption className="sr-only">Chronological stock movements with running balance</caption>
            <thead>
              <tr>
                {["Date", "Type", "Reference", "Actor", "Change", "Balance"].map((label, index) => (
                  <th
                    key={label}
                    scope="col"
                    className={cn(
                      "border-y border-line-soft bg-app/50 px-3 py-2.5 text-left text-[10.5px] font-bold uppercase tracking-[0.04em] text-ink-3",
                      index > 3 && "text-right"
                    )}
                  >
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {movements.map((movement) => (
                <tr key={movement.id}>
                  <td className="whitespace-nowrap border-b border-line-soft px-3 py-2.5 text-[12px] font-semibold text-ink-2">
                    {movement.date}
                  </td>
                  <td className="border-b border-line-soft px-3 py-2.5 text-[12px] font-bold">{movement.type}</td>
                  <td className="border-b border-line-soft px-3 py-2.5 text-[11.5px] font-semibold text-ink-3">
                    {movement.reference}
                  </td>
                  <td className="border-b border-line-soft px-3 py-2.5 text-[11.5px] font-semibold text-ink-3">
                    {movement.actor}
                  </td>
                  <td
                    className={cn(
                      "border-b border-line-soft px-3 py-2.5 text-right text-[12px] font-extrabold",
                      movement.delta > 0 ? "text-success" : movement.delta < 0 ? "text-danger" : "text-ink-2"
                    )}
                  >
                    {movement.delta > 0 ? "+" : ""}
                    {formatInt(movement.delta)}
                  </td>
                  <td className="border-b border-line-soft px-3 py-2.5 text-right text-[12px] font-extrabold">
                    {formatInt(movement.balance)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <p className="text-center text-[11px] font-medium text-ink-4">
        The ledger reconciles to the recorded on-hand balance · synthetic demo data
      </p>
    </main>
  );
}
