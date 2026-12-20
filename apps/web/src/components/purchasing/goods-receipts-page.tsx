"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { MODULE_BY_PATH } from "@/lib/modules";
import { ApiError } from "@/lib/api";
import { purchasingApi, type ApiGoodsReceipt, type ApiGoodsReceiptDetail } from "@/lib/purchasing-api";
import { useSession } from "@/components/session-provider";
import { ModulePage } from "@/components/module/module-page";
import { RecordDetail } from "@/components/module/record-detail";
import { RecordMissing } from "@/components/module/record-missing";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/field";
import { SkeletonTable } from "@/components/ui/skeleton";
import { StatusBadge } from "@/components/ui/status-badge";
import { IconArrowLeft, IconSearch } from "@/components/ui/icons";
import { formatInt } from "@/lib/format";
import { isoLabel } from "@/lib/sales";

const RECEIPTS_MODULE = MODULE_BY_PATH.get("goods-receipts")!;

export function GoodsReceiptsPage() {
  const { apiUser, token } = useSession();
  if (apiUser && token) return <ApiGoodsReceipts token={token} />;
  return <ModulePage module={RECEIPTS_MODULE} />;
}

function ApiGoodsReceipts({ token }: { token: string }) {
  const { can } = useSession();
  const [rows, setRows] = useState<ApiGoodsReceipt[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [query, setQuery] = useState("");
  const [warehouse, setWarehouse] = useState("");

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    purchasingApi
      .receipts(token)
      .then((data) => {
        if (!cancelled) setRows(data.items);
      })
      .catch((cause: unknown) => {
        if (!cancelled) setError(cause instanceof ApiError ? cause.message : "Could not load goods receipts.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token, version]);

  if (loading) {
    return (
      <main id="main" className="flex flex-col gap-4">
        <h1 className="text-[26px] font-extrabold tracking-tight">Goods Receipts</h1>
        <SkeletonTable />
      </main>
    );
  }
  if (error) {
    return (
      <main id="main" className="flex flex-col gap-4">
        <h1 className="text-[26px] font-extrabold tracking-tight">Goods Receipts</h1>
        <section className="card p-8 text-center">
          <p className="text-[13px] font-semibold text-danger">{error}</p>
          <Button variant="secondary" className="mt-3" onClick={() => setVersion((v) => v + 1)}>Try again</Button>
        </section>
      </main>
    );
  }

  const needle = query.trim().toLowerCase();
  const warehouseCodes = Array.from(new Set(rows.map((row) => row.warehouse.code))).sort();
  const visible = rows.filter(
    (row) =>
      (!warehouse || row.warehouse.code === warehouse) &&
      (!needle || `${row.number} ${row.purchaseOrder.number} ${row.purchaseOrder.supplier}`.toLowerCase().includes(needle))
  );
  const accepted = rows.reduce((sum, row) => sum + row.accepted, 0);
  const rejected = rows.reduce((sum, row) => sum + row.rejected + row.damaged, 0);

  return (
    <main id="main" className="flex flex-col gap-4">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-ink-4">Procurement</p>
          <h1 className="mt-1 flex flex-wrap items-center gap-2 text-[26px] font-extrabold leading-tight tracking-tight">
            Goods Receipts
            <span className="rounded-full bg-success-soft px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-success">Live API</span>
          </h1>
          <p className="mt-1 text-[12.5px] font-medium text-ink-3">Posted receiving documents. Accepted units already increased stock.</p>
        </div>
        {can("goods_receipt.post") ? <Link href="/goods-receipts/new" className="btn-primary">New receipt</Link> : null}
      </header>

      <section aria-label="Goods receipts summary" className="grid gap-4 sm:grid-cols-3">
        {[
          { label: "Receipts", value: String(rows.length), hint: "Posted documents" },
          { label: "Accepted units", value: formatInt(accepted), hint: "Added to stock" },
          { label: "Rejected / damaged", value: formatInt(rejected), hint: "Recorded, not added" },
        ].map((stat) => (
          <article key={stat.label} className="card p-4">
            <p className="text-[12px] font-semibold text-ink-3">{stat.label}</p>
            <p className="mt-1 text-[24px] font-extrabold leading-none tracking-tight">{stat.value}</p>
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
              placeholder="Search receipt, PO or supplier"
              aria-label="Search goods receipts"
              className="h-9 w-full min-w-52 rounded-[10px] border border-line bg-app/60 pl-8 pr-3 text-[12.5px] font-semibold placeholder:font-medium placeholder:text-ink-4 focus:bg-card sm:w-64"
            />
          </div>
          <span className="w-36">
            <Select value={warehouse} onChange={(event) => setWarehouse(event.target.value)} aria-label="Filter by warehouse" className="h-9 text-[12px]">
              <option value="">All warehouses</option>
              {warehouseCodes.map((code) => (<option key={code} value={code}>{code}</option>))}
            </Select>
          </span>
          <p className="ml-auto text-[11.5px] font-medium text-ink-3"><b className="text-ink-2">{visible.length}</b> of {rows.length}</p>
        </div>

        <div className="no-scrollbar overflow-x-auto">
          <table className="w-full min-w-[820px] border-collapse">
            <caption className="sr-only">Goods receipts from the Northstar API</caption>
            <thead>
              <tr>
                {["Receipt No.", "PO No.", "Supplier", "Warehouse", "Accepted", "Posted", "Status"].map((label, index) => (
                  <th key={label} scope="col" className={`border-y border-line-soft bg-app/50 px-3 py-2.5 text-left text-[10.5px] font-bold uppercase tracking-[0.04em] text-ink-3 ${index === 4 ? "text-right" : ""}`}>{label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {visible.length === 0 ? (
                <tr><td colSpan={7} className="px-5 py-12 text-center text-[13px] font-medium text-ink-3">No goods receipts yet. Post one from an approved purchase order.</td></tr>
              ) : (
                visible.map((entry) => (
                  <tr key={entry.id} className="transition-colors hover:bg-line-soft/50">
                    <td className="whitespace-nowrap border-b border-line-soft px-3 py-2.5">
                      <Link href={`/goods-receipts/${entry.id}`} className="text-[12px] font-bold hover:text-primary">{entry.number}</Link>
                    </td>
                    <td className="whitespace-nowrap border-b border-line-soft px-3 py-2.5">
                      <Link href={`/purchase-orders/${entry.purchaseOrder.number}`} className="text-[12px] font-bold hover:text-primary">{entry.purchaseOrder.number}</Link>
                    </td>
                    <td className="border-b border-line-soft px-3 py-2.5 text-[12.5px] font-semibold">{entry.purchaseOrder.supplier}</td>
                    <td className="whitespace-nowrap border-b border-line-soft px-3 py-2.5 text-[11px] font-bold text-ink-2">{entry.warehouse.code}</td>
                    <td className="border-b border-line-soft px-3 py-2.5 text-right text-[12px] font-extrabold">{formatInt(entry.accepted)}</td>
                    <td className="whitespace-nowrap border-b border-line-soft px-3 py-2.5 text-[11.5px] font-semibold text-ink-2">{isoLabel(entry.postedAt.slice(0, 10))}</td>
                    <td className="border-b border-line-soft px-3 py-2.5"><StatusBadge status={entry.status} size="sm" /></td>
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

/* ------------------------------------------------------------------ */
/* Detail                                                             */
/* ------------------------------------------------------------------ */

export function GoodsReceiptDetailRoute({ id }: { id: string }) {
  const { apiUser, token } = useSession();
  if (!apiUser || !token) {
    const found = RECEIPTS_MODULE.rows.find((entry) => entry.id === id) ?? RECEIPTS_MODULE.rows[0];
    if (!found) return <RecordMissing backHref="/goods-receipts" backLabel="Back to Goods Receipts" />;
    return <RecordDetail module={RECEIPTS_MODULE} row={found} />;
  }
  return <ApiGoodsReceiptDetail id={id} token={token} />;
}

function ApiGoodsReceiptDetail({ id, token }: { id: string; token: string }) {
  const [receipt, setReceipt] = useState<ApiGoodsReceiptDetail | null>(null);
  const [error, setError] = useState<string>();

  useEffect(() => {
    let cancelled = false;
    purchasingApi
      .receipt(token, id)
      .then((data) => {
        if (!cancelled) setReceipt(data);
      })
      .catch((cause: unknown) => {
        if (!cancelled) setError(cause instanceof ApiError ? cause.message : "Could not load the receipt.");
      });
    return () => {
      cancelled = true;
    };
  }, [token, id]);

  if (error) {
    return (
      <main id="main">
        <section className="card p-8 text-center">
          <p className="text-[13px] font-semibold text-danger">{error}</p>
          <Link href="/goods-receipts" className="btn-primary mt-3">Back to Goods Receipts</Link>
        </section>
      </main>
    );
  }
  if (!receipt) return <SkeletonTable />;

  return (
    <main id="main" className="flex flex-col gap-4">
      <header>
        <Link href="/goods-receipts" className="inline-flex items-center gap-1.5 text-[12px] font-bold text-ink-3 hover:text-ink">
          <IconArrowLeft className="size-3.5" />
          Back to Goods Receipts
        </Link>
        <div className="mt-2 flex flex-wrap items-center gap-2.5">
          <h1 className="text-[26px] font-extrabold leading-tight tracking-tight">{receipt.number}</h1>
          <StatusBadge status={receipt.status} />
        </div>
        <p className="mt-1 text-[12.5px] font-medium text-ink-3">
          {receipt.purchaseOrder.number} · {receipt.purchaseOrder.supplier} · {receipt.warehouse.code} · posted{" "}
          {isoLabel(receipt.postedAt.slice(0, 10))} by {receipt.receivedBy}
        </p>
      </header>

      <section aria-label="Receipt totals" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { label: "Received", value: receipt.totals.received, hint: "Arrived at the warehouse" },
          { label: "Accepted", value: receipt.totals.accepted, hint: "Increased stock" },
          { label: "Rejected", value: receipt.totals.rejected, hint: "Returned to the supplier" },
          { label: "Damaged", value: receipt.totals.damaged, hint: "Recorded separately" },
        ].map((stat) => (
          <article key={stat.label} className="card p-4">
            <p className="text-[12px] font-semibold text-ink-3">{stat.label}</p>
            <p className="mt-1 text-[22px] font-extrabold leading-none tracking-tight">{formatInt(stat.value)}</p>
            <p className="mt-1.5 text-[11px] font-medium text-ink-4">{stat.hint}</p>
          </article>
        ))}
      </section>

      <div className="grid gap-4 xl:grid-cols-3">
        <section className="card overflow-hidden xl:col-span-2" aria-label="Received items">
          <h2 className="px-5 py-4 text-[16px] font-extrabold tracking-tight">Items</h2>
          <div className="no-scrollbar overflow-x-auto">
            <table className="w-full min-w-[560px] border-collapse">
              <caption className="sr-only">Received, accepted, rejected and damaged quantities</caption>
              <thead>
                <tr>
                  {["Item", "Received", "Accepted", "Rejected", "Damaged"].map((label, index) => (
                    <th key={label} scope="col" className={`border-y border-line-soft bg-app/50 px-3 py-2.5 text-left text-[10.5px] font-bold uppercase tracking-[0.04em] text-ink-3 ${index > 0 ? "text-right" : ""}`}>{label}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {receipt.items.map((item) => (
                  <tr key={item.id}>
                    <td className="border-b border-line-soft px-3 py-2.5">
                      <span className="block text-[12.5px] font-bold">{item.product.name}</span>
                      <span className="block text-[10.5px] font-medium text-ink-3">{item.product.sku}</span>
                    </td>
                    <td className="border-b border-line-soft px-3 py-2.5 text-right text-[12px] font-semibold">{formatInt(item.received)}</td>
                    <td className="border-b border-line-soft px-3 py-2.5 text-right text-[12px] font-extrabold text-success">{formatInt(item.accepted)}</td>
                    <td className="border-b border-line-soft px-3 py-2.5 text-right text-[12px] font-semibold">{formatInt(item.rejected)}</td>
                    <td className="border-b border-line-soft px-3 py-2.5 text-right text-[12px] font-semibold">{formatInt(item.damaged)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <div className="flex flex-col gap-4">
          <section className="card p-5" aria-label="Purchase order">
            <h2 className="text-[16px] font-extrabold tracking-tight">Purchase order</h2>
            <Link href={`/purchase-orders/${receipt.purchaseOrder.number}`} className="mt-2 flex items-center justify-between gap-3 rounded-xl border border-line px-3 py-2.5 text-[12.5px] font-bold transition-colors hover:bg-line-soft">
              {receipt.purchaseOrder.number}
              <span className="text-[11px] font-medium text-ink-3">Open order</span>
            </Link>
            <dl className="mt-3 flex flex-col gap-1.5 text-[12px]">
              <div className="flex justify-between gap-3"><dt className="font-semibold text-ink-3">Supplier</dt><dd className="text-right font-bold">{receipt.purchaseOrder.supplier}</dd></div>
              <div className="flex justify-between gap-3"><dt className="font-semibold text-ink-3">Warehouse</dt><dd className="text-right font-bold">{receipt.warehouse.code}</dd></div>
              <div className="flex justify-between gap-3"><dt className="font-semibold text-ink-3">Posted by</dt><dd className="text-right font-bold">{receipt.receivedBy}</dd></div>
            </dl>
          </section>
          {receipt.notes ? (
            <section className="card p-5" aria-label="Notes">
              <h2 className="text-[16px] font-extrabold tracking-tight">Notes</h2>
              <p className="mt-1.5 text-[12px] font-medium leading-relaxed text-ink-3">{receipt.notes}</p>
            </section>
          ) : null}
        </div>
      </div>
    </main>
  );
}
