"use client";

import Link from "next/link";
import { useState } from "react";
import { approvalRequests, type ApprovalRequest, type ApprovalStatus } from "@/lib/documents";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { StatusBadge } from "@/components/ui/status-badge";
import { useToast } from "@/components/ui/toast";
import { useSession } from "@/components/session-provider";
import { IconArrowUpRight, IconInbox } from "@/components/ui/icons";
import { ApiApprovalInbox } from "./approval-inbox-api";

const FILTERS = ["Pending", "Decided", "All"] as const;
type Filter = (typeof FILTERS)[number];

const DOC_HREF: Record<ApprovalRequest["kind"], string> = {
  "Purchase Order": "/purchase-orders",
  Transfer: "/transfers",
  Expense: "/expenses",
};

export function ApprovalInbox() {
  const { apiUser, token } = useSession();
  if (apiUser && token) return <ApiApprovalInbox />;
  return <DemoApprovalInbox />;
}

function DemoApprovalInbox() {
  const { toast } = useToast();
  const { can } = useSession();
  const canDecide = can("approval.decide");
  const [decisions, setDecisions] = useState<Record<string, ApprovalStatus>>({});
  const [filter, setFilter] = useState<Filter>("Pending");
  const [selectedId, setSelectedId] = useState<string | undefined>(approvalRequests[0]?.id);
  const [confirm, setConfirm] = useState<ApprovalStatus | null>(null);

  const effective = (entry: ApprovalRequest): ApprovalStatus => decisions[entry.id] ?? entry.status;

  const list = approvalRequests.filter((entry) => {
    const status = effective(entry);
    if (filter === "Pending") return status === "Pending";
    if (filter === "Decided") return status !== "Pending";
    return true;
  });

  const selected = approvalRequests.find((entry) => entry.id === selectedId) ?? list[0];
  const selectedStatus = selected ? effective(selected) : undefined;

  function decide(status: ApprovalStatus) {
    if (!selected) return;
    setDecisions((current) => ({ ...current, [selected.id]: status }));
    toast({
      title: `${selected.doc} ${status.toLowerCase()}`,
      description: "Demo only: decisions live in this session and are not persisted.",
      tone: status === "Approved" ? "success" : "error",
    });
  }

  return (
    <main id="main" className="flex flex-col gap-4">
      <header>
        <h1 className="text-[26px] font-extrabold leading-tight tracking-tight">Approvals</h1>
        <p className="mt-1 text-[12.5px] font-medium text-ink-3">
          Purchase orders, transfers and expenses waiting for a decision.
        </p>
      </header>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,400px)_1fr]">
        <section className="card flex max-h-[70dvh] min-h-80 flex-col overflow-hidden" aria-label="Approval queue">
          <div className="flex items-center gap-1 border-b border-line-soft px-3 py-2.5" role="tablist" aria-label="Filter approvals">
            {FILTERS.map((entry) => (
              <button
                key={entry}
                type="button"
                role="tab"
                aria-selected={filter === entry}
                onClick={() => setFilter(entry)}
                className={cn(
                  "h-8 rounded-lg px-2.5 text-[11.5px] font-bold transition-colors",
                  filter === entry ? "bg-line-soft text-ink" : "text-ink-3 hover:bg-line-soft hover:text-ink"
                )}
              >
                {entry}
              </button>
            ))}
          </div>
          <ul className="no-scrollbar flex-1 overflow-y-auto">
            {list.length === 0 ? (
              <li>
                <EmptyState
                  icon={<IconInbox className="size-5" />}
                  title="Nothing here"
                  description={filter === "Pending" ? "No pending approvals. You're all caught up." : "No approvals match this filter."}
                />
              </li>
            ) : (
              list.map((entry) => {
                const status = effective(entry);
                const active = selected?.id === entry.id;
                return (
                  <li key={entry.id} className="border-b border-line-soft last:border-b-0">
                    <button
                      type="button"
                      onClick={() => setSelectedId(entry.id)}
                      aria-current={active ? "true" : undefined}
                      className={cn(
                        "flex w-full flex-col gap-1 px-4 py-3 text-left transition-colors hover:bg-line-soft",
                        active && "bg-line-soft/70"
                      )}
                    >
                      <span className="flex flex-wrap items-center gap-2 text-[12.5px] font-extrabold">
                        {entry.doc}
                        <span className="rounded-md bg-card px-1.5 py-0.5 text-[10px] font-bold text-ink-2 ring-1 ring-line">
                          {entry.kind}
                        </span>
                      </span>
                      <span className="truncate text-[11.5px] font-medium text-ink-3">
                        {entry.subject} · {entry.requestedBy}
                      </span>
                      <span className="flex items-center justify-between gap-2">
                        <StatusBadge status={status} size="sm" />
                        <span className="text-[12px] font-extrabold">{entry.amountLabel}</span>
                      </span>
                    </button>
                  </li>
                );
              })
            )}
          </ul>
        </section>

        {selected ? (
          <section className="card p-5" aria-label="Approval details">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-ink-4">{selected.kind}</p>
                <h2 className="mt-1 text-[20px] font-extrabold tracking-tight">{selected.doc}</h2>
                <p className="mt-0.5 text-[12px] font-medium text-ink-3">
                  Requested by {selected.requestedBy} · {selected.date}
                </p>
              </div>
              <StatusBadge status={selectedStatus ?? "Pending"} />
            </div>

            <dl className="mt-4 grid grid-cols-1 gap-x-6 sm:grid-cols-2">
              {[
                ["Subject", selected.subject],
                ["Amount", selected.amountLabel],
                ["Destination", selected.destination],
                ["Notes", selected.notes],
              ].map(([label, value]) => (
                <div key={label} className="flex items-start justify-between gap-3 border-b border-line-soft py-2.5">
                  <dt className="text-[12px] font-semibold text-ink-3">{label}</dt>
                  <dd className="max-w-[60%] text-right text-[12.5px] font-bold">{value}</dd>
                </div>
              ))}
            </dl>

            <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-line-soft pt-4">
              {selectedStatus !== "Pending" ? (
                <p className="text-[12px] font-medium text-ink-3">
                  Decision recorded in this session. The requester is notified in production.
                </p>
              ) : canDecide ? (
                <>
                  <Button onClick={() => setConfirm("Approved")}>Approve</Button>
                  <Button variant="secondary" className="text-danger" onClick={() => setConfirm("Rejected")}>
                    Reject
                  </Button>
                </>
              ) : (
                <p className="text-[12px] font-medium text-ink-3">
                  Your role can review this request but not decide it (approval.decide).
                </p>
              )}
              <Link
                href={DOC_HREF[selected.kind]}
                className="ml-auto inline-flex items-center gap-1 text-[12px] font-bold text-primary hover:underline"
              >
                Open module
                <IconArrowUpRight className="size-3" />
              </Link>
            </div>
          </section>
        ) : (
          <section className="card">
            <EmptyState
              icon={<IconInbox className="size-5" />}
              title="No approval selected"
              description="Choose a request from the queue to review its details."
            />
          </section>
        )}
      </div>

      <ConfirmDialog
        open={confirm !== null}
        onClose={() => setConfirm(null)}
        onConfirm={() => confirm && decide(confirm)}
        title={confirm === "Rejected" ? "Reject this request?" : "Approve this request?"}
        description={
          confirm === "Rejected"
            ? "The requester will be notified with your decision."
            : "Approval is recorded against your user and cannot be undone without an authorized reversal."
        }
        confirmLabel={confirm === "Rejected" ? "Reject" : "Approve"}
        tone={confirm === "Rejected" ? "danger" : "primary"}
      />
    </main>
  );
}
