"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ApiError } from "@/lib/api";
import { stockApi, type ApiStockCount } from "@/lib/stock-api";
import { hrApi, type ApiBranch } from "@/lib/hr-api";
import { useSession } from "@/components/session-provider";
import { MODULE_BY_PATH } from "@/lib/modules";
import { ModulePage } from "@/components/module/module-page";
import { RecordMissing } from "@/components/module/record-missing";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Dialog } from "@/components/ui/dialog";
import { Field, Select } from "@/components/ui/field";
import { SkeletonTable } from "@/components/ui/skeleton";
import { StatusBadge } from "@/components/ui/status-badge";
import { useToast } from "@/components/ui/toast";
import { IconArrowLeft, IconPlus } from "@/components/ui/icons";
import { formatInt } from "@/lib/format";
import { cn } from "@/lib/utils";

const COUNTS_MODULE = MODULE_BY_PATH.get("stock-counts")!;

function useCounts() {
  const { apiUser, token } = useSession();
  const apiMode = Boolean(apiUser && token);
  const [counts, setCounts] = useState<ApiStockCount[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string>();
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (!apiMode || !token) return;
    let cancelled = false;
    setLoading(true);
    setError(undefined);
    stockApi
      .counts(token)
      .then((data) => {
        if (!cancelled) setCounts(data);
      })
      .catch((cause: unknown) => {
        if (!cancelled) setError(cause instanceof ApiError ? cause.message : "Could not load stock counts.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [apiMode, token, version]);

  return { apiMode, token, counts, loading, error, reload: () => setVersion((v) => v + 1) };
}

type Counts = ReturnType<typeof useCounts>;

/* ------------------------------------------------------------------ */
/* List                                                               */
/* ------------------------------------------------------------------ */

export function StockCountsPage() {
  const data = useCounts();
  if (!data.apiMode) return <ModulePage module={COUNTS_MODULE} />;
  return <ApiCountsList data={data} />;
}

function ApiCountsList({ data }: { data: Counts }) {
  const { can } = useSession();
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [branches, setBranches] = useState<ApiBranch[]>([]);
  const [warehouseId, setWarehouseId] = useState("");
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open || !data.token) return;
    hrApi.branches(data.token).then(setBranches).catch(() => undefined);
  }, [open, data.token]);

  async function create() {
    if (!data.token) return;
    if (!warehouseId) {
      setError("Choose a warehouse.");
      return;
    }
    setSaving(true);
    try {
      const count = await stockApi.createCount(data.token, warehouseId);
      toast({ title: `${count.number} started`, description: "System quantities were snapshotted." });
      setOpen(false);
      data.reload();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Could not create the count.");
    } finally {
      setSaving(false);
    }
  }

  if (data.loading) return <SkeletonTable />;
  if (data.error) {
    return (
      <main id="main" className="flex flex-col gap-4">
        <h1 className="text-[26px] font-extrabold tracking-tight">Stock Counts</h1>
        <section className="card p-8 text-center">
          <p className="text-[13px] font-semibold text-danger">{data.error}</p>
          <Button variant="secondary" className="mt-3" onClick={data.reload}>Try again</Button>
        </section>
      </main>
    );
  }

  const openCounts = data.counts.filter((entry) => !["Posted", "Cancelled"].includes(entry.status)).length;
  const netVariance = data.counts.reduce((sum, entry) => sum + entry.variance, 0);

  return (
    <main id="main" className="flex flex-col gap-4">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-ink-4">Inventory</p>
          <h1 className="mt-1 flex flex-wrap items-center gap-2 text-[26px] font-extrabold leading-tight tracking-tight">
            Stock Counts
            <span className="rounded-full bg-success-soft px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-success">Live API</span>
          </h1>
          <p className="mt-1 text-[12.5px] font-medium text-ink-3">Physical count sessions and variance review.</p>
        </div>
        {can("inventory.adjust") ? (
          <Button onClick={() => setOpen(true)}>
            <IconPlus className="size-3.5" />
            New count
          </Button>
        ) : null}
      </header>

      <section aria-label="Stock counts summary" className="grid gap-4 sm:grid-cols-3">
        {[
          { label: "Count sessions", value: String(data.counts.length), hint: "All time" },
          { label: "Open", value: String(openCounts), hint: "Not yet posted" },
          { label: "Net variance", value: `${netVariance > 0 ? "+" : ""}${formatInt(netVariance)}`, hint: "Counted − system units" },
        ].map((stat) => (
          <article key={stat.label} className="card p-4">
            <p className="text-[12px] font-semibold text-ink-3">{stat.label}</p>
            <p className="mt-1 text-[24px] font-extrabold leading-none tracking-tight">{stat.value}</p>
            <p className="mt-1.5 text-[11px] font-medium text-ink-4">{stat.hint}</p>
          </article>
        ))}
      </section>

      <section className="card overflow-hidden">
        <div className="no-scrollbar overflow-x-auto">
          <table className="w-full min-w-[680px] border-collapse">
            <caption className="sr-only">Stock count sessions from the Northstar API</caption>
            <thead>
              <tr>
                {["Count No.", "Warehouse", "Status", "Items", "Counted", "Variance"].map((label, index) => (
                  <th key={label} scope="col" className={`border-y border-line-soft bg-app/50 px-3 py-2.5 text-left text-[10.5px] font-bold uppercase tracking-[0.04em] text-ink-3 ${index > 2 ? "text-right" : ""}`}>{label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.counts.length === 0 ? (
                <tr><td colSpan={6} className="px-5 py-12 text-center text-[13px] font-medium text-ink-3">No count sessions yet.</td></tr>
              ) : (
                data.counts.map((entry) => (
                  <tr key={entry.id} className="transition-colors hover:bg-line-soft/50">
                    <td className="whitespace-nowrap border-b border-line-soft px-3 py-2.5">
                      <Link href={`/stock-counts/${entry.number}`} className="text-[12px] font-bold hover:text-primary">{entry.number}</Link>
                    </td>
                    <td className="whitespace-nowrap border-b border-line-soft px-3 py-2.5 text-[11px] font-bold text-ink-2">{entry.warehouse.code}</td>
                    <td className="border-b border-line-soft px-3 py-2.5"><StatusBadge status={entry.status} size="sm" /></td>
                    <td className="border-b border-line-soft px-3 py-2.5 text-right text-[12px] font-semibold">{entry.itemsCount}</td>
                    <td className="border-b border-line-soft px-3 py-2.5 text-right text-[12px] font-semibold">{entry.countedLines}</td>
                    <td className={cn("border-b border-line-soft px-3 py-2.5 text-right text-[12px] font-extrabold", entry.variance !== 0 && "text-warning")}>
                      {entry.variance > 0 ? "+" : ""}{formatInt(entry.variance)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="Start a stock count"
        description="The system snapshots today's on-hand quantities for the selected warehouse."
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
            <Button onClick={() => void create()} disabled={saving}>{saving ? "Starting…" : "Start count"}</Button>
          </>
        }
      >
        <Field label="Warehouse" htmlFor="count-warehouse" required error={error}>
          <Select id="count-warehouse" value={warehouseId} onChange={(event) => { setWarehouseId(event.target.value); setError(undefined); }}>
            <option value="">Select a warehouse…</option>
            {branches.flatMap((branch) =>
              branch.warehouses.map((warehouse) => (
                <option key={warehouse.id} value={warehouse.id}>{warehouse.code} · {branch.code}</option>
              ))
            )}
          </Select>
        </Field>
      </Dialog>
    </main>
  );
}

/* ------------------------------------------------------------------ */
/* Count sheet                                                        */
/* ------------------------------------------------------------------ */

export function ApiCountSheet({ number }: { number: string }) {
  const data = useCounts();
  const count = data.counts.find((entry) => entry.number === number);

  if (data.loading && !count) return <SkeletonTable />;
  if (!count) return <RecordMissing backHref="/stock-counts" backLabel="Back to Stock Counts" />;
  return <ApiCountSheetForm key={count.id} count={count} data={data} />;
}

function ApiCountSheetForm({ count, data }: { count: ApiStockCount; data: Counts }) {
  const { can } = useSession();
  const { toast } = useToast();
  const postKey = useRef<string>(globalThis.crypto?.randomUUID?.() ?? `cnt-${Date.now()}`);
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(count.items.map((item) => [item.id, item.counted === null ? "" : String(item.counted)]))
  );
  const [confirm, setConfirm] = useState<"approve" | "post" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  const editable = ["Counting", "Submitted"].includes(count.status);
  const lines = count.items.map((item) => {
    const value = values[item.id] === "" || values[item.id] === undefined ? null : Number(values[item.id]);
    return { ...item, value, variance: value === null ? null : value - item.system };
  });
  const countedLines = lines.filter((line) => line.value !== null).length;
  const varianceUnits = lines.reduce((sum, line) => sum + (line.variance ?? 0), 0);

  async function save() {
    if (!data.token) return;
    const payload = lines.filter((line) => line.value !== null).map((line) => ({ itemId: line.id, countedQuantity: line.value as number }));
    if (payload.length === 0) {
      setError("Enter at least one counted quantity.");
      return;
    }
    setBusy(true);
    setError(undefined);
    try {
      await stockApi.saveCountLines(data.token, count.id, payload);
      toast({ title: "Counts saved", description: "Counted quantities stored in the API." });
      data.reload();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Could not save the counts.");
    } finally {
      setBusy(false);
    }
  }

  async function approve() {
    if (!data.token) return;
    setBusy(true);
    setError(undefined);
    try {
      await stockApi.approveCount(data.token, count.id);
      toast({ title: `${count.number} approved`, description: "Variances can now be posted." });
      data.reload();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Could not approve the count.");
    } finally {
      setBusy(false);
      setConfirm(null);
    }
  }

  async function post() {
    if (!data.token) return;
    setBusy(true);
    setError(undefined);
    try {
      const result = await stockApi.postCount(data.token, count.id, postKey.current);
      toast({ title: `${count.number} posted`, description: "Variance movements recorded in the stock ledger." });
      if (!result.duplicate) data.reload();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Could not post the adjustments.");
    } finally {
      setBusy(false);
      setConfirm(null);
    }
  }

  return (
    <main id="main" className="flex flex-col gap-4">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <Link href="/stock-counts" className="inline-flex items-center gap-1.5 text-[12px] font-bold text-ink-3 hover:text-ink">
            <IconArrowLeft className="size-3.5" />
            Back to Stock Counts
          </Link>
          <div className="mt-2 flex flex-wrap items-center gap-2.5">
            <h1 className="text-[26px] font-extrabold leading-tight tracking-tight">{count.number}</h1>
            <StatusBadge status={count.status} />
          </div>
          <p className="mt-1 text-[12.5px] font-medium text-ink-3">
            Full count · {count.warehouse.code} · counted by {count.countedBy ?? "unknown"}
          </p>
        </div>
        {can("inventory.adjust") ? (
          <div className="flex flex-wrap items-center gap-2">
            {editable ? <Button variant="secondary" onClick={() => void save()} disabled={busy}>Save counts</Button> : null}
            {["Counting", "Submitted"].includes(count.status) ? (
              <Button onClick={() => setConfirm("approve")} disabled={busy || countedLines < count.items.length}>Approve variances</Button>
            ) : null}
            {count.status === "Approved" ? (
              <Button variant="danger" onClick={() => setConfirm("post")} disabled={busy}>Post adjustments</Button>
            ) : null}
          </div>
        ) : null}
      </header>

      {error ? (
        <p role="alert" className="rounded-xl border border-danger/30 bg-danger-soft px-3.5 py-2.5 text-[12px] font-semibold text-danger">{error}</p>
      ) : null}

      <section aria-label="Count summary" className="grid gap-4 sm:grid-cols-3">
        {[
          { label: "Lines counted", value: `${countedLines} / ${count.items.length}` },
          { label: "Lines with variance", value: String(lines.filter((line) => (line.variance ?? 0) !== 0).length) },
          { label: "Net variance", value: `${varianceUnits > 0 ? "+" : ""}${formatInt(varianceUnits)} units` },
        ].map((stat) => (
          <article key={stat.label} className="card p-4">
            <p className="text-[12px] font-semibold text-ink-3">{stat.label}</p>
            <p className="mt-1 text-[22px] font-extrabold leading-none tracking-tight">{stat.value}</p>
          </article>
        ))}
      </section>

      <section className="card overflow-hidden">
        <h2 className="px-5 py-4 text-[16px] font-extrabold tracking-tight">Count sheet</h2>
        <div className="no-scrollbar overflow-x-auto">
          <table className="w-full min-w-[620px] border-collapse">
            <caption className="sr-only">System quantity versus counted quantity per product</caption>
            <thead>
              <tr>
                {["Item", "System", "Counted", "Variance"].map((label, index) => (
                  <th key={label} scope="col" className={`border-y border-line-soft bg-app/50 px-3 py-2.5 text-left text-[10.5px] font-bold uppercase tracking-[0.04em] text-ink-3 ${index > 0 ? "text-right" : ""}`}>{label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {lines.map((line) => (
                <tr key={line.id}>
                  <td className="border-b border-line-soft px-3 py-2.5">
                    <span className="block text-[12.5px] font-bold">{line.product.name}</span>
                    <span className="block text-[10.5px] font-medium text-ink-3">{line.product.sku}</span>
                  </td>
                  <td className="border-b border-line-soft px-3 py-2.5 text-right text-[12px] font-semibold">{formatInt(line.system)}</td>
                  <td className="border-b border-line-soft px-3 py-2.5 text-right">
                    <input
                      inputMode="numeric"
                      value={values[line.id] ?? ""}
                      disabled={!editable || !can("inventory.adjust")}
                      onChange={(event) => setValues((current) => ({ ...current, [line.id]: event.target.value.replace(/[^0-9]/g, "") }))}
                      aria-label={`Counted quantity for ${line.product.name}`}
                      placeholder="—"
                      className="h-8 w-20 rounded-lg border border-line bg-card px-2 text-right text-[12px] font-semibold disabled:bg-line-soft/60 disabled:text-ink-3"
                    />
                  </td>
                  <td className={cn("border-b border-line-soft px-3 py-2.5 text-right text-[12px] font-extrabold", (line.variance ?? 0) > 0 ? "text-success" : (line.variance ?? 0) < 0 ? "text-danger" : "text-ink-3")}>
                    {line.variance === null ? "—" : `${line.variance > 0 ? "+" : ""}${formatInt(line.variance)}`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <ConfirmDialog
        open={confirm !== null}
        onClose={() => setConfirm(null)}
        onConfirm={() => (confirm === "approve" ? void approve() : void post())}
        title={confirm === "approve" ? "Approve these variances?" : "Post the variance adjustments?"}
        description={
          confirm === "approve"
            ? "Approval allows the variance adjustments to be posted to the stock ledger."
            : "Compensating stock movements are posted for every variance. This cannot be edited afterwards."
        }
        confirmLabel={busy ? "Working…" : confirm === "approve" ? "Approve" : "Post adjustments"}
        tone={confirm === "post" ? "danger" : "primary"}
      />
    </main>
  );
}
