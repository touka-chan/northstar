"use client";

import { useState } from "react";
import type { ModuleDef } from "@/lib/modules";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { StatusBadge } from "@/components/ui/status-badge";
import { useToast } from "@/components/ui/toast";
import { IconCheck, IconInbox } from "@/components/ui/icons";
import { cn } from "@/lib/utils";
import { AVATAR_TONE } from "@/components/ui/status-pill";

const TONES = ["orange", "purple", "blue", "green", "gray"] as const;

export function ApprovalQueue({ module }: { module: ModuleDef }) {
  const { toast } = useToast();
  const [decisions, setDecisions] = useState<Record<string, "approved" | "rejected">>({});
  const [pending, setPending] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState<string | null>(null);

  const openCount = module.rows.filter((row) => !decisions[row.id]).length;

  function decide(id: string, decision: "approved" | "rejected") {
    setDecisions((current) => ({ ...current, [id]: decision }));
    const doc = module.rows.find((row) => row.id === id)?.cells.doc ?? id;
    toast({
      title: `${doc} ${decision}`,
      description: "Demo only: decisions live in this session and are not persisted.",
      tone: decision === "approved" ? "success" : "error",
    });
  }

  return (
    <main id="main" className="flex flex-col gap-4">
      <header>
        <h1 className="text-[26px] font-extrabold leading-tight tracking-tight">{module.title}</h1>
        <p className="mt-1 text-[12.5px] font-medium text-ink-3">
          {module.description} <b className="text-ink-2">{openCount}</b> still open.
        </p>
      </header>

      <section className="card overflow-hidden">
        {module.rows.length === 0 ? (
          <EmptyState icon={<IconInbox className="size-5" />} title="Nothing to approve" description="New approval requests will appear here." />
        ) : (
          <ul>
            {module.rows.map((row, index) => {
              const decision = decisions[row.id];
              return (
                <li
                  key={row.id}
                  className="flex flex-wrap items-start gap-3 border-b border-line-soft p-4 last:border-b-0"
                >
                  <span
                    aria-hidden="true"
                    className={cn(
                      "mt-0.5 grid size-9 shrink-0 place-items-center rounded-full text-[11px] font-extrabold",
                      AVATAR_TONE[TONES[index % TONES.length]]
                    )}
                  >
                    {String(row.cells.requestedBy ?? "")
                      .split(" ")
                      .map((part) => part[0])
                      .join("")
                      .slice(0, 2)
                      .toUpperCase()}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2 text-[13px] font-extrabold leading-snug">
                      {row.cells.doc}
                      <span className="rounded-md bg-line-soft px-1.5 py-0.5 text-[10.5px] font-bold text-ink-2">
                        {row.cells.type}
                      </span>
                    </p>
                    <p className="mt-0.5 text-[11.5px] font-medium text-ink-3">
                      Requested by {row.cells.requestedBy} · {row.cells.date}
                    </p>
                    {decision ? (
                      <p className="mt-2">
                        <StatusBadge status={decision === "approved" ? "Approved" : "Rejected"} size="sm" />
                      </p>
                    ) : (
                      <div className="mt-2 flex gap-1.5">
                        <Button size="sm" onClick={() => setPending(row.id)}>
                          <IconCheck className="size-3" />
                          Approve
                        </Button>
                        <Button size="sm" variant="secondary" onClick={() => setRejecting(row.id)}>
                          Reject
                        </Button>
                      </div>
                    )}
                  </div>
                  <span className="shrink-0 text-[13px] font-extrabold">{row.cells.amount}</span>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <ConfirmDialog
        open={pending !== null}
        onClose={() => setPending(null)}
        onConfirm={() => pending && decide(pending, "approved")}
        title="Approve this request?"
        description="Approval is recorded against your user and cannot be undone without an authorized reversal."
        confirmLabel="Approve"
      />
      <ConfirmDialog
        open={rejecting !== null}
        onClose={() => setRejecting(null)}
        onConfirm={() => rejecting && decide(rejecting, "rejected")}
        title="Reject this request?"
        description="The requester will be notified with the decision."
        confirmLabel="Reject"
        tone="danger"
      />
    </main>
  );
}
