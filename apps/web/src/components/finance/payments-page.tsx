"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { MODULE_BY_PATH } from "@/lib/modules";
import { useSession } from "@/components/session-provider";
import { ModulePage } from "@/components/module/module-page";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/field";
import { SkeletonTable } from "@/components/ui/skeleton";
import { StatusBadge } from "@/components/ui/status-badge";
import { IconSearch } from "@/components/ui/icons";
import { ApiError } from "@/lib/api";
import { financeApi, type ApiPayment } from "@/lib/finance-api";
import { formatPHP } from "@/lib/format";
import { isoLabel } from "@/lib/sales";

const PAYMENTS_MODULE = MODULE_BY_PATH.get("payments")!;

export function PaymentsPage() {
  const { apiUser, token } = useSession();
  if (apiUser && token) return <ApiPayments token={token} />;
  return <ModulePage module={PAYMENTS_MODULE} />;
}

function ApiPayments({ token }: { token: string }) {
  const [rows, setRows] = useState<ApiPayment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();
  const [version, setVersion] = useState(0);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(undefined);
    financeApi
      .payments(token)
      .then((data) => {
        if (!cancelled) setRows(data.items);
      })
      .catch((cause: unknown) => {
        if (!cancelled) setError(cause instanceof ApiError ? cause.message : "Could not load payments.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token, version]);

  if (loading) return <SkeletonTable />;
  if (error) {
    return (
      <main id="main" className="flex flex-col gap-4">
        <h1 className="text-[26px] font-extrabold tracking-tight">Payments</h1>
        <section className="card p-8 text-center">
          <p className="text-[13px] font-semibold text-danger">{error}</p>
          <Button variant="secondary" className="mt-3" onClick={() => setVersion((v) => v + 1)}>Try again</Button>
        </section>
      </main>
    );
  }

  const needle = query.trim().toLowerCase();
  const visible = rows.filter(
    (row) =>
      (!status || row.status === status) &&
      (!needle || `${row.number} ${row.invoice.number} ${row.invoice.customer} ${row.reference}`.toLowerCase().includes(needle))
  );
  const posted = rows.filter((row) => row.status === "Posted").reduce((sum, row) => sum + row.amount, 0);
  const pending = rows.filter((row) => row.status === "Pending").reduce((sum, row) => sum + row.amount, 0);

  return (
    <main id="main" className="flex flex-col gap-4">
      <header>
        <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-ink-4">Finance</p>
        <h1 className="mt-1 flex flex-wrap items-center gap-2 text-[26px] font-extrabold leading-tight tracking-tight">
          Payments
          <span className="rounded-full bg-success-soft px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-success">Live API</span>
        </h1>
        <p className="mt-1 text-[12.5px] font-medium text-ink-3">Customer payments applied to invoices. Only posted payments reduce a balance.</p>
      </header>

      <section aria-label="Payments summary" className="grid gap-4 sm:grid-cols-3">
        {[
          { label: "Payments", value: String(rows.length), hint: "All time" },
          { label: "Posted amount", value: formatPHP(posted), hint: "Reduces invoice balances" },
          { label: "Pending amount", value: formatPHP(pending), hint: "Not yet applied" },
        ].map((stat) => (
          <article key={stat.label} className="card p-4">
            <p className="text-[12px] font-semibold text-ink-3">{stat.label}</p>
            <p className="mt-1 text-[24px] font-extrabold leading-none tracking-tight">{stat.value}</p>
            <p className="mt-1.5 text-[11px] font-medium text-ink-4">{stat.hint}</p>
          </article>
        ))}
      </section>

      <section className="card overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 border-b border-line-soft px-4 py-3">
          <div className="relative">
            <IconSearch className="pointer-events-none absolute left-2.5 top-2.5 size-[15px] text-ink-4" />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search payment, invoice or reference"
              aria-label="Search payments"
              className="h-9 w-full min-w-52 rounded-[10px] border border-line bg-app/60 pl-8 pr-3 text-[12.5px] font-semibold placeholder:font-medium placeholder:text-ink-4 focus:bg-card sm:w-64"
            />
          </div>
          <span className="w-36">
            <Select value={status} onChange={(event) => setStatus(event.target.value)} aria-label="Filter by status" className="h-9 text-[12px]">
              <option value="">All statuses</option>
              <option value="Posted">Posted</option>
              <option value="Pending">Pending</option>
              <option value="Reversed">Reversed</option>
            </Select>
          </span>
          <p className="ml-auto text-[11.5px] font-medium text-ink-3"><b className="text-ink-2">{visible.length}</b> of {rows.length}</p>
        </div>
        <div className="no-scrollbar overflow-x-auto">
          <table className="w-full min-w-[760px] border-collapse">
            <caption className="sr-only">Payments from the Northstar API</caption>
            <thead>
              <tr>
                {["Payment No.", "Invoice", "Customer", "Method", "Reference", "Amount", "Date", "Status"].map((label, index) => (
                  <th key={label} scope="col" className={`border-y border-line-soft bg-app/50 px-3 py-2.5 text-left text-[10.5px] font-bold uppercase tracking-[0.04em] text-ink-3 ${index === 5 ? "text-right" : ""}`}>{label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {visible.length === 0 ? (
                <tr><td colSpan={8} className="px-5 py-12 text-center text-[13px] font-medium text-ink-3">No payments match the current filters.</td></tr>
              ) : (
                visible.map((entry) => (
                  <tr key={entry.id} className="transition-colors hover:bg-line-soft/50">
                    <td className="whitespace-nowrap border-b border-line-soft px-3 py-2.5 text-[12px] font-bold">{entry.number}</td>
                    <td className="whitespace-nowrap border-b border-line-soft px-3 py-2.5">
                      <Link href={`/invoices/${entry.invoice.number}`} className="text-[12px] font-bold hover:text-primary">{entry.invoice.number}</Link>
                    </td>
                    <td className="border-b border-line-soft px-3 py-2.5 text-[12.5px] font-semibold">{entry.invoice.customer}</td>
                    <td className="border-b border-line-soft px-3 py-2.5 text-[11.5px] font-semibold">{entry.method}</td>
                    <td className="border-b border-line-soft px-3 py-2.5 text-[11.5px] font-semibold text-ink-3">{entry.reference}</td>
                    <td className="border-b border-line-soft px-3 py-2.5 text-right text-[12px] font-extrabold">{formatPHP(entry.amount)}</td>
                    <td className="whitespace-nowrap border-b border-line-soft px-3 py-2.5 text-[11.5px] font-semibold text-ink-2">{isoLabel(entry.paidAt.slice(0, 10))}</td>
                    <td className="border-b border-line-soft px-3 py-2.5"><StatusBadge status={entry.status} size="sm" /></td>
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
