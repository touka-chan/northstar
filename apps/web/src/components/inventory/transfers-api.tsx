"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ApiError } from "@/lib/api";
import { stockApi, type ApiTransfer } from "@/lib/stock-api";
import { useSession } from "@/components/session-provider";
import { MODULE_BY_PATH } from "@/lib/modules";
import { ModulePage } from "@/components/module/module-page";
import { RecordMissing } from "@/components/module/record-missing";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/field";
import { SkeletonTable } from "@/components/ui/skeleton";
import { StatusBadge } from "@/components/ui/status-badge";
import { useToast } from "@/components/ui/toast";
import { IconArrowLeft } from "@/components/ui/icons";
import { formatInt } from "@/lib/format";
import { cn } from "@/lib/utils";

const TRANSFERS_MODULE = MODULE_BY_PATH.get("transfers")!;

function useTransfers() {
  const { apiUser, token } = useSession();
  const apiMode = Boolean(apiUser && token);
  const [transfers, setTransfers] = useState<ApiTransfer[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string>();
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (!apiMode || !token) return;
    let cancelled = false;
    setLoading(true);
    setError(undefined);
    stockApi
      .transfers(token)
      .then((data) => {
        if (!cancelled) setTransfers(data.items);
      })
      .catch((cause: unknown) => {
        if (!cancelled) setError(cause instanceof ApiError ? cause.message : "Could not load transfers.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [apiMode, token, version]);

  return { apiMode, token, transfers, loading, error, reload: () => setVersion((v) => v + 1) };
}

type Transfers = ReturnType<typeof useTransfers>;

/* ------------------------------------------------------------------ */
/* List                                                               */
/* ------------------------------------------------------------------ */

export function TransfersPage() {
  const data = useTransfers();
  if (!data.apiMode) return <ModulePage module={TRANSFERS_MODULE} />;
  return <ApiTransfersList data={data} />;
}

function ApiTransfersList({ data }: { data: Transfers }) {
  if (data.loading) return <SkeletonTable />;
  if (data.error) {
    return (
      <main id="main" className="flex flex-col gap-4">
        <h1 className="text-[26px] font-extrabold tracking-tight">Transfers</h1>
        <section className="card p-8 text-center">
          <p className="text-[13px] font-semibold text-danger">{data.error}</p>
          <Button variant="secondary" className="mt-3" onClick={data.reload}>Try again</Button>
        </section>
      </main>
    );
  }

  const inTransit = data.transfers.filter((entry) => entry.status === "In Transit").length;
  const received = data.transfers.filter((entry) => entry.status === "Received").length;

  return (
    <main id="main" className="flex flex-col gap-4">
      <header>
        <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-ink-4">Inventory</p>
        <h1 className="mt-1 flex flex-wrap items-center gap-2 text-[26px] font-extrabold leading-tight tracking-tight">
          Transfers
          <span className="rounded-full bg-success-soft px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-success">Live API</span>
        </h1>
        <p className="mt-1 text-[12.5px] font-medium text-ink-3">Inter-warehouse stock transfers and discrepancies.</p>
      </header>

      <section aria-label="Transfers summary" className="grid gap-4 sm:grid-cols-3">
        {[
          { label: "Transfers", value: String(data.transfers.length), hint: "All time" },
          { label: "In transit", value: String(inTransit), hint: "Stock between warehouses" },
          { label: "Received", value: String(received), hint: "Completed transfers" },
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
          <table className="w-full min-w-[760px] border-collapse">
            <caption className="sr-only">Transfers from the Northstar API</caption>
            <thead>
              <tr>
                {["Transfer No.", "From", "To", "Requested", "Dispatched", "Received", "Status"].map((label, index) => (
                  <th key={label} scope="col" className={`border-y border-line-soft bg-app/50 px-3 py-2.5 text-left text-[10.5px] font-bold uppercase tracking-[0.04em] text-ink-3 ${index > 2 && index < 6 ? "text-right" : ""}`}>{label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.transfers.length === 0 ? (
                <tr><td colSpan={7} className="px-5 py-12 text-center text-[13px] font-medium text-ink-3">No transfers yet.</td></tr>
              ) : (
                data.transfers.map((entry) => (
                  <tr key={entry.id} className="transition-colors hover:bg-line-soft/50">
                    <td className="whitespace-nowrap border-b border-line-soft px-3 py-2.5">
                      <Link href={`/transfers/${entry.number}`} className="text-[12px] font-bold hover:text-primary">{entry.number}</Link>
                    </td>
                    <td className="whitespace-nowrap border-b border-line-soft px-3 py-2.5 text-[11px] font-bold text-ink-2">{entry.from.code}</td>
                    <td className="whitespace-nowrap border-b border-line-soft px-3 py-2.5 text-[11px] font-bold text-ink-2">{entry.to.code}</td>
                    <td className="border-b border-line-soft px-3 py-2.5 text-right text-[12px] font-semibold">{formatInt(entry.requested)}</td>
                    <td className="border-b border-line-soft px-3 py-2.5 text-right text-[12px] font-semibold">{formatInt(entry.dispatched)}</td>
                    <td className="border-b border-line-soft px-3 py-2.5 text-right text-[12px] font-semibold">{formatInt(entry.received)}</td>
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
/* Detail: dispatch / receive                                          */
/* ------------------------------------------------------------------ */

export function ApiTransferDetail({ number }: { number: string }) {
  const { can } = useSession();
  const data = useTransfers();
  const { toast } = useToast();
  const dispatchKey = useRef<string>(globalThis.crypto?.randomUUID?.() ?? `trf-${Date.now()}`);
  const receiveKey = useRef<string>(globalThis.crypto?.randomUUID?.() ?? `rcv-${Date.now()}`);
  const [confirm, setConfirm] = useState<"approve" | "dispatch" | null>(null);
  const [receiveOpen, setReceiveOpen] = useState(false);
  const [values, setValues] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const transfer = data.transfers.find((entry) => entry.number === number);

  if (data.loading && !transfer) return <SkeletonTable />;
  if (!transfer) return <RecordMissing backHref="/transfers" backLabel="Back to Transfers" />;

  async function run() {
    if (!confirm || !data.token || !transfer) return;
    setBusy(true);
    try {
      if (confirm === "approve") await stockApi.approveTransfer(data.token, transfer.id);
      else await stockApi.dispatchTransfer(data.token, transfer.id, dispatchKey.current);
      toast({ title: `${transfer.number} ${confirm === "approve" ? "approved" : "dispatched"}`, description: "Saved to the Northstar API." });
      data.reload();
    } catch (cause) {
      toast({ title: "Could not update the transfer", description: cause instanceof ApiError ? cause.message : "Unknown error", tone: "error" });
    } finally {
      setBusy(false);
      setConfirm(null);
    }
  }

  function openReceive() {
    if (!transfer) return;
    setValues(Object.fromEntries(transfer.items.map((item) => [item.id, String(item.dispatched - item.received)])));
    setError(undefined);
    setReceiveOpen(true);
  }

  async function postReceive() {
    if (!data.token || !transfer) return;
    const lines = transfer.items
      .map((item) => ({ transferItemId: item.id, quantity: Number(values[item.id] || 0) }))
      .filter((line) => line.quantity > 0);
    if (lines.length === 0) {
      setError("Enter at least one received quantity.");
      return;
    }
    const invalid = transfer.items.some((item) => Number(values[item.id] || 0) > item.dispatched - item.received);
    if (invalid) {
      setError("A quantity exceeds what was dispatched.");
      return;
    }
    setBusy(true);
    setError(undefined);
    try {
      const result = await stockApi.receiveTransfer(data.token, transfer.id, lines, receiveKey.current);
      toast({ title: `Transfer received`, description: `${transfer.number} is now ${result.status}.` });
      setReceiveOpen(false);
      data.reload();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Could not post the receipt.");
    } finally {
      setBusy(false);
    }
  }

  const steps = [
    { title: "Submitted", state: transfer.status !== "Draft" ? "done" : "current" },
    { title: "Approved", state: ["Approved", "In Transit", "Partially Received", "Received"].includes(transfer.status) ? "done" : transfer.status === "Submitted" ? "current" : "todo" },
    { title: "In transit", state: ["In Transit", "Partially Received", "Received"].includes(transfer.status) ? "done" : transfer.status === "Approved" ? "current" : "todo" },
    { title: "Received at destination", state: transfer.status === "Received" ? "done" : ["Partially Received"].includes(transfer.status) ? "blocked" : "todo" },
  ] as const;

  return (
    <main id="main" className="flex flex-col gap-4">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <Link href="/transfers" className="inline-flex items-center gap-1.5 text-[12px] font-bold text-ink-3 hover:text-ink">
            <IconArrowLeft className="size-3.5" />
            Back to Transfers
          </Link>
          <div className="mt-2 flex flex-wrap items-center gap-2.5">
            <h1 className="text-[26px] font-extrabold leading-tight tracking-tight">{transfer.number}</h1>
            <StatusBadge status={transfer.status} />
          </div>
          <p className="mt-1 text-[12.5px] font-medium text-ink-3">
            {transfer.from.code} → {transfer.to.code} · requested by {transfer.requestedBy ?? "unknown"}
          </p>
        </div>
        {can("transfer.manage") ? (
          <div className="flex flex-wrap items-center gap-2">
            {transfer.status === "Submitted" ? <Button onClick={() => setConfirm("approve")}>Approve</Button> : null}
            {transfer.status === "Approved" ? <Button onClick={() => setConfirm("dispatch")}>Dispatch</Button> : null}
            {["In Transit", "Partially Received"].includes(transfer.status) ? <Button onClick={openReceive}>Receive goods</Button> : null}
          </div>
        ) : null}
      </header>

      <section aria-label="Transfer summary" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { label: "Requested", value: `${formatInt(transfer.requested)} units` },
          { label: "Dispatched", value: `${formatInt(transfer.dispatched)} units` },
          { label: "Received", value: `${formatInt(transfer.received)} units` },
          { label: "Discrepancy", value: `${formatInt(transfer.dispatched - transfer.received)} units`, danger: transfer.dispatched > transfer.received },
        ].map((stat) => (
          <article key={stat.label} className="card p-4">
            <p className="text-[12px] font-semibold text-ink-3">{stat.label}</p>
            <p className={cn("mt-1 text-[22px] font-extrabold leading-none tracking-tight", stat.danger && "text-danger")}>{stat.value}</p>
          </article>
        ))}
      </section>

      <div className="grid gap-4 xl:grid-cols-3">
        <section className="card overflow-hidden xl:col-span-2" aria-label="Transfer lines">
          <h2 className="px-5 py-4 text-[16px] font-extrabold tracking-tight">Lines</h2>
          <div className="no-scrollbar overflow-x-auto">
            <table className="w-full min-w-[560px] border-collapse">
              <caption className="sr-only">Requested, dispatched and received quantities</caption>
              <thead>
                <tr>
                  {["Item", "Requested", "Dispatched", "Received", "Discrepancy"].map((label, index) => (
                    <th key={label} scope="col" className={`border-y border-line-soft bg-app/50 px-3 py-2.5 text-left text-[10.5px] font-bold uppercase tracking-[0.04em] text-ink-3 ${index > 0 ? "text-right" : ""}`}>{label}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {transfer.items.map((item) => (
                  <tr key={item.id}>
                    <td className="border-b border-line-soft px-3 py-2.5">
                      <span className="block text-[12.5px] font-bold">{item.product.name}</span>
                      <span className="block text-[10.5px] font-medium text-ink-3">{item.product.sku}</span>
                    </td>
                    <td className="border-b border-line-soft px-3 py-2.5 text-right text-[12px] font-semibold">{formatInt(item.requested)}</td>
                    <td className="border-b border-line-soft px-3 py-2.5 text-right text-[12px] font-semibold">{formatInt(item.dispatched)}</td>
                    <td className="border-b border-line-soft px-3 py-2.5 text-right text-[12px] font-semibold">{formatInt(item.received)}</td>
                    <td className={cn("border-b border-line-soft px-3 py-2.5 text-right text-[12px] font-extrabold", item.dispatched - item.received > 0 ? "text-danger" : "text-success")}>
                      {formatInt(item.dispatched - item.received)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="card p-5" aria-label="Transfer timeline">
          <h2 className="text-[16px] font-extrabold tracking-tight">Timeline</h2>
          <ol className="mt-3 flex flex-col">
            {steps.map((step, index) => (
              <li key={step.title} className="relative flex gap-3 pb-4 last:pb-0">
                {index < steps.length - 1 ? (
                  <span aria-hidden="true" className={cn("absolute left-[5px] top-4 h-full w-px", step.state === "done" ? "bg-success/40" : "bg-line")} />
                ) : null}
                <span
                  aria-hidden="true"
                  className={cn(
                    "relative mt-1 size-[11px] shrink-0 rounded-full border-2",
                    step.state === "done" ? "border-success bg-success" : step.state === "current" ? "border-primary bg-card" : step.state === "blocked" ? "border-danger bg-danger-soft" : "border-line bg-card"
                  )}
                />
                <span className="text-[12.5px] font-bold leading-snug">{step.title}</span>
              </li>
            ))}
          </ol>
        </section>
      </div>

      <ConfirmDialog
        open={confirm !== null}
        onClose={() => setConfirm(null)}
        onConfirm={() => void run()}
        title={confirm === "approve" ? "Approve this transfer?" : "Dispatch this transfer?"}
        description={confirm === "approve" ? "Approval allows the source warehouse to dispatch stock." : "Stock leaves the source warehouse and becomes in-transit. Company-wide quantity does not change."}
        confirmLabel={busy ? "Working…" : confirm === "approve" ? "Approve" : "Dispatch"}
      />

      <Dialog
        open={receiveOpen}
        onClose={() => setReceiveOpen(false)}
        title="Receive transfer"
        description={`Record the quantities that arrived at ${transfer.to.code}.`}
        footer={
          <>
            <Button variant="secondary" onClick={() => setReceiveOpen(false)}>Cancel</Button>
            <Button onClick={() => void postReceive()} disabled={busy}>{busy ? "Posting…" : "Post receipt"}</Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          {error ? <p role="alert" className="rounded-xl border border-danger/30 bg-danger-soft px-3 py-2 text-[11.5px] font-semibold text-danger">{error}</p> : null}
          {transfer.items.map((item) => {
            const remaining = item.dispatched - item.received;
            const value = Number(values[item.id] || 0);
            return (
              <div key={item.id} className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[12.5px] font-bold">{item.product.name}</p>
                  <p className="text-[10.5px] font-medium text-ink-3">{item.product.sku} · {remaining} remaining</p>
                </div>
                <Input
                  inputMode="numeric"
                  aria-label={`Received quantity for ${item.product.name}`}
                  value={values[item.id] ?? ""}
                  onChange={(event) => setValues((current) => ({ ...current, [item.id]: event.target.value.replace(/[^0-9]/g, "") }))}
                  className={cn("h-9 w-20 text-right", value > remaining && "border-danger")}
                />
              </div>
            );
          })}
        </div>
      </Dialog>
    </main>
  );
}
