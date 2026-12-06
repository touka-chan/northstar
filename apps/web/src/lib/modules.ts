/**
 * Frontend-only module registry.
 *
 * Every navigation item resolves to a real screen through this registry.
 * All records are synthetic demo data (SRS rule); the shapes are intentionally
 * API-friendly so the NestJS backend can replace them later without changing
 * the UI components.
 */

import { ROLES } from "./access";
import { approvalRequests, poDocuments, poOrdered, poReceived, poTotal } from "./documents";
import { countDocs, countVariance, stockRows, stockStatus, transferDocs, transferUnits } from "./inventory";
import { invoiceDocs, invoiceStatus, invoiceTotal, isoLabel, paymentEntries, salesOrderDocs, soTotal } from "./sales";
import { formatInt, formatPHP0 } from "./format";

export type ColumnKind = "text" | "money" | "number" | "status" | "date";

export interface Column {
  key: string;
  label: string;
  kind?: ColumnKind;
  numeric?: boolean;
}

export interface FilterDef {
  key: string;
  label: string;
  options: string[];
}

export type FormFieldType = "text" | "number" | "date" | "select" | "textarea" | "checkbox";

export interface FormFieldDef {
  name: string;
  label: string;
  type: FormFieldType;
  required?: boolean;
  options?: string[];
  placeholder?: string;
  hint?: string;
  half?: boolean;
}

export interface ModuleRow {
  id: string;
  cells: Record<string, string | number>;
}

export interface ReportStat {
  label: string;
  value: string;
  delta?: string;
  tone?: "success" | "danger" | "info";
}

export interface SettingsTab {
  id: string;
  label: string;
  description: string;
  fields: FormFieldDef[];
}

export type ModuleKind = "list" | "approvals" | "settings" | "report" | "signout";

export interface ModuleStat {
  label: string;
  value: string;
  hint?: string;
  tone?: "success" | "danger" | "warning";
}

export interface ModuleDef {
  path: string;
  title: string;
  description: string;
  singular: string;
  icon: string;
  kind: ModuleKind;
  section?: string;
  columns: Column[];
  rows: ModuleRow[];
  filters?: FilterDef[];
  /** Which row cells identify the branch, for data scoping (SRS §4.1). */
  scope?: { keys: string[] };
  actionLabel?: string;
  formFields?: FormFieldDef[];
  reportStats?: ReportStat[];
  settingsTabs?: SettingsTab[];
}

const row = (id: string, cells: Record<string, string | number>): ModuleRow => ({ id, cells });

/* Small helpers so summary figures are derived from the rows, never typed twice. */
const countWhere = (rows: ModuleRow[], key: string, value: string): number =>
  rows.filter((entry) => String(entry.cells[key]) === value).length;

const sumOf = (rows: ModuleRow[], key: string): number =>
  rows.reduce((total, entry) => total + Number(entry.cells[key] ?? 0), 0);

const uniqueOf = (rows: ModuleRow[], key: string): number =>
  new Set(rows.map((entry) => String(entry.cells[key] ?? "")).filter(Boolean)).size;

const stockValue = (rows: ModuleRow[]): number =>
  rows.reduce((total, entry) => total + Number(entry.cells.stock ?? 0) * Number(entry.cells.price ?? 0), 0);

const sumWhere = (rows: ModuleRow[], matchKey: string, values: string[], amountKey: string): number =>
  rows
    .filter((entry) => values.includes(String(entry.cells[matchKey])))
    .reduce((total, entry) => total + Number(entry.cells[amountKey] ?? 0), 0);

const optionsOf = (rows: ModuleRow[], key: string): string[] =>
  Array.from(new Set(rows.map((entry) => String(entry.cells[key] ?? "")).filter(Boolean)));

const statusOptions = (rows: ModuleRow[]): string[] =>
  Array.from(new Set(rows.map((entry) => String(entry.cells.status ?? "")).filter(Boolean)));

/* ------------------------------------------------------------------ */
/* Master data                                                        */
/* ------------------------------------------------------------------ */

const productRows: ModuleRow[] = [
  row("LOG-M185", { sku: "LOG-M185", name: "Wireless Mouse", category: "Computer Accessories", unit: "Piece", stock: 100, price: 1490, status: "Active" }),
  row("KB-USB-001", { sku: "KB-USB-001", name: "USB Keyboard", category: "Computer Accessories", unit: "Piece", stock: 75, price: 1260, status: "Active" }),
  row("CB-HDMI-2M", { sku: "CB-HDMI-2M", name: "HDMI Cable 2m", category: "Cables", unit: "Piece", stock: 120, price: 420, status: "Active" }),
  row("STAND-AL-01", { sku: "STAND-AL-01", name: "Aluminum Laptop Stand", category: "Office Accessories", unit: "Piece", stock: 40, price: 2450, status: "Active" }),
  row("MON-24-IPS", { sku: "MON-24-IPS", name: '24" IPS Monitor', category: "Displays", unit: "Piece", stock: 18, price: 8990, status: "Low Stock" }),
  row("PRN-LSR-01", { sku: "PRN-LSR-01", name: "Laser Printer", category: "Printers", unit: "Piece", stock: 6, price: 12450, status: "Low Stock" }),
  row("NET-SW-08", { sku: "NET-SW-08", name: "8-Port Network Switch", category: "Networking", unit: "Piece", stock: 22, price: 3180, status: "Active" }),
  row("UPS-650VA", { sku: "UPS-650VA", name: "UPS 650VA", category: "Power", unit: "Piece", stock: 0, price: 2990, status: "Inactive" }),
  row("KBM-ERG-01", { sku: "KBM-ERG-01", name: "Ergonomic Keyboard", category: "Computer Accessories", unit: "Piece", stock: 12, price: 2890, status: "Active" }),
  row("HUB-USB-C4", { sku: "HUB-USB-C4", name: "USB-C Hub 4-in-1", category: "Cables", unit: "Piece", stock: 55, price: 1750, status: "Active" }),
];

