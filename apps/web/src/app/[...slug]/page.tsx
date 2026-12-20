import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import type { ReactNode } from "react";
import { permissionForPath } from "@/lib/access";
import { MODULE_BY_PATH, resolvePath } from "@/lib/modules";
import { AccessGate } from "@/components/access-gate";
import { ModulePage } from "@/components/module/module-page";
import { RecordDetail } from "@/components/module/record-detail";
import { RecordForm } from "@/components/module/record-form";
import { ApprovalQueue } from "@/components/module/approval-queue";
import { SettingsPage } from "@/components/module/settings-page";
import { ReportPage } from "@/components/module/report-page";
import { PurchaseOrderList } from "@/components/purchasing/purchase-order-list";
import { PurchaseOrderDetail } from "@/components/purchasing/purchase-order-detail";
import { PurchaseOrderFormRoute } from "@/components/purchasing/purchase-order-form";
import { ReceivingForm } from "@/components/purchasing/receiving-form";
import { GoodsReceiptsPage } from "@/components/purchasing/goods-receipts-page";
import { GoodsReceiptDetailRoute } from "@/components/purchasing/goods-receipts-page";
import { ApprovalInbox } from "@/components/approvals/approval-inbox";
import { PaymentsPage } from "@/components/finance/payments-page";
import { InvoicesPage } from "@/components/finance/invoices-page";
import { AuditLogPage } from "@/components/admin/audit-log-page";
import { ApiSettingsPage } from "@/components/admin/settings-api-page";
import { ReportsRoute } from "@/components/reports/reports-api";
import { InventoryPage } from "@/components/inventory/inventory-page";
import { TransfersPage } from "@/components/inventory/transfers-api";
import { StockCountsPage } from "@/components/inventory/counts-api";
import { AdjustmentFormRoute } from "@/components/inventory/inventory-api";
import { StockDetail } from "@/components/inventory/stock-detail";
import { TransferDetail } from "@/components/inventory/transfer-detail";
import { CountSheet } from "@/components/inventory/count-sheet";
import { SalesOrderDetail } from "@/components/sales/sales-order-detail";
import { SalesOrdersPage } from "@/components/sales/sales-api";
import { SalesOrderFormRoute } from "@/components/sales/sales-order-form";
import { QuotationDetailRoute, QuotationsPage } from "@/components/sales/quotations-page";
import { QuotationFormRoute } from "@/components/sales/quotation-form";
import { InvoiceDetail } from "@/components/sales/invoice-detail";
import { UsersRolesPage } from "@/components/access/users-roles-page";
import { ProductsPage } from "@/components/catalog/products-page";
import { ProductDetailRoute } from "@/components/catalog/product-detail";
import { ProductFormRoute } from "@/components/catalog/product-form";
import { CategoriesPage } from "@/components/catalog/categories-page";
import { UnitsPage } from "@/components/catalog/units-page";
import {
  CustomerDetail,
  CustomerForm,
  CustomersPage,
  SupplierDetail,
  SupplierForm,
  SuppliersPage,
} from "@/components/catalog/simple-master";
import { EmployeeDetailRoute, EmployeeFormRoute, EmployeesPage } from "@/components/hr/employees";
import { BranchesPage } from "@/components/org/branches-page";
import { WarehousesPage } from "@/components/org/warehouses-page";

interface PageProps {
  params: Promise<{ slug: string[] }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const resolved = resolvePath(slug);
  if (resolved) return { title: `${resolved.module.title} — Northstar ERP` };
  // Custom detail/edit screens resolve by their first segment even when the
  // record id is a live API id that the demo registry does not contain.
  const base = slug.length <= 3 ? MODULE_BY_PATH.get(slug[0] ?? "") : undefined;
  if (base) return { title: `${base.title} — Northstar ERP` };
  return { title: "Not found — Northstar ERP" };
}

/**
 * Dedicated workflow screens. Everything else falls through to the module
 * registry, which covers plain lists, details, forms, approvals, settings,
 * reports and sign-out.
 */
