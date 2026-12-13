"use client";

import { useEffect, useState } from "react";
import { MODULE_BY_PATH } from "@/lib/modules";
import { useSession } from "@/components/session-provider";
import { ReportPage } from "@/components/module/report-page";
import { ApiError } from "@/lib/api";
import {
  reportsApi,
  type InventoryReport,
  type ProductsReport,
  type PurchasingReport,
  type SalesReport,
} from "@/lib/reports-api";
import { formatPHP, formatInt } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { SkeletonTable } from "@/components/ui/skeleton";

interface Summary {
  label: string;
  value: string;
  hint?: string;
}

interface Section {
  title: string;
  columns: string[];
  rows: (string | number)[][];
}

interface View {
  summary: Summary[];
  sections: Section[];
}

const php = (value: number) => formatPHP(value);
const int = (value: number) => formatInt(value);

function salesView(data: SalesReport): View {
  return {
    summary: [
      { label: "Sales orders", value: int(data.orderCount), hint: "In scope" },
      { label: "Order value", value: php(data.orderValue), hint: "Sum of order lines" },
      { label: "Average order", value: php(data.orderCount ? data.orderValue / data.orderCount : 0), hint: "Value per order" },
    ],
    sections: [
      { title: "By status", columns: ["Status", "Orders", "Value"], rows: data.byStatus.map((entry) => [entry.status, int(entry.count), php(entry.value)]) },
      { title: "By branch", columns: ["Branch", "Orders", "Value"], rows: data.byBranch.map((entry) => [entry.branch, int(entry.count), php(entry.value)]) },
      { title: "Top customers", columns: ["Customer", "Orders", "Value"], rows: data.topCustomers.map((entry) => [entry.customer, int(entry.count), php(entry.value)]) },
    ],
  };
}

function inventoryView(data: InventoryReport): View {
  return {
    summary: [
      { label: "Stock value", value: php(data.totalValue), hint: "On hand × selling price" },
      { label: "Warehouses", value: int(data.byWarehouse.length), hint: "With stock records" },
      { label: "Low-stock items", value: int(data.lowStock.length), hint: "At or below reorder level" },
    ],
    sections: [
      {
        title: "By warehouse",
        columns: ["Warehouse", "On hand", "Reserved", "In transit", "Value"],
        rows: data.byWarehouse.map((entry) => [entry.warehouse, int(entry.onHand), int(entry.reserved), int(entry.inTransit), php(entry.value)]),
      },
      {
        title: "Low stock",
        columns: ["SKU", "Product", "Warehouse", "On hand", "Reorder"],
        rows: data.lowStock.map((entry) => [entry.sku, entry.name, entry.warehouse, int(entry.onHand), int(entry.reorderLevel)]),
      },
    ],
  };
}

function purchasingView(data: PurchasingReport): View {
  return {
    summary: [
      { label: "Purchase orders", value: int(data.purchaseOrders), hint: "All time" },
      { label: "Open orders", value: int(data.openOrders), hint: "Awaiting receipt" },
      { label: "Open value", value: php(data.openValue), hint: "Ordered, not closed" },
      { label: "Received value", value: php(data.receivedValue), hint: "Accepted into stock" },
    ],
    sections: [
      { title: "By status", columns: ["Status", "Orders", "Value"], rows: data.byStatus.map((entry) => [entry.status, int(entry.count), php(entry.value)]) },
      { title: "Top suppliers", columns: ["Supplier", "Orders", "Value"], rows: data.topSuppliers.map((entry) => [entry.supplier, int(entry.count), php(entry.value)]) },
    ],
  };
}

function productsView(data: ProductsReport): View {
  return {
    summary: [
      { label: "Products", value: int(data.products), hint: "In the catalog" },
      { label: "Units sold", value: int(data.unitsSold), hint: "Across sales orders" },
      { label: "Revenue", value: php(data.revenue), hint: "Order line value" },
    ],
    sections: [
      {
        title: "Top products",
        columns: ["SKU", "Units sold", "Revenue"],
        rows: data.topProducts.map((entry) => [entry.sku, int(entry.units), php(entry.revenue)]),
      },
    ],
  };
}

