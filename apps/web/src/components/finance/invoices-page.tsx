"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { MODULE_BY_PATH } from "@/lib/modules";
import { useSession } from "@/components/session-provider";
import { useScope } from "@/components/scope-provider";
import { ModulePage } from "@/components/module/module-page";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/field";
import { SkeletonTable } from "@/components/ui/skeleton";
import { StatusBadge } from "@/components/ui/status-badge";
import { IconSearch } from "@/components/ui/icons";
import { ApiError } from "@/lib/api";
import { financeApi, type ApiInvoice } from "@/lib/finance-api";
import { formatPHP } from "@/lib/format";
import { isoLabel } from "@/lib/sales";

const INVOICES_MODULE = MODULE_BY_PATH.get("invoices")!;

export function InvoicesPage() {
  const { apiUser, token } = useSession();
  if (apiUser && token) return <ApiInvoices token={token} />;
  return <ModulePage module={INVOICES_MODULE} />;
}

function ApiInvoices({ token }: { token: string }) {
  const { can } = useSession();
  const { branch } = useScope();
  const [rows, setRows] = useState<ApiInvoice[]>([]);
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
      .invoices(token, branch)
      .then((data) => {
        if (!cancelled) setRows(data.items);
      })
      .catch((cause: unknown) => {
        if (!cancelled) setError(cause instanceof ApiError ? cause.message : "Could not load invoices.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // `branch` is a dependency: switching the selector re-fetches.
  }, [token, version, branch]);

  const statuses = useMemo(() => Array.from(new Set(rows.map((row) => row.status))).sort(), [rows]);
  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return rows.filter(
      (row) =>
        (!status || row.status === status) &&
        (!needle || `${row.number} ${row.customer.name} ${row.salesOrder?.number ?? ""}`.toLowerCase().includes(needle))
    );
  }, [rows, query, status]);

  if (!can("invoice.read")) {
    return (
      <main id="main">
        <p role="alert" className="rounded-xl border border-warning/30 bg-warning-soft px-3.5 py-2.5 text-[12px] font-semibold text-warning">
          Your role cannot read invoices (invoice.read).
        </p>
      </main>
    );
  }
  if (loading) return <SkeletonTable />;
  if (error) {
    return (
      <main id="main" className="flex flex-col gap-4">
        <h1 className="text-[26px] font-extrabold tracking-tight">Invoices</h1>
        <section className="card p-8 text-center">
          <p className="text-[13px] font-semibold text-danger">{error}</p>
          <Button variant="secondary" className="mt-3" onClick={() => setVersion((v) => v + 1)}>Try again</Button>
        </section>
      </main>
    );
  }

  const openAmount = rows.filter((row) => row.balance > 0).reduce((sum, row) => sum + row.balance, 0);
  const overdue = rows.filter((row) => row.status === "Overdue").length;

  return (
    <main id="main" className="flex flex-col gap-4">
      <header>
        <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-ink-4">Finance</p>
        <h1 className="mt-1 flex flex-wrap items-center gap-2 text-[26px] font-extrabold leading-tight tracking-tight">
          Invoices
          <span className="rounded-full bg-success-soft px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-success">Live API</span>
        </h1>
        <p className="mt-1 text-[12.5px] font-medium text-ink-3">
          Billing documents and payment status. Amounts come from the linked sales order.
        </p>
      </header>

      <section aria-label="Invoices summary" className="grid gap-4 sm:grid-cols-3">
        {[
          { label: "Invoices", value: String(rows.length), hint: "All time" },
          { label: "Open amount", value: formatPHP(openAmount), hint: "Not fully paid" },
          { label: "Overdue", value: String(overdue), hint: "Past the due date" },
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
              placeholder="Search invoice, customer or order"
              aria-label="Search invoices"
              className="h-9 w-full min-w-52 rounded-[10px] border border-line bg-app/60 pl-8 pr-3 text-[12.5px] font-semibold placeholder:font-medium placeholder:text-ink-4 focus:bg-card sm:w-64"
            />
          </div>
          <span className="w-40">
            <Select value={status} onChange={(event) => setStatus(event.target.value)} aria-label="Filter by status" className="h-9 text-[12px]">
              <option value="">All statuses</option>
              {statuses.map((entry) => (<option key={entry} value={entry}>{entry}</option>))}
            </Select>
          </span>
          <p className="ml-auto text-[11.5px] font-medium text-ink-3"><b className="text-ink-2">{visible.length}</b> of {rows.length}</p>
        </div>

        <div className="no-scrollbar overflow-x-auto">
          <table className="w-full min-w-[820px] border-collapse">
            <caption className="sr-only">Invoices from the Northstar API</caption>
            <thead>
              <tr>
                {["Invoice No.", "Customer", "Status", "Issued", "Due", "Amount"].map((label, index) => (
                  <th key={label} scope="col" className={`border-y border-line-soft bg-app/50 px-3 py-2.5 text-left text-[10.5px] font-bold uppercase tracking-[0.04em] text-ink-3 ${index === 5 ? "text-right" : ""}`}>{label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {visible.length === 0 ? (
                <tr><td colSpan={6} className="px-5 py-12 text-center text-[13px] font-medium text-ink-3">No invoices match the current filters.</td></tr>
              ) : (
                visible.map((row) => (
                  <tr key={row.id} className="transition-colors hover:bg-line-soft/50">
                    <td className="whitespace-nowrap border-b border-line-soft px-3 py-2.5">
                      <Link href={`/invoices/${row.number}`} className="text-[12px] font-bold hover:text-primary">{row.number}</Link>
                    </td>
                    <td className="border-b border-line-soft px-3 py-2.5 text-[12.5px] font-semibold">{row.customer.name}</td>
                    <td className="border-b border-line-soft px-3 py-2.5"><StatusBadge status={row.status} size="sm" /></td>
                    <td className="whitespace-nowrap border-b border-line-soft px-3 py-2.5 text-[11.5px] font-semibold text-ink-2">{isoLabel(row.issueDate.slice(0, 10))}</td>
                    <td className="whitespace-nowrap border-b border-line-soft px-3 py-2.5 text-[11.5px] font-semibold text-ink-2">{isoLabel(row.dueDate.slice(0, 10))}</td>
                    <td className="whitespace-nowrap border-b border-line-soft px-3 py-2.5 text-right text-[12px] font-extrabold">{formatPHP(row.total)}</td>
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
