"use client";

import Link from "next/link";
import { useState } from "react";
import { findTransfer, type TransferLine, type TransferStatus } from "@/lib/inventory";
import { formatInt } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/field";
import { StatusBadge } from "@/components/ui/status-badge";
import { useToast } from "@/components/ui/toast";
import { useScope } from "@/components/scope-provider";
import { useSession } from "@/components/session-provider";
import { ApiTransferDetail } from "./transfers-api";
import { branchOf } from "@/lib/scope";
import { IconArrowLeft } from "@/components/ui/icons";
import { RecordMissing } from "@/components/module/record-missing";
import { OutsideScope } from "@/components/module/outside-scope";

type Action = "approve" | "dispatch" | "cancel" | "resolve";

const COPY: Record<Action, { title: string; description: string; confirm: string; tone: "primary" | "danger" }> = {
  approve: {
    title: "Approve this transfer?",
    description: "Approval allows the source warehouse to dispatch stock.",
    confirm: "Approve",
    tone: "primary",
  },
  dispatch: {
    title: "Dispatch this transfer?",
    description: "Stock leaves the source warehouse and becomes in-transit. Company-wide quantity does not change.",
    confirm: "Dispatch",
    tone: "primary",
  },
  cancel: {
    title: "Cancel this transfer?",
    description: "The destination will not expect this stock. Nothing moves.",
    confirm: "Cancel transfer",
    tone: "danger",
  },
  resolve: {
    title: "Resolve the discrepancy?",
    description: "Mark the shortfall as investigated and close the transfer as received with a discrepancy record.",
    confirm: "Resolve & close",
    tone: "primary",
  },
};

export function TransferDetail({ no }: { no: string }) {
  const { apiUser, token } = useSession();
  if (apiUser && token) return <ApiTransferDetail number={no} />;
  return <DemoTransferDetail no={no} />;
}