const supplierRows: ModuleRow[] = [
  row("SUP-001", { code: "SUP-001", name: "Apex Computer Trading", contact: "M. Santos", terms: "Net 30", status: "Active" }),
  row("SUP-002", { code: "SUP-002", name: "Manila Cable Supply", contact: "J. Reyes", terms: "Net 15", status: "Active" }),
  row("SUP-003", { code: "SUP-003", name: "Northport Office Depot", contact: "L. Cruz", terms: "Net 30", status: "Active" }),
  row("SUP-004", { code: "SUP-004", name: "Cavitex Hardware", contact: "R. Dela Cruz", terms: "COD", status: "Active" }),
  row("SUP-005", { code: "SUP-005", name: "Zenith Electric Co.", contact: "A. Lim", terms: "Net 45", status: "Inactive" }),
  row("SUP-006", { code: "SUP-006", name: "Bluewave Logistics", contact: "K. Tan", terms: "Net 30", status: "Active" }),
];

const customerRows: ModuleRow[] = [
  row("CUS-001", { code: "CUS-001", name: "Northgate Retail", contact: "J. Villanueva", terms: "Net 30", status: "Active" }),
  row("CUS-002", { code: "CUS-002", name: "Bayview Offices", contact: "M. Garcia", terms: "Net 15", status: "Active" }),
  row("CUS-003", { code: "CUS-003", name: "Summit Trading", contact: "R. Perez", terms: "COD", status: "Active" }),
  row("CUS-004", { code: "CUS-004", name: "Metro Supply Co.", contact: "L. Ramos", terms: "Net 45", status: "Active" }),
  row("CUS-005", { code: "CUS-005", name: "Harbor Point", contact: "S. Uy", terms: "Net 30", status: "Inactive" }),
  row("CUS-006", { code: "CUS-006", name: "Greenfield Schools", contact: "T. Cruz", terms: "Net 30", status: "Active" }),
];

/* ------------------------------------------------------------------ */
/* Transactions                                                       */
/* ------------------------------------------------------------------ */

const purchaseOrderRows: ModuleRow[] = poDocuments.map((po) =>
  row(po.no, {
    no: po.no,
    supplier: po.supplier,
    dest: po.destination,
    progress: `${poReceived(po)}/${poOrdered(po)}`,
    amount: poTotal(po),
    status: po.status,
    expected: po.expectedLabel,
  })
);

const goodsReceiptRows: ModuleRow[] = poDocuments
  .filter((po) => po.receipt)
  .map((po) =>
    row(po.receipt!.no, {
      no: po.receipt!.no,
      po: po.no,
      warehouse: po.destination,
      received: poReceived(po),
      accepted: poReceived(po),
      status: "Posted",
    })
  );

const approvalRows: ModuleRow[] = approvalRequests.map((entry) =>
  row(entry.id, {
    doc: entry.doc,
    type: entry.kind,
    requestedBy: entry.requestedBy,
    amount: entry.amountLabel,
    status: entry.status,
    date: entry.date,
  })
);

const quotationRows: ModuleRow[] = [
  row("QT-2026-0044", { no: "QT-2026-0044", customer: "Northgate Retail", items: 6, amount: 184500, valid: "Dec 20", status: "Submitted" }),
  row("QT-2026-0043", { no: "QT-2026-0043", customer: "Bayview Offices", items: 3, amount: 96200, valid: "Dec 18", status: "Draft" }),
  row("QT-2026-0042", { no: "QT-2026-0042", customer: "Summit Trading", items: 12, amount: 341800, valid: "Dec 15", status: "Approved" }),
  row("QT-2026-0041", { no: "QT-2026-0041", customer: "Metro Supply Co.", items: 4, amount: 78500, valid: "Dec 10", status: "Rejected" }),
  row("QT-2026-0040", { no: "QT-2026-0040", customer: "Greenfield Schools", items: 8, amount: 220400, valid: "Dec 22", status: "Submitted" }),
];

const salesOrderRows: ModuleRow[] = salesOrderDocs.map((doc) =>
  row(doc.no, {
    no: doc.no,
    customer: doc.customer,
    warehouse: doc.warehouse,
    items: doc.lines.length,
    amount: soTotal(doc),
    status: doc.status,
  })
);

const invoiceRows: ModuleRow[] = invoiceDocs.map((doc) =>
  row(doc.no, {
    no: doc.no,
    customer: doc.customer,
    issued: isoLabel(doc.issueISO),
    due: isoLabel(doc.dueISO),
    amount: invoiceTotal(doc),
    status: invoiceStatus(doc),
  })
);

const paymentRows: ModuleRow[] = paymentEntries.map((entry) =>
  row(entry.no, {
    no: entry.no,
    reference: entry.invoiceNo,
    method: entry.method,
    amount: entry.amount,
    date: isoLabel(entry.dateISO),
    status: entry.status,
  })
);

const expenseRows: ModuleRow[] = [
  row("EXP-2026-0311", { no: "EXP-2026-0311", category: "Fuel & freight", branch: "CV-MAIN", payee: "L. Cruz", amount: 18400, status: "Submitted" }),
  row("EXP-2026-0310", { no: "EXP-2026-0310", category: "Office supplies", branch: "MNL-MAIN", payee: "G. Uy", amount: 6250, status: "Approved" }),
  row("EXP-2026-0309", { no: "EXP-2026-0309", category: "Warehouse rent", branch: "QC-MAIN", payee: "R. Dela Cruz", amount: 85000, status: "Posted" }),
  row("EXP-2026-0308", { no: "EXP-2026-0308", category: "Utilities", branch: "MNL-MAIN", payee: "P. Lim", amount: 12400, status: "Draft" }),
  row("EXP-2026-0307", { no: "EXP-2026-0307", category: "Repairs", branch: "CV-MAIN", payee: "L. Cruz", amount: 9800, status: "Rejected" }),
];

const transferRows: ModuleRow[] = transferDocs.map((doc) =>
  row(doc.no, {
    no: doc.no,
    from: doc.from,
    to: doc.to,
    items: transferUnits(doc),
    requestedBy: doc.requestedBy,
    status: doc.status,
  })
);

const stockCountRows: ModuleRow[] = countDocs.map((doc) =>
  row(doc.no, {
    no: doc.no,
    warehouse: doc.warehouse,
    type: doc.type,
    items: doc.lines.length,
    variance: countVariance(doc),
    status: doc.status,
  })
);

const inventoryRows: ModuleRow[] = stockRows.map((entry) =>
  row(entry.id, {
    sku: entry.sku,
    product: entry.product,
    warehouse: entry.warehouse,
    onHand: entry.onHand,
    reserved: entry.reserved,
    available: entry.available,
    status: stockStatus(entry),
  })
);

