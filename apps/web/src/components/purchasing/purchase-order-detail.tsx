"use client";

import Link from "next/link";
import { useState } from "react";
import {
  findPo,
  poOrdered,
  poOutstanding,
  poProgress,
  poReceived,
  poTimeline,
  poTotal,
  type PoStatus,
} from "@/lib/documents";
import { formatInt, formatPHP } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { ProgressBar } from "@/components/ui/progress";
import { StatusBadge } from "@/components/ui/status-badge";
import { useToast } from "@/components/ui/toast";
import { useSession } from "@/components/session-provider";
import { useScope } from "@/components/scope-provider";
import { branchOf } from "@/lib/scope";
import { IconArrowLeft, IconPlus } from "@/components/ui/icons";
import { RecordMissing } from "@/components/module/record-missing";
import { OutsideScope } from "@/components/module/outside-scope";
import { ApiPurchaseOrderDetail } from "./purchasing-api";

type Action = "submit" | "approve" | "reject" | "close";

const ACTION_COPY: Record<Action, { title: string; description: string; confirm: string; tone: "primary" | "danger" }> = {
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
  close: {
    title: "Close this purchase order?",
    description: "Closing stops further receiving. Outstanding quantities are written off the order.",
    confirm: "Close PO",
    tone: "primary",
  },
};

const STATUS_AFTER: Record<Action, PoStatus> = {
  submit: "Submitted",
  approve: "Approved",
  reject: "Rejected",
  close: "Closed",
};

export function PurchaseOrderDetail({ no }: { no: string }) {
  const { apiUser, token } = useSession();
  if (apiUser && token) return <ApiPurchaseOrderDetail number={no} />;
  return <DemoPurchaseOrderDetail no={no} />;
}

