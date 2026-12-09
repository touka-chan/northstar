"use client";

import Link from "next/link";
import { useState } from "react";
import {
  findSalesOrder,
  soFulfilled,
  soOrdered,
  soOutstanding,
  soProgress,
  soReserved,
  soTotal,
  isoLabel,
  type SoLine,
  type SoStatus,
} from "@/lib/sales";
import { formatInt, formatPHP } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/field";
import { ProgressBar } from "@/components/ui/progress";
import { StatusBadge } from "@/components/ui/status-badge";
import { useToast } from "@/components/ui/toast";
import { useSession } from "@/components/session-provider";
import { useScope } from "@/components/scope-provider";
import { branchOf } from "@/lib/scope";
import { IconArrowLeft } from "@/components/ui/icons";
import { RecordMissing } from "@/components/module/record-missing";
import { OutsideScope } from "@/components/module/outside-scope";
import { ApiSalesOrderDetail } from "./sales-api";

type Action = "confirm" | "cancel";

export function SalesOrderDetail({ no }: { no: string }) {
  const { apiUser, token } = useSession();
  if (apiUser && token) return <ApiSalesOrderDetail number={no} />;
  return <DemoSalesOrderDetail no={no} />;
}

function DemoSalesOrderDetail({ no }: { no: string }) {
  const doc = findSalesOrder(no);
  const { toast } = useToast();
  const { can } = useSession();
  const { inScope } = useScope();
  const [status, setStatus] = useState<SoStatus | null>(doc?.status ?? null);
  const [lines, setLines] = useState<SoLine[] | null>(doc ? doc.lines.map((line) => ({ ...line })) : null);
  const [action, setAction] = useState<Action | null>(null);
  const [dispatchOpen, setDispatchOpen] = useState(false);
  const [dispatchValues, setDispatchValues] = useState<Record<string, string>>({});

  if (!doc || !status || !lines) {
    return <RecordMissing backHref="/sales-orders" backLabel="Back to Sales Orders" />;
  }
  if (!inScope(doc.warehouse)) {
    return (
      <OutsideScope record={doc.no} branch={branchOf(doc.warehouse)} backHref="/sales-orders" backLabel="Sales Orders" />
    );
  }

  const current = { ...doc, status, lines };
  const ordered = soOrdered(current);
  const fulfilled = soFulfilled(current);
  const reserved = soReserved(current);
  const outstanding = soOutstanding(current);
  const total = soTotal(current);
  const mayCreate = can("sales_order.create");

  const steps = [
    { title: "Created", detail: `${isoLabel(doc.dateISO)} · ${doc.requestedBy}`, state: "done" as const },
    {
      title: "Confirmed",
      detail: status === "Draft" ? "Reserves stock when confirmed" : "Stock reserved",
      state: status === "Draft" ? ("current" as const) : ("done" as const),
    },
    {
      title: "Fulfilled",
      detail: status === "Fulfilled" ? "All lines dispatched" : outstanding > 0 ? `${formatInt(outstanding)} units outstanding` : undefined,
      state: status === "Fulfilled" ? ("done" as const) : status === "Partially Fulfilled" ? ("current" as const) : ("todo" as const),
    },
    { title: "Invoiced", detail: doc.invoiceNo, state: doc.invoiceNo ? ("done" as const) : ("todo" as const) },
  ];

  function runAction() {
    if (!action) return;
    if (action === "confirm") {
      setStatus("Confirmed");
      setLines((current) => current?.map((line) => ({ ...line, reserved: line.ordered })) ?? null);
      toast({ title: `${doc!.no} confirmed`, description: "Stock is reserved. Demo only." });
    } else {
      setStatus("Cancelled");
      setLines((current) => current?.map((line) => ({ ...line, reserved: 0 })) ?? null);
      toast({ title: `${doc!.no} cancelled`, description: "Reservations released. Demo only.", tone: "error" });
    }
    setAction(null);
  }

  function openDispatch() {
    setDispatchValues(
      Object.fromEntries((lines ?? []).map((line) => [line.sku, String(line.ordered - line.fulfilled)]))
    );
    setDispatchOpen(true);
  }

  function postDispatch() {
    if (!lines) return;
    const next = lines.map((line) => {
      const remaining = line.ordered - line.fulfilled;
      const value = Math.min(remaining, Math.max(0, Number(dispatchValues[line.sku] || 0)));
      return {
        ...line,
        fulfilled: line.fulfilled + value,
        reserved: Math.max(0, line.reserved - value),
      };
    });
    const complete = next.every((line) => line.fulfilled >= line.ordered);
    setLines(next);
    setStatus(complete ? "Fulfilled" : "Partially Fulfilled");
    setDispatchOpen(false);
    toast({
      title: complete ? "Sales order fulfilled" : "Partially dispatched",
      description: complete ? "Stock deducted exactly once. Demo only." : "Remaining lines stay reserved. Demo only.",
    });
  }

  return (
    <main id="main" className="flex flex-col gap-4">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <Link href="/sales-orders" className="inline-flex items-center gap-1.5 text-[12px] font-bold text-ink-3 transition-colors hover:text-ink">
            <IconArrowLeft className="size-3.5" />
            Back to Sales Orders
          </Link>
          <div className="mt-2 flex flex-wrap items-center gap-2.5">
            <h1 className="text-[26px] font-extrabold leading-tight tracking-tight">{doc.no}</h1>
            <StatusBadge status={status} />
          </div>
          <p className="mt-1 text-[12.5px] font-medium text-ink-3">
            {doc.customer} · dispatch from {doc.warehouse}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {mayCreate && status === "Draft" ? (
            <>
              <Button onClick={() => setAction("confirm")}>Confirm order</Button>
              <Button variant="secondary" className="text-danger" onClick={() => setAction("cancel")}>
                Cancel
              </Button>
            </>
          ) : null}
          {mayCreate && (status === "Confirmed" || status === "Partially Fulfilled") ? (
            <Button onClick={openDispatch}>Dispatch goods</Button>
          ) : null}
        </div>
      </header>

      <section aria-label="Sales order summary" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <article className="card p-4">
          <p className="text-[12px] font-semibold text-ink-3">Order value</p>
          <p className="mt-1 text-[22px] font-extrabold leading-none tracking-tight">{formatPHP(total)}</p>
          <p className="mt-1.5 text-[11px] font-medium text-ink-4">{lines.length} line items</p>
        </article>
        <article className="card p-4">
          <p className="text-[12px] font-semibold text-ink-3">Fulfilled</p>
          <p className="mt-1 text-[22px] font-extrabold leading-none tracking-tight">
            {formatInt(fulfilled)} <span className="text-[14px] font-bold text-ink-3">/ {formatInt(ordered)}</span>
          </p>
          <ProgressBar value={fulfilled} max={ordered} tone={fulfilled >= ordered ? "success" : "primary"} label="Fulfilled units" className="mt-2" />
        </article>
        <article className="card p-4">
          <p className="text-[12px] font-semibold text-ink-3">Reserved</p>
          <p className="mt-1 text-[22px] font-extrabold leading-none tracking-tight">{formatInt(reserved)}</p>
          <p className="mt-1.5 text-[11px] font-medium text-ink-4">reduces available, not on-hand</p>
        </article>
        <article className="card p-4">
          <p className="text-[12px] font-semibold text-ink-3">Outstanding</p>
          <p className="mt-1 text-[22px] font-extrabold leading-none tracking-tight">{formatInt(outstanding)}</p>
          <p className="mt-1.5 text-[11px] font-medium text-ink-4">units still to dispatch</p>
        </article>
      </section>

      <div className="grid gap-4 xl:grid-cols-3">
        <section className="card overflow-hidden xl:col-span-2" aria-label="Order lines">
          <div className="flex items-center justify-between gap-3 px-5 py-4">
            <h2 className="text-[16px] font-extrabold tracking-tight">Lines</h2>
            <span className="text-[11.5px] font-bold text-ink-3">{soProgress(current)}% fulfilled</span>
          </div>
          <div className="no-scrollbar overflow-x-auto">
            <table className="w-full min-w-[620px] border-collapse">
              <caption className="sr-only">Ordered, reserved, fulfilled and outstanding quantities per line</caption>
              <thead>
                <tr>
                  {["Item", "Ordered", "Reserved", "Fulfilled", "Outstanding", "Unit price", "Line total"].map((label, index) => (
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
                {lines.map((line) => (
                  <tr key={line.sku}>
                    <td className="border-b border-line-soft px-3 py-2.5">
                      <span className="block text-[12.5px] font-bold">{line.name}</span>
                      <span className="block text-[10.5px] font-medium text-ink-3">{line.sku}</span>
                    </td>
                    <td className="border-b border-line-soft px-3 py-2.5 text-right text-[12px] font-semibold">{formatInt(line.ordered)}</td>
                    <td className="border-b border-line-soft px-3 py-2.5 text-right text-[12px] font-semibold">{formatInt(line.reserved)}</td>
                    <td className="border-b border-line-soft px-3 py-2.5 text-right text-[12px] font-semibold">{formatInt(line.fulfilled)}</td>
                    <td className="border-b border-line-soft px-3 py-2.5 text-right text-[12px] font-extrabold">{formatInt(line.ordered - line.fulfilled)}</td>
                    <td className="border-b border-line-soft px-3 py-2.5 text-right text-[12px] font-semibold">{formatPHP(line.unitPrice)}</td>
                    <td className="border-b border-line-soft px-3 py-2.5 text-right text-[12px] font-extrabold">{formatPHP(line.ordered * line.unitPrice)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td className="px-3 py-3 text-[12px] font-extrabold" colSpan={6}>Total</td>
                  <td className="px-3 py-3 text-right text-[13px] font-extrabold">{formatPHP(total)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </section>

        <div className="flex flex-col gap-4">
          <section className="card p-5" aria-label="Order timeline">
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
                      step.state === "done" ? "border-success bg-success" : step.state === "current" ? "border-primary bg-card" : "border-line bg-card"
                    )}
                  />
                  <span className="min-w-0">
                    <span className={cn("block text-[12.5px] font-bold leading-snug", step.state === "todo" && "text-ink-3")}>{step.title}</span>
                    {step.detail ? <span className="mt-0.5 block text-[11px] font-medium text-ink-3">{step.detail}</span> : null}
                  </span>
                </li>
              ))}
            </ol>
          </section>

          <section className="card p-5" aria-label="Customer">
            <h2 className="text-[16px] font-extrabold tracking-tight">Customer</h2>
            <dl className="mt-2 flex flex-col gap-1.5 text-[12px]">
              <div className="flex justify-between gap-3"><dt className="font-semibold text-ink-3">Name</dt><dd className="text-right font-bold">{doc.customer}</dd></div>
              <div className="flex justify-between gap-3"><dt className="font-semibold text-ink-3">Warehouse</dt><dd className="text-right font-bold">{doc.warehouse}</dd></div>
              <div className="flex justify-between gap-3"><dt className="font-semibold text-ink-3">Prepared by</dt><dd className="text-right font-bold">{doc.requestedBy}</dd></div>
            </dl>
            {doc.invoiceNo ? (
              <Link href={`/invoices/${doc.invoiceNo}`} className="mt-3 flex items-center justify-between gap-3 rounded-xl border border-line px-3 py-2.5 text-[12.5px] font-bold transition-colors hover:bg-line-soft">
                {doc.invoiceNo}
                <span className="text-[11px] font-medium text-ink-3">Open invoice</span>
              </Link>
            ) : null}
          </section>
        </div>
      </div>

      <ConfirmDialog
        open={action !== null}
        onClose={() => setAction(null)}
        onConfirm={runAction}
        title={action === "confirm" ? "Confirm this sales order?" : "Cancel this sales order?"}
        description={
          action === "confirm"
            ? "Confirming reserves stock at the dispatch warehouse. On-hand stock does not change until dispatch."
            : "Reserved stock is released. Nothing is dispatched."
        }
        confirmLabel={action === "confirm" ? "Confirm order" : "Cancel order"}
        tone={action === "cancel" ? "danger" : "primary"}
      />

      <Dialog
        open={dispatchOpen}
        onClose={() => setDispatchOpen(false)}
        title="Dispatch goods"
        description={`Post the quantities leaving ${doc.warehouse}. On-hand stock is deducted exactly once.`}
        footer={
          <>
            <Button variant="secondary" onClick={() => setDispatchOpen(false)}>Cancel</Button>
            <Button onClick={postDispatch}>Post dispatch</Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          {lines.map((line) => {
            const remaining = line.ordered - line.fulfilled;
            const value = Number(dispatchValues[line.sku] || 0);
            const invalid = value < 0 || value > remaining;
            return (
              <div key={line.sku} className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[12.5px] font-bold">{line.name}</p>
                  <p className="text-[10.5px] font-medium text-ink-3">{line.sku} · {remaining} remaining</p>
                </div>
                <div>
                  <Input
                    inputMode="numeric"
                    value={dispatchValues[line.sku] ?? ""}
                    onChange={(event) => setDispatchValues((current) => ({ ...current, [line.sku]: event.target.value.replace(/[^0-9]/g, "") }))}
                    aria-label={`Dispatch quantity for ${line.name}`}
                    className={cn("h-9 w-20 text-right", invalid && "border-danger")}
                  />
                  {invalid ? <p className="mt-1 text-right text-[10.5px] font-bold text-danger">Max {remaining}</p> : null}
                </div>
              </div>
            );
          })}
        </div>
      </Dialog>
    </main>
  );
}
