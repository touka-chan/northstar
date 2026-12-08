"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { stockRows, stockStatus } from "@/lib/inventory";
import { formatInt, formatPHP } from "@/lib/format";
import { StatusBadge } from "@/components/ui/status-badge";
import { Select } from "@/components/ui/field";
import { useSession } from "@/components/session-provider";
import { useScope } from "@/components/scope-provider";
import { IconPlus, IconSearch } from "@/components/ui/icons";
import { ApiInventoryPage } from "./inventory-api";

export function InventoryPage() {
  const { apiUser, token } = useSession();
  if (apiUser && token) return <ApiInventoryPage />;
  return <DemoInventoryPage />;
}

function DemoInventoryPage() {
  const { can } = useSession();
  const { inScope } = useScope();
  const [warehouse, setWarehouse] = useState("");
  const [status, setStatus] = useState("");
  const [query, setQuery] = useState("");

  const scopedStock = stockRows.filter((entry) => inScope(entry.warehouse));
  const warehouseOptions = Array.from(new Set(scopedStock.map((entry) => entry.warehouse)));

  const rows = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return scopedStock.filter(
      (entry) =>
        (!warehouse || entry.warehouse === warehouse) &&
        (!status || stockStatus(entry) === status) &&
        (!needle || `${entry.sku} ${entry.product} ${entry.warehouse}`.toLowerCase().includes(needle))
    );
  }, [scopedStock, warehouse, status, query]);

  const totals = scopedStock.reduce(
    (sum, entry) => ({
      onHand: sum.onHand + entry.onHand,
      reserved: sum.reserved + entry.reserved,
      available: sum.available + entry.available,
      value: sum.value + entry.onHand * entry.unitCost,
    }),
    { onHand: 0, reserved: 0, available: 0, value: 0 }
  );
  const attention = scopedStock.filter((entry) => stockStatus(entry) !== "In Stock").length;

  return (
    <main id="main" className="flex flex-col gap-4">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-ink-4">Inventory</p>
          <h1 className="mt-1 text-[26px] font-extrabold leading-tight tracking-tight">Stock Balances</h1>
          <p className="mt-1 text-[12.5px] font-medium text-ink-3">
            On-hand is physical stock; available is on-hand minus reservations (SRS §8.3).
          </p>
        </div>
        {can("inventory.adjust") ? (
          <Link href="/inventory/new" className="btn-primary">
            <IconPlus className="size-3.5" />
            Adjust stock
          </Link>
        ) : null}
      </header>

      <section aria-label="Inventory summary" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { label: "On hand", value: `${formatInt(totals.onHand)} units`, hint: "Across all warehouses" },
          { label: "Reserved", value: `${formatInt(totals.reserved)} units`, hint: "Allocated to confirmed demand" },
          { label: "Available", value: `${formatInt(totals.available)} units`, hint: "Eligible for new orders" },
          { label: "Stock value", value: formatPHP(totals.value), hint: `${attention} items need attention` },
        ].map((stat) => (
          <article key={stat.label} className="card p-4">
            <p className="text-[12px] font-semibold text-ink-3">{stat.label}</p>
            <p className="mt-1 text-[22px] font-extrabold leading-none tracking-tight">{stat.value}</p>
            <p className="mt-1.5 text-[11px] font-medium text-ink-4">{stat.hint}</p>
          </article>
        ))}
      </section>

      <section className="card overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 border-b border-line-soft px-4 py-3">
          <div className="relative">
            <IconSearch className="pointer-events-none absolute left-2.5 top-2.5 size-[15px] text-ink-4" />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search SKU or product"
              aria-label="Search stock"
              className="h-9 w-full min-w-52 rounded-[10px] border border-line bg-app/60 pl-8 pr-3 text-[12.5px] font-semibold placeholder:font-medium placeholder:text-ink-4 focus:bg-card sm:w-60"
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
          <span className="w-36">
            <Select
              value={status}
              onChange={(event) => setStatus(event.target.value)}
              aria-label="Filter by stock status"
              className="h-9 text-[12px]"
            >
              <option value="">All statuses</option>
              <option value="In Stock">In Stock</option>
              <option value="Low Stock">Low Stock</option>
              <option value="Out of Stock">Out of Stock</option>
            </Select>
          </span>
          <p className="ml-auto text-[11.5px] font-medium text-ink-3">
            <b className="text-ink-2">{rows.length}</b> balance rows
          </p>
        </div>

        <div className="no-scrollbar overflow-x-auto">
          <table className="w-full min-w-[760px] border-collapse">
            <caption className="sr-only">Stock balances per product and warehouse</caption>
            <thead>
              <tr>
                {["Product", "Warehouse", "On hand", "Reserved", "Available", "Status"].map((label, index) => (
                  <th
                    key={label}
                    scope="col"
                    className={`border-y border-line-soft bg-app/50 px-3 py-2.5 text-left text-[10.5px] font-bold uppercase tracking-[0.04em] text-ink-3 ${index > 1 && index < 5 ? "text-right" : ""}`}
                  >
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-12 text-center text-[13px] font-medium text-ink-3">
                    No stock rows match the current filters.
                  </td>
                </tr>
              ) : (
                rows.map((entry) => (
                  <tr key={entry.id} className="transition-colors hover:bg-line-soft/50">
                    <td className="border-b border-line-soft px-3 py-2.5">
                      <Link href={`/inventory/${entry.id}`} className="block text-[12.5px] font-bold hover:text-primary">
                        {entry.product}
                      </Link>
                      <span className="block text-[10.5px] font-medium text-ink-3">{entry.sku}</span>
                    </td>
                    <td className="whitespace-nowrap border-b border-line-soft px-3 py-2.5 text-[11px] font-bold text-ink-2">
                      {entry.warehouse}
                    </td>
                    <td className="border-b border-line-soft px-3 py-2.5 text-right text-[12px] font-extrabold">
                      {formatInt(entry.onHand)}
                    </td>
                    <td className="border-b border-line-soft px-3 py-2.5 text-right text-[12px] font-semibold">
                      {formatInt(entry.reserved)}
                    </td>
                    <td className="border-b border-line-soft px-3 py-2.5 text-right text-[12px] font-semibold">
                      {formatInt(entry.available)}
                    </td>
                    <td className="border-b border-line-soft px-3 py-2.5">
                      <StatusBadge status={stockStatus(entry)} size="sm" />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}
