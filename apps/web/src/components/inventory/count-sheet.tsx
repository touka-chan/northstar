"use client";

import Link from "next/link";
import { useState } from "react";
import { findCount, type CountStatus } from "@/lib/inventory";
import { formatInt } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/field";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { StatusBadge } from "@/components/ui/status-badge";
import { useToast } from "@/components/ui/toast";
import { useSession } from "@/components/session-provider";
import { useScope } from "@/components/scope-provider";
import { ApiCountSheet } from "./counts-api";
import { branchOf } from "@/lib/scope";
import { IconArrowLeft } from "@/components/ui/icons";
import { RecordMissing } from "@/components/module/record-missing";
import { OutsideScope } from "@/components/module/outside-scope";

type Action = "submit" | "approve" | "post" | "return";

const EDITABLE: CountStatus[] = ["Draft", "Counting"];

const COPY: Record<Action, { title: string; description: string; confirm: string; tone: "primary" | "danger" }> = {
  submit: {
    title: "Submit this count for review?",
    description: "Counted quantities are locked and sent to the warehouse supervisor.",
    confirm: "Submit",
    tone: "primary",
  },
  approve: {
    title: "Approve these variances?",
    description: "Approval allows the variance adjustments to be posted to the stock ledger.",
    confirm: "Approve",
    tone: "primary",
  },
  post: {
    title: "Post the variance adjustments?",
    description: "Compensating stock movements are posted for every variance. This cannot be edited afterwards.",
    confirm: "Post adjustments",
    tone: "danger",
  },
  return: {
    title: "Return this count to counting?",
    description: "The count reopens for correction before review.",
    confirm: "Return",
    tone: "primary",
  },
};

export function CountSheet({ no }: { no: string }) {
  const { apiUser, token } = useSession();
  if (apiUser && token) return <ApiCountSheet number={no} />;
  return <DemoCountSheet no={no} />;
}

