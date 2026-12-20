"use client";

import { useEffect, useMemo, useState } from "react";
import { MODULE_BY_PATH } from "@/lib/modules";
import { useSession } from "@/components/session-provider";
import { ModulePage } from "@/components/module/module-page";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/field";
import { SkeletonTable } from "@/components/ui/skeleton";
import { ApiError } from "@/lib/api";
import { auditApi, type ApiAuditLog } from "@/lib/audit-api";
import { orgApi, type ApiOrgBranch } from "@/lib/org-api";

const AUDIT_MODULE = MODULE_BY_PATH.get("audit-log")!;
const PAGE_SIZE = 20;

export function AuditLogPage() {
  const { apiUser, token } = useSession();
  if (apiUser && token) return <ApiAuditLog token={token} />;
  return <ModulePage module={AUDIT_MODULE} />;
}

function summaryOf(metadata: Record<string, unknown> | null): string {
  if (!metadata) return "—";
  const parts = Object.entries(metadata)
    .slice(0, 3)
    .map(([key, value]) => `${key}: ${typeof value === "object" ? JSON.stringify(value) : String(value)}`);
  return parts.length ? parts.join(" · ") : "—";
}

function ApiAuditLog({ token }: { token: string }) {
  const { can } = useSession();
  const allowed = can("audit_log.read");
  const [rows, setRows] = useState<ApiAuditLog[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();
  const [status, setStatus] = useState<number>();
  const [version, setVersion] = useState(0);
  const [page, setPage] = useState(1);
  const [action, setAction] = useState("");
  const [outcome, setOutcome] = useState("");
  const [branch, setBranch] = useState("");
  const [branches, setBranches] = useState<ApiOrgBranch[]>([]);

  // Branch filter options come from the API, not a hard-coded list (the API
  // resolves the code to a branch and asserts the caller's scope).
  useEffect(() => {
    if (!allowed) return;
    let cancelled = false;
    orgApi
      .branches(token)
      .then((loaded) => {
        if (!cancelled) setBranches(loaded);
      })
      .catch(() => {
        /* filter stays at "All branches" */
      });
    return () => {
      cancelled = true;
    };
  }, [token, allowed, version]);

  useEffect(() => {
    if (!allowed) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(undefined);
    setStatus(undefined);
    auditApi
      .logs(token, {
        page,
        pageSize: PAGE_SIZE,
        action: action.trim() || undefined,
        outcome: outcome === "Success" || outcome === "Denied" ? outcome : undefined,
        branch: branch || undefined,
      })
      .then((data) => {
        if (cancelled) return;
        setRows(data.items);
        setTotal(data.total);
        setStatus(200);
      })
      .catch((cause: unknown) => {
        if (cancelled) return;
        if (cause instanceof ApiError) {
          setStatus(cause.status);
          setError(
            cause.status === 403
              ? "You do not have permission to read the audit log (audit_log.read)."
              : cause.message
          );
        } else {
          setError("Could not load the audit log.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token, allowed, page, action, outcome, branch, version]);

  const pageCount = useMemo(() => Math.max(1, Math.ceil(total / PAGE_SIZE)), [total]);

  if (!allowed) {
    return (
      <main id="main">
        <p role="alert" className="rounded-xl border border-warning/30 bg-warning-soft px-3.5 py-2.5 text-[12px] font-semibold text-warning">
          Your role cannot read the audit log (audit_log.read).
        </p>
      </main>
    );
  }
  if (loading && rows.length === 0) return <SkeletonTable />;
  if (error) {
    return (
      <main id="main" className="flex flex-col gap-4">
        <h1 className="text-[26px] font-extrabold tracking-tight">Audit Log</h1>
        <section className="card p-8 text-center">
          <p className="text-[13px] font-semibold text-danger">
            {status ? `[${status}] ` : ""}
            {error}
          </p>
          <Button variant="secondary" className="mt-3" onClick={() => setVersion((current) => current + 1)}>
            Try again
          </Button>
        </section>
      </main>
    );
  }

  return (
    <main id="main" className="flex flex-col gap-4">
      <header>
        <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-ink-4">Administration</p>
        <h1 className="mt-1 flex flex-wrap items-center gap-2 text-[26px] font-extrabold leading-tight tracking-tight">
          Audit Log
          <span className="rounded-full bg-success-soft px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-success">
            Live API
          </span>
        </h1>
        <p className="mt-1 text-[12.5px] font-medium text-ink-3">Security and business events, newest first.</p>
      </header>

      <section className="card overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 border-b border-line-soft px-4 py-3">
          <input
            type="search"
            value={action}
            onChange={(event) => {
              setAction(event.target.value);
              setPage(1);
            }}
            placeholder="Filter by action (e.g. auth.login)"
            aria-label="Filter by action"
            className="h-9 w-full min-w-52 rounded-[10px] border border-line bg-app/60 px-3 text-[12.5px] font-semibold placeholder:font-medium placeholder:text-ink-4 focus:bg-card sm:w-64"
          />
          <span className="w-36">
            <Select
              value={outcome}
              onChange={(event) => {
                setOutcome(event.target.value);
                setPage(1);
              }}
              aria-label="Filter by outcome"
              className="h-9 text-[12px]"
            >
              <option value="">All outcomes</option>
              <option value="Success">Success</option>
              <option value="Denied">Denied</option>
            </Select>
          </span>
          <span className="w-52">
            <Select
              value={branch}
              onChange={(event) => {
                setBranch(event.target.value);
                setPage(1);
              }}
              aria-label="Filter by branch"
              className="h-9 text-[12px]"
            >
              <option value="">All branches</option>
              {branches.map((entry) => (
                <option key={entry.id} value={entry.code}>
                  {entry.code} — {entry.name}
                </option>
              ))}
            </Select>
          </span>
          <p className="ml-auto text-[11.5px] font-medium text-ink-3">
            <b className="text-ink-2">{total}</b> events
          </p>
        </div>

        <div className="no-scrollbar overflow-x-auto">
          <table className="w-full min-w-[900px] border-collapse">
            <caption className="sr-only">Audit events from the Northstar API</caption>
            <thead>
              <tr>
                {["Time", "User", "Action", "Entity", "Entity ID", "Outcome", "Summary"].map((label) => (
                  <th key={label} scope="col" className="border-y border-line-soft bg-app/50 px-3 py-2.5 text-left text-[10.5px] font-bold uppercase tracking-[0.04em] text-ink-3">
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-5 py-12 text-center text-[13px] font-medium text-ink-3">
                    No audit events match the current filters.
                  </td>
                </tr>
              ) : (
                rows.map((row) => (
                  <tr key={row.id} className="transition-colors hover:bg-line-soft/50">
                    <td className="whitespace-nowrap border-b border-line-soft px-3 py-2.5 text-[11.5px] font-semibold text-ink-2">
                      {new Date(row.createdAt).toLocaleString("en-PH", { dateStyle: "medium", timeStyle: "short" })}
                    </td>
                    <td className="border-b border-line-soft px-3 py-2.5 text-[11.5px] font-semibold">{row.actor}</td>
                    <td className="whitespace-nowrap border-b border-line-soft px-3 py-2.5 text-[12px] font-bold">{row.action}</td>
                    <td className="border-b border-line-soft px-3 py-2.5 text-[11.5px] font-semibold text-ink-2">{row.entityType}</td>
                    <td className="border-b border-line-soft px-3 py-2.5 text-[11px] font-medium text-ink-3">{row.entityId ?? "—"}</td>
                    <td className="border-b border-line-soft px-3 py-2.5">
                      <span
                        className={`inline-flex h-5 items-center rounded-full px-2 text-[10.5px] font-bold ${
                          row.outcome === "Denied" ? "bg-danger-soft text-danger" : "bg-success-soft text-success"
                        }`}
                      >
                        {row.outcome}
                      </span>
                    </td>
                    <td className="max-w-[280px] truncate border-b border-line-soft px-3 py-2.5 text-[11px] font-medium text-ink-3" title={summaryOf(row.metadata)}>
                      {summaryOf(row.metadata)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line-soft px-4 py-3">
          <p className="text-[11.5px] font-medium text-ink-3">
            Page <b className="text-ink-2">{page}</b> of <b className="text-ink-2">{pageCount}</b>
          </p>
          <div className="flex items-center gap-1.5">
            <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => setPage((current) => Math.max(1, current - 1))}>
              Previous
            </Button>
            <Button variant="secondary" size="sm" disabled={page >= pageCount} onClick={() => setPage((current) => current + 1)}>
              Next
            </Button>
          </div>
        </div>
      </section>
    </main>
  );
}
