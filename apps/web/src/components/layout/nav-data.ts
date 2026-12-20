import type { ComponentType, SVGProps } from "react";
import type { Permission } from "@/lib/access";
import {
  IconArrowsLeftRight,
  IconBox,
  IconBuilding,
  IconCart,
  IconClipboardCheck,
  IconFileText,
  IconGear,
  IconIdCard,
  IconLogOut,
  IconOverview,
  IconReceipt,
  IconShieldCheck,
  IconTag,
  IconTruck,
  IconUsers,
  IconWallet,
  IconWarehouse,
} from "@/components/ui/icons";

export type IconComponent = ComponentType<SVGProps<SVGSVGElement>>;

export interface NavLeaf {
  label: string;
  href: string;
  icon: IconComponent;
  badge?: number;
  permission?: Permission;
  /** Client-side action instead of plain navigation. */
  action?: "logout";
}

export interface NavGroup {
  label: string;
  href: string;
  items: NavLeaf[];
}

export const NAV_MAIN: NavLeaf[] = [
  { label: "Overview", href: "/", icon: IconOverview, permission: "dashboard.read" },
  { label: "Inventory", href: "/inventory", icon: IconBox, permission: "inventory.read" },
  { label: "Stock Counts", href: "/stock-counts", icon: IconClipboardCheck, permission: "stock_count.read" },
  { label: "Transfers", href: "/transfers", icon: IconArrowsLeftRight, permission: "transfer.read" },
];

export const NAV_GROUPS: NavGroup[] = [
  {
    label: "Procurement",
    href: "/procurement",
    items: [
      { label: "Purchase Orders", href: "/purchase-orders", icon: IconFileText, badge: 4, permission: "purchase_order.read" },
      { label: "Goods Receipts", href: "/goods-receipts", icon: IconTruck, badge: 2, permission: "goods_receipt.read" },
    ],
  },
  {
    label: "Sales",
    href: "/sales",
    items: [
      { label: "Quotations", href: "/quotations", icon: IconFileText, permission: "quotation.read" },
      { label: "Sales Orders", href: "/sales-orders", icon: IconCart, permission: "sales_order.read" },
      { label: "Invoices", href: "/invoices", icon: IconReceipt, permission: "invoice.read" },
    ],
  },
  {
    label: "Finance",
    href: "/finance",
    items: [
      { label: "Payments", href: "/payments", icon: IconWallet, permission: "payment.read" },
      { label: "Expenses", href: "/expenses", icon: IconReceipt, permission: "expense.read" },
    ],
  },
  {
    label: "Master Data",
    href: "/master-data",
    items: [
      { label: "Products", href: "/products", icon: IconTag, permission: "product.read" },
      { label: "Suppliers", href: "/suppliers", icon: IconBuilding, permission: "supplier.read" },
      { label: "Customers", href: "/customers", icon: IconUsers, permission: "customer.read" },
      { label: "Employees", href: "/employees", icon: IconIdCard, permission: "employee.read" },
    ],
  },
  {
    label: "Organization",
    href: "/organization",
    items: [
      // Visible read-only to every signed-in role; create/edit actions are
      // gated inside the screens by branch.manage / warehouse.manage.
      { label: "Branches", href: "/branches", icon: IconBuilding },
      { label: "Warehouses", href: "/warehouses", icon: IconWarehouse },
    ],
  },
];

export const NAV_FOOTER: NavLeaf[] = [
  { label: "Audit Log", href: "/audit-log", icon: IconShieldCheck, permission: "audit_log.read" },
  { label: "Users & Roles", href: "/users", icon: IconUsers, permission: "user.manage" },
  { label: "Settings", href: "/settings", icon: IconGear, permission: "settings.read" },
  { label: "Log Out", href: "/login", icon: IconLogOut, action: "logout" },
];