function DemoCountSheet({ no }: { no: string }) {
  const doc = findCount(no);
  const { toast } = useToast();
  const { can } = useSession();
  const { inScope } = useScope();
  const canAdjust = can("inventory.adjust");
  const [status, setStatus] = useState<CountStatus | null>(doc?.status ?? null);
  const [blind, setBlind] = useState(doc?.blind ?? false);
  const [counted, setCounted] = useState<Record<string, string>>(() =>
    Object.fromEntries((doc?.lines ?? []).map((entry) => [entry.sku, entry.counted === null ? "" : String(entry.counted)]))
  );
  const [confirm, setConfirm] = useState<Action | null>(null);

  if (!doc || !status) {
    return <RecordMissing backHref="/stock-counts" backLabel="Back to Stock Counts" />;
  }
  if (!inScope(doc.warehouse)) {
    return (
      <OutsideScope record={doc.no} branch={branchOf(doc.warehouse)} backHref="/stock-counts" backLabel="Stock Counts" />
    );
  }

  const editable = EDITABLE.includes(status);
  const revealSystem = !blind || status === "Approved" || status === "Posted";
  const lines = doc.lines.map((entry) => {
    const value = counted[entry.sku] === "" || counted[entry.sku] === undefined ? null : Number(counted[entry.sku]);
    return { ...entry, value, variance: value === null ? null : value - entry.system };
  });
  const countedLines = lines.filter((entry) => entry.value !== null).length;
  const withVariance = lines.filter((entry) => (entry.variance ?? 0) !== 0).length;
  const varianceUnits = lines.reduce((sum, entry) => sum + (entry.variance ?? 0), 0);

  function run() {
    if (!confirm) return;
    if (confirm === "submit") {
      setStatus("Under Review");
      toast({ title: `${doc!.no} submitted for review`, description: "Demo only: nothing is persisted." });
    } else if (confirm === "approve") {
      setStatus("Approved");
      toast({ title: `${doc!.no} approved`, description: "Variances can now be posted. Demo only." });
    } else if (confirm === "post") {
      setStatus("Posted");
      toast({
        title: `${doc!.no} posted`,
        description: `${withVariance} compensating movement${withVariance === 1 ? "" : "s"} recorded. Demo only.`,
      });
    } else if (confirm === "return") {
      setStatus("Counting");
      toast({ title: `${doc!.no} returned to counting`, description: "Demo only." });
    }
    setConfirm(null);
  }

  return (
    <main id="main" className="flex flex-col gap-4">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <Link
            href="/stock-counts"
            className="inline-flex items-center gap-1.5 text-[12px] font-bold text-ink-3 transition-colors hover:text-ink"
          >
            <IconArrowLeft className="size-3.5" />
            Back to Stock Counts
          </Link>
          <div className="mt-2 flex flex-wrap items-center gap-2.5">
            <h1 className="text-[26px] font-extrabold leading-tight tracking-tight">{doc.no}</h1>
            <StatusBadge status={status} />
          </div>
          <p className="mt-1 text-[12.5px] font-medium text-ink-3">
            {doc.type} · {doc.warehouse} · counted by {doc.countedBy} · {doc.date}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {editable ? (
            <Button onClick={() => setConfirm("submit")} disabled={countedLines < lines.length}>
              Submit for review
            </Button>
          ) : null}
          {status === "Under Review" || status === "Submitted" ? (
            <>
              <Button variant="secondary" onClick={() => setConfirm("return")}>
                Return
              </Button>
              {canAdjust ? <Button onClick={() => setConfirm("approve")}>Approve variances</Button> : null}
            </>
          ) : null}
          {status === "Approved" && canAdjust ? (
            <Button variant="danger" onClick={() => setConfirm("post")}>
              Post adjustments
            </Button>
          ) : null}
        </div>
      </header>

      <section aria-label="Count summary" className="grid gap-4 sm:grid-cols-3">
        {[
          { label: "Lines counted", value: `${countedLines} / ${lines.length}` },
          { label: "Lines with variance", value: String(withVariance) },
          {
            label: "Net variance",
            value: `${varianceUnits > 0 ? "+" : ""}${formatInt(varianceUnits)} units`,
            danger: varianceUnits !== 0,
          },
        ].map((stat) => (
          <article key={stat.label} className="card p-4">
            <p className="text-[12px] font-semibold text-ink-3">{stat.label}</p>
            <p className={cn("mt-1 text-[22px] font-extrabold leading-none tracking-tight", stat.danger && varianceUnits !== 0 && "text-warning")}>
              {stat.value}
            </p>
          </article>
        ))}
      </section>

      <section className="card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
          <h2 className="text-[16px] font-extrabold tracking-tight">Count sheet</h2>
          <Checkbox
            label="Blind count (hide system quantity)"
            checked={blind}
            onChange={(event) => setBlind(event.target.checked)}
          />
        </div>
        <div className="no-scrollbar overflow-x-auto">
          <table className="w-full min-w-[620px] border-collapse">
            <caption className="sr-only">System quantity versus counted quantity per product</caption>
            <thead>
              <tr>
                {["Item", "System", "Counted", "Variance"].map((label, index) => (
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
                    {revealSystem ? formatInt(entry.system) : "•••"}
                  </td>
                  <td className="border-b border-line-soft px-3 py-2.5 text-right">
                    <input
                      inputMode="numeric"
                      value={counted[entry.sku] ?? ""}
                      disabled={!editable}
                      onChange={(event) =>
                        setCounted((current) => ({
                          ...current,
                          [entry.sku]: event.target.value.replace(/[^0-9]/g, ""),
                        }))
                      }
                      aria-label={`Counted quantity for ${entry.name}`}
                      placeholder="—"
                      className="h-8 w-20 rounded-lg border border-line bg-card px-2 text-right text-[12px] font-semibold disabled:bg-line-soft/60 disabled:text-ink-3"
                    />
                  </td>
                  <td
                    className={cn(
                      "border-b border-line-soft px-3 py-2.5 text-right text-[12px] font-extrabold",
                      (entry.variance ?? 0) > 0 ? "text-success" : (entry.variance ?? 0) < 0 ? "text-danger" : "text-ink-3"
                    )}
                  >
                    {!revealSystem ? "•••" : entry.variance === null ? "—" : `${entry.variance > 0 ? "+" : ""}${formatInt(entry.variance)}`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="px-5 py-3 text-[11.5px] font-medium text-ink-3">
          Variances are reviewed and approved before adjustment posting (SRS §6.5). Blind counts hide expected
          quantities from the counter.
        </p>
      </section>

      <ConfirmDialog
        open={confirm !== null}
        onClose={() => setConfirm(null)}
        onConfirm={run}
        title={confirm ? COPY[confirm].title : ""}
        description={confirm ? COPY[confirm].description : ""}
        confirmLabel={confirm ? COPY[confirm].confirm : "Confirm"}
        tone={confirm ? COPY[confirm].tone : "primary"}
      />
    </main>
  );
}
