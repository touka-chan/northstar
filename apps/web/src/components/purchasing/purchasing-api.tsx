"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { ApiError } from "@/lib/api";
import { purchasingApi, type ApiPurchaseOrder, type ReceiptLineInput } from "@/lib/purchasing-api";
import { useSession } from "@/components/session-provider";
import { RecordMissing } from "@/components/module/record-missing";
import { NoPermission } from "@/components/module/no-permission";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Field, Input, Select } from "@/components/ui/field";
import { ProgressBar } from "@/components/ui/progress";
import { SkeletonTable } from "@/components/ui/skeleton";
import { StatusBadge } from "@/components/ui/status-badge";
import { useToast } from "@/components/ui/toast";
import { IconArrowLeft, IconSearch } from "@/components/ui/icons";
import { formatInt, formatPHP } from "@/lib/format";
import { isoLabel } from "@/lib/sales";
import { usePurchaseOrders } from "./use-purchase-orders";

const dateLabel = (iso: string | null) => (iso ? isoLabel(iso.slice(0, 10)) : "—");

const progressOf = (order: ApiPurchaseOrder) =>
  order.ordered === 0 ? 0 : Math.round((order.received / order.ordered) * 100);

/* ------------------------------------------------------------------ */
/* List                                                               */
/* ------------------------------------------------------------------ */