function customScreen(
  slug: string[],
  query: Record<string, string | string[] | undefined>
) {
  const path = slug.join("/");

  if (path === "purchase-orders") return <PurchaseOrderList />;
  if (path === "purchase-orders/new") return <PurchaseOrderFormRoute />;
  if (path === "approvals") return <ApprovalInbox />;
  if (path === "inventory") return <InventoryPage />;
  if (path === "inventory/new") return <AdjustmentFormRoute />;
  if (path === "transfers") return <TransfersPage />;
  if (path === "stock-counts") return <StockCountsPage />;
  if (path === "payments") return <PaymentsPage />;
  if (path === "invoices") return <InvoicesPage />;
  if (path === "audit-log") return <AuditLogPage />;
  if (path === "settings") return <ApiSettingsPage />;
  if (path.startsWith("reports/")) return <ReportsRoute path={path} />;
  if (path === "sales-orders") return <SalesOrdersPage />;
  if (path === "sales-orders/new") return <SalesOrderFormRoute />;
  if (path === "quotations") return <QuotationsPage />;
  if (path === "quotations/new") return <QuotationFormRoute />;
  if (path === "users") return <UsersRolesPage />;
  if (path === "branches") return <BranchesPage />;
  if (path === "warehouses") return <WarehousesPage />;
  if (path === "goods-receipts") return <GoodsReceiptsPage />;
  if (path === "goods-receipts/new") {
    const po = typeof query.po === "string" ? query.po : undefined;
    return <ReceivingForm initialPo={po} />;
  }

  if (slug[0] === "products") {
    if (slug.length === 1) return <ProductsPage />;
    if (slug.length === 2 && slug[1] === "new") return <ProductFormRoute />;
    if (slug.length === 2) return <ProductDetailRoute id={slug[1]} />;
    if (slug.length === 3 && slug[2] === "edit") return <ProductFormRoute id={slug[1]} />;
  }
  if (path === "categories") return <CategoriesPage />;
  if (path === "units") return <UnitsPage />;

  if (slug[0] === "suppliers" || slug[0] === "customers") {
    const isSupplier = slug[0] === "suppliers";
    if (slug.length === 1) return isSupplier ? <SuppliersPage /> : <CustomersPage />;
    if (slug.length === 2 && slug[1] === "new") return isSupplier ? <SupplierForm /> : <CustomerForm />;
    if (slug.length === 2) return isSupplier ? <SupplierDetail id={slug[1]} /> : <CustomerDetail id={slug[1]} />;
    if (slug.length === 3 && slug[2] === "edit") return isSupplier ? <SupplierForm id={slug[1]} /> : <CustomerForm id={slug[1]} />;
  }

  if (slug[0] === "employees") {
    if (slug.length === 1) return <EmployeesPage />;
    if (slug.length === 2 && slug[1] === "new") return <EmployeeFormRoute />;
    if (slug.length === 2) return <EmployeeDetailRoute id={slug[1]} />;
    if (slug.length === 3 && slug[2] === "edit") return <EmployeeFormRoute id={slug[1]} />;
  }

  if (slug.length === 2 && slug[1] !== "new") {
    const [head, id] = slug;
    if (head === "purchase-orders") return <PurchaseOrderDetail no={id} />;
    if (head === "inventory") return <StockDetail id={id} />;
    if (head === "goods-receipts") return <GoodsReceiptDetailRoute id={id} />;
    if (head === "transfers") return <TransferDetail no={id} />;
    if (head === "stock-counts") return <CountSheet no={id} />;
    if (head === "sales-orders") return <SalesOrderDetail no={id} />;
    if (head === "invoices") return <InvoiceDetail no={id} />;
    if (head === "quotations") return <QuotationDetailRoute id={id} />;
  }

  return null;
}

/**
 * Single entry point for every module route: /products, /products/new,
 * /products/LOG-M185, /products/LOG-M185/edit, /approvals, /settings, reports…
 * Custom workflow screens are matched first; the module registry in
 * lib/modules.ts decides the rest. AccessGate previews role permissions; the
 * API remains the real security boundary (SRS §4.1).
 */
export default async function ModuleRoute({ params, searchParams }: PageProps) {
  const { slug } = await params;
  const query = await searchParams;

  let screen: ReactNode = null;
  const custom = customScreen(slug, query);

  if (custom) {
    screen = custom;
  } else {
    const resolved = resolvePath(slug);
    if (!resolved) notFound();

    switch (resolved.kind) {
      case "module":
        screen = <ModulePage module={resolved.module} />;
        break;
      case "detail":
        screen = <RecordDetail module={resolved.module} row={resolved.row} />;
        break;
      case "form":
        screen = <RecordForm module={resolved.module} initial={resolved.row} />;
        break;
      case "approvals":
        screen = <ApprovalQueue module={resolved.module} />;
        break;
      case "settings":
        screen = <SettingsPage module={resolved.module} />;
        break;
      case "report":
        screen = <ReportPage module={resolved.module} />;
        break;
      case "signout":
        redirect("/login");
        break;
    }
  }

  return <AccessGate permission={permissionForPath(slug)}>{screen}</AccessGate>;
}