export function ReportsRoute({ path }: { path: string }) {
  const { apiUser, token } = useSession();
  const reportModule = MODULE_BY_PATH.get(path);
  if (!apiUser || !token || !reportModule) {
    return reportModule ? <ReportPage module={reportModule} /> : null;
  }
  return <ApiReport path={path} token={token} title={reportModule.title} description={reportModule.description} />;
}

function ApiReport({ path, token, title, description }: { path: string; token: string; title: string; description: string }) {
  const [view, setView] = useState<View | null>(null);
  const [error, setError] = useState<string>();
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setView(null);
    setError(undefined);
    const load =
      path === "reports/sales" ? reportsApi.sales(token).then(salesView) :
      path === "reports/inventory" ? reportsApi.inventory(token).then(inventoryView) :
      path === "reports/purchasing" ? reportsApi.purchasing(token).then(purchasingView) :
      reportsApi.products(token).then(productsView);
    load
      .then((result) => {
        if (!cancelled) setView(result);
      })
      .catch((cause: unknown) => {
        if (!cancelled) setError(cause instanceof ApiError ? cause.message : "Could not load the report.");
      });
    return () => {
      cancelled = true;
    };
  }, [path, token, version]);

  return (
    <main id="main" className="flex flex-col gap-4">
      <header>
        <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-ink-4">Reports</p>
        <h1 className="mt-1 flex flex-wrap items-center gap-2 text-[26px] font-extrabold leading-tight tracking-tight">
          {title}
          <span className="rounded-full bg-success-soft px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-success">Live API</span>
        </h1>
        <p className="mt-1 text-[12.5px] font-medium text-ink-3">{description}</p>
      </header>

      {error ? (
        <section className="card p-8 text-center">
          <p className="text-[13px] font-semibold text-danger">{error}</p>
          <Button variant="secondary" className="mt-3" onClick={() => setVersion((v) => v + 1)}>Try again</Button>
        </section>
      ) : !view ? (
        <SkeletonTable />
      ) : (
        <>
          <section aria-label="Report summary" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {view.summary.map((stat) => (
              <article key={stat.label} className="card p-4">
                <p className="text-[12px] font-semibold text-ink-3">{stat.label}</p>
                <p className="mt-1 text-[22px] font-extrabold leading-none tracking-tight">{stat.value}</p>
                {stat.hint ? <p className="mt-1.5 text-[11px] font-medium text-ink-4">{stat.hint}</p> : null}
              </article>
            ))}
          </section>

          <div className="grid gap-4 xl:grid-cols-2">
            {view.sections.map((section) => (
              <section key={section.title} className="card overflow-hidden">
                <h2 className="px-5 py-4 text-[16px] font-extrabold tracking-tight">{section.title}</h2>
                <div className="no-scrollbar overflow-x-auto">
                  <table className="w-full min-w-[420px] border-collapse">
                    <caption className="sr-only">{section.title}</caption>
                    <thead>
                      <tr>
                        {section.columns.map((label, index) => (
                          <th
                            key={label}
                            scope="col"
                            className={`border-y border-line-soft bg-app/50 px-3 py-2.5 text-left text-[10.5px] font-bold uppercase tracking-[0.04em] text-ink-3 ${index > 0 ? "text-right" : ""}`}
                          >
                            {label}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {section.rows.length === 0 ? (
                        <tr>
                          <td colSpan={section.columns.length} className="px-5 py-8 text-center text-[12.5px] font-medium text-ink-3">
                            No data for the current scope.
                          </td>
                        </tr>
                      ) : (
                        section.rows.map((row, index) => (
                          <tr key={index}>
                            {row.map((cell, cellIndex) => (
                              <td
                                key={cellIndex}
                                className={`border-b border-line-soft px-3 py-2.5 text-[12px] ${cellIndex === 0 ? "font-bold" : "text-right font-semibold"}`}
                              >
                                {cell}
                              </td>
                            ))}
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </section>
            ))}
          </div>
        </>
      )}
    </main>
  );
}