const auditRows: ModuleRow[] = [
  row("AUD-1001", { time: "2026-12-06 09:42", actor: "Ana Alvarez", action: "Approved purchase order", entity: "PO-2026-0182", outcome: "Success" }),
  row("AUD-1000", { time: "2026-12-06 09:18", actor: "J. Reyes", action: "Dispatched transfer", entity: "TRF-2026-0063", outcome: "Success" }),
  row("AUD-0999", { time: "2026-12-06 08:55", actor: "L. Cruz", action: "Recorded expense", entity: "EXP-2026-0311", outcome: "Success" }),
  row("AUD-0998", { time: "2026-12-05 17:31", actor: "System", action: "Low-stock alert sent", entity: "PRN-LSR-01", outcome: "Success" }),
  row("AUD-0997", { time: "2026-12-05 16:12", actor: "M. Santos", action: "Submitted purchase order", entity: "PO-2026-0187", outcome: "Success" }),
  row("AUD-0996", { time: "2026-12-05 15:47", actor: "P. Lim", action: "Changed role permissions", entity: "Role: Purchasing", outcome: "Success" }),
  row("AUD-0995", { time: "2026-12-05 14:03", actor: "Unknown", action: "Failed sign-in attempt", entity: "ana.alvarez", outcome: "Denied" }),
  row("AUD-0994", { time: "2026-12-05 11:26", actor: "R. Dela Cruz", action: "Posted stock count", entity: "CNT-2026-0040", outcome: "Success" }),
];

/* ------------------------------------------------------------------ */
/* Module definitions                                                 */
/* ------------------------------------------------------------------ */

const purchaseOrderForm: FormFieldDef[] = [
  { name: "supplier", label: "Supplier", type: "select", required: true, options: supplierRows.map((entry) => String(entry.cells.name)), half: true },
  { name: "destination", label: "Destination warehouse", type: "select", required: true, options: ["MNL-MAIN", "QC-MAIN", "CV-MAIN"], half: true },
  { name: "expected", label: "Expected delivery", type: "date", required: true, half: true },
  { name: "terms", label: "Payment terms", type: "select", options: ["Net 15", "Net 30", "Net 45", "COD"], half: true },
  { name: "items", label: "Line items", type: "textarea", placeholder: "One line per item: SKU · quantity · unit cost", hint: "Demo form: line items are not persisted yet.", required: true },
  { name: "notes", label: "Notes for approver", type: "textarea", placeholder: "Optional context for the approver" },
];

