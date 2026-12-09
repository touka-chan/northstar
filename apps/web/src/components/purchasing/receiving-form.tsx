"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { poDocuments, poReceived, type PoDoc } from "@/lib/documents";
import { formatInt } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { useSession } from "@/components/session-provider";
import { IconArrowLeft, IconCheck } from "@/components/ui/icons";
import { ApiReceivingForm } from "./purchasing-api";

const RECEIVABLE: PoDoc["status"][] = ["Approved", "Partially Received", "Overdue"];

interface Entry {
  received: string;
  accepted: string;
  rejected: string;
  damaged: string;
}

const EMPTY: Entry = { received: "", accepted: "", rejected: "", damaged: "" };

export function ReceivingForm({ initialPo }: { initialPo?: string }) {
  const { apiUser, token } = useSession();
  if (apiUser && token) return <ApiReceivingForm initialPo={initialPo} />;
  return <DemoReceivingForm initialPo={initialPo} />;
}

function DemoReceivingForm({ initialPo }: { initialPo?: string }) {
  const receivable = poDocuments.filter((po) => RECEIVABLE.includes(po.status));
  const initialValid = initialPo && receivable.some((po) => po.no === initialPo);
  const [poNo, setPoNo] = useState(initialValid ? (initialPo as string) : "");
  const [entries, setEntries] = useState<Record<string, Entry>>({});
  const [reference, setReference] = useState("");
  const [notes, setNotes] = useState("");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [posted, setPosted] = useState<null | { no: string; accepted: number; po: string; warehouse: string }>(null);
  const { toast } = useToast();
  const { can } = useSession();
  const mayPost = can("goods_receipt.post");

  const po = receivable.find((entry) => entry.no === poNo);

  const lines = useMemo(() => {
    if (!po) return [];
    return po.lines.map((line) => {
      const entry = entries[line.sku] ?? EMPTY;
      const received = Number(entry.received || 0);
      const accepted = Number(entry.accepted || 0);
      const rejected = Number(entry.rejected || 0);
      const damaged = Number(entry.damaged || 0);
      const outstanding = line.ordered - line.received;
      const errors: string[] = [];
      if ([received, accepted, rejected, damaged].some((value) => value < 0 || Number.isNaN(value))) {
        errors.push("Quantities must be zero or more.");
      }
      if (received > outstanding) errors.push(`Received exceeds the ${outstanding} outstanding.`);
      if (accepted + rejected + damaged !== received) {
        errors.push("Accepted + rejected + damaged must equal received.");
      }
      return { line, entry, received, accepted, rejected, damaged, outstanding, errors };
    });
  }, [po, entries]);

  const totalReceived = lines.reduce((sum, entry) => sum + entry.received, 0);
  const totalAccepted = lines.reduce((sum, entry) => sum + entry.accepted, 0);
  const hasErrors = lines.some((entry) => entry.errors.length > 0);
  const canPost = Boolean(po) && totalReceived > 0 && !hasErrors && mayPost;

  function setField(sku: string, field: keyof Entry, value: string) {
    setEntries((current) => ({
      ...current,
      [sku]: { ...(current[sku] ?? EMPTY), [field]: value.replace(/[^0-9]/g, "") },
    }));
  }

  function post() {
    if (!po || !canPost) return;
    const no = "GR-2026-0092";
    setPosted({ no, accepted: totalAccepted, po: po.no, warehouse: po.destination });
    setConfirmOpen(false);
    toast({
      title: `Receipt ${no} posted`,
      description: `${formatInt(totalAccepted)} accepted units added to ${po.destination}. Demo only.`,
    });
  }

  function reset() {
    setPosted(null);
    setEntries({});
    setReference("");
    setNotes("");
    setPoNo("");
  }

  if (posted) {
    return (
      <main id="main" className="flex flex-col gap-4">
        <header>
          <Link href="/goods-receipts" className="inline-flex items-center gap-1.5 text-[12px] font-bold text-ink-3 hover:text-ink">
            <IconArrowLeft className="size-3.5" />
            Back to Goods Receipts
          </Link>
          <h1 className="mt-2 text-[26px] font-extrabold leading-tight tracking-tight">Goods receipt posted</h1>
        </header>
        <section className="card p-8 text-center">
          <span className="mx-auto grid size-12 place-items-center rounded-2xl bg-success-soft text-success">
            <IconCheck className="size-6" />
          </span>
          <h2 className="mt-4 text-[20px] font-extrabold tracking-tight">{posted.no}</h2>
          <p className="mt-2 text-[13px] font-medium leading-relaxed text-ink-3">
            {formatInt(posted.accepted)} accepted units were added to <b className="text-ink-2">{posted.warehouse}</b> for{" "}
            <b className="text-ink-2">{posted.po}</b>. Rejected and damaged units were recorded separately and did not
            increase stock.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
            <Link href={`/purchase-orders/${posted.po}`} className="btn-primary">
              View purchase order
            </Link>
            <Button variant="secondary" onClick={reset}>
              Record another receipt
            </Button>
          </div>
          <p className="mt-4 text-[11px] font-medium text-ink-4">Demo only: nothing was persisted.</p>
        </section>
      </main>
    );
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

      {initialPo && !initialValid ? (
        <div role="alert" className="rounded-xl border border-warning/30 bg-warning-soft px-4 py-3 text-[12px] font-semibold text-warning">
          {initialPo} is not open for receiving. Pick an approved or partially received purchase order below.
        </div>
      ) : null}

      <section className="card p-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Purchase order" htmlFor="receive-po" required hint="Only approved, partially received or overdue orders can receive goods.">
            <Select id="receive-po" value={poNo} onChange={(event) => setPoNo(event.target.value)}>
              <option value="">Select a purchase order…</option>
              {receivable.map((entry) => (
                <option key={entry.no} value={entry.no}>
                  {entry.no} · {entry.supplier} · {entry.destination}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Delivery reference" htmlFor="receive-ref" hint="Supplier delivery note or DR number.">
            <Input
              id="receive-ref"
              value={reference}
              onChange={(event) => setReference(event.target.value)}
              placeholder="e.g. DR-88421"
            />
          </Field>
        </div>
      </section>

      {po ? (
        <>
          <section className="card overflow-hidden" aria-label="Receipt lines">
            <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-4">
              <div>
                <h2 className="text-[16px] font-extrabold tracking-tight">{po.no}</h2>
                <p className="mt-0.5 text-[11.5px] font-medium text-ink-3">
                  {po.supplier} · destination <b className="text-ink-2">{po.destination}</b> · already received{" "}
                  {formatInt(poReceived(po))} units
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
                  {lines.map(({ line, entry, outstanding, errors }) => {
                    const fieldId = `recv-${line.sku}`;
                    return (
                      <tr key={line.sku} className={cn(errors.length > 0 && "bg-danger-soft/30")}>
                        <td className="border-b border-line-soft px-3 py-2.5">
                          <span className="block text-[12.5px] font-bold">{line.name}</span>
                          <span className="block text-[10.5px] font-medium text-ink-3">
                            {line.sku} · {line.unit}
                          </span>
                          {errors.length > 0 ? (
                            <span className="mt-0.5 block text-[10.5px] font-bold text-danger">{errors[0]}</span>
                          ) : null}
                        </td>
                        <td className="border-b border-line-soft px-3 py-2.5 text-right text-[12px] font-bold">
                          {formatInt(outstanding)}
                        </td>
                        {(["received", "accepted", "rejected", "damaged"] as const).map((field) => (
                          <td key={field} className="border-b border-line-soft px-3 py-2.5 text-right">
                            <Input
                              id={`${fieldId}-${field}`}
                              inputMode="numeric"
                              value={entry[field]}
                              onChange={(event) => setField(line.sku, field, event.target.value)}
                              aria-label={`${field} quantity for ${line.name}`}
                              className="ml-auto h-8 w-16 px-2 text-right text-[12px]"
                            />
                          </td>
                        ))}
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr>
                    <td className="px-3 py-3 text-[12px] font-extrabold" colSpan={2}>
                      Totals
                    </td>
                    <td className="px-3 py-3 text-right text-[12.5px] font-extrabold">{formatInt(totalReceived)}</td>
                    <td className="px-3 py-3 text-right text-[12.5px] font-extrabold text-success">{formatInt(totalAccepted)}</td>
                    <td colSpan={2} />
                  </tr>
                </tfoot>
              </table>
            </div>
          </section>

          <section className="card p-5">
            <Field label="Notes" htmlFor="receive-notes" hint="Discrepancy reasons are required by the SRS when quantities are rejected or missing.">
              <Textarea
                id="receive-notes"
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
                placeholder="e.g. 2 units crushed in transit; supplier notified."
              />
            </Field>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-line-soft pt-4">
              <div className="min-w-0">
                <p className="text-[12px] font-medium text-ink-3">
                  Posting adds <b className="text-success">{formatInt(totalAccepted)} accepted</b> units to{" "}
                  <b className="text-ink-2">{po.destination}</b>.
                </p>
                {!mayPost ? (
                  <p className="mt-1 text-[11px] font-bold text-warning">
                    Your role can prepare this receipt but not post it (goods_receipt.post).
                  </p>
                ) : null}
              </div>
              <div className="flex items-center gap-2">
                <Link href="/goods-receipts" className="btn-primary h-10 bg-card text-ink-2 hover:bg-line-soft">
                  Cancel
                </Link>
                <Button disabled={!canPost} onClick={() => setConfirmOpen(true)}>
                  Post receipt
                </Button>
              </div>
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
        description={`${formatInt(totalAccepted)} accepted units will be added to ${po?.destination ?? ""}. Posted receipts create stock movements and cannot be edited afterwards; corrections use a reversal.`}
        confirmLabel="Post receipt"
      />
    </main>
  );
}
