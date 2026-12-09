"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { MODULE_BY_PATH } from "@/lib/modules";
import { useSession } from "@/components/session-provider";
import { ModulePage } from "@/components/module/module-page";
import { RecordDetail } from "@/components/module/record-detail";
import { RecordMissing } from "@/components/module/record-missing";
import { Button } from "@/components/ui/button";
import { SkeletonTable } from "@/components/ui/skeleton";
import { StatusBadge } from "@/components/ui/status-badge";
import { useToast } from "@/components/ui/toast";
import { IconArrowLeft } from "@/components/ui/icons";
import { ApiError } from "@/lib/api";
import { quotationsApi, type ApiQuotation } from "@/lib/quotations-api";
import { formatPHP } from "@/lib/format";

const QUOTATIONS_MODULE = MODULE_BY_PATH.get("quotations")!;

function useQuotations() {
  const { apiUser, token } = useSession();
  const apiMode = Boolean(apiUser && token);
  const [rows, setRows] = useState<ApiQuotation[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (!apiMode || !token) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(undefined);
    quotationsApi
      .list(token)
      .then((data) => {
        if (!cancelled) setRows(data.items);
      })
      .catch((cause: unknown) => {
        if (!cancelled) setError(cause instanceof ApiError ? cause.message : "Could not load quotations.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [apiMode, token, version]);

  return { apiMode, token, rows, loading, error, reload: () => setVersion((v) => v + 1) };
}

export function QuotationsPage() {
  const data = useQuotations();
  const { can } = useSession();
  if (!data.apiMode) return <ModulePage module={QUOTATIONS_MODULE} />;
  if (data.loading) return <SkeletonTable />;
  if (data.error) {
    return (
      <main id="main" className="flex flex-col gap-4">
        <h1 className="text-[26px] font-extrabold tracking-tight">Quotations</h1>
        <section className="card p-8 text-center">
          <p className="text-[13px] font-semibold text-danger">{data.error}</p>
          <Button variant="secondary" className="mt-3" onClick={data.reload}>Try again</Button>
        </section>
      </main>
    );
  }

  const open = data.rows.filter((row) => ["Draft", "Sent"].includes(row.status)).length;
  const openValue = data.rows.filter((row) => ["Draft", "Sent"].includes(row.status)).reduce((sum, row) => sum + row.total, 0);

  return (
    <main id="main" className="flex flex-col gap-4">
      <header>
        <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-ink-4">Sales</p>
        <h1 className="mt-1 flex flex-wrap items-center gap-2 text-[26px] font-extrabold leading-tight tracking-tight">
          Quotations
          <span className="rounded-full bg-success-soft px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-success">Live API</span>
        </h1>
        <p className="mt-1 text-[12.5px] font-medium text-ink-3">Price offers to customers before they become sales orders.</p>
      </header>

      {can("sales_order.create") ? (
        <div className="flex justify-end">
          <Link href="/quotations/new" className="btn-primary">New quotation</Link>
        </div>
      ) : null}

      <section aria-label="Quotations summary" className="grid gap-4 sm:grid-cols-3">
        {[
          { label: "Quotations", value: String(data.rows.length), hint: "All time" },
          { label: "Open", value: String(open), hint: "Draft or sent" },
          { label: "Open value", value: formatPHP(openValue), hint: "Awaiting a decision" },
        ].map((stat) => (
          <article key={stat.label} className="card p-4">
            <p className="text-[12px] font-semibold text-ink-3">{stat.label}</p>
            <p className="mt-1 text-[24px] font-extrabold leading-none tracking-tight">{stat.value}</p>
            <p className="mt-1.5 text-[11px] font-medium text-ink-4">{stat.hint}</p>
          </article>
        ))}
      </section>

      <section className="card overflow-hidden">
        <div className="no-scrollbar overflow-x-auto">
          <table className="w-full min-w-[700px] border-collapse">
            <caption className="sr-only">Quotations from the Northstar API</caption>
            <thead>
              <tr>
                {["Quote No.", "Customer", "Branch", "Valid until", "Items", "Amount", "Status"].map((label, index) => (
                  <th key={label} scope="col" className={`border-y border-line-soft bg-app/50 px-3 py-2.5 text-left text-[10.5px] font-bold uppercase tracking-[0.04em] text-ink-3 ${index === 5 ? "text-right" : ""}`}>{label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.rows.length === 0 ? (
                <tr><td colSpan={7} className="px-5 py-12 text-center text-[13px] font-medium text-ink-3">No quotations yet.</td></tr>
              ) : (
                data.rows.map((row) => (
                  <tr key={row.id} className="transition-colors hover:bg-line-soft/50">
                    <td className="whitespace-nowrap border-b border-line-soft px-3 py-2.5">
                      <Link href={`/quotations/${row.id}`} className="text-[12px] font-bold hover:text-primary">{row.number}</Link>
                    </td>
                    <td className="border-b border-line-soft px-3 py-2.5 text-[12.5px] font-semibold">{row.customer.name}</td>
                    <td className="whitespace-nowrap border-b border-line-soft px-3 py-2.5 text-[11px] font-bold text-ink-2">{row.branch.code}</td>
                    <td className="whitespace-nowrap border-b border-line-soft px-3 py-2.5 text-[11.5px] font-semibold text-ink-2">
                      {row.validUntil ? new Date(row.validUntil).toLocaleDateString("en-PH", { dateStyle: "medium" }) : "—"}
                    </td>
                    <td className="border-b border-line-soft px-3 py-2.5 text-[12px] font-semibold">{row.items.length}</td>
                    <td className="whitespace-nowrap border-b border-line-soft px-3 py-2.5 text-right text-[12px] font-extrabold">{formatPHP(row.total)}</td>
                    <td className="border-b border-line-soft px-3 py-2.5"><StatusBadge status={row.status} size="sm" /></td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}

export function QuotationDetailRoute({ id }: { id: string }) {
  const data = useQuotations();
  const { can } = useSession();
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);

  if (!data.apiMode) {
    const found = QUOTATIONS_MODULE.rows.find((row) => row.id === id) ?? QUOTATIONS_MODULE.rows[0];
    if (!found) return <RecordMissing backHref="/quotations" backLabel="Back to Quotations" />;
    return <RecordDetail module={QUOTATIONS_MODULE} row={found} />;
  }
  if (data.loading && data.rows.length === 0) return <SkeletonTable />;

  const quotation = data.rows.find((row) => row.id === id);
  if (!quotation) return <RecordMissing backHref="/quotations" backLabel="Back to Quotations" />;

  async function setStatus(status: string) {
    if (!data.token || !quotation) return;
    setBusy(true);
    try {
      await quotationsApi.setStatus(data.token, quotation.id, status);
      toast({ title: `${quotation.number} marked ${status}`, description: "Saved to the Northstar API." });
      data.reload();
    } catch (cause) {
      toast({ title: "Could not update the quotation", description: cause instanceof ApiError ? cause.message : "Unknown error", tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <main id="main" className="flex flex-col gap-4">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <Link href="/quotations" className="inline-flex items-center gap-1.5 text-[12px] font-bold text-ink-3 hover:text-ink">
            <IconArrowLeft className="size-3.5" />
            Back to Quotations
          </Link>
          <div className="mt-2 flex flex-wrap items-center gap-2.5">
            <h1 className="text-[26px] font-extrabold leading-tight tracking-tight">{quotation.number}</h1>
            <StatusBadge status={quotation.status} />
          </div>
          <p className="mt-1 text-[12.5px] font-medium text-ink-3">{quotation.customer.name} · {quotation.branch.code}</p>
        </div>
        {can("sales_order.create") ? (
          <div className="flex flex-wrap items-center gap-2">
            {quotation.status === "Draft" ? <Button onClick={() => void setStatus("Sent")} disabled={busy}>Mark as sent</Button> : null}
            {quotation.status === "Sent" ? (
              <>
                <Button onClick={() => void setStatus("Accepted")} disabled={busy}>Accept</Button>
                <Button variant="secondary" className="text-danger" onClick={() => void setStatus("Rejected")} disabled={busy}>Reject</Button>
              </>
            ) : null}
          </div>
        ) : null}
      </header>

      <div className="grid gap-4 xl:grid-cols-3">
        <section className="card overflow-hidden xl:col-span-2" aria-label="Quotation lines">
          <h2 className="px-5 py-4 text-[16px] font-extrabold tracking-tight">Lines</h2>
          <div className="no-scrollbar overflow-x-auto">
            <table className="w-full min-w-[520px] border-collapse">
              <caption className="sr-only">Quotation line items</caption>
              <thead>
                <tr>
                  {["Item", "Quantity", "Unit price", "Line total"].map((label, index) => (
                    <th key={label} scope="col" className={`border-y border-line-soft bg-app/50 px-3 py-2.5 text-left text-[10.5px] font-bold uppercase tracking-[0.04em] text-ink-3 ${index > 0 ? "text-right" : ""}`}>{label}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {quotation.items.map((item) => (
                  <tr key={item.id}>
                    <td className="border-b border-line-soft px-3 py-2.5">
                      <span className="block text-[12.5px] font-bold">{item.product.name}</span>
                      <span className="block text-[10.5px] font-medium text-ink-3">{item.product.sku}</span>
                    </td>
                    <td className="border-b border-line-soft px-3 py-2.5 text-right text-[12px] font-semibold">{item.quantity}</td>
                    <td className="border-b border-line-soft px-3 py-2.5 text-right text-[12px] font-semibold">{formatPHP(item.unitPrice)}</td>
                    <td className="border-b border-line-soft px-3 py-2.5 text-right text-[12px] font-extrabold">{formatPHP(item.quantity * item.unitPrice)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td className="px-3 py-3 text-[12px] font-extrabold" colSpan={3}>Total</td>
                  <td className="px-3 py-3 text-right text-[13px] font-extrabold">{formatPHP(quotation.total)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </section>

        <section className="card h-fit p-5" aria-label="Quotation details">
          <h2 className="text-[16px] font-extrabold tracking-tight">Details</h2>
          <dl className="mt-3 flex flex-col gap-1.5 text-[12px]">
            {[
              ["Customer", quotation.customer.name],
              ["Branch", quotation.branch.code],
              ["Valid until", quotation.validUntil ? new Date(quotation.validUntil).toLocaleDateString("en-PH", { dateStyle: "medium" }) : "—"],
              ["Status", quotation.status],
            ].map(([label, value]) => (
              <div key={label} className="flex justify-between gap-3 border-b border-line-soft py-2">
                <dt className="font-semibold text-ink-3">{label}</dt>
                <dd className="text-right font-bold">{value}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-3 rounded-lg bg-app/70 p-2.5 text-[11px] font-medium leading-relaxed text-ink-3">
            Accepted quotations can be converted into sales orders once the conversion endpoint lands.
          </p>
        </section>
      </div>
    </main>
  );
}