const MODULES_RAW: ModuleDef[] = [
  /* Master data */
  {
    path: "products",
    title: "Products",
    singular: "Product",
    description: "Product catalog, pricing and reorder thresholds.",
    icon: "tag",
    kind: "list",
    columns: [
      { key: "sku", label: "SKU" },
      { key: "name", label: "Product" },
      { key: "category", label: "Category" },
      { key: "unit", label: "Unit" },
      { key: "stock", label: "On hand", kind: "number", numeric: true },
      { key: "price", label: "Price", kind: "money", numeric: true },
      { key: "status", label: "Status", kind: "status" },
    ],
    rows: productRows,
    filters: [
      { key: "category", label: "Category", options: ["Computer Accessories", "Cables", "Office Accessories", "Displays", "Printers", "Networking", "Power"] },
      { key: "status", label: "Status", options: ["Active", "Low Stock", "Inactive"] },
    ],
    actionLabel: "New product",
    formFields: [
      { name: "sku", label: "SKU", type: "text", required: true, half: true, placeholder: "e.g. LOG-M186" },
      { name: "name", label: "Product name", type: "text", required: true, half: true },
      { name: "category", label: "Category", type: "select", options: ["Computer Accessories", "Cables", "Office Accessories", "Displays", "Printers", "Networking", "Power"], half: true },
      { name: "unit", label: "Unit of measure", type: "select", options: ["Piece", "Box", "Set", "Kilogram", "Meter"], half: true },
      { name: "price", label: "Selling price (PHP)", type: "number", required: true, half: true },
      { name: "reorder", label: "Reorder threshold", type: "number", half: true },
      { name: "description", label: "Description", type: "textarea" },
    ],
  },
  {
    path: "categories",
    title: "Categories",
    singular: "Category",
    description: "Product classification tree.",
    icon: "tag",
    kind: "list",
    columns: [
      { key: "name", label: "Category" },
      { key: "parent", label: "Parent" },
      { key: "products", label: "Products", kind: "number", numeric: true },
      { key: "status", label: "Status", kind: "status" },
    ],
    rows: [
      row("CAT-01", { name: "Computer Accessories", parent: "—", products: 3, status: "Active" }),
      row("CAT-02", { name: "Cables", parent: "—", products: 2, status: "Active" }),
      row("CAT-03", { name: "Office Accessories", parent: "—", products: 1, status: "Active" }),
      row("CAT-04", { name: "Displays", parent: "—", products: 1, status: "Active" }),
      row("CAT-05", { name: "Printers", parent: "—", products: 1, status: "Active" }),
      row("CAT-06", { name: "Networking", parent: "Computer Accessories", products: 1, status: "Active" }),
      row("CAT-07", { name: "Power", parent: "Computer Accessories", products: 1, status: "Inactive" }),
    ],
    actionLabel: "New category",
  },
  {
    path: "units",
    title: "Units of Measure",
    singular: "Unit",
    description: "Quantity units and decimal precision.",
    icon: "tag",
    kind: "list",
    columns: [
      { key: "code", label: "Code" },
      { key: "name", label: "Unit" },
      { key: "precision", label: "Precision", kind: "number", numeric: true },
      { key: "status", label: "Status", kind: "status" },
    ],
    rows: [
      row("UOM-PC", { code: "PC", name: "Piece", precision: 0, status: "Active" }),
      row("UOM-BOX", { code: "BOX", name: "Box", precision: 0, status: "Active" }),
      row("UOM-SET", { code: "SET", name: "Set", precision: 0, status: "Active" }),
      row("UOM-KG", { code: "KG", name: "Kilogram", precision: 3, status: "Active" }),
      row("UOM-M", { code: "M", name: "Meter", precision: 2, status: "Active" }),
    ],
    actionLabel: "New unit",
  },
  {
    path: "suppliers",
    title: "Suppliers",
    singular: "Supplier",
    description: "Supplier master records and payment terms.",
    icon: "building",
    kind: "list",
    columns: [
      { key: "code", label: "Code" },
      { key: "name", label: "Supplier" },
      { key: "contact", label: "Contact" },
      { key: "terms", label: "Terms" },
      { key: "status", label: "Status", kind: "status" },
    ],
    rows: supplierRows,
    filters: [{ key: "status", label: "Status", options: ["Active", "Inactive"] }],
    actionLabel: "New supplier",
    formFields: [
      { name: "code", label: "Supplier code", type: "text", required: true, half: true },
      { name: "name", label: "Supplier name", type: "text", required: true, half: true },
      { name: "contact", label: "Contact person", type: "text", half: true },
      { name: "terms", label: "Payment terms", type: "select", options: ["Net 15", "Net 30", "Net 45", "COD"], half: true },
      { name: "address", label: "Address", type: "textarea" },
    ],
  },
  {
    path: "customers",
    title: "Customers",
    singular: "Customer",
    description: "Customer master records and credit terms.",
    icon: "users",
    kind: "list",
    columns: [
      { key: "code", label: "Code" },
      { key: "name", label: "Customer" },
      { key: "contact", label: "Contact" },
      { key: "terms", label: "Terms" },
      { key: "status", label: "Status", kind: "status" },
    ],
    rows: customerRows,
    filters: [{ key: "status", label: "Status", options: ["Active", "Inactive"] }],
    actionLabel: "New customer",
  },
  {
    path: "employees",
    title: "Employees",
    singular: "Employee",
    description: "Employee profiles, branch assignment and the system role of their account.",
    icon: "id-card",
    kind: "list",
    columns: [
      { key: "no", label: "Employee No." },
      { key: "name", label: "Name" },
      { key: "department", label: "Department" },
      { key: "position", label: "Position" },
      { key: "role", label: "Role" },
      { key: "branch", label: "Branch" },
      { key: "status", label: "Status", kind: "status" },
    ],
    rows: [
      row("EMP-001", { no: "EMP-001", name: "Ana Alvarez", department: "Purchasing", position: "Purchasing Officer", role: "Purchasing Officer", branch: "MNL-MAIN", status: "Active" }),
      row("EMP-002", { no: "EMP-002", name: "Mark Santos", department: "Purchasing", position: "Senior Buyer", role: "Purchasing Officer", branch: "MNL-MAIN", status: "Active" }),
      row("EMP-003", { no: "EMP-003", name: "Jenny Reyes", department: "Warehouse", position: "Receiving Clerk", role: "Warehouse Staff", branch: "QC-MAIN", status: "Active" }),
      row("EMP-004", { no: "EMP-004", name: "Luis Cruz", department: "Finance", position: "Finance Officer", role: "Finance Officer", branch: "CV-MAIN", status: "Active" }),
      row("EMP-005", { no: "EMP-005", name: "Kim Tan", department: "Sales", position: "Sales Staff", role: "Sales Staff", branch: "MNL-MAIN", status: "Active" }),
      row("EMP-006", { no: "EMP-006", name: "Rina Dela Cruz", department: "Warehouse", position: "Warehouse Supervisor", role: "Inventory Officer", branch: "CV-MAIN", status: "Active" }),
      row("EMP-007", { no: "EMP-007", name: "Paolo Lim", department: "IT", position: "System Administrator", role: "Super Admin", branch: "MNL-MAIN", status: "Active" }),
      row("EMP-008", { no: "EMP-008", name: "Grace Uy", department: "HR", position: "HR Officer", role: "HR Officer", branch: "MNL-MAIN", status: "Inactive" }),
    ],
    filters: [
      { key: "department", label: "Department", options: ["Purchasing", "Warehouse", "Finance", "Sales", "IT", "HR"] },
      { key: "role", label: "Role", options: [...ROLES] },
    ],
    actionLabel: "New employee",
    formFields: [
      { name: "no", label: "Employee number", type: "text", required: true, half: true, placeholder: "EMP-009" },
      { name: "name", label: "Full name", type: "text", required: true, half: true },
      { name: "department", label: "Department", type: "select", options: ["Purchasing", "Warehouse", "Finance", "Sales", "IT", "HR"], half: true },
      { name: "position", label: "Position", type: "text", half: true },
      { name: "branch", label: "Branch", type: "select", options: ["MNL-MAIN", "QC-MAIN", "CV-MAIN"], half: true },
      { name: "role", label: "System role", type: "select", options: [...ROLES], half: true, hint: "Applied to the linked user account (FR-HR-002)." },
      { name: "email", label: "Work email", type: "text", half: true },
      { name: "status", label: "Employment status", type: "select", options: ["Active", "Inactive"], half: true },
    ],
  },
  {
    path: "branches",
    title: "Branches",
    singular: "Branch",
    description: "Company branches and their operating status.",
    icon: "building",
    kind: "list",
    columns: [
      { key: "code", label: "Code" },
      { key: "name", label: "Branch" },
      { key: "address", label: "Address" },
      { key: "warehouses", label: "Warehouses", kind: "number", numeric: true },
      { key: "status", label: "Status", kind: "status" },
    ],
    rows: [
      row("MNL", { code: "MNL", name: "Manila", address: "Port Area, Manila", warehouses: 1, status: "Active" }),
      row("QC", { code: "QC", name: "Quezon City", address: "Cubao, Quezon City", warehouses: 1, status: "Active" }),
      row("CV", { code: "CV", name: "Cavite", address: "Bacoor, Cavite", warehouses: 1, status: "Active" }),
    ],
    actionLabel: "New branch",
  },
  {
    path: "warehouses",
    title: "Warehouses",
    singular: "Warehouse",
    description: "Warehouse locations grouped by branch.",
    icon: "warehouse",
    kind: "list",
    columns: [
      { key: "code", label: "Code" },
      { key: "name", label: "Warehouse" },
      { key: "branch", label: "Branch" },
      { key: "address", label: "Address" },
      { key: "status", label: "Status", kind: "status" },
    ],
    rows: [
      row("MNL-MAIN", { code: "MNL-MAIN", name: "Manila Main Warehouse", branch: "Manila", address: "Port Area, Manila", status: "Active" }),
      row("QC-MAIN", { code: "QC-MAIN", name: "Quezon City Main Warehouse", branch: "Quezon City", address: "Cubao, Quezon City", status: "Active" }),
      row("CV-MAIN", { code: "CV-MAIN", name: "Cavite Main Warehouse", branch: "Cavite", address: "Bacoor, Cavite", status: "Active" }),
    ],
    actionLabel: "New warehouse",
  },

  /* Inventory */
  {
    path: "inventory",
    title: "Inventory",
    singular: "Stock balance",
    description: "On-hand, reserved and available stock per warehouse.",
    icon: "box",
    kind: "list",
    columns: [
      { key: "sku", label: "SKU" },
      { key: "product", label: "Product" },
      { key: "warehouse", label: "Warehouse" },
      { key: "onHand", label: "On hand", kind: "number", numeric: true },
      { key: "reserved", label: "Reserved", kind: "number", numeric: true },
      { key: "available", label: "Available", kind: "number", numeric: true },
      { key: "status", label: "Status", kind: "status" },
    ],
    rows: inventoryRows,
    filters: [
      { key: "warehouse", label: "Warehouse", options: ["MNL-MAIN", "QC-MAIN", "CV-MAIN"] },
      { key: "status", label: "Status", options: ["In Stock", "Low Stock", "Out of Stock"] },
    ],
    actionLabel: "Adjust stock",
    formFields: [
      { name: "product", label: "Product", type: "select", required: true, options: productRows.map((entry) => String(entry.cells.name)), half: true },
      { name: "warehouse", label: "Warehouse", type: "select", required: true, options: ["MNL-MAIN", "QC-MAIN", "CV-MAIN"], half: true },
      { name: "type", label: "Adjustment type", type: "select", options: ["Increase", "Decrease", "Correction"], half: true },
      { name: "quantity", label: "Quantity", type: "number", required: true, half: true },
      { name: "reason", label: "Reason", type: "textarea", required: true, hint: "High-risk adjustments require approval in production." },
    ],
  },
  {
    path: "stock-counts",
    title: "Stock Counts",
    singular: "Stock count",
    description: "Physical count sessions and variance review.",
    icon: "clipboard-check",
    kind: "list",
    columns: [
      { key: "no", label: "Count No." },
      { key: "warehouse", label: "Warehouse" },
      { key: "type", label: "Type" },
      { key: "items", label: "Items", kind: "number", numeric: true },
      { key: "variance", label: "Variance", kind: "number", numeric: true },
      { key: "status", label: "Status", kind: "status" },
    ],
    rows: stockCountRows,
    actionLabel: "New count",
  },
  {
    path: "transfers",
    title: "Transfers",
    singular: "Transfer",
    description: "Inter-warehouse stock transfers and discrepancies.",
    icon: "arrows",
    kind: "list",
    columns: [
      { key: "no", label: "Transfer No." },
      { key: "from", label: "From" },
      { key: "to", label: "To" },
      { key: "items", label: "Items", kind: "number", numeric: true },
      { key: "requestedBy", label: "Requested by" },
      { key: "status", label: "Status", kind: "status" },
    ],
    rows: transferRows,
    actionLabel: "New transfer",
  },

  /* Purchasing */
  {
    path: "purchase-orders",
    title: "Purchase Orders",
    singular: "Purchase order",
    description: "Supplier orders, approvals and receipt progress.",
    icon: "file-text",
    kind: "list",
    columns: [
      { key: "no", label: "PO No." },
      { key: "supplier", label: "Supplier" },
      { key: "dest", label: "Dest." },
      { key: "progress", label: "Recv." },
      { key: "amount", label: "Amount", kind: "money", numeric: true },
      { key: "status", label: "Status", kind: "status" },
      { key: "expected", label: "Expected" },
    ],
    rows: purchaseOrderRows,
    filters: [
      { key: "status", label: "Status", options: statusOptions(purchaseOrderRows) },
      { key: "dest", label: "Warehouse", options: ["MNL-MAIN", "QC-MAIN", "CV-MAIN"] },
    ],
    actionLabel: "New purchase order",
    formFields: purchaseOrderForm,
  },
  {
    path: "goods-receipts",
    title: "Goods Receipts",
    singular: "Goods receipt",
    description: "Receiving documents against purchase orders.",
    icon: "truck",
    kind: "list",
    columns: [
      { key: "no", label: "Receipt No." },
      { key: "po", label: "PO No." },
      { key: "warehouse", label: "Warehouse" },
      { key: "received", label: "Received", kind: "number", numeric: true },
      { key: "accepted", label: "Accepted", kind: "number", numeric: true },
      { key: "status", label: "Status", kind: "status" },
    ],
    rows: goodsReceiptRows,
    actionLabel: "New receipt",
  },
  {
    path: "approvals",
    title: "Approvals",
    singular: "Approval",
    description: "Documents waiting for a decision.",
    icon: "check",
    kind: "approvals",
    columns: [
      { key: "doc", label: "Document" },
      { key: "type", label: "Type" },
      { key: "requestedBy", label: "Requested by" },
      { key: "amount", label: "Amount", numeric: true },
      { key: "date", label: "Date" },
      { key: "status", label: "Status", kind: "status" },
    ],
    rows: approvalRows,
  },

  /* Sales */
  {
    path: "quotations",
    title: "Quotations",
    singular: "Quotation",
    description: "Customer quotations and their validity.",
    icon: "file-text",
    kind: "list",
    columns: [
      { key: "no", label: "Quote No." },
      { key: "customer", label: "Customer" },
      { key: "items", label: "Items", kind: "number", numeric: true },
      { key: "amount", label: "Amount", kind: "money", numeric: true },
      { key: "valid", label: "Valid until" },
      { key: "status", label: "Status", kind: "status" },
    ],
    rows: quotationRows,
    actionLabel: "New quotation",
  },
  {
    path: "sales-orders",
    title: "Sales Orders",
    singular: "Sales order",
    description: "Confirmed demand, fulfillment and reservations.",
    icon: "cart",
    kind: "list",
    columns: [
      { key: "no", label: "SO No." },
      { key: "customer", label: "Customer" },
      { key: "warehouse", label: "Warehouse" },
      { key: "items", label: "Items", kind: "number", numeric: true },
      { key: "amount", label: "Amount", kind: "money", numeric: true },
      { key: "status", label: "Status", kind: "status" },
    ],
    rows: salesOrderRows,
    actionLabel: "New sales order",
  },
  {
    path: "invoices",
    title: "Invoices",
    singular: "Invoice",
    description: "Billing documents and payment status.",
    icon: "receipt",
    kind: "list",
    columns: [
      { key: "no", label: "Invoice No." },
      { key: "customer", label: "Customer" },
      { key: "issued", label: "Issued" },
      { key: "due", label: "Due" },
      { key: "amount", label: "Amount", kind: "money", numeric: true },
      { key: "status", label: "Status", kind: "status" },
    ],
    rows: invoiceRows,
    actionLabel: "New invoice",
  },

  /* Finance */
  {
    path: "payments",
    title: "Payments",
    singular: "Payment",
    description: "Customer and supplier payment records.",
    icon: "wallet",
    kind: "list",
    columns: [
      { key: "no", label: "Payment No." },
      { key: "reference", label: "Reference" },
      { key: "method", label: "Method" },
      { key: "amount", label: "Amount", kind: "money", numeric: true },
      { key: "date", label: "Date" },
      { key: "status", label: "Status", kind: "status" },
    ],
    rows: paymentRows,
    actionLabel: "Record payment",
  },
  {
    path: "expenses",
    title: "Expenses",
    singular: "Expense",
    description: "Operating expenses and approval status.",
    icon: "receipt",
    kind: "list",
    columns: [
      { key: "no", label: "Expense No." },
      { key: "category", label: "Category" },
      { key: "branch", label: "Branch" },
      { key: "payee", label: "Payee" },
      { key: "amount", label: "Amount", kind: "money", numeric: true },
      { key: "status", label: "Status", kind: "status" },
    ],
    rows: expenseRows,
    actionLabel: "New expense",
  },

  /* Reports */
  {
    path: "reports/sales",
    title: "Sales Report",
    singular: "Sales report",
    description: "Sales performance for the selected period.",
    icon: "chart",
    kind: "report",
    columns: [
      { key: "no", label: "Order" },
      { key: "customer", label: "Customer" },
      { key: "warehouse", label: "Warehouse" },
      { key: "amount", label: "Amount", kind: "money", numeric: true },
      { key: "status", label: "Status", kind: "status" },
    ],
    rows: salesOrderRows,
    reportStats: [
      { label: "Order value (all orders)", value: formatPHP0(salesOrderDocs.reduce((sum, doc) => sum + soTotal(doc), 0)) },
      {
        label: "Open orders",
        value: formatInt(salesOrderDocs.filter((doc) => doc.status === "Confirmed" || doc.status === "Partially Fulfilled").length),
      },
      {
        label: "Average order value",
        value: formatPHP0(Math.round(salesOrderDocs.reduce((sum, doc) => sum + soTotal(doc), 0) / salesOrderDocs.length)),
      },
    ],
  },
  {
    path: "reports/inventory",
    title: "Inventory Report",
    singular: "Inventory report",
    description: "Stock position and low-stock exposure.",
    icon: "chart",
    kind: "report",
    columns: [
      { key: "sku", label: "SKU" },
      { key: "product", label: "Product" },
      { key: "warehouse", label: "Warehouse" },
      { key: "onHand", label: "On hand", kind: "number", numeric: true },
      { key: "available", label: "Available", kind: "number", numeric: true },
      { key: "status", label: "Status", kind: "status" },
    ],
    rows: inventoryRows,
    reportStats: [
      { label: "Stock value", value: formatPHP0(stockRows.reduce((sum, entry) => sum + entry.onHand * entry.unitCost, 0)) },
      { label: "Low-stock items", value: formatInt(stockRows.filter((entry) => stockStatus(entry) !== "In Stock").length) },
      { label: "Active warehouses", value: formatInt(new Set(stockRows.map((entry) => entry.warehouse)).size) },
    ],
  },
  {
    path: "reports/products",
    title: "Product Report",
    singular: "Product report",
    description: "Top products by revenue and units.",
    icon: "chart",
    kind: "report",
    columns: [
      { key: "sku", label: "SKU" },
      { key: "name", label: "Product" },
      { key: "stock", label: "On hand", kind: "number", numeric: true },
      { key: "price", label: "Price", kind: "money", numeric: true },
      { key: "status", label: "Status", kind: "status" },
    ],
    rows: productRows,
    reportStats: [
      { label: "Revenue (7 days)", value: "₱421,640" },
      { label: "Units sold", value: "1,240" },
      { label: "Return rate", value: "3.1%" },
    ],
  },
  {
    path: "reports/purchasing",
    title: "Purchasing Report",
    singular: "Purchasing report",
    description: "Open orders, receipts and overdue deliveries.",
    icon: "chart",
    kind: "report",
    columns: [
      { key: "no", label: "PO No." },
      { key: "supplier", label: "Supplier" },
      { key: "progress", label: "Recv." },
      { key: "amount", label: "Amount", kind: "money", numeric: true },
      { key: "status", label: "Status", kind: "status" },
    ],
    rows: purchaseOrderRows,
    reportStats: [
      {
        label: "Open purchase orders",
        value: formatInt(poDocuments.filter((po) => ["Submitted", "Approved", "Partially Received", "Overdue"].includes(po.status)).length),
      },
      {
        label: "Received value",
        value: formatPHP0(poDocuments.reduce((sum, po) => sum + po.lines.reduce((lineSum, entry) => lineSum + entry.received * entry.unitCost, 0), 0)),
      },
      { label: "Overdue deliveries", value: formatInt(poDocuments.filter((po) => po.status === "Overdue").length) },
    ],
  },

  /* Administration */
  {
    path: "audit-log",
    title: "Audit Log",
    singular: "Audit entry",
    description: "Security and business events (read-only).",
    icon: "shield",
    kind: "list",
    columns: [
      { key: "time", label: "Timestamp" },
      { key: "actor", label: "Actor" },
      { key: "action", label: "Action" },
      { key: "entity", label: "Entity" },
      { key: "outcome", label: "Outcome", kind: "status" },
    ],
    rows: auditRows,
  },
  {
    path: "settings",
    title: "Settings",
    singular: "Setting",
    description: "Company, branch and access configuration.",
    icon: "gear",
    kind: "settings",
    columns: [],
    rows: [],
    settingsTabs: [
      {
        id: "company",
        label: "Company",
        description: "Legal name, currency and timezone used across documents.",
        fields: [
          { name: "displayName", label: "Display name", type: "text", required: true, half: true },
          { name: "legalName", label: "Legal name", type: "text", half: true },
          { name: "currency", label: "Currency", type: "select", options: ["PHP"], half: true },
          { name: "timezone", label: "Timezone", type: "select", options: ["Asia/Manila"], half: true },
          { name: "address", label: "Head office address", type: "textarea" },
        ],
      },
      {
        id: "branches",
        label: "Branches & warehouses",
        description: "Branches and the warehouses that belong to them.",
        fields: [
          { name: "branch", label: "Active branch", type: "select", options: ["Manila", "Quezon City", "Cavite"], half: true },
          { name: "warehouse", label: "Default warehouse", type: "select", options: ["MNL-MAIN", "QC-MAIN", "CV-MAIN"], half: true },
          { name: "notes", label: "Operational notes", type: "textarea" },
        ],
      },
      {
        id: "access",
        label: "Users & roles",
        description: "Role-based access is enforced by the API; the UI only reflects it.",
        fields: [
          { name: "role", label: "Your role", type: "select", options: ["Purchasing Officer", "Warehouse Staff", "Finance Officer", "Company Admin"], half: true },
          { name: "scope", label: "Branch scope", type: "select", options: ["All branches", "Manila", "Quezon City", "Cavite"], half: true },
          { name: "mfa", label: "Require MFA for privileged users", type: "checkbox" },
        ],
      },
      {
        id: "notifications",
        label: "Notifications",
        description: "Which operational events should notify you.",
        fields: [
          { name: "lowStock", label: "Low-stock alerts", type: "checkbox" },
          { name: "approvals", label: "Pending approvals", type: "checkbox" },
          { name: "overdue", label: "Overdue invoices and deliveries", type: "checkbox" },
          { name: "digest", label: "Daily digest time", type: "select", options: ["08:00", "12:00", "17:00"], half: true },
        ],
      },
    ],
  },
  {
    path: "log-out",
    title: "Signed out",
    singular: "Session",
    description: "You have been signed out of Northstar ERP.",
    icon: "log-out",
    kind: "signout",
    columns: [],
    rows: [],
  },
];

