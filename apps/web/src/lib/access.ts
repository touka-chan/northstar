/**
 * Role-based access model for the UI (SRS §4.1).
 *
 * The SRS is explicit that the backend is the security boundary; this module
 * only decides what the interface shows. Permission codes follow the SRS
 * examples (product.read, purchase_order.approve, goods_receipt.post, …).
 */

export type Role =
  | "Company Owner"
  | "Super Admin"
  | "Company Admin"
  | "Branch Manager"
  | "Purchasing Officer"
  | "Warehouse Staff"
  | "Inventory Officer"
  | "Sales Staff"
  | "Finance Officer"
  | "HR Officer"
  | "Auditor"
  | "Demo Viewer";

export type Permission =
  | "dashboard.read"
  | "product.read"
  | "product.create"
  | "supplier.read"
  | "supplier.create"
  | "customer.read"
  | "customer.create"
  | "employee.read"
  | "employee.manage"
  | "inventory.read"
  | "inventory.adjust"
  | "stock_count.read"
  | "transfer.read"
  | "transfer.manage"
  | "purchase_order.read"
  | "purchase_order.create"
  | "purchase_order.approve"
  | "goods_receipt.read"
  | "goods_receipt.post"
  | "approval.read"
  | "approval.decide"
  | "quotation.read"
  | "sales_order.read"
  | "sales_order.create"
  | "sales_order.dispatch"
  | "invoice.read"
  | "payment.read"
  | "payment.record"
  | "expense.read"
  | "report.read"
  | "report.export"
  | "audit_log.read"
  | "settings.read"
  | "settings.manage"
  | "user.manage"
  | "branch.manage"
  | "warehouse.manage";

export interface Persona {
  role: Role;
  name: string;
  initials: string;
  title: string;
  email: string;
}

export const ROLES: Role[] = [
  "Company Owner",
  "Super Admin",
  "Company Admin",
  "Branch Manager",
  "Purchasing Officer",
  "Warehouse Staff",
  "Inventory Officer",
  "Sales Staff",
  "Finance Officer",
  "HR Officer",
  "Auditor",
  "Demo Viewer",
];

export const PERSONAS: Record<Role, Persona> = {
  "Company Owner": { role: "Company Owner", name: "Rafael Villanueva", initials: "RV", title: "Company owner", email: "rafael.villanueva@northstar.ph" },
  "Super Admin": { role: "Super Admin", name: "Paolo Lim", initials: "PL", title: "System administrator", email: "paolo.lim@northstar.ph" },
  "Company Admin": { role: "Company Admin", name: "Grace Uy", initials: "GU", title: "Company administrator", email: "grace.uy@northstar.ph" },
  "Branch Manager": { role: "Branch Manager", name: "Ben Tan", initials: "BT", title: "Branch manager", email: "ben.tan@northstar.ph" },
  "Purchasing Officer": { role: "Purchasing Officer", name: "Ana Alvarez", initials: "AA", title: "Purchasing officer", email: "ana.alvarez@northstar.ph" },
  "Warehouse Staff": { role: "Warehouse Staff", name: "Jenny Reyes", initials: "JR", title: "Warehouse staff", email: "jenny.reyes@northstar.ph" },
  "Inventory Officer": { role: "Inventory Officer", name: "Rina Dela Cruz", initials: "RD", title: "Inventory officer", email: "rina.delacruz@northstar.ph" },
  "Sales Staff": { role: "Sales Staff", name: "Kim Tan", initials: "KT", title: "Sales staff", email: "kim.tan@northstar.ph" },
  "Finance Officer": { role: "Finance Officer", name: "Luis Cruz", initials: "LC", title: "Finance officer", email: "luis.cruz@northstar.ph" },
  "HR Officer": { role: "HR Officer", name: "Maya Garcia", initials: "MG", title: "HR officer", email: "maya.garcia@northstar.ph" },
  Auditor: { role: "Auditor", name: "Carla Domingo", initials: "CD", title: "Auditor", email: "carla.domingo@northstar.ph" },
  "Demo Viewer": { role: "Demo Viewer", name: "Demo Viewer", initials: "DV", title: "Read-only demo", email: "demo.viewer@northstar.ph" },
};

/** The employee account for an email, or undefined for an unknown address. */
export function accountForEmail(email: string): Persona | undefined {
  const needle = email.trim().toLowerCase();
  return Object.values(PERSONAS).find((persona) => persona.email.toLowerCase() === needle);
}

const READS: Permission[] = [
  "dashboard.read",
  "product.read",
  "supplier.read",
  "customer.read",
  "employee.read",
  "inventory.read",
  "stock_count.read",
  "transfer.read",
  "purchase_order.read",
  "goods_receipt.read",
  "approval.read",
  "quotation.read",
  "sales_order.read",
  "invoice.read",
  "payment.read",
  "expense.read",
  "report.read",
  "audit_log.read",
  "settings.read",
];

