"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ApiError } from "@/lib/api";
import { financeApi, type ApiInvoice } from "@/lib/finance-api";
import { useSession } from "@/components/session-provider";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input, Select } from "@/components/ui/field";
import { SkeletonTable } from "@/components/ui/skeleton";
import { StatusBadge } from "@/components/ui/status-badge";
import { useToast } from "@/components/ui/toast";
import { IconArrowLeft, IconPlus } from "@/components/ui/icons";
import { formatPHP } from "@/lib/format";
import { isoLabel } from "@/lib/sales";
import { RecordMissing } from "@/components/module/record-missing";

export function ApiInvoiceDetail({ number }: { number: string }) {
  const { apiUser, token } = useSession();
  const { can } = useSession();
  const { toast } = useToast();
  const idempotencyKey = useRef<string>(globalThis.crypto?.randomUUID?.() ?? `pay-${Date.now()}`);
  const [invoices, setInvoices] = useState<ApiInvoice[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string>();
  const [version, setVersion] = useState(0);
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState("Cash");
  const [reference, setReference] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!apiUser || !token) return;
    let cancelled = false;
    setLoading(true);
    setLoadError(undefined);
    financeApi
      .invoices(token)
      .then((data) => {
        if (!cancelled) setInvoices(data.items);
      })
      .catch((cause: unknown) => {
        if (!cancelled) setLoadError(cause instanceof ApiError ? cause.message : "Could not load the invoice.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [apiUser, token, version]);

  const invoice = invoices.find((entry) => entry.number === number);

  if (loading && !invoice) return <SkeletonTable />;
  if (loadError) {
    return (
      <main id="main" className="flex flex-col gap-4">
        <section className="card p-8 text-center">
          <p className="text-[13px] font-semibold text-danger">{loadError}</p>
          <Button variant="secondary" className="mt-3" onClick={() => setVersion((v) => v + 1)}>Try again</Button>
        </section>
      </main>
    );
  }
  if (!invoice) return <RecordMissing backHref="/invoices" backLabel="Back to Invoices" />;

  const mayRecord = can("payment.record") && !invoice.voided && invoice.balance > 0;

  async function postPayment() {
    if (!token || !invoice) return;
    const value = Number(amount);
    const next: Record<string, string> = {};
    if (!value || value <= 0) next.amount = "Enter an amount greater than zero.";
    else if (value > invoice.balance) next.amount = `The balance is only ${formatPHP(invoice.balance)}.`;
    if (!reference.trim()) next.reference = "A reference is required.";
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    setSaving(true);
    try {
      await financeApi.recordPayment(token, invoice.id, {
        amount: value,
        method,
        reference: reference.trim(),
        idempotencyKey: idempotencyKey.current,
      });
      toast({ title: `Payment recorded for ${invoice.number}`, description: `${formatPHP(value)} applied.` });
      setOpen(false);
      setAmount("");
      setReference("");
      idempotencyKey.current = globalThis.crypto?.randomUUID?.() ?? `pay-${Date.now()}`;
      setVersion((v) => v + 1);
    } catch (cause) {
      setErrors({ form: cause instanceof ApiError ? cause.message : "Could not record the payment." });
    } finally {
      setSaving(false);
    }
  }

  return (
    <main id="main" className="flex flex-col gap-4">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <Link href="/invoices" className="inline-flex items-center gap-1.5 text-[12px] font-bold text-ink-3 transition-colors hover:text-ink">
            <IconArrowLeft className="size-3.5" />
            Back to Invoices
          </Link>
          <div className="mt-2 flex flex-wrap items-center gap-2.5">
            <h1 className="text-[26px] font-extrabold leading-tight tracking-tight">{invoice.number}</h1>
            <StatusBadge status={invoice.status} />
          </div>
          <p className="mt-1 text-[12.5px] font-medium text-ink-3">
            {invoice.customer.name} · issued {isoLabel(invoice.issueDate.slice(0, 10))} · due {isoLabel(invoice.dueDate.slice(0, 10))}
          </p>
        </div>
        {mayRecord ? (
          <Button
            onClick={() => {
              setAmount(String(invoice.balance));
              setErrors({});
              setOpen(true);
            }}
          >
            <IconPlus className="size-3.5" />
            Record payment
          </Button>
        ) : null}
      </header>

      <section aria-label="Invoice summary" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { label: "Invoice total", value: formatPHP(invoice.total), hint: invoice.salesOrder?.number ?? "" },
          { label: "Paid", value: formatPHP(invoice.paid), hint: `${invoice.payments.filter((p) => p.status === "Posted").length} posted payments` },
          { label: "Balance", value: formatPHP(Math.max(0, invoice.balance)), hint: invoice.balance > 0 ? "still collectible" : "fully settled" },
          { label: "Due date", value: isoLabel(invoice.dueDate.slice(0, 10)), hint: invoice.status === "Overdue" ? "Past due" : "Payment terms" },
        ].map((stat) => (
          <article key={stat.label} className="card p-4">
            <p className="text-[12px] font-semibold text-ink-3">{stat.label}</p>
            <p className={`mt-1 text-[22px] font-extrabold leading-none tracking-tight ${stat.label === "Balance" && invoice.balance > 0 ? "text-danger" : stat.label === "Balance" ? "text-success" : ""}`}>
              {stat.value}
            </p>
            <p className="mt-1.5 text-[11px] font-medium text-ink-4">{stat.hint}</p>
          </article>
        ))}
      </section>

      <div className="grid gap-4 xl:grid-cols-3">
        <section className="card overflow-hidden xl:col-span-2" aria-label="Payments applied">
          <h2 className="px-5 py-4 text-[16px] font-extrabold tracking-tight">Payments</h2>
          <div className="no-scrollbar overflow-x-auto">
            <table className="w-full min-w-[560px] border-collapse">
              <caption className="sr-only">Payment history for this invoice</caption>
              <thead>
                <tr>
                  {["Payment No.", "Date", "Method", "Reference", "Amount", "Status"].map((label, index) => (
                    <th key={label} scope="col" className={`border-y border-line-soft bg-app/50 px-3 py-2.5 text-left text-[10.5px] font-bold uppercase tracking-[0.04em] text-ink-3 ${index === 4 ? "text-right" : ""}`}>{label}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {invoice.payments.length === 0 ? (
                  <tr><td colSpan={6} className="px-5 py-10 text-center text-[12.5px] font-medium text-ink-3">No payments recorded yet.</td></tr>
                ) : (
                  invoice.payments.map((entry) => (
                    <tr key={entry.id}>
                      <td className="whitespace-nowrap border-b border-line-soft px-3 py-2.5 text-[12px] font-bold">{entry.number}</td>
                      <td className="whitespace-nowrap border-b border-line-soft px-3 py-2.5 text-[11.5px] font-semibold text-ink-2">{isoLabel(entry.paidAt.slice(0, 10))}</td>
                      <td className="border-b border-line-soft px-3 py-2.5 text-[11.5px] font-semibold">{entry.method}</td>
                      <td className="border-b border-line-soft px-3 py-2.5 text-[11.5px] font-semibold text-ink-3">{entry.reference}</td>
                      <td className="border-b border-line-soft px-3 py-2.5 text-right text-[12px] font-extrabold">{formatPHP(entry.amount)}</td>
                      <td className="border-b border-line-soft px-3 py-2.5"><StatusBadge status={entry.status} size="sm" /></td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>

        <div className="flex flex-col gap-4">
          <section className="card p-5" aria-label="Linked sales order">
            <h2 className="text-[16px] font-extrabold tracking-tight">Source order</h2>
            {invoice.salesOrder ? (
              <Link href={`/sales-orders/${invoice.salesOrder.number}`} className="mt-2 flex items-center justify-between gap-3 rounded-xl border border-line px-3 py-2.5 text-[12.5px] font-bold transition-colors hover:bg-line-soft">
                {invoice.salesOrder.number}
                <span className="text-[11px] font-medium text-ink-3">Open order</span>
              </Link>
            ) : (
              <p className="mt-2 text-[12px] font-medium text-ink-3">No linked order.</p>
            )}
            <dl className="mt-3 flex flex-col gap-1.5 text-[12px]">
              <div className="flex justify-between gap-3"><dt className="font-semibold text-ink-3">Customer</dt><dd className="text-right font-bold">{invoice.customer.name}</dd></div>
              <div className="flex justify-between gap-3"><dt className="font-semibold text-ink-3">Branch</dt><dd className="text-right font-bold">{invoice.branch.code}</dd></div>
            </dl>
          </section>
          <section className="card p-5" aria-label="Collection notes">
            <h2 className="text-[16px] font-extrabold tracking-tight">Collection</h2>
            <p className="mt-1.5 text-[12px] font-medium leading-relaxed text-ink-3">
              Only posted payments reduce the balance. Status derives from the issue date, due date and payments (SRS §8.2).
            </p>
          </section>
        </div>
      </div>

      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="Record payment"
        description={`Apply a payment to ${invoice.number}. It cannot exceed the outstanding balance.`}
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
            <Button onClick={() => void postPayment()} disabled={saving}>{saving ? "Posting…" : "Post payment"}</Button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          {errors.form ? <p role="alert" className="rounded-xl border border-danger/30 bg-danger-soft px-3 py-2 text-[11.5px] font-semibold text-danger">{errors.form}</p> : null}
          <Field label="Amount (PHP)" htmlFor="api-pay-amount" required error={errors.amount} hint={`Outstanding balance: ${formatPHP(invoice.balance)}`}>
            <Input id="api-pay-amount" type="number" inputMode="decimal" value={amount} onChange={(event) => { setAmount(event.target.value); setErrors((current) => ({ ...current, amount: "" })); }} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Method" htmlFor="api-pay-method">
              <Select id="api-pay-method" value={method} onChange={(event) => setMethod(event.target.value)}>
                {["Cash", "Bank transfer", "Check", "GCash"].map((option) => (<option key={option} value={option}>{option}</option>))}
              </Select>
            </Field>
            <Field label="Reference" htmlFor="api-pay-ref" required error={errors.reference}>
              <Input id="api-pay-ref" value={reference} placeholder="OR / transaction no." onChange={(event) => { setReference(event.target.value); setErrors((current) => ({ ...current, reference: "" })); }} />
            </Field>
          </div>
        </div>
      </Dialog>
    </main>
  );
}