/* ------------------------------------------------------------------ */
/* Summary figures and filters, derived from each module's own rows.  */
/* ------------------------------------------------------------------ */

const stat = (
  label: string,
  value: string,
  hint?: string,
  tone?: ModuleStat["tone"]
): ModuleStat => ({ label, value, hint, tone });

export const STAT_BUILDERS: Record<string, (rows: ModuleRow[]) => ModuleStat[]> = {  products: (rows) => [
    stat("Products", formatInt(rows.length), "Across the catalog"),
    stat("Low stock", formatInt(countWhere(rows, "status", "Low Stock")), "At or below reorder level", "warning"),
    stat("Stock value", formatPHP0(stockValue(rows)), "On hand × selling price"),
    stat("Inactive", formatInt(countWhere(rows, "status", "Inactive")), "Not usable in new records"),
  ],
  categories: (rows) => [
    stat("Categories", formatInt(rows.length), "Two levels supported"),
    stat("Classified products", formatInt(sumOf(rows, "products")), "In the catalog"),
    stat("Inactive", formatInt(countWhere(rows, "status", "Inactive")), "Hidden from new records"),
  ],
  units: (rows) => [
    stat("Units", formatInt(rows.length), "Available to products"),
    stat("Decimal units", formatInt(rows.filter((entry) => Number(entry.cells.precision) > 0).length), "Allow fractional quantities"),
  ],
  suppliers: (rows) => [
    stat("Suppliers", formatInt(rows.length), "In the master list"),
    stat("Active", formatInt(countWhere(rows, "status", "Active")), "Usable in new orders", "success"),
    stat("Inactive", formatInt(countWhere(rows, "status", "Inactive")), "Blocked from new orders"),
  ],
  customers: (rows) => [
    stat("Customers", formatInt(rows.length), "In the master list"),
    stat("Active", formatInt(countWhere(rows, "status", "Active")), "Can place orders", "success"),
    stat("Inactive", formatInt(countWhere(rows, "status", "Inactive")), "Blocked from new orders"),
  ],
  employees: (rows) => [
    stat("Employees", formatInt(rows.length), "Across all branches"),
    stat("Active", formatInt(countWhere(rows, "status", "Active")), "Currently employed", "success"),
    stat("Departments", formatInt(uniqueOf(rows, "department")), "Represented"),
    stat("Branches", formatInt(uniqueOf(rows, "branch")), "With assigned staff"),
  ],
  branches: (rows) => [
    stat("Branches", formatInt(rows.length), "Operating locations"),
    stat("Warehouses", formatInt(sumOf(rows, "warehouses")), "Across all branches"),
  ],
  warehouses: (rows) => [
    stat("Warehouses", formatInt(rows.length), "Stock locations"),
    stat("Branches covered", formatInt(uniqueOf(rows, "branch")), "One warehouse belongs to one branch"),
  ],
  "stock-counts": (rows) => [
    stat("Count sessions", formatInt(rows.length), "All time"),
    stat("Open", formatInt(rows.length - countWhere(rows, "status", "Posted")), "Not yet posted"),
    stat("Net variance", formatInt(sumOf(rows, "variance")), "Counted − system units", "warning"),
  ],
  transfers: (rows) => [
    stat("Transfers", formatInt(rows.length), "All time"),
    stat("In transit", formatInt(countWhere(rows, "status", "In Transit")), "Stock between warehouses"),
    stat("Disputed", formatInt(countWhere(rows, "status", "Disputed")), "Needs resolution", "danger"),
  ],
  "goods-receipts": (rows) => [
    stat("Receipts", formatInt(rows.length), "Posted receiving documents"),
    stat("Accepted units", formatInt(sumOf(rows, "accepted")), "Increased stock"),
    stat("Warehouses", formatInt(uniqueOf(rows, "warehouse")), "Received into"),
  ],
  quotations: (rows) => [
    stat("Quotations", formatInt(rows.length), "All time"),
    stat("Open value", formatPHP0(sumWhere(rows, "status", ["Draft", "Submitted", "Approved"], "amount")), "Not yet rejected"),
    stat("Submitted", formatInt(countWhere(rows, "status", "Submitted")), "Awaiting a decision"),
  ],
  "sales-orders": (rows) => [
    stat("Sales orders", formatInt(rows.length), "All time"),
    stat(
      "In progress",
      formatInt(countWhere(rows, "status", "Confirmed") + countWhere(rows, "status", "Partially Fulfilled")),
      "Confirmed or partially fulfilled"
    ),
    stat("Fulfilled value", formatPHP0(sumWhere(rows, "status", ["Fulfilled"], "amount")), "Dispatched and billed"),
  ],
  invoices: (rows) => [
    stat("Invoices", formatInt(rows.length), "All time"),
    stat("Open amount", formatPHP0(sumWhere(rows, "status", ["Issued", "Partially Paid", "Overdue"], "amount")), "Not fully paid"),
    stat("Overdue", formatInt(countWhere(rows, "status", "Overdue")), "Past the due date", "danger"),
  ],
  payments: (rows) => [
    stat("Payments", formatInt(rows.length), "All time"),
    stat("Collected", formatPHP0(sumWhere(rows, "status", ["Posted"], "amount")), "Posted payments"),
    stat("Reversed", formatInt(countWhere(rows, "status", "Reversed")), "Kept for audit", "danger"),
  ],
  expenses: (rows) => [
    stat("Expenses", formatInt(rows.length), "All time"),
    stat("Total", formatPHP0(sumOf(rows, "amount")), "All recorded expenses"),
    stat("Awaiting approval", formatInt(countWhere(rows, "status", "Submitted")), "Submitted", "warning"),
  ],
  "audit-log": (rows) => [
    stat("Events", formatInt(rows.length), "Most recent first"),
    stat("Denied", formatInt(countWhere(rows, "outcome", "Denied")), "Failed or unauthorized", "danger"),
    stat("Actors", formatInt(uniqueOf(rows, "actor")), "Distinct users and systems"),
  ],
};

