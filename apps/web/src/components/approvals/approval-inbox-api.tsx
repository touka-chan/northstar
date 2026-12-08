"use client";

import Link from "next/link";
import { useState } from "react";
import { ApiError } from "@/lib/api";
import { purchasingApi } from "@/lib/purchasing-api";
import { useSession } from "@/components/session-provider";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { SkeletonTable } from "@/components/ui/skeleton";
import { StatusBadge } from "@/components/ui/status-badge";
import { useToast } from "@/components/ui/toast";
import { IconArrowUpRight, IconInbox } from "@/components/ui/icons";
import { formatPHP } from "@/lib/format";
import { isoLabel } from "@/lib/sales";
import { usePurchaseOrders, type PurchaseOrders } from "@/components/purchasing/use-purchase-orders";
import { cn } from "@/lib/utils";

type Decision = "Approved" | "Rejected";

export function ApiApprovalInbox() {
  const { apiUser, token } = useSession();
  if (!apiUser || !token) return null;
  return <ApiApprovalQueue token={token} />;
}

function ApiApprovalQueue({ token }: { token: string }) {
  const data = usePurchaseOrders();
  const { can } = useSession();
  const { toast } = useToast();
  const canDecide = can("approval.decide") || can("purchase_order.approve");
  const pending = data.orders.filter((order) => order.status === "Submitted");
  const decided = data.orders.filter((order) => ["Approved", "Rejected"].includes(order.status));
  const [selectedId, setSelectedId] = useState<string>();
  const [confirm, setConfirm] = useState<Decision | null>(null);
  const [busy, setBusy] = useState(false);

  if (data.loading) return <SkeletonTable />;
  if (data.error) {
    return (
      <main id="main" className="flex flex-col gap-4">
        <h1 className="text-[26px] font-extrabold tracking-tight">Approvals</h1>
        <section className="card p-8 text-center">
          <p className="text-[13px] font-semibold text-danger">{data.error}</p>
          <Button variant="secondary" className="mt-3" onClick={data.reload}>Try again</Button>
        </section>
      </main>
    );
  }

  const selected = pending.find((order) => order.id === selectedId) ?? pending[0] ?? decided[0];

  async function decide(decision: Decision) {
    if (!selected) return;
    setBusy(true);
    try {
      if (decision === "Approved") await purchasingApi.approve(token, selected.id);
      else await purchasingApi.reject(token, selected.id);
      toast({
        title: `${selected.number} ${decision.toLowerCase()}`,
        description: "Recorded in the Northstar API.",
        tone: decision === "Approved" ? "success" : "error",
      });
      data.reload();
    } catch (cause) {
      toast({ title: "Could not record the decision", description: cause instanceof ApiError ? cause.message : "Unknown error", tone: "error" });
    } finally {
      setBusy(false);
      setConfirm(null);
    }
  }

  return (
    <main id="main" className="flex flex-col gap-4">
      <header>
        <h1 className="text-[26px] font-extrabold leading-tight tracking-tight">Approvals</h1>
        <p className="mt-1 text-[12.5px] font-medium text-ink-3">
          Submitted purchase orders waiting for a decision. Transfers and expenses join once their APIs land.
        </p>
      </header>

      <section aria-label="Approvals summary" className="grid gap-4 sm:grid-cols-3">
        {[
          { label: "Pending", value: String(pending.length), hint: "Awaiting a decision" },
          { label: "Approved", value: String(data.orders.filter((order) => order.status === "Approved").length), hint: "All time" },
          { label: "Rejected", value: String(data.orders.filter((order) => order.status === "Rejected").length), hint: "All time" },
        ].map((stat) => (
          <article key={stat.label} className="card p-4">
            <p className="text-[12px] font-semibold text-ink-3">{stat.label}</p>
            <p className="mt-1 text-[24px] font-extrabold leading-none tracking-tight">{stat.value}</p>
            <p className="mt-1.5 text-[11px] font-medium text-ink-4">{stat.hint}</p>
          </article>
        ))}
      </section>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,400px)_1fr]">
        <section className="card flex max-h-[70dvh] min-h-80 flex-col overflow-hidden" aria-label="Approval queue">
          <p className="border-b border-line-soft px-4 py-2.5 text-[11px] font-bold uppercase tracking-[0.08em] text-ink-4">
            Purchase orders · {pending.length}
          </p>
          <ul className="no-scrollbar flex-1 overflow-y-auto">
            {pending.length === 0 ? (
              <li>
                <EmptyState icon={<IconInbox className="size-5" />} title="Nothing to approve" description="No submitted purchase orders right now." />
              </li>
            ) : (
              pending.map((order) => (
                <li key={order.id} className="border-b border-line-soft last:border-b-0">
                  <button
                    type="button"
                    onClick={() => setSelectedId(order.id)}
                    aria-current={selected?.id === order.id ? "true" : undefined}
                    className={cn(
                      "flex w-full flex-col gap-1 px-4 py-3 text-left transition-colors hover:bg-line-soft",
                      selected?.id === order.id && "bg-line-soft/70"
                    )}
                  >
                    <span className="flex items-center gap-2 text-[12.5px] font-extrabold">
                      {order.number}
                      <span className="rounded-md bg-card px-1.5 py-0.5 text-[10px] font-bold text-ink-2 ring-1 ring-line">Purchase order</span>
                    </span>
                    <span className="truncate text-[11.5px] font-medium text-ink-3">
                      {order.supplier.name} · {order.requestedBy ?? "unknown"}
                    </span>
                    <span className="flex items-center justify-between gap-2">
                      <StatusBadge status={order.status} size="sm" />
                      <span className="text-[12px] font-extrabold">{formatPHP(order.total)}</span>
                    </span>
                  </button>
                </li>
              ))
            )}
          </ul>
        </section>

        {selected ? (
          <section className="card p-5" aria-label="Approval details">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-ink-4">Purchase order</p>
                <h2 className="mt-1 text-[20px] font-extrabold tracking-tight">{selected.number}</h2>
                <p className="mt-0.5 text-[12px] font-medium text-ink-3">
                  Requested by {selected.requestedBy ?? "unknown"} · {selected.items.length} lines
                </p>
              </div>
              <StatusBadge status={selected.status} />
            </div>

            <dl className="mt-4 grid grid-cols-1 gap-x-6 sm:grid-cols-2">
              {[
                ["Supplier", selected.supplier.name],
                ["Order value", formatPHP(selected.total)],
                ["Destination", selected.warehouse.code],
                ["Expected", selected.expectedDate ? isoLabel(selected.expectedDate.slice(0, 10)) : "—"],
                ["Terms", selected.terms ?? "No terms"],
                ["Ordered units", String(selected.ordered)],
              ].map(([label, value]) => (
                <div key={label} className="flex items-start justify-between gap-3 border-b border-line-soft py-2.5">
                  <dt className="text-[12px] font-semibold text-ink-3">{label}</dt>
                  <dd className="max-w-[60%] text-right text-[12.5px] font-bold">{value}</dd>
                </div>
              ))}
            </dl>

            <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-line-soft pt-4">
              {selected.status === "Submitted" ? (
                canDecide ? (
                  <>
                    <Button onClick={() => setConfirm("Approved")}>Approve</Button>
                    <Button variant="secondary" className="text-danger" onClick={() => setConfirm("Rejected")}>Reject</Button>
                  </>
                ) : (
                  <p className="text-[12px] font-medium text-ink-3">Your role can review this request but not decide it.</p>
                )
              ) : (
                <p className="text-[12px] font-medium text-ink-3">This order is already {selected.status.toLowerCase()}.</p>
              )}
              <Link href={`/purchase-orders/${selected.number}`} className="ml-auto inline-flex items-center gap-1 text-[12px] font-bold text-primary hover:underline">
                Open order
                <IconArrowUpRight className="size-3" />
              </Link>
            </div>
          </section>
        ) : (
          <section className="card">
            <EmptyState icon={<IconInbox className="size-5" />} title="No approval selected" description="Choose a request from the queue to review it." />
          </section>
        )}
      </div>

      <ConfirmDialog
        open={confirm !== null}
        onClose={() => setConfirm(null)}
        onConfirm={() => confirm && void decide(confirm)}
        title={confirm === "Rejected" ? "Reject this purchase order?" : "Approve this purchase order?"}
        description={
          confirm === "Rejected"
            ? "The requester is notified with your decision. It can no longer be received."
            : "Approval allows the supplier to deliver against this order."
        }
        confirmLabel={busy ? "Working…" : confirm === "Rejected" ? "Reject" : "Approve"}
        tone={confirm === "Rejected" ? "danger" : "primary"}
      />
    </main>
  );
}
