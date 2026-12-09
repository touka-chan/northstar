"use client";

import Link from "next/link";
import { useRef, useState, type FormEvent } from "react";
import { ApiError } from "@/lib/api";
import { salesApi, type ApiSalesOrder, type DispatchLineInput } from "@/lib/sales-api";import { useSession } from "@/components/session-provider";
import { MODULE_BY_PATH } from "@/lib/modules";
import { ModulePage } from "@/components/module/module-page";
import { RecordMissing } from "@/components/module/record-missing";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/field";
import { ProgressBar } from "@/components/ui/progress";
import { SkeletonTable } from "@/components/ui/skeleton";
import { StatusBadge } from "@/components/ui/status-badge";
import { useToast } from "@/components/ui/toast";
import { IconArrowLeft } from "@/components/ui/icons";
import { formatInt, formatPHP } from "@/lib/format";
import { useSalesOrders, type SalesOrders } from "./use-sales-orders";

const SALES_MODULE = MODULE_BY_PATH.get("sales-orders")!;

/* ------------------------------------------------------------------ */
/* List                                                               */
/* ------------------------------------------------------------------ */

export function SalesOrdersPage() {
  const data = useSalesOrders();
  if (!data.apiMode) return <ModulePage module={SALES_MODULE} />;
  return <ApiSalesList data={data} />;
}