const FILTER_KEYS: Record<string, string[]> = {
  products: ["category", "status"],
  categories: ["status"],
  suppliers: ["terms", "status"],
  customers: ["terms", "status"],
  employees: ["department", "branch"],
  branches: ["status"],
  warehouses: ["branch", "status"],
  "stock-counts": ["warehouse", "status"],
  transfers: ["status"],
  "goods-receipts": ["warehouse"],
  quotations: ["status"],
  "sales-orders": ["status", "warehouse"],
  invoices: ["status"],
  payments: ["method", "status"],
  expenses: ["branch", "status"],
  "audit-log": ["outcome"],
};

/** Modules whose rows belong to a branch, and the cells that identify it. */
const SCOPE_KEYS: Record<string, string[]> = {
  "stock-counts": ["warehouse"],
  transfers: ["from", "to"],
  "goods-receipts": ["warehouse"],
  "sales-orders": ["warehouse"],
};

const SECTION_BY_PATH: Record<string, string> = {  products: "Master data",
  categories: "Master data",
  units: "Master data",
  suppliers: "Master data",
  customers: "Master data",
  employees: "Master data",
  branches: "Master data",
  warehouses: "Master data",
  inventory: "Inventory",
  "stock-counts": "Inventory",
  transfers: "Inventory",
  "purchase-orders": "Procurement",
  "goods-receipts": "Procurement",
  approvals: "Workflow",
  quotations: "Sales",
  "sales-orders": "Sales",
  invoices: "Sales",
  payments: "Finance",
  expenses: "Finance",
  "reports/sales": "Reports",
  "reports/inventory": "Reports",
  "reports/products": "Reports",
  "reports/purchasing": "Reports",
  "audit-log": "Administration",
  settings: "Administration",
  "log-out": "Administration",
};