export function ApiPurchaseOrderList() {
  const data = usePurchaseOrders();
  const { can } = useSession();
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");

  if (data.loading) {
    return (
      <main id="main" className="flex flex-col gap-4">
        <h1 className="text-[26px] font-extrabold tracking-tight">Purchase Orders</h1>
        <SkeletonTable />
      </main>
    );
  }
  if (data.error) {
    return (
      <main id="main" className="flex flex-col gap-4">
        <h1 className="text-[26px] font-extrabold tracking-tight">Purchase Orders</h1>
        <section className="card p-8 text-center">
          <p className="text-[13px] font-semibold text-danger">{data.error}</p>
          <Button variant="secondary" className="mt-3" onClick={data.reload}>Try again</Button>
        </section>
      </main>
    );
  }

  const needle = query.trim().toLowerCase();
  const rows = data.orders.filter(
    (order) =>
      (!status || order.status === status) &&
      (!needle || `${order.number} ${order.supplier.name} ${order.warehouse.code}`.toLowerCase().includes(needle))
  );
  const open = data.orders.filter((order) => ["Submitted", "Approved", "Partially Received", "Overdue"].includes(order.status)).length;
  const awaiting = data.orders.filter((order) => order.status === "Submitted").length;
  const overdue = data.orders.filter((order) => order.status === "Overdue").length;
  const visibleValue = rows.reduce((sum, order) => sum + order.total, 0);
  const statuses = Array.from(new Set(data.orders.map((order) => order.status))).sort();

  return (
    <main id="main" className="flex flex-col gap-4">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-ink-4">Procurement</p>
          <h1 className="mt-1 flex flex-wrap items-center gap-2 text-[26px] font-extrabold leading-tight tracking-tight">
            Purchase Orders
            <span className="rounded-full bg-success-soft px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-success">Live API</span>
          </h1>
          <p className="mt-1 text-[12.5px] font-medium text-ink-3">
            Supplier orders from draft to receipt. Creating or approving a PO never changes stock.
          </p>
        </div>
        {can("purchase_order.create") ? (
          <Link href="/purchase-orders/new" className="btn-primary">New purchase order</Link>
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
          <span className="w-44">
            <Select value={status} onChange={(event) => setStatus(event.target.value)} aria-label="Filter by status" className="h-9 text-[12px]">
              <option value="">All statuses</option>
              {statuses.map((entry) => (<option key={entry} value={entry}>{entry}</option>))}
            </Select>
          </span>
          <p className="ml-auto text-[11.5px] font-medium text-ink-3">
            <b className="text-ink-2">{rows.length}</b> orders · <b className="text-ink-2">{formatPHP(visibleValue)}</b>
          </p>
        </div>

        <div className="no-scrollbar overflow-x-auto">
          <table className="w-full min-w-[780px] border-collapse">
            <caption className="sr-only">Purchase orders from the Northstar API</caption>
            <thead>
              <tr>
                {["PO No.", "Supplier", "Dest.", "Recv.", "Amount", "Expected", "Status"].map((label, index) => (
                  <th
                    key={label}
                    scope="col"
                    className={`border-y border-line-soft bg-app/50 px-3 py-2.5 text-left text-[10.5px] font-bold uppercase tracking-[0.04em] text-ink-3 ${index === 4 || index === 5 ? "text-right" : ""}`}
                  >
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-5 py-12 text-center text-[13px] font-medium text-ink-3">No purchase orders match the current filters.</td>
                </tr>
              ) : (
                rows.map((order) => (
                  <tr key={order.id} className="transition-colors hover:bg-line-soft/50">
                    <td className="whitespace-nowrap border-b border-line-soft px-3 py-2.5">
                      <Link href={`/purchase-orders/${order.number}`} className="text-[12px] font-bold hover:text-primary">{order.number}</Link>
                    </td>
                    <td className="border-b border-line-soft px-3 py-2.5 text-[12.5px] font-semibold">{order.supplier.name}</td>
                    <td className="whitespace-nowrap border-b border-line-soft px-3 py-2.5 text-[11px] font-bold text-ink-2">{order.warehouse.code}</td>
                    <td className="whitespace-nowrap border-b border-line-soft px-3 py-2.5">
                      <span className="flex items-center gap-2">
                        <ProgressBar value={order.received} max={order.ordered} tone={order.received >= order.ordered ? "success" : "primary"} label={`${order.number} received quantity`} showPercent={false} />
                        <span className="text-[11px] font-bold text-ink-2">{formatInt(order.received)}/{formatInt(order.ordered)}</span>
                      </span>
                    </td>
                    <td className="whitespace-nowrap border-b border-line-soft px-3 py-2.5 text-right text-[12px] font-extrabold">{formatPHP(order.total)}</td>
                    <td className="whitespace-nowrap border-b border-line-soft px-3 py-2.5 text-right text-[12px] font-semibold text-ink-2">{dateLabel(order.expectedDate)}</td>
                    <td className="border-b border-line-soft px-3 py-2.5"><StatusBadge status={order.status} size="sm" /></td>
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

type PoAction = "submit" | "approve" | "reject";

const ACTION_COPY: Record<PoAction, { title: string; description: string; confirm: string; tone: "primary" | "danger" }> = {
  submit: {
    title: "Submit this purchase order for approval?",
    description: "It moves to Submitted and the branch manager is notified. No stock changes.",
    confirm: "Submit",
    tone: "primary",
  },
  approve: {
    title: "Approve this purchase order?",
    description: "Approval is recorded against your user. The supplier can then deliver against it.",
    confirm: "Approve",
    tone: "primary",
  },
  reject: {
    title: "Reject this purchase order?",
    description: "It returns to the requester with your comments. It can no longer be received.",
    confirm: "Reject",
    tone: "danger",
  },
};

export function ApiPurchaseOrderDetail({ number }: { number: string }) {
  const data = usePurchaseOrders();
  const { can } = useSession();
  const { toast } = useToast();
  const [action, setAction] = useState<PoAction | null>(null);
  const [busy, setBusy] = useState(false);
  const order = data.orders.find((entry) => entry.number === number);

  if (data.loading && !order) return <SkeletonTable />;
  if (!order) return <RecordMissing backHref="/purchase-orders" backLabel="Back to Purchase Orders" />;

  const canSubmit = can("purchase_order.create") && order.status === "Draft";
  const canDecide = can("purchase_order.approve") && order.status === "Submitted";
  const canReceive = can("goods_receipt.post") && ["Approved", "Partially Received", "Overdue"].includes(order.status);

  async function run() {
    if (!action || !data.token || !order) return;
    setBusy(true);
    try {
      if (action === "submit") await purchasingApi.submit(data.token, order.id);
      else if (action === "approve") await purchasingApi.approve(data.token, order.id);
      else await purchasingApi.reject(data.token, order.id);
      toast({
        title: `${order.number} ${action === "reject" ? "rejected" : action === "approve" ? "approved" : "submitted"}`,
        description: "Saved to the Northstar API.",
        tone: action === "reject" ? "error" : "success",
      });
      data.reload();
    } catch (cause) {
      toast({ title: "Could not update the order", description: cause instanceof Error ? cause.message : "Unknown error", tone: "error" });
    } finally {
      setBusy(false);
      setAction(null);
    }
  }

  const steps = [
    { title: "Created", detail: order.requestedBy ?? undefined, state: "done" as const },
    { title: "Submitted for approval", state: order.status === "Draft" ? ("current" as const) : ("done" as const) },
    {
      title: order.status === "Rejected" ? "Rejected" : "Approved",
      detail: order.approvedBy ?? (order.status === "Submitted" ? "Branch manager review" : undefined),
      state: order.status === "Rejected" ? ("blocked" as const) : ["Approved", "Partially Received", "Received", "Overdue"].includes(order.status) ? ("done" as const) : order.status === "Submitted" ? ("current" as const) : ("todo" as const),
    },
    {
      title: order.status === "Partially Received" ? "Partially received" : "Goods received",
      detail: order.received > 0 ? `${formatInt(order.received)} of ${formatInt(order.ordered)} units accepted` : undefined,
      state: order.status === "Received" ? ("done" as const) : order.status === "Partially Received" ? ("current" as const) : ("todo" as const),
    },
  ];

  return (
    <main id="main" className="flex flex-col gap-4">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <Link href="/purchase-orders" className="inline-flex items-center gap-1.5 text-[12px] font-bold text-ink-3 transition-colors hover:text-ink">
            <IconArrowLeft className="size-3.5" />
            Back to Purchase Orders
          </Link>
          <div className="mt-2 flex flex-wrap items-center gap-2.5">
            <h1 className="text-[26px] font-extrabold leading-tight tracking-tight">{order.number}</h1>
            <StatusBadge status={order.status} />
          </div>
          <p className="mt-1 text-[12.5px] font-medium text-ink-3">
            {order.supplier.name} · {order.warehouse.code} · {order.terms ?? "No terms"}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canReceive ? (
            <Link href={`/goods-receipts/new?po=${order.number}`} className="btn-primary">Receive goods</Link>
          ) : null}
          {canSubmit ? <Button onClick={() => setAction("submit")}>Submit for approval</Button> : null}
          {canDecide ? (
            <>
              <Button onClick={() => setAction("approve")}>Approve</Button>
              <Button variant="secondary" className="text-danger" onClick={() => setAction("reject")}>Reject</Button>
            </>
          ) : null}
        </div>
      </header>

      <section aria-label="Purchase order summary" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <article className="card p-4">
          <p className="text-[12px] font-semibold text-ink-3">Order value</p>
          <p className="mt-1 text-[22px] font-extrabold leading-none tracking-tight">{formatPHP(order.total)}</p>
          <p className="mt-1.5 text-[11px] font-medium text-ink-4">{order.items.length} line items</p>
        </article>
        <article className="card p-4">
          <p className="text-[12px] font-semibold text-ink-3">Received</p>
          <p className="mt-1 text-[22px] font-extrabold leading-none tracking-tight">
            {formatInt(order.received)} <span className="text-[14px] font-bold text-ink-3">/ {formatInt(order.ordered)}</span>
          </p>
          <ProgressBar value={order.received} max={order.ordered} tone={order.received >= order.ordered ? "success" : "primary"} label="Received units" className="mt-2" />
        </article>
        <article className="card p-4">
          <p className="text-[12px] font-semibold text-ink-3">Outstanding</p>
          <p className="mt-1 text-[22px] font-extrabold leading-none tracking-tight">{formatInt(order.ordered - order.received)}</p>
          <p className="mt-1.5 text-[11px] font-medium text-ink-4">units still to be received</p>
        </article>
        <article className="card p-4">
          <p className="text-[12px] font-semibold text-ink-3">Expected delivery</p>
          <p className="mt-1 text-[22px] font-extrabold leading-none tracking-tight">{dateLabel(order.expectedDate)}</p>
          <p className="mt-1.5 text-[11px] font-medium text-ink-4">{order.branch.code} branch</p>
        </article>
      </section>

      <div className="grid gap-4 xl:grid-cols-3">
        <section className="card overflow-hidden xl:col-span-2" aria-label="Line items">
          <div className="flex items-center justify-between gap-3 px-5 py-4">
            <h2 className="text-[16px] font-extrabold tracking-tight">Line items</h2>
            <span className="text-[11.5px] font-bold text-ink-3">{progressOf(order)}% received</span>
          </div>
          <div className="no-scrollbar overflow-x-auto">
            <table className="w-full min-w-[560px] border-collapse">
              <caption className="sr-only">Ordered, received and outstanding quantities per line item</caption>
              <thead>
                <tr>
                  {["Item", "Ordered", "Received", "Outstanding", "Unit cost", "Line total"].map((label, index) => (
                    <th key={label} scope="col" className={`border-y border-line-soft bg-app/50 px-3 py-2.5 text-left text-[10.5px] font-bold uppercase tracking-[0.04em] text-ink-3 ${index > 0 ? "text-right" : ""}`}>{label}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {order.items.map((item) => (
                  <tr key={item.id}>
                    <td className="border-b border-line-soft px-3 py-2.5">
                      <span className="block text-[12.5px] font-bold">{item.product.name}</span>
                      <span className="block text-[10.5px] font-medium text-ink-3">{item.product.sku}</span>
                    </td>
                    <td className="border-b border-line-soft px-3 py-2.5 text-right text-[12px] font-semibold">{formatInt(item.quantityOrdered)}</td>
                    <td className="border-b border-line-soft px-3 py-2.5 text-right text-[12px] font-semibold">{formatInt(item.quantityReceived)}</td>
                    <td className="border-b border-line-soft px-3 py-2.5 text-right text-[12px] font-extrabold">{formatInt(item.outstanding)}</td>
                    <td className="border-b border-line-soft px-3 py-2.5 text-right text-[12px] font-semibold">{formatPHP(item.unitCost)}</td>
                    <td className="border-b border-line-soft px-3 py-2.5 text-right text-[12px] font-extrabold">{formatPHP(item.quantityOrdered * item.unitCost)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td className="px-3 py-3 text-[12px] font-extrabold" colSpan={5}>Total</td>
                  <td className="px-3 py-3 text-right text-[13px] font-extrabold">{formatPHP(order.total)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </section>

        <div className="flex flex-col gap-4">
          <section className="card p-5" aria-label="Document timeline">
            <h2 className="text-[16px] font-extrabold tracking-tight">Timeline</h2>
            <ol className="mt-3 flex flex-col">
              {steps.map((step, index) => (
                <li key={step.title} className="relative flex gap-3 pb-4 last:pb-0">
                  {index < steps.length - 1 ? (
                    <span aria-hidden="true" className={`absolute left-[5px] top-4 h-full w-px ${step.state === "done" ? "bg-success/40" : "bg-line"}`} />
                  ) : null}
                  <span
                    aria-hidden="true"
                    className={`relative mt-1 size-[11px] shrink-0 rounded-full border-2 ${step.state === "done" ? "border-success bg-success" : step.state === "current" ? "border-primary bg-card" : step.state === "blocked" ? "border-danger bg-danger-soft" : "border-line bg-card"}`}
                  />
                  <span className="min-w-0">
                    <span className={`block text-[12.5px] font-bold leading-snug ${step.state === "todo" ? "text-ink-3" : ""} ${step.state === "blocked" ? "text-danger" : ""}`}>{step.title}</span>
                    {step.detail ? <span className="mt-0.5 block text-[11px] font-medium text-ink-3">{step.detail}</span> : null}
                  </span>
                </li>
              ))}
            </ol>
          </section>

          <section className="card p-5" aria-label="Receipts">
            <h2 className="text-[16px] font-extrabold tracking-tight">Receipts</h2>
            {order.receipts.length === 0 ? (
              <p className="mt-2 text-[12px] font-medium text-ink-3">No goods received yet.</p>
            ) : (
              <ul className="mt-2 flex flex-col gap-1.5">
                {order.receipts.map((receipt) => (
                  <li key={receipt.id} className="flex items-center justify-between gap-3 rounded-xl border border-line px-3 py-2.5 text-[12px] font-bold">
                    {receipt.number}
                    <span className="text-[11px] font-medium text-ink-3">{formatInt(receipt.accepted)} accepted · {dateLabel(receipt.postedAt)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>

      <ConfirmDialog
        open={action !== null}
        onClose={() => setAction(null)}
        onConfirm={run}
        title={action ? ACTION_COPY[action].title : ""}
        description={action ? ACTION_COPY[action].description : ""}
        confirmLabel={busy ? "Working…" : action ? ACTION_COPY[action].confirm : "Confirm"}
        tone={action ? ACTION_COPY[action].tone : "primary"}
      />
    </main>
  );
}

/* ------------------------------------------------------------------ */
/* Receiving                                                          */
/* ------------------------------------------------------------------ */

interface Entry {
  received: string;
  accepted: string;
  rejected: string;
  damaged: string;
}

const EMPTY: Entry = { received: "", accepted: "", rejected: "", damaged: "" };

const receivable = (order: ApiPurchaseOrder) =>
  ["Approved", "Partially Received", "Overdue"].includes(order.status);

export function ApiReceivingForm({ initialPo }: { initialPo?: string }) {
  const data = usePurchaseOrders();
  const { can } = useSession();
  const { toast } = useToast();
  const idempotencyKey = useRef<string>(globalThis.crypto?.randomUUID?.() ?? `rcv-${Date.now()}`);
  const sources = data.orders.filter(receivable);
  const [poNumber, setPoNumber] = useState(initialPo ?? "");
  const [entries, setEntries] = useState<Record<string, Entry>>({});
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [posted, setPosted] = useState<null | { number: string; status: string; accepted: number }>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();

  if (!can("goods_receipt.post")) {
    return <NoPermission permission="goods_receipt.post" backHref="/goods-receipts" backLabel="Goods Receipts" />;
  }
  if (data.loading && data.orders.length === 0) return <SkeletonTable />;
  if (data.error) {
    return (
      <main id="main" className="flex flex-col gap-4">
        <h1 className="text-[26px] font-extrabold tracking-tight">Receive goods</h1>
        <section className="card p-8 text-center">
          <p className="text-[13px] font-semibold text-danger">{data.error}</p>
          <Button variant="secondary" className="mt-3" onClick={data.reload}>Try again</Button>
        </section>
      </main>
    );
  }

  if (posted) {
    return (
      <main id="main" className="flex flex-col gap-4">
        <h1 className="text-[26px] font-extrabold tracking-tight">Goods receipt posted</h1>
        <section className="card p-8 text-center">
          <h2 className="text-[20px] font-extrabold tracking-tight">{posted.number}</h2>
          <p className="mt-2 text-[13px] font-medium leading-relaxed text-ink-3">
            {posted.accepted} accepted units increased stock. The purchase order is now{" "}
            <b className="text-ink-2">{posted.status}</b>.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
            <Link href="/purchase-orders" className="btn-primary">Back to Purchase Orders</Link>
            <Button variant="secondary" onClick={() => { setPosted(null); setEntries({}); setPoNumber(""); idempotencyKey.current = globalThis.crypto?.randomUUID?.() ?? `rcv-${Date.now()}`; }}>
              Record another receipt
            </Button>
          </div>
        </section>
      </main>
    );
  }

  const order = sources.find((entry) => entry.number === poNumber);
  const lines = order
    ? order.items.map((item) => {
        const entry = entries[item.id] ?? EMPTY;
        const received = Number(entry.received || 0);
        const accepted = Number(entry.accepted || 0);
        const rejected = Number(entry.rejected || 0);
        const damaged = Number(entry.damaged || 0);
        const errors: string[] = [];
        if (received > item.outstanding) errors.push(`Received exceeds the ${item.outstanding} outstanding.`);
        if (accepted + rejected + damaged !== received) errors.push("Accepted + rejected + damaged must equal received.");
        return { item, entry, received, accepted, rejected, damaged, errors };
      })
    : [];
  const totalAccepted = lines.reduce((sum, line) => sum + line.accepted, 0);
  const totalReceived = lines.reduce((sum, line) => sum + line.received, 0);
  const hasErrors = lines.some((line) => line.errors.length > 0);
  const canPost = Boolean(order) && totalReceived > 0 && !hasErrors && !saving;

  function setField(itemId: string, field: keyof Entry, value: string) {
    setEntries((current) => ({
      ...current,
      [itemId]: { ...(current[itemId] ?? EMPTY), [field]: value.replace(/[^0-9]/g, "") },
    }));
  }

  async function post() {
    if (!order || !data.token || !canPost) return;
    setSaving(true);
    setError(undefined);
    try {
      const payload: ReceiptLineInput[] = lines.map((line) => ({
        poItemId: line.item.id,
        received: line.received,
        accepted: line.accepted,
        rejected: line.rejected,
        damaged: line.damaged,
      }));
      const result = await purchasingApi.receive(data.token, order.id, payload, idempotencyKey.current);
      setConfirmOpen(false);
      setPosted({ number: result.number, status: result.purchaseOrderStatus, accepted: totalAccepted });
      toast({ title: `Receipt ${result.number} posted`, description: `${totalAccepted} accepted units added to stock.` });
    } catch (cause) {
      setConfirmOpen(false);
      setError(cause instanceof ApiError ? cause.message : "Could not post the receipt.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <main id="main" className="flex flex-col gap-4">
      <header>
        <Link href="/goods-receipts" className="inline-flex items-center gap-1.5 text-[12px] font-bold text-ink-3 hover:text-ink">
          <IconArrowLeft className="size-3.5" />
          Back to Goods Receipts
        </Link>
        <h1 className="mt-2 text-[26px] font-extrabold leading-tight tracking-tight">Receive goods</h1>
        <p className="mt-1 text-[12.5px] font-medium text-ink-3">
          Record what physically arrived. Only accepted quantities increase stock (SRS §6.6).
        </p>
      </header>

      {error ? (
        <p role="alert" className="rounded-xl border border-danger/30 bg-danger-soft px-4 py-3 text-[12px] font-semibold text-danger">{error}</p>
      ) : null}

      <section className="card p-5">
        <Field label="Purchase order" htmlFor="api-receive-po" required hint="Only approved, partially received or overdue orders can receive goods.">
          <Select id="api-receive-po" value={poNumber} onChange={(event) => setPoNumber(event.target.value)}>
            <option value="">Select a purchase order…</option>
            {sources.map((entry) => (
              <option key={entry.id} value={entry.number}>{entry.number} · {entry.supplier.name} · {entry.warehouse.code}</option>
            ))}
          </Select>
        </Field>
      </section>

      {order ? (
        <>
          <section className="card overflow-hidden" aria-label="Receipt lines">
            <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-4">
              <div>
                <h2 className="text-[16px] font-extrabold tracking-tight">{order.number}</h2>
                <p className="mt-0.5 text-[11.5px] font-medium text-ink-3">
                  {order.supplier.name} · destination <b className="text-ink-2">{order.warehouse.code}</b> · already received {formatInt(order.received)} units
                </p>
              </div>
              <p className="text-[11.5px] font-bold text-ink-3">Accepted + rejected + damaged = received</p>
            </div>
            <div className="no-scrollbar overflow-x-auto">
              <table className="w-full min-w-[860px] border-collapse">
                <caption className="sr-only">Enter received quantities per purchase order line</caption>
                <thead>
                  <tr>
                    {["Item", "Outstanding", "Received", "Accepted", "Rejected", "Damaged"].map((label, index) => (
                      <th key={label} scope="col" className={`border-y border-line-soft bg-app/50 px-3 py-2.5 text-left text-[10.5px] font-bold uppercase tracking-[0.04em] text-ink-3 ${index > 0 ? "text-right" : ""}`}>{label}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {lines.map(({ item, entry, errors: lineErrors }) => (
                    <tr key={item.id}>
                      <td className="border-b border-line-soft px-3 py-2.5">
                        <span className="block text-[12.5px] font-bold">{item.product.name}</span>
                        <span className="block text-[10.5px] font-medium text-ink-3">{item.product.sku}</span>
                        {lineErrors.length > 0 ? <span className="mt-0.5 block text-[10.5px] font-bold text-danger">{lineErrors[0]}</span> : null}
                      </td>
                      <td className="border-b border-line-soft px-3 py-2.5 text-right text-[12px] font-bold">{formatInt(item.outstanding)}</td>
                      {(["received", "accepted", "rejected", "damaged"] as const).map((field) => (
                        <td key={field} className="border-b border-line-soft px-3 py-2.5 text-right">
                          <Input
                            inputMode="numeric"
                            value={entry[field]}
                            onChange={(event) => setField(item.id, field, event.target.value)}
                            aria-label={`${field} quantity for ${item.product.name}`}
                            className="ml-auto h-8 w-16 px-2 text-right text-[12px]"
                          />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <td className="px-3 py-3 text-[12px] font-extrabold" colSpan={2}>Totals</td>
                    <td className="px-3 py-3 text-right text-[12.5px] font-extrabold">{formatInt(totalReceived)}</td>
                    <td className="px-3 py-3 text-right text-[12.5px] font-extrabold text-success">{formatInt(totalAccepted)}</td>
                    <td colSpan={2} />
                  </tr>
                </tfoot>
              </table>
            </div>
          </section>

          <section className="card p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-[12px] font-medium text-ink-3">
                Posting adds <b className="text-success">{formatInt(totalAccepted)} accepted</b> units to{" "}
                <b className="text-ink-2">{order.warehouse.code}</b>.
              </p>
              <Button disabled={!canPost} onClick={() => setConfirmOpen(true)}>{saving ? "Posting…" : "Post receipt"}</Button>
            </div>
          </section>
        </>
      ) : (
        <section className="card p-8 text-center">
          <p className="text-[13px] font-semibold text-ink-3">Select a purchase order to start receiving.</p>
        </section>
      )}

      <ConfirmDialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onConfirm={post}
        title="Post this goods receipt?"
        description={`${formatInt(totalAccepted)} accepted units will be added to ${order?.warehouse.code ?? ""}. Posted receipts create stock movements and cannot be edited; corrections use a reversal.`}
        confirmLabel="Post receipt"
      />
    </main>
  );
}
