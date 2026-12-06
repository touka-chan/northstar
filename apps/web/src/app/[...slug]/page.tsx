import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import type { ReactNode } from "react";
import { permissionForPath } from "@/lib/access";
import { resolvePath } from "@/lib/modules";
import { AccessGate } from "@/components/access-gate";
import { ModulePage } from "@/components/module/module-page";
import { RecordDetail } from "@/components/module/record-detail";
import { RecordForm } from "@/components/module/record-form";
import { ApprovalQueue } from "@/components/module/approval-queue";
import { SettingsPage } from "@/components/module/settings-page";
import { ReportPage } from "@/components/module/report-page";
import { PurchaseOrderList } from "@/components/purchasing/purchase-order-list";
import { PurchaseOrderDetail } from "@/components/purchasing/purchase-order-detail";
import { ReceivingForm } from "@/components/purchasing/receiving-form";
import { ApprovalInbox } from "@/components/approvals/approval-inbox";
import { InventoryPage } from "@/components/inventory/inventory-page";
import { StockDetail } from "@/components/inventory/stock-detail";
import { TransferDetail } from "@/components/inventory/transfer-detail";
import { CountSheet } from "@/components/inventory/count-sheet";
import { SalesOrderDetail } from "@/components/sales/sales-order-detail";
import { InvoiceDetail } from "@/components/sales/invoice-detail";
import { UsersRolesPage } from "@/components/access/users-roles-page";

interface PageProps {
  params: Promise<{ slug: string[] }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const resolved = resolvePath(slug);
  if (!resolved) return { title: "Not found — Northstar ERP" };
  return { title: `${resolved.module.title} — Northstar ERP` };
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
  if (path === "approvals") return <ApprovalInbox />;
  if (path === "inventory") return <InventoryPage />;
  if (path === "users") return <UsersRolesPage />;
  if (path === "goods-receipts/new") {
    const po = typeof query.po === "string" ? query.po : undefined;
    return <ReceivingForm initialPo={po} />;
  }

  if (slug.length === 2 && slug[1] !== "new") {
    const [head, id] = slug;
    if (head === "purchase-orders") return <PurchaseOrderDetail no={id} />;
    if (head === "inventory") return <StockDetail id={id} />;
    if (head === "transfers") return <TransferDetail no={id} />;
    if (head === "stock-counts") return <CountSheet no={id} />;
    if (head === "sales-orders") return <SalesOrderDetail no={id} />;
    if (head === "invoices") return <InvoiceDetail no={id} />;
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
