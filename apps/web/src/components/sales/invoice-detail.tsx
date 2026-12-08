"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import {
  DEMO_TODAY,
  findInvoice,
  findSalesOrder,
  invoiceBalance,
  invoicePaid,
  invoiceStatus,
  invoiceTotal,
  isoLabel,
  paymentsFor,
  type PaymentEntry,
} from "@/lib/sales";
import { formatPHP } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input, Select } from "@/components/ui/field";
import { StatusBadge } from "@/components/ui/status-badge";
import { useToast } from "@/components/ui/toast";
import { useSession } from "@/components/session-provider";
import { useScope } from "@/components/scope-provider";
import { branchOf } from "@/lib/scope";
import { IconArrowLeft, IconPlus } from "@/components/ui/icons";
import { RecordMissing } from "@/components/module/record-missing";
import { OutsideScope } from "@/components/module/outside-scope";
import { ApiInvoiceDetail } from "./invoice-api";

export function InvoiceDetail({ no }: { no: string }) {
  const { apiUser, token } = useSession();
  if (apiUser && token) return <ApiInvoiceDetail number={no} />;
  return <DemoInvoiceDetail no={no} />;
}

function DemoInvoiceDetail({ no }: { no: string }) {
  const invoice = findInvoice(no);
  const { toast } = useToast();
  const { can } = useSession();
  const { inScope } = useScope();
  const [extra, setExtra] = useState<PaymentEntry[]>([]);
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<PaymentEntry["method"]>("Cash");
  const [reference, setReference] = useState("");
  const [errors, setErrors] = useState<{ amount?: string; reference?: string }>({});

  if (!invoice) {
    return <RecordMissing backHref="/invoices" backLabel="Back to Invoices" />;
  }

  const order = findSalesOrder(invoice.salesOrder);
  if (order && !inScope(order.warehouse)) {
    return (
      <OutsideScope record={invoice.no} branch={branchOf(order.warehouse)} backHref="/invoices" backLabel="Invoices" />
    );
  }
  const total = invoiceTotal(invoice);
  const paid = invoicePaid(invoice, extra);
  const balance = invoiceBalance(invoice, extra);
  const status = invoiceStatus(invoice, extra);
  const payments = paymentsFor(invoice.no, extra);
  const mayRecord = can("payment.record") && status !== "Voided" && balance > 0;

  function postPayment() {
    const value = Number(amount);
    const next: typeof errors = {};
    if (!value || value <= 0) next.amount = "Enter an amount greater than zero.";
    else if (value > balance) next.amount = `The balance is only ${formatPHP(balance)}.`;
    if (!reference.trim()) next.reference = "A reference is required.";
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    const entry: PaymentEntry = {
      no: `PAY-2026-0${184 + extra.length}`,
      invoiceNo: invoice!.no,
      dateISO: DEMO_TODAY,
      method,
      reference: reference.trim(),
      amount: value,
      status: "Posted",
    };
    setExtra((current) => [...current, entry]);
    setOpen(false);
    setAmount("");
    setReference("");
    toast({ title: `Payment recorded for ${invoice!.no}`, description: `${formatPHP(value)} applied. Demo only.` });
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    postPayment();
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
            <h1 className="text-[26px] font-extrabold leading-tight tracking-tight">{invoice.no}</h1>
            <StatusBadge status={status} />
          </div>
          <p className="mt-1 text-[12.5px] font-medium text-ink-3">
            {invoice.customer} · issued {isoLabel(invoice.issueISO)} · due {isoLabel(invoice.dueISO)}
          </p>
        </div>
        {mayRecord ? (
          <Button
            onClick={() => {
              setAmount(String(balance));
              setOpen(true);
            }}
          >
            <IconPlus className="size-3.5" />
            Record payment
          </Button>
        ) : null}
      </header>

      <section aria-label="Invoice summary" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <article className="card p-4">
          <p className="text-[12px] font-semibold text-ink-3">Invoice total</p>
          <p className="mt-1 text-[22px] font-extrabold leading-none tracking-tight">{formatPHP(total)}</p>
          <p className="mt-1.5 text-[11px] font-medium text-ink-4">from {invoice.salesOrder}</p>
        </article>
        <article className="card p-4">
          <p className="text-[12px] font-semibold text-ink-3">Paid</p>
          <p className="mt-1 text-[22px] font-extrabold leading-none tracking-tight text-success">{formatPHP(paid)}</p>
          <p className="mt-1.5 text-[11px] font-medium text-ink-4">{payments.filter((entry) => entry.status === "Posted").length} posted payments</p>
        </article>
        <article className="card p-4">
          <p className="text-[12px] font-semibold text-ink-3">Balance</p>
          <p className={cn("mt-1 text-[22px] font-extrabold leading-none tracking-tight", balance > 0 ? "text-danger" : "text-success")}>
            {formatPHP(Math.max(0, balance))}
          </p>
          <p className="mt-1.5 text-[11px] font-medium text-ink-4">{balance > 0 ? "still collectible" : "fully settled"}</p>
        </article>
        <article className="card p-4">
          <p className="text-[12px] font-semibold text-ink-3">Due date</p>
          <p className="mt-1 text-[22px] font-extrabold leading-none tracking-tight">{isoLabel(invoice.dueISO)}</p>
          <p className={cn("mt-1.5 text-[11px] font-bold", status === "Overdue" ? "text-danger" : "text-ink-4")}>
            {status === "Overdue" ? "Past due" : `Terms to ${isoLabel(invoice.dueISO)}`}
          </p>
        </article>
      </section>

      <div className="grid gap-4 xl:grid-cols-3">
        <section className="card overflow-hidden xl:col-span-2" aria-label="Payments applied">
          <div className="flex items-center justify-between gap-3 px-5 py-4">
            <h2 className="text-[16px] font-extrabold tracking-tight">Payments</h2>
            <span className="text-[11.5px] font-bold text-ink-3">Only posted payments reduce the balance</span>
          </div>
          <div className="no-scrollbar overflow-x-auto">
            <table className="w-full min-w-[560px] border-collapse">
              <caption className="sr-only">Payment history for this invoice</caption>
              <thead>
                <tr>
                  {["Payment No.", "Date", "Method", "Reference", "Amount", "Status"].map((label, index) => (
                    <th
                      key={label}
                      scope="col"
                      className={cn(
                        "border-y border-line-soft bg-app/50 px-3 py-2.5 text-left text-[10.5px] font-bold uppercase tracking-[0.04em] text-ink-3",
                        index === 4 && "text-right"
                      )}
                    >
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {payments.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-5 py-10 text-center text-[12.5px] font-medium text-ink-3">
                      No payments recorded for this invoice yet.
                    </td>
                  </tr>
                ) : (
                  payments.map((entry) => (
                    <tr key={entry.no}>
                      <td className="whitespace-nowrap border-b border-line-soft px-3 py-2.5 text-[12px] font-bold">{entry.no}</td>
                      <td className="whitespace-nowrap border-b border-line-soft px-3 py-2.5 text-[11.5px] font-semibold text-ink-2">{isoLabel(entry.dateISO)}</td>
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
            {order ? (
              <>
                <Link href={`/sales-orders/${order.no}`} className="mt-2 flex items-center justify-between gap-3 rounded-xl border border-line px-3 py-2.5 text-[12.5px] font-bold transition-colors hover:bg-line-soft">
                  {order.no}
                  <StatusBadge status={order.status} size="sm" />
                </Link>
                <dl className="mt-3 flex flex-col gap-1.5 text-[12px]">
                  <div className="flex justify-between gap-3"><dt className="font-semibold text-ink-3">Warehouse</dt><dd className="text-right font-bold">{order.warehouse}</dd></div>
                  <div className="flex justify-between gap-3"><dt className="font-semibold text-ink-3">Lines</dt><dd className="text-right font-bold">{order.lines.length}</dd></div>
                  <div className="flex justify-between gap-3"><dt className="font-semibold text-ink-3">Order date</dt><dd className="text-right font-bold">{isoLabel(order.dateISO)}</dd></div>
                </dl>
              </>
            ) : (
              <p className="mt-2 text-[12px] font-medium text-ink-3">No linked order found.</p>
            )}
          </section>

          <section className="card p-5" aria-label="Collection notes">
            <h2 className="text-[16px] font-extrabold tracking-tight">Collection</h2>
            <p className="mt-1.5 text-[12px] font-medium leading-relaxed text-ink-3">
              Status derives from the issue date, due date and posted payments (SRS §8.2). Overdue invoices
              keep their balance until it is paid or written off by finance.
            </p>
            <p className="mt-3 rounded-lg bg-app/70 p-2.5 text-[11px] font-medium leading-relaxed text-ink-3">
              Demo date is {isoLabel(DEMO_TODAY)}, so due dates are evaluated against it.
            </p>
          </section>
        </div>
      </div>

      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="Record payment"
        description={`Apply a payment to ${invoice.no}. It cannot exceed the outstanding balance.`}
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
            <Button onClick={postPayment}>Post payment</Button>
          </>
        }
      >
        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          <Field label="Amount (PHP)" htmlFor="payment-amount" required error={errors.amount} hint={`Outstanding balance: ${formatPHP(balance)}`}>
            <Input
              id="payment-amount"
              type="number"
              inputMode="decimal"
              value={amount}
              onChange={(event) => {
                setAmount(event.target.value);
                setErrors((current) => ({ ...current, amount: undefined }));
              }}
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Method" htmlFor="payment-method">
              <Select id="payment-method" value={method} onChange={(event) => setMethod(event.target.value as PaymentEntry["method"])}>
                {["Cash", "Bank transfer", "Check", "GCash"].map((option) => (
                  <option key={option} value={option}>{option}</option>
                ))}
              </Select>
            </Field>
            <Field label="Reference" htmlFor="payment-reference" required error={errors.reference}>
              <Input
                id="payment-reference"
                value={reference}
                placeholder="OR / transaction no."
                onChange={(event) => {
                  setReference(event.target.value);
                  setErrors((current) => ({ ...current, reference: undefined }));
                }}
              />
            </Field>
          </div>
        </form>
      </Dialog>
    </main>
  );
}