function DemoPurchaseOrderDetail({ no }: { no: string }) {
  const po = findPo(no);
  const { toast } = useToast();
  const { can } = useSession();
  const { inScope } = useScope();
  const [status, setStatus] = useState<PoStatus | null>(po?.status ?? null);
  const [action, setAction] = useState<Action | null>(null);

  if (!po || !status) {
    return <RecordMissing backHref="/purchase-orders" backLabel="Back to Purchase Orders" />;
  }
  if (!inScope(po.destination)) {
    return (
      <OutsideScope
        record={po.no}
        branch={branchOf(po.destination)}
        backHref="/purchase-orders"
        backLabel="Purchase Orders"
      />
    );
  }

  const current = { ...po, status };
  const ordered = poOrdered(po);
  const received = poReceived(po);
  const outstanding = poOutstanding(po);
  const total = poTotal(po);
  const timeline = poTimeline(current);

  const actions: Action[] = [];
  if (status === "Draft" && can("purchase_order.create")) actions.push("submit");
  if (status === "Submitted" && can("purchase_order.approve")) actions.push("approve", "reject");
  if (
    ["Approved", "Overdue", "Partially Received", "Received"].includes(status) &&
    can("purchase_order.approve")
  ) {
    actions.push("close");
  }
  const canReceive = ["Approved", "Partially Received", "Overdue"].includes(status) && can("goods_receipt.post");

  function run() {
    if (!action) return;
    const next = STATUS_AFTER[action];
    setStatus(next);
    toast({
      title: `${po!.no} ${next === "Closed" ? "closed" : `marked ${next}`}`,
      description: "Demo only: the change lives in this session and is not persisted.",
      tone: action === "reject" ? "error" : "success",
    });
  }

  return (
    <main id="main" className="flex flex-col gap-4">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <Link
            href="/purchase-orders"
            className="inline-flex items-center gap-1.5 text-[12px] font-bold text-ink-3 transition-colors hover:text-ink"
          >
            <IconArrowLeft className="size-3.5" />
            Back to Purchase Orders
          </Link>
          <div className="mt-2 flex flex-wrap items-center gap-2.5">
            <h1 className="text-[26px] font-extrabold leading-tight tracking-tight">{po.no}</h1>
            <StatusBadge status={status} />
          </div>
          <p className="mt-1 text-[12.5px] font-medium text-ink-3">
            {po.supplier} · {po.destination} · {po.terms}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canReceive ? (
            <Link href={`/goods-receipts/new?po=${po.no}`} className="btn-primary">
              <IconPlus className="size-3.5" />
              Receive goods
            </Link>
          ) : null}
          {actions.map((entry) => (
            <Button
              key={entry}
              variant={entry === "reject" ? "secondary" : entry === "close" ? "secondary" : "primary"}
              className={entry === "reject" ? "text-danger hover:bg-danger-soft" : entry === "close" ? "" : "btn-primary"}
              onClick={() => setAction(entry)}
            >
              {entry === "submit"
                ? "Submit for approval"
                : entry === "approve"
                  ? "Approve"
                  : entry === "reject"
                    ? "Reject"
                    : "Close PO"}
            </Button>
          ))}
        </div>
      </header>

      <section aria-label="Purchase order summary" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <article className="card p-4">
          <p className="text-[12px] font-semibold text-ink-3">Order value</p>
          <p className="mt-1 text-[22px] font-extrabold leading-none tracking-tight">{formatPHP(total)}</p>
          <p className="mt-1.5 text-[11px] font-medium text-ink-4">{po.lines.length} line items</p>
        </article>
        <article className="card p-4">
          <p className="text-[12px] font-semibold text-ink-3">Received</p>
          <p className="mt-1 text-[22px] font-extrabold leading-none tracking-tight">
            {formatInt(received)} <span className="text-[14px] font-bold text-ink-3">/ {formatInt(ordered)}</span>
          </p>
          <ProgressBar
            value={received}
            max={ordered}
            tone={received >= ordered ? "success" : "primary"}
            label="Received units"
            className="mt-2"
          />
        </article>
        <article className="card p-4">
          <p className="text-[12px] font-semibold text-ink-3">Outstanding</p>
          <p className="mt-1 text-[22px] font-extrabold leading-none tracking-tight">{formatInt(outstanding)}</p>
          <p className="mt-1.5 text-[11px] font-medium text-ink-4">units still to be received</p>
        </article>
        <article className="card p-4">
          <p className="text-[12px] font-semibold text-ink-3">Expected delivery</p>
          <p className="mt-1 text-[22px] font-extrabold leading-none tracking-tight">{po.expectedLabel}</p>
          <p className={cn("mt-1.5 text-[11px] font-bold", status === "Overdue" ? "text-danger" : "text-ink-4")}>
            {status === "Overdue" ? "Past the expected date" : `Requested by ${po.requestedBy}`}
          </p>
        </article>
      </section>

      <div className="grid gap-4 xl:grid-cols-3">
        <section className="card overflow-hidden xl:col-span-2" aria-label="Line items">
          <div className="flex items-center justify-between gap-3 px-5 py-4">
            <h2 className="text-[16px] font-extrabold tracking-tight">Line items</h2>
            <span className="text-[11.5px] font-bold text-ink-3">{poProgress(po)}% received</span>
          </div>
          <div className="no-scrollbar overflow-x-auto">
            <table className="w-full min-w-[560px] border-collapse">
              <caption className="sr-only">Ordered, received and outstanding quantities per line item</caption>
              <thead>
                <tr>
                  {["Item", "Ordered", "Received", "Outstanding", "Unit cost", "Line total"].map((label, index) => (
                    <th
                      key={label}
                      scope="col"
                      className={cn(
                        "border-y border-line-soft bg-app/50 px-3 py-2.5 text-left text-[10.5px] font-bold uppercase tracking-[0.04em] text-ink-3",
                        index > 0 && "text-right"
                      )}
                    >
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {po.lines.map((entry) => (
                  <tr key={entry.sku}>
                    <td className="border-b border-line-soft px-3 py-2.5 last:border-b-0">
                      <span className="block text-[12.5px] font-bold">{entry.name}</span>
                      <span className="block text-[10.5px] font-medium text-ink-3">
                        {entry.sku} · {entry.unit}
                      </span>
                    </td>
                    <td className="border-b border-line-soft px-3 py-2.5 text-right text-[12px] font-semibold">
                      {formatInt(entry.ordered)}
                    </td>
                    <td className="border-b border-line-soft px-3 py-2.5 text-right text-[12px] font-semibold">
                      {formatInt(entry.received)}
                    </td>
                    <td className="border-b border-line-soft px-3 py-2.5 text-right text-[12px] font-extrabold">
                      {formatInt(entry.ordered - entry.received)}
                    </td>
                    <td className="border-b border-line-soft px-3 py-2.5 text-right text-[12px] font-semibold">
                      {formatPHP(entry.unitCost)}
                    </td>
                    <td className="border-b border-line-soft px-3 py-2.5 text-right text-[12px] font-extrabold">
                      {formatPHP(entry.ordered * entry.unitCost)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td className="px-3 py-3 text-[12px] font-extrabold" colSpan={5}>
                    Total
                  </td>
                  <td className="px-3 py-3 text-right text-[13px] font-extrabold">{formatPHP(total)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </section>

        <div className="flex flex-col gap-4">
          <section className="card p-5" aria-label="Document timeline">
            <h2 className="text-[16px] font-extrabold tracking-tight">Timeline</h2>
            <ol className="mt-3 flex flex-col">
              {timeline.map((step, index) => (
                <li key={step.title} className="relative flex gap-3 pb-4 last:pb-0">
                  {index < timeline.length - 1 ? (
                    <span
                      aria-hidden="true"
                      className={cn(
                        "absolute left-[5px] top-4 h-full w-px",
                        step.state === "done" ? "bg-success/40" : "bg-line"
                      )}
                    />
                  ) : null}
                  <span
                    aria-hidden="true"
                    className={cn(
                      "relative mt-1 size-[11px] shrink-0 rounded-full border-2",
                      step.state === "done"
                        ? "border-success bg-success"
                        : step.state === "current"
                          ? "border-primary bg-card"
                          : step.state === "blocked"
                            ? "border-danger bg-danger-soft"
                            : "border-line bg-card"
                    )}
                  />
                  <span className="min-w-0">
                    <span
                      className={cn(
                        "block text-[12.5px] font-bold leading-snug",
                        step.state === "todo" && "text-ink-3",
                        step.state === "blocked" && "text-danger"
                      )}
                    >
                      {step.title}
                    </span>
                    {step.detail ? (
                      <span className="mt-0.5 block text-[11px] font-medium text-ink-3">{step.detail}</span>
                    ) : null}
                  </span>
                </li>
              ))}
            </ol>
          </section>

          {po.receipt ? (
            <section className="card p-5" aria-label="Linked receipt">
              <h2 className="text-[16px] font-extrabold tracking-tight">Linked receipt</h2>
              <Link
                href={`/goods-receipts/${po.receipt.no}`}
                className="mt-2 flex items-center justify-between gap-3 rounded-xl border border-line px-3 py-2.5 text-[12.5px] font-bold transition-colors hover:bg-line-soft"
              >
                {po.receipt.no}
                <span className="text-[11px] font-medium text-ink-3">{po.receipt.date}</span>
              </Link>
            </section>
          ) : null}

          <section className="card p-5" aria-label="Supplier">
            <h2 className="text-[16px] font-extrabold tracking-tight">Supplier</h2>
            <dl className="mt-2 flex flex-col gap-1.5 text-[12px]">
              <div className="flex justify-between gap-3">
                <dt className="font-semibold text-ink-3">Name</dt>
                <dd className="text-right font-bold">{po.supplier}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="font-semibold text-ink-3">Terms</dt>
                <dd className="text-right font-bold">{po.terms}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="font-semibold text-ink-3">Destination</dt>
                <dd className="text-right font-bold">{po.destination}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="font-semibold text-ink-3">Requested by</dt>
                <dd className="text-right font-bold">{po.requestedBy}</dd>
              </div>
            </dl>
          </section>
        </div>
      </div>

      <ConfirmDialog
        open={action !== null}
        onClose={() => setAction(null)}
        onConfirm={run}
        title={action ? ACTION_COPY[action].title : ""}
        description={action ? ACTION_COPY[action].description : ""}
        confirmLabel={action ? ACTION_COPY[action].confirm : "Confirm"}
        tone={action ? ACTION_COPY[action].tone : "primary"}
      />
    </main>
  );
}