const WRITES: Permission[] = [
  "product.create",
  "supplier.create",
  "customer.create",
  "employee.manage",
  "inventory.adjust",
  "purchase_order.create",
  "purchase_order.approve",
  "goods_receipt.post",
  "sales_order.create",
  "sales_order.dispatch",
  "transfer.manage",
  "payment.record",
  "report.export",
  "user.manage",
  "settings.manage",
  "approval.decide",
  "branch.manage",
  "warehouse.manage",
];

const ALL: Permission[] = [...READS, ...WRITES];

/** Read-only business data, mirroring the API "Demo Viewer" grants. */
const DEMO_VIEWER: Permission[] = [
  "dashboard.read",
  "product.read",
  "supplier.read",
  "customer.read",
  "inventory.read",
  "stock_count.read",
  "transfer.read",
  "purchase_order.read",
  "goods_receipt.read",
  "quotation.read",
  "sales_order.read",
  "invoice.read",
  "payment.read",
  "report.read",
];

export const ROLE_PERMISSIONS: Record<Role, Permission[]> = {
  "Company Owner": ALL,
  "Super Admin": ALL,
  "Company Admin": ALL,
  "Branch Manager": [
    ...READS,
    "purchase_order.create",
    "purchase_order.approve",
    "approval.decide",
    "goods_receipt.post",
    "inventory.adjust",
    "report.export",
    "supplier.create",
    "customer.create",
    "employee.manage",
  ],
  "Purchasing Officer": [
    "dashboard.read",
    "product.read",
    "supplier.read",
    "customer.read",
    "inventory.read",
    "purchase_order.read",
    "purchase_order.create",
    "supplier.create",
    "goods_receipt.read",
    "approval.read",
    "quotation.read",
    "sales_order.read",
    "invoice.read",
    "report.read",
  ],
  "Warehouse Staff": [
    "dashboard.read",
    "product.read",
    "inventory.read",
    "stock_count.read",
    "transfer.read",
    "purchase_order.read",
    "goods_receipt.read",
    "goods_receipt.post",
    "sales_order.read",
    "sales_order.dispatch",
    "transfer.manage",
  ],
  "Inventory Officer": [
    "dashboard.read",
    "product.read",
    "inventory.read",
    "inventory.adjust",
    "stock_count.read",
    "transfer.read",
    "transfer.manage",
    "goods_receipt.read",
    "purchase_order.read",
    "report.read",
  ],
  "Sales Staff": [
    "dashboard.read",
    "product.read",
    "customer.read",
    "inventory.read",
    "quotation.read",
    "sales_order.read",
    "sales_order.create",
    "sales_order.dispatch",
    "customer.create",
    "invoice.read",
    "payment.read",
    "report.read",
  ],
  "Finance Officer": [
    "dashboard.read",
    "customer.read",
    "supplier.read",
    "inventory.read",
    "purchase_order.read",
    "invoice.read",
    "payment.read",
    "payment.record",
    "expense.read",
    "report.read",
    "report.export",
  ],
  "HR Officer": ["dashboard.read", "employee.read", "employee.manage", "report.read"],
  Auditor: READS,
  "Demo Viewer": DEMO_VIEWER,
};

export function can(role: Role, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].includes(permission);
}

const PATH_PERMISSIONS: Record<string, Permission> = {
  products: "product.read",
  categories: "product.read",
  units: "product.read",
  suppliers: "supplier.read",
  customers: "customer.read",
  employees: "employee.read",
  // branches/warehouses intentionally absent: any signed-in role may view
  // them read-only; manage actions are gated by branch.manage /
  // warehouse.manage inside the screens (the API enforces the same split).
  inventory: "inventory.read",
  "stock-counts": "stock_count.read",
  transfers: "transfer.read",
  "purchase-orders": "purchase_order.read",
  "goods-receipts": "goods_receipt.read",
  approvals: "approval.read",
  quotations: "quotation.read",
  "sales-orders": "sales_order.read",
  invoices: "invoice.read",
  payments: "payment.read",
  expenses: "expense.read",
  reports: "report.read",
  "audit-log": "audit_log.read",
  users: "user.manage",
  settings: "settings.read",
};

/** Permission required to view a path. `null` means open to every signed-in role. */
export function permissionForPath(slug: string[]): Permission | null {
  const first = slug[0];
  if (!first) return "dashboard.read";
  if (first === "log-out") return null;
  return PATH_PERMISSIONS[first] ?? null;
}