function ApiSalesList({ data }: { data: SalesOrders }) {
  const { can } = useSession();
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");

  if (data.loading) {
    return (
      <main id="main" className="flex flex-col gap-4">
        <h1 className="text-[26px] font-extrabold tracking-tight">Sales Orders</h1>
        <SkeletonTable />
      </main>
    );
  }
  if (data.error) {
    return (
      <main id="main" className="flex flex-col gap-4">
        <h1 className="text-[26px] font-extrabold tracking-tight">Sales Orders</h1>
        <section className="card p-8 text-center">
          <p className="text-[13px] font-semibold text-danger">{data.error}</p>
          <Button variant="secondary" className="mt-3" onClick={data.reload}>Try again</Button>
        </section>
      </main>
    );
  }

  const needle = query.trim().toLowerCase();
  const rows = data.orders.filter(
    (order) =>
      (!status || order.status === status) &&
      (!needle || `${order.number} ${order.customer.name} ${order.warehouse.code}`.toLowerCase().includes(needle))
  );
  const open = data.orders.filter((order) => ["Confirmed", "Partially Fulfilled"].includes(order.status)).length;
  const openValue = data.orders
    .filter((order) => ["Confirmed", "Partially Fulfilled"].includes(order.status))
    .reduce((sum, order) => sum + order.total, 0);
  const statuses = Array.from(new Set(data.orders.map((order) => order.status))).sort();

  return (
    <main id="main" className="flex flex-col gap-4">
      <header>
        <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-ink-4">Sales</p>
        <h1 className="mt-1 flex flex-wrap items-center gap-2 text-[26px] font-extrabold leading-tight tracking-tight">
          Sales Orders
          <span className="rounded-full bg-success-soft px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-success">Live API</span>
        </h1>
        <p className="mt-1 text-[12.5px] font-medium text-ink-3">Confirmed demand, fulfillment and dispatch.</p>
      </header>

      {can("sales_order.create") ? (
        <div className="flex justify-end">
          <Link href="/sales-orders/new" className="btn-primary">New sales order</Link>
        </div>
      ) : null}

      <section aria-label="Sales orders summary" className="grid gap-4 sm:grid-cols-3">
        {[
          { label: "Sales orders", value: String(data.orders.length), hint: "All time" },
          { label: "Open orders", value: String(open), hint: "Confirmed or partially fulfilled" },
          { label: "Open value", value: formatPHP(openValue), hint: "Not yet fully dispatched" },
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
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search order or customer"
            aria-label="Search sales orders"
            className="h-9 w-full min-w-52 rounded-[10px] border border-line bg-app/60 px-3 text-[12.5px] font-semibold placeholder:font-medium placeholder:text-ink-4 focus:bg-card sm:w-64"
          />
          <select
            value={status}
            onChange={(event) => setStatus(event.target.value)}
            aria-label="Filter by status"
            className="h-9 w-44 rounded-[10px] border border-line bg-card px-2 text-[12px] font-semibold"
          >
            <option value="">All statuses</option>
            {statuses.map((entry) => (<option key={entry} value={entry}>{entry}</option>))}
          </select>
          <p className="ml-auto text-[11.5px] font-medium text-ink-3"><b className="text-ink-2">{rows.length}</b> of {data.orders.length}</p>
        </div>
        <div className="no-scrollbar overflow-x-auto">
          <table className="w-full min-w-[760px] border-collapse">
            <caption className="sr-only">Sales orders from the Northstar API</caption>
            <thead>
              <tr>
                {["SO No.", "Customer", "Warehouse", "Items", "Amount", "Status"].map((label, index) => (
                  <th key={label} scope="col" className={`border-y border-line-soft bg-app/50 px-3 py-2.5 text-left text-[10.5px] font-bold uppercase tracking-[0.04em] text-ink-3 ${index === 4 ? "text-right" : ""}`}>{label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr><td colSpan={6} className="px-5 py-12 text-center text-[13px] font-medium text-ink-3">No sales orders match the current filters.</td></tr>
              ) : (
                rows.map((order) => (
                  <tr key={order.id} className="transition-colors hover:bg-line-soft/50">
                    <td className="whitespace-nowrap border-b border-line-soft px-3 py-2.5">
                      <Link href={`/sales-orders/${order.number}`} className="text-[12px] font-bold hover:text-primary">{order.number}</Link>
                    </td>
                    <td className="border-b border-line-soft px-3 py-2.5 text-[12.5px] font-semibold">{order.customer.name}</td>
                    <td className="whitespace-nowrap border-b border-line-soft px-3 py-2.5 text-[11px] font-bold text-ink-2">{order.warehouse.code}</td>
                    <td className="border-b border-line-soft px-3 py-2.5 text-[12px] font-semibold">{order.items.length}</td>
                    <td className="whitespace-nowrap border-b border-line-soft px-3 py-2.5 text-right text-[12px] font-extrabold">{formatPHP(order.total)}</td>
                    <td className="border-b border-line-soft px-3 py-2.5"><StatusBadge status={order.status} size="sm" /></td>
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

/* ------------------------------------------------------------------ */
/* Detail + dispatch                                                  */
/* ------------------------------------------------------------------ */

export function ApiSalesOrderDetail({ number }: { number: string }) {
  const data = useSalesOrders();
  const { can } = useSession();
  const { toast } = useToast();
  const idempotencyKey = useRef<string>(globalThis.crypto?.randomUUID?.() ?? `dsp-${Date.now()}`);
  const [dispatchOpen, setDispatchOpen] = useState(false);
  const [values, setValues] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState<string>();
  const order = data.orders.find((entry) => entry.number === number);

  if (data.loading && !order) return <SkeletonTable />;
  if (!order) return <RecordMissing backHref="/sales-orders" backLabel="Back to Sales Orders" />;

  const mayDispatch = can("sales_order.dispatch") && ["Confirmed", "Partially Fulfilled"].includes(order.status);
  const mayConfirm = can("sales_order.create") && order.status === "Draft";
  const mayCancel = can("sales_order.create") && ["Draft", "Confirmed", "Partially Fulfilled"].includes(order.status);

  async function runAction(action: "confirm" | "cancel") {
    if (!data.token || !order) return;
    setActionBusy(true);
    setActionError(undefined);
    try {
      if (action === "confirm") await salesApi.confirm(data.token, order.id);
      else await salesApi.cancel(data.token, order.id);
      toast({
        title: `${order.number} ${action === "confirm" ? "confirmed" : "cancelled"}`,
        description: "Saved to the Northstar API.",
      });
      data.reload();
    } catch (cause) {
      setActionError(cause instanceof ApiError ? cause.message : "Could not update the order.");
    } finally {
      setActionBusy(false);
    }
  }

  function openDispatch() {
    if (!order) return;
    setValues(Object.fromEntries(order.items.map((item) => [item.id, String(item.outstanding)])));
    setError(undefined);
    setDispatchOpen(true);
  }

  async function postDispatch(event: FormEvent) {
    event.preventDefault();
    if (!order || !data.token) return;
    const lines: DispatchLineInput[] = order.items
      .map((item) => ({ soItemId: item.id, quantity: Number(values[item.id] || 0) }))
      .filter((line) => line.quantity > 0);
    if (lines.length === 0) {
      setError("Enter at least one quantity to dispatch.");
      return;
    }
    const invalid = order.items.some((item) => Number(values[item.id] || 0) > item.outstanding);
    if (invalid) {
      setError("A quantity exceeds the outstanding units for its line.");
      return;
    }
    setBusy(true);
    setError(undefined);
    try {
      const result = await salesApi.dispatch(data.token, order.id, lines, idempotencyKey.current);
      toast({ title: `Dispatch ${result.number} posted`, description: `Order is now ${result.status}. Stock deducted once.` });
      setDispatchOpen(false);
      data.reload();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Could not post the dispatch.");
    } finally {
      setBusy(false);
    }
  }

  const steps = [
    { title: "Created", state: "done" as const },
    { title: "Confirmed", detail: "Stock reserved when confirmed", state: order.status === "Draft" ? ("current" as const) : ("done" as const) },
    {
      title: "Fulfilled",
      detail: order.fulfilled > 0 ? `${formatInt(order.fulfilled)} of ${formatInt(order.ordered)} units dispatched` : undefined,
      state: order.status === "Fulfilled" ? ("done" as const) : order.status === "Partially Fulfilled" ? ("current" as const) : ("todo" as const),
    },
    { title: "Invoiced", detail: order.invoiceNo ?? undefined, state: order.invoiceNo ? ("done" as const) : ("todo" as const) },
  ];

  return (
    <main id="main" className="flex flex-col gap-4">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <Link href="/sales-orders" className="inline-flex items-center gap-1.5 text-[12px] font-bold text-ink-3 transition-colors hover:text-ink">
            <IconArrowLeft className="size-3.5" />
            Back to Sales Orders
          </Link>
          <div className="mt-2 flex flex-wrap items-center gap-2.5">
            <h1 className="text-[26px] font-extrabold leading-tight tracking-tight">{order.number}</h1>
            <StatusBadge status={order.status} />
          </div>
          <p className="mt-1 text-[12.5px] font-medium text-ink-3">{order.customer.name} · dispatch from {order.warehouse.code}</p>
        </div>
        {actionError ? <p role="alert" className="w-full text-right text-[11.5px] font-semibold text-danger">{actionError}</p> : null}
        {mayConfirm ? <Button onClick={() => void runAction("confirm")} disabled={actionBusy}>Confirm order</Button> : null}
        {mayCancel ? (
          <Button variant="secondary" className="text-danger" onClick={() => void runAction("cancel")} disabled={actionBusy}>
            Cancel
          </Button>
        ) : null}
        {mayDispatch ? <Button onClick={openDispatch}>Dispatch goods</Button> : null}
      </header>

      <section aria-label="Sales order summary" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <article className="card p-4">
          <p className="text-[12px] font-semibold text-ink-3">Order value</p>
          <p className="mt-1 text-[22px] font-extrabold leading-none tracking-tight">{formatPHP(order.total)}</p>
          <p className="mt-1.5 text-[11px] font-medium text-ink-4">{order.items.length} line items</p>
        </article>
        <article className="card p-4">
          <p className="text-[12px] font-semibold text-ink-3">Fulfilled</p>
          <p className="mt-1 text-[22px] font-extrabold leading-none tracking-tight">
            {formatInt(order.fulfilled)} <span className="text-[14px] font-bold text-ink-3">/ {formatInt(order.ordered)}</span>
          </p>
          <ProgressBar value={order.fulfilled} max={order.ordered} tone={order.fulfilled >= order.ordered ? "success" : "primary"} label="Fulfilled units" className="mt-2" />
        </article>
        <article className="card p-4">
          <p className="text-[12px] font-semibold text-ink-3">Outstanding</p>
          <p className="mt-1 text-[22px] font-extrabold leading-none tracking-tight">{formatInt(order.ordered - order.fulfilled)}</p>
          <p className="mt-1.5 text-[11px] font-medium text-ink-4">units still to dispatch</p>
        </article>
        <article className="card p-4">
          <p className="text-[12px] font-semibold text-ink-3">Dispatches</p>
          <p className="mt-1 text-[22px] font-extrabold leading-none tracking-tight">{order.dispatches.length}</p>
          <p className="mt-1.5 text-[11px] font-medium text-ink-4">posted documents</p>
        </article>
      </section>

      <div className="grid gap-4 xl:grid-cols-3">
        <section className="card overflow-hidden xl:col-span-2" aria-label="Order lines">
          <h2 className="px-5 py-4 text-[16px] font-extrabold tracking-tight">Lines</h2>
          <div className="no-scrollbar overflow-x-auto">
            <table className="w-full min-w-[620px] border-collapse">
              <caption className="sr-only">Ordered, fulfilled and outstanding quantities</caption>
              <thead>
                <tr>
                  {["Item", "Ordered", "Fulfilled", "Outstanding", "Unit price", "Line total"].map((label, index) => (
                    <th key={label} scope="col" className={`border-y border-line-soft bg-app/50 px-3 py-2.5 text-left text-[10.5px] font-bold uppercase tracking-[0.04em] text-ink-3 ${index > 0 ? "text-right" : ""}`}>{label}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {order.items.map((item) => (
                  <tr key={item.id}>
                    <td className="border-b border-line-soft px-3 py-2.5">
                      <span className="block text-[12.5px] font-bold">{item.product.name}</span>
                      <span className="block text-[10.5px] font-medium text-ink-3">{item.product.sku}</span>
                    </td>
                    <td className="border-b border-line-soft px-3 py-2.5 text-right text-[12px] font-semibold">{formatInt(item.quantity)}</td>
                    <td className="border-b border-line-soft px-3 py-2.5 text-right text-[12px] font-semibold">{formatInt(item.quantityFulfilled)}</td>
                    <td className="border-b border-line-soft px-3 py-2.5 text-right text-[12px] font-extrabold">{formatInt(item.outstanding)}</td>
                    <td className="border-b border-line-soft px-3 py-2.5 text-right text-[12px] font-semibold">{formatPHP(item.unitPrice)}</td>
                    <td className="border-b border-line-soft px-3 py-2.5 text-right text-[12px] font-extrabold">{formatPHP(item.quantity * item.unitPrice)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td className="px-3 py-3 text-[12px] font-extrabold" colSpan={5}>Total</td>
                  <td className="px-3 py-3 text-right text-[13px] font-extrabold">{formatPHP(order.total)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </section>

        <div className="flex flex-col gap-4">
          <section className="card p-5" aria-label="Order timeline">
            <h2 className="text-[16px] font-extrabold tracking-tight">Timeline</h2>
            <ol className="mt-3 flex flex-col">
              {steps.map((step, index) => (
                <li key={step.title} className="relative flex gap-3 pb-4 last:pb-0">
                  {index < steps.length - 1 ? (
                    <span aria-hidden="true" className={`absolute left-[5px] top-4 h-full w-px ${step.state === "done" ? "bg-success/40" : "bg-line"}`} />
                  ) : null}
                  <span aria-hidden="true" className={`relative mt-1 size-[11px] shrink-0 rounded-full border-2 ${step.state === "done" ? "border-success bg-success" : step.state === "current" ? "border-primary bg-card" : "border-line bg-card"}`} />
                  <span className="min-w-0">
                    <span className={`block text-[12.5px] font-bold leading-snug ${step.state === "todo" ? "text-ink-3" : ""}`}>{step.title}</span>
                    {step.detail ? <span className="mt-0.5 block text-[11px] font-medium text-ink-3">{step.detail}</span> : null}
                  </span>
                </li>
              ))}
            </ol>
          </section>

          <section className="card p-5" aria-label="Dispatch documents">
            <h2 className="text-[16px] font-extrabold tracking-tight">Dispatches</h2>
            {order.dispatches.length === 0 ? (
              <p className="mt-2 text-[12px] font-medium text-ink-3">Nothing dispatched yet.</p>
            ) : (
              <ul className="mt-2 flex flex-col gap-1.5">
                {order.dispatches.map((dispatch) => (
                  <li key={dispatch.id} className="flex items-center justify-between gap-3 rounded-xl border border-line px-3 py-2.5 text-[12px] font-bold">
                    {dispatch.number}
                    <span className="text-[11px] font-medium text-ink-3">
                      {new Date(dispatch.postedAt).toLocaleString("en-PH", { dateStyle: "medium", timeStyle: "short" })}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>

      <Dialog
        open={dispatchOpen}
        onClose={() => setDispatchOpen(false)}
        title="Dispatch goods"
        description={`Post the quantities leaving ${order.warehouse.code}. On-hand stock is deducted exactly once.`}
        footer={
          <>
            <Button variant="secondary" onClick={() => setDispatchOpen(false)}>Cancel</Button>
            <Button onClick={(event) => void postDispatch(event as unknown as FormEvent)} disabled={busy}>{busy ? "Posting…" : "Post dispatch"}</Button>
          </>
        }
      >
        <form onSubmit={postDispatch} className="flex flex-col gap-3" noValidate>
          {error ? <p role="alert" className="rounded-xl border border-danger/30 bg-danger-soft px-3 py-2 text-[11.5px] font-semibold text-danger">{error}</p> : null}
          {order.items.map((item) => (
            <div key={item.id} className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[12.5px] font-bold">{item.product.name}</p>
                <p className="text-[10.5px] font-medium text-ink-3">{item.product.sku} · {item.outstanding} outstanding</p>
              </div>
              <Input
                inputMode="numeric"
                value={values[item.id] ?? ""}
                onChange={(event) => setValues((current) => ({ ...current, [item.id]: event.target.value.replace(/[^0-9]/g, "") }))}
                aria-label={`Dispatch quantity for ${item.product.name}`}
                className="h-9 w-20 text-right"
              />
            </div>
          ))}
        </form>
      </Dialog>
    </main>
  );
}