const filterLabel = (key: string): string =>
  key.replace(/([A-Z])/g, " $1").replace(/^./, (char) => char.toUpperCase());

export const MODULES: ModuleDef[] = MODULES_RAW.map((module) => {
  const existing = module.filters ?? [];
  const generated = (FILTER_KEYS[module.path] ?? [])
    .filter((key) => !existing.some((filter) => filter.key === key))
    .map((key) => ({ key, label: filterLabel(key), options: optionsOf(module.rows, key) }))
    .filter((filter) => filter.options.length > 1);
  const filters = [...existing, ...generated];

  return {
    ...module,
    section: SECTION_BY_PATH[module.path] ?? "Module",
    scope: SCOPE_KEYS[module.path] ? { keys: SCOPE_KEYS[module.path] } : undefined,
    filters: filters.length > 0 ? filters : undefined,
  };
});

export const MODULE_BY_PATH = new Map(MODULES.map((module) => [module.path, module]));

export interface SearchEntry {
  label: string;
  meta: string;
  href: string;
}

export const SEARCH_ENTRIES: SearchEntry[] = MODULES.flatMap((module) => {
  if (module.kind === "settings" || module.kind === "signout") return [];
  const moduleEntry = { label: module.title, meta: "Module", href: `/${module.path}` };
  const records = module.rows.slice(0, 8).map((entry) => {
    const first = module.columns[0]?.key;
    const label = first ? String(entry.cells[first]) : entry.id;
    return { label, meta: module.title, href: `/${module.path}/${entry.id}` };
  });
  return [moduleEntry, ...records];
});