function DemoTransferDetail({ no }: { no: string }) {
  const doc = findTransfer(no);
  const { toast } = useToast();
  const { inScope } = useScope();
  const [status, setStatus] = useState<TransferStatus | null>(doc?.status ?? null);
  const [lines, setLines] = useState<TransferLine[] | null>(doc ? doc.lines.map((entry) => ({ ...entry })) : null);
  const [confirm, setConfirm] = useState<Action | null>(null);
  const [receiveOpen, setReceiveOpen] = useState(false);
  const [receiveValues, setReceiveValues] = useState<Record<string, string>>({});

  if (!doc || !status || !lines) {
    return <RecordMissing backHref="/transfers" backLabel="Back to Transfers" />;
  }
  if (!inScope(doc.from) && !inScope(doc.to)) {
    return (
      <OutsideScope record={doc.no} branch={branchOf(doc.from)} backHref="/transfers" backLabel="Transfers" />
    );
  }

  const requested = lines.reduce((sum, entry) => sum + entry.requested, 0);
  const dispatched = lines.reduce((sum, entry) => sum + entry.dispatched, 0);
  const received = lines.reduce((sum, entry) => sum + entry.received, 0);
  const discrepancy = dispatched - received;

  const steps = [
    { title: "Submitted", state: status !== "Draft" ? "done" : "current" },
    {
      title: "Approved",
      state: ["Approved", "In Transit", "Partially Received", "Received", "Disputed"].includes(status)
        ? "done"
        : status === "Cancelled"
          ? "blocked"
          : "current",
    },
    {
      title: "In transit",
      state: ["In Transit", "Partially Received", "Received"].includes(status)
        ? "done"
        : status === "Approved"
          ? "current"
          : "todo",
    },
    {
      title: "Received at destination",
      state: status === "Received" ? "done" : status === "Partially Received" || status === "Disputed" ? "blocked" : "todo",
    },
  ] as const;

  function run() {
    if (!confirm) return;
    if (confirm === "approve") {
      setStatus("Approved");
      toast({ title: `${doc!.no} approved`, description: "Demo only: nothing is persisted." });
    } else if (confirm === "dispatch") {
      setLines((current) => current?.map((entry) => ({ ...entry, dispatched: entry.requested })) ?? null);
      setStatus("In Transit");
      toast({ title: `${doc!.no} dispatched`, description: "Stock is now in transit. Demo only." });
    } else if (confirm === "cancel") {
      setStatus("Cancelled");
      toast({ title: `${doc!.no} cancelled`, description: "Demo only: nothing is persisted.", tone: "error" });
    } else if (confirm === "resolve") {
      setStatus("Received");
      toast({ title: `${doc!.no} closed with a discrepancy record`, description: "Demo only." });
    }
    setConfirm(null);
  }

  function openReceive() {
    setReceiveValues(Object.fromEntries(lines!.map((entry) => [entry.sku, String(entry.dispatched - entry.received)])));
    setReceiveOpen(true);
  }

  function postReceive() {
    const next = lines!.map((entry) => {
      const remaining = entry.dispatched - entry.received;
      const value = Math.min(remaining, Math.max(0, Number(receiveValues[entry.sku] || 0)));
      return { ...entry, received: entry.received + value };
    });
    const complete = next.every((entry) => entry.received >= entry.dispatched);
    setLines(next);
    setStatus(complete ? "Received" : "Partially Received");
    setReceiveOpen(false);
    toast({
      title: complete ? "Transfer fully received" : "Transfer partially received",
      description: complete ? "Destination stock updated. Demo only." : "Remaining units stay in transit. Demo only.",
    });
  }

  return (
    <main id="main" className="flex flex-col gap-4">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <Link
            href="/transfers"
            className="inline-flex items-center gap-1.5 text-[12px] font-bold text-ink-3 transition-colors hover:text-ink"
          >
            <IconArrowLeft className="size-3.5" />
            Back to Transfers
          </Link>
          <div className="mt-2 flex flex-wrap items-center gap-2.5">
            <h1 className="text-[26px] font-extrabold leading-tight tracking-tight">{doc.no}</h1>
            <StatusBadge status={status} />
          </div>
          <p className="mt-1 text-[12.5px] font-medium text-ink-3">
            {doc.from} → {doc.to} · requested by {doc.requestedBy} · {doc.date}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {status === "Submitted" ? (
            <>
              <Button onClick={() => setConfirm("approve")}>Approve</Button>
              <Button variant="secondary" className="text-danger" onClick={() => setConfirm("cancel")}>
                Cancel
              </Button>
            </>
          ) : null}
          {status === "Approved" ? <Button onClick={() => setConfirm("dispatch")}>Dispatch</Button> : null}
          {status === "In Transit" || status === "Partially Received" ? (
            <Button onClick={openReceive}>Receive goods</Button>
          ) : null}
          {status === "Disputed" ? (
            <Button onClick={() => setConfirm("resolve")}>Resolve discrepancy</Button>
          ) : null}
        </div>
      </header>

      <section aria-label="Transfer summary" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { label: "Requested", value: `${formatInt(requested)} units` },
          { label: "Dispatched", value: `${formatInt(dispatched)} units` },
          { label: "Received", value: `${formatInt(received)} units` },
          {
            label: "Discrepancy",
            value: `${formatInt(discrepancy)} units`,
            danger: discrepancy > 0,
          },
        ].map((stat) => (
          <article key={stat.label} className="card p-4">
            <p className="text-[12px] font-semibold text-ink-3">{stat.label}</p>
            <p className={cn("mt-1 text-[22px] font-extrabold leading-none tracking-tight", stat.danger && discrepancy > 0 && "text-danger")}>
              {stat.value}
            </p>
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
                {lines.map((entry) => (
                  <tr key={entry.sku}>
                    <td className="border-b border-line-soft px-3 py-2.5">
                      <span className="block text-[12.5px] font-bold">{entry.name}</span>
                      <span className="block text-[10.5px] font-medium text-ink-3">{entry.sku}</span>
                    </td>
                    <td className="border-b border-line-soft px-3 py-2.5 text-right text-[12px] font-semibold">
                      {formatInt(entry.requested)}
                    </td>
                    <td className="border-b border-line-soft px-3 py-2.5 text-right text-[12px] font-semibold">
                      {formatInt(entry.dispatched)}
                    </td>
                    <td className="border-b border-line-soft px-3 py-2.5 text-right text-[12px] font-semibold">
                      {formatInt(entry.received)}
                    </td>
                    <td
                      className={cn(
                        "border-b border-line-soft px-3 py-2.5 text-right text-[12px] font-extrabold",
                        entry.dispatched - entry.received > 0 ? "text-danger" : "text-success"
                      )}
                    >
                      {formatInt(entry.dispatched - entry.received)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <div className="flex flex-col gap-4">
          <section className="card p-5" aria-label="Transfer timeline">
            <h2 className="text-[16px] font-extrabold tracking-tight">Timeline</h2>
            <ol className="mt-3 flex flex-col">
              {steps.map((step, index) => (
                <li key={step.title} className="relative flex gap-3 pb-4 last:pb-0">
                  {index < steps.length - 1 ? (
                    <span
                      aria-hidden="true"
                      className={cn("absolute left-[5px] top-4 h-full w-px", step.state === "done" ? "bg-success/40" : "bg-line")}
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
                  <span className="text-[12.5px] font-bold leading-snug">{step.title}</span>
                </li>
              ))}
            </ol>
          </section>
          <section className="card p-5" aria-label="Transfer reason">
            <h2 className="text-[16px] font-extrabold tracking-tight">Reason</h2>
            <p className="mt-1.5 text-[12.5px] font-medium leading-relaxed text-ink-3">{doc.reason}</p>
            <p className="mt-3 rounded-lg bg-app/70 p-2.5 text-[11px] font-medium leading-relaxed text-ink-3">
              A transfer must not create or destroy company-wide quantity, except for documented discrepancies (BR-009).
            </p>
          </section>
        </div>
      </div>

      <ConfirmDialog
        open={confirm !== null}
        onClose={() => setConfirm(null)}
        onConfirm={run}
        title={confirm ? COPY[confirm].title : ""}
        description={confirm ? COPY[confirm].description : ""}
        confirmLabel={confirm ? COPY[confirm].confirm : "Confirm"}
        tone={confirm ? COPY[confirm].tone : "primary"}
      />

      <Dialog
        open={receiveOpen}
        onClose={() => setReceiveOpen(false)}
        title="Receive transfer"
        description={`Record the quantities that arrived at ${doc.to}. Units not received stay in transit.`}
        footer={
          <>
            <Button variant="secondary" onClick={() => setReceiveOpen(false)}>
              Cancel
            </Button>
            <Button onClick={postReceive}>Post receipt</Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          {lines.map((entry) => {
            const remaining = entry.dispatched - entry.received;
            const value = Number(receiveValues[entry.sku] || 0);
            const invalid = value < 0 || value > remaining;
            return (
              <div key={entry.sku} className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[12.5px] font-bold">{entry.name}</p>
                  <p className="text-[10.5px] font-medium text-ink-3">
                    {entry.sku} · {remaining} remaining
                  </p>
                </div>
                <div>
                  <Input
                    inputMode="numeric"
                    value={receiveValues[entry.sku] ?? ""}
                    onChange={(event) =>
                      setReceiveValues((current) => ({ ...current, [entry.sku]: event.target.value.replace(/[^0-9]/g, "") }))
                    }
                    aria-label={`Received quantity for ${entry.name}`}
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