export type Resolved =
  | { kind: "module"; module: ModuleDef }
  | { kind: "detail"; module: ModuleDef; row: ModuleRow }
  | { kind: "form"; module: ModuleDef; row?: ModuleRow }
  | { kind: "approvals"; module: ModuleDef }
  | { kind: "settings"; module: ModuleDef }
  | { kind: "report"; module: ModuleDef }
  | { kind: "signout"; module: ModuleDef };

export function resolvePath(slug: string[]): Resolved | null {
  const path = slug.join("/");
  const exact = MODULE_BY_PATH.get(path);
  if (exact) {
    switch (exact.kind) {
      case "approvals":
        return { kind: "approvals", module: exact };
      case "settings":
        return { kind: "settings", module: exact };
      case "report":
        return { kind: "report", module: exact };
      case "signout":
        return { kind: "signout", module: exact };
      default:
        return { kind: "module", module: exact };
    }
  }

  if (slug.length === 2) {
    const base = MODULE_BY_PATH.get(slug[0]);
    if (!base || base.kind !== "list") return null;
    if (slug[1] === "new") return { kind: "form", module: base };
    const found = base.rows.find((entry) => entry.id === slug[1]);
    const fallback = base.rows[0];
    if (!found && !fallback) return null;
    return { kind: "detail", module: base, row: found ?? { ...fallback, id: slug[1] } };
  }

  if (slug.length === 3 && slug[2] === "edit") {
    const base = MODULE_BY_PATH.get(slug[0]);
    if (!base || base.kind !== "list") return null;
    const found = base.rows.find((entry) => entry.id === slug[1]);
    if (!found) return null;
    return { kind: "form", module: base, row: found };
  }

  return null;
}
