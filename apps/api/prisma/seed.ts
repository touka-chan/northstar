/**
 * Demo seed for the Northstar API.
 *
 * Mirrors the RBAC and branch-scope constants of the web app
 * (apps/web/src/lib/access.ts and lib/scope.ts). When a shared package is
 * introduced, both sides should import them from one place.
 *
 * Run: npm run db:seed   (resets the demo tables first)
 */
import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { hashPassword } from "../src/auth/password";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw new Error("DATABASE_URL is not configured");
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });

const DEMO_PASSWORD = "Northstar123!";

const ROLES = [
  "Company Owner",
  "Super Admin",
  "Company Admin",
  "Demo Viewer",
  "Branch Manager",
  "Purchasing Officer",
  "Warehouse Staff",
  "Inventory Officer",
  "Sales Staff",
  "Finance Officer",
  "HR Officer",
  "Auditor",
] as const;
type RoleName = (typeof ROLES)[number];

const PERMISSIONS = [
  "dashboard.read",
  "product.read",
  "product.create",
  "supplier.read",
  "supplier.create",
  "customer.read",
  "customer.create",
  "employee.read",
  "employee.manage",
  "inventory.read",
  "inventory.adjust",
  "stock_count.read",
  "transfer.read",
  "transfer.manage",
  "purchase_order.read",
  "purchase_order.create",
  "purchase_order.approve",
  "goods_receipt.read",
  "goods_receipt.post",
  "approval.read",
  "approval.decide",
  "quotation.read",
  "sales_order.read",
  "sales_order.create",
  "sales_order.dispatch",
  "invoice.read",
  "payment.read",
  "payment.record",
  "expense.read",
  "report.read",
  "report.export",
  "audit_log.read",
  "settings.read",
  "settings.manage",
  "user.manage",
  "branch.manage",
  "warehouse.manage",
] as const;

const READS = PERMISSIONS.filter((permission) => permission.endsWith(".read"));

/**
 * Read-only set for the public demo account. Must match the grants in
 * prisma/migrations/20261221100000_demo_viewer_role/migration.sql: no write,
 * approval, administration, audit, settings or session permissions, and no
 * employee.read (it returns account emails).
 */
const DEMO_VIEWER_PERMISSIONS = [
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

const ROLE_PERMISSIONS: Record<RoleName, string[]> = {
  "Company Owner": [...PERMISSIONS],
  "Super Admin": [...PERMISSIONS],
  "Company Admin": [...PERMISSIONS],
  "Demo Viewer": DEMO_VIEWER_PERMISSIONS,
  "Branch Manager": [...READS, "purchase_order.create", "purchase_order.approve", "approval.decide", "goods_receipt.post", "inventory.adjust", "report.export", "supplier.create", "customer.create", "employee.manage", "sales_order.dispatch", "transfer.manage"],
  "Purchasing Officer": [
    "dashboard.read", "product.read", "supplier.read", "customer.read", "inventory.read",
    "purchase_order.read", "purchase_order.create", "goods_receipt.read", "approval.read",
    "quotation.read", "sales_order.read", "invoice.read", "report.read", "supplier.create",
  ],
  "Warehouse Staff": ["dashboard.read", "product.read", "inventory.read", "stock_count.read", "transfer.read", "transfer.manage", "purchase_order.read", "goods_receipt.read", "goods_receipt.post", "sales_order.read", "sales_order.dispatch"],
  "Inventory Officer": ["dashboard.read", "product.read", "inventory.read", "inventory.adjust", "stock_count.read", "transfer.read", "transfer.manage", "goods_receipt.read", "purchase_order.read", "report.read"],
  "Sales Staff": ["dashboard.read", "product.read", "customer.read", "inventory.read", "quotation.read", "sales_order.read", "sales_order.create", "sales_order.dispatch", "invoice.read", "payment.read", "report.read", "customer.create"],
  "Finance Officer": ["dashboard.read", "customer.read", "supplier.read", "inventory.read", "purchase_order.read", "invoice.read", "payment.read", "payment.record", "expense.read", "report.read", "report.export"],
  "HR Officer": ["dashboard.read", "employee.read", "employee.manage", "report.read"],
  Auditor: [...READS],
};

type BranchCode = "MNL" | "QC" | "CV";

const ROLE_BRANCH_SCOPE: Record<RoleName, "all" | BranchCode[]> = {
  "Company Owner": "all",
  "Super Admin": "all",
  "Company Admin": "all",
  "Demo Viewer": "all",
  "Branch Manager": ["MNL"],
  "Purchasing Officer": ["MNL", "QC"],
  "Warehouse Staff": ["QC"],
  "Inventory Officer": ["CV"],
  "Sales Staff": ["MNL"],
  "Finance Officer": "all",
  "HR Officer": "all",
  Auditor: "all",
};

const USERS: { role: RoleName; email: string; firstName: string; lastName: string; branch: BranchCode; position: string }[] = [
  { role: "Company Owner", email: "rafael.villanueva@northstar.ph", firstName: "Rafael", lastName: "Villanueva", branch: "MNL", position: "Company owner" },
  { role: "Super Admin", email: "paolo.lim@northstar.ph", firstName: "Paolo", lastName: "Lim", branch: "MNL", position: "System administrator" },
  { role: "Company Admin", email: "grace.uy@northstar.ph", firstName: "Grace", lastName: "Uy", branch: "MNL", position: "Company administrator" },
  { role: "Branch Manager", email: "ben.tan@northstar.ph", firstName: "Ben", lastName: "Tan", branch: "MNL", position: "Branch manager" },
  { role: "Purchasing Officer", email: "ana.alvarez@northstar.ph", firstName: "Ana", lastName: "Alvarez", branch: "MNL", position: "Purchasing officer" },
  { role: "Warehouse Staff", email: "jenny.reyes@northstar.ph", firstName: "Jenny", lastName: "Reyes", branch: "QC", position: "Receiving clerk" },
  { role: "Inventory Officer", email: "rina.delacruz@northstar.ph", firstName: "Rina", lastName: "Dela Cruz", branch: "CV", position: "Inventory officer" },
  { role: "Sales Staff", email: "kim.tan@northstar.ph", firstName: "Kim", lastName: "Tan", branch: "MNL", position: "Sales staff" },
  { role: "Finance Officer", email: "luis.cruz@northstar.ph", firstName: "Luis", lastName: "Cruz", branch: "CV", position: "Finance officer" },
  { role: "HR Officer", email: "maya.garcia@northstar.ph", firstName: "Maya", lastName: "Garcia", branch: "MNL", position: "HR officer" },
  { role: "Auditor", email: "carla.domingo@northstar.ph", firstName: "Carla", lastName: "Domingo", branch: "MNL", position: "Auditor" },
];

async function main() {
  console.log("Resetting demo data…");
  await prisma.auditLog.deleteMany();
  await prisma.session.deleteMany();
  await prisma.passwordResetToken.deleteMany();
  await prisma.userBranchAccess.deleteMany();
  await prisma.userRole.deleteMany();
  await prisma.rolePermission.deleteMany();
  await prisma.employee.deleteMany();
  await prisma.goodsReceiptItem.deleteMany();
  await prisma.goodsReceipt.deleteMany();
  await prisma.purchaseOrderItem.deleteMany();
  await prisma.purchaseOrder.deleteMany();
  await prisma.salesDispatch.deleteMany();
  await prisma.salesOrderItem.deleteMany();
  await prisma.payment.deleteMany();
  await prisma.invoice.deleteMany();
  await prisma.stockCountItem.deleteMany();
  await prisma.stockCount.deleteMany();
  await prisma.transferItem.deleteMany();
  await prisma.transfer.deleteMany();
  await prisma.quotationItem.deleteMany();
  await prisma.quotation.deleteMany();
  await prisma.salesOrder.deleteMany();
  await prisma.stockMovement.deleteMany();
  await prisma.inventoryBalance.deleteMany();
  await prisma.product.deleteMany();
  await prisma.supplier.deleteMany();
  await prisma.customer.deleteMany();
  await prisma.category.deleteMany();
  await prisma.unitOfMeasure.deleteMany();
  await prisma.user.deleteMany();
  await prisma.warehouse.deleteMany();
  await prisma.branch.deleteMany();
  await prisma.role.deleteMany();
  await prisma.permission.deleteMany();
  await prisma.documentSequence.deleteMany();
  await prisma.companySetting.deleteMany();
  await prisma.company.deleteMany();

  const company = await prisma.company.create({
    data: {
      legalName: "Northstar Trading Corporation",
      displayName: "Northstar",
      baseCurrency: "PHP",
      timezone: "Asia/Manila",
    },
  });

  const branchData: { code: BranchCode; name: string; address: string; warehouse: string }[] = [
    { code: "MNL", name: "Manila", address: "Port Area, Manila", warehouse: "MNL-MAIN" },
    { code: "QC", name: "Quezon City", address: "Cubao, Quezon City", warehouse: "QC-MAIN" },
    { code: "CV", name: "Cavite", address: "Bacoor, Cavite", warehouse: "CV-MAIN" },
  ];
  const branches: Record<BranchCode, { id: string }> = {} as never;
  const warehouseId = new Map<string, string>();
  const branchOfWarehouse = new Map<string, string>();
  for (const entry of branchData) {
    const branch = await prisma.branch.create({
      data: { companyId: company.id, code: entry.code, name: entry.name, address: entry.address },
    });
    branches[entry.code] = branch;
    const warehouse = await prisma.warehouse.create({
      data: { branchId: branch.id, code: entry.warehouse, name: `${entry.name} Main Warehouse`, address: entry.address },
    });
    warehouseId.set(entry.warehouse, warehouse.id);
    branchOfWarehouse.set(entry.warehouse, branch.id);
  }

  const CATEGORIES = ["Computer Accessories", "Cables", "Office Accessories", "Displays", "Printers", "Networking", "Power"];
  const categoryId = new Map<string, string>();
  for (const name of CATEGORIES) {
    const category = await prisma.category.create({ data: { companyId: company.id, name } });
    categoryId.set(name, category.id);
  }

  const UNITS = [
    { code: "PC", name: "Piece", precision: 0 },
    { code: "BOX", name: "Box", precision: 0 },
    { code: "SET", name: "Set", precision: 0 },
    { code: "KG", name: "Kilogram", precision: 3 },
    { code: "M", name: "Meter", precision: 2 },
  ];
  const unitId = new Map<string, string>();
  for (const unit of UNITS) {
    const created = await prisma.unitOfMeasure.create({ data: { companyId: company.id, ...unit } });
    unitId.set(unit.code, created.id);
  }

  const PRODUCTS = [
    { sku: "LOG-M185", name: "Wireless Mouse", category: "Computer Accessories", price: 1490 },
    { sku: "KB-USB-001", name: "USB Keyboard", category: "Computer Accessories", price: 1260 },
    { sku: "CB-HDMI-2M", name: "HDMI Cable 2m", category: "Cables", price: 420 },
    { sku: "STAND-AL-01", name: "Aluminum Laptop Stand", category: "Office Accessories", price: 2450 },
    { sku: "MON-24-IPS", name: '24" IPS Monitor', category: "Displays", price: 8990 },
    { sku: "PRN-LSR-01", name: "Laser Printer", category: "Printers", price: 12450 },
    { sku: "NET-SW-08", name: "8-Port Network Switch", category: "Networking", price: 3180 },
    { sku: "UPS-650VA", name: "UPS 650VA", category: "Power", price: 2990 },
    { sku: "KBM-ERG-01", name: "Ergonomic Keyboard", category: "Computer Accessories", price: 2890 },
    { sku: "HUB-USB-C4", name: "USB-C Hub 4-in-1", category: "Cables", price: 1750 },
  ];
  const productId = new Map<string, string>();
  for (const product of PRODUCTS) {
    const created = await prisma.product.create({
      data: {
        companyId: company.id,
        sku: product.sku,
        name: product.name,
        categoryId: categoryId.get(product.category),
        uomId: unitId.get("PC"),
        sellingPrice: product.price,
        purchaseCost: Math.round(product.price * 0.7),
        reorderLevel: 10,
      },
    });
    productId.set(product.sku, created.id);
  }

  // Opening balances, each backed by an opening movement so the projection
  // reconciles to the ledger (SRS §10).
  const STOCK = [
    { sku: "LOG-M185", warehouse: "MNL-MAIN", onHand: 60, reserved: 12 },
    { sku: "LOG-M185", warehouse: "QC-MAIN", onHand: 25, reserved: 4 },
    { sku: "KB-USB-001", warehouse: "MNL-MAIN", onHand: 50, reserved: 8 },
    { sku: "CB-HDMI-2M", warehouse: "CV-MAIN", onHand: 120, reserved: 0 },
    { sku: "MON-24-IPS", warehouse: "MNL-MAIN", onHand: 12, reserved: 6 },
    { sku: "PRN-LSR-01", warehouse: "QC-MAIN", onHand: 4, reserved: 2 },
    { sku: "UPS-650VA", warehouse: "CV-MAIN", onHand: 0, reserved: 0 },
    { sku: "NET-SW-08", warehouse: "MNL-MAIN", onHand: 22, reserved: 3 },
  ];
  for (const entry of STOCK) {
    const pid = productId.get(entry.sku);
    const wid = warehouseId.get(entry.warehouse);
    if (!pid || !wid) throw new Error(`Unknown product/warehouse in seed: ${entry.sku}/${entry.warehouse}`);
    await prisma.inventoryBalance.create({
      data: { companyId: company.id, productId: pid, warehouseId: wid, onHand: entry.onHand, reserved: entry.reserved },
    });
    if (entry.onHand > 0) {
      await prisma.stockMovement.create({
        data: {
          companyId: company.id,
          productId: pid,
          warehouseId: wid,
          movementType: "Opening",
          quantity: entry.onHand,
          sourceType: "Opening",
          reason: "Opening balance",
          balanceAfter: entry.onHand,
        },
      });
    }
  }

  const supplierId = new Map<string, string>();
  const SUPPLIERS = [
    { code: "SUP-001", name: "Apex Computer Trading", contact: "M. Santos", terms: "Net 30", status: "Active" },    { code: "SUP-002", name: "Manila Cable Supply", contact: "J. Reyes", terms: "Net 15", status: "Active" },
    { code: "SUP-003", name: "Northport Office Depot", contact: "L. Cruz", terms: "Net 30", status: "Active" },
    { code: "SUP-004", name: "Cavitex Hardware", contact: "R. Dela Cruz", terms: "COD", status: "Active" },
    { code: "SUP-005", name: "Zenith Electric Co.", contact: "A. Lim", terms: "Net 45", status: "Inactive" },
    { code: "SUP-006", name: "Bluewave Logistics", contact: "K. Tan", terms: "Net 30", status: "Active" },
  ];
  for (const supplier of SUPPLIERS) {
    const created = await prisma.supplier.create({
      data: { companyId: company.id, code: supplier.code, name: supplier.name, contactPerson: supplier.contact, terms: supplier.terms, status: supplier.status },
    });
    supplierId.set(supplier.code, created.id);
  }

  const customerId = new Map<string, string>();
  const CUSTOMERS = [
    { code: "CUS-001", name: "Northgate Retail", contact: "J. Villanueva", terms: "Net 30", status: "Active" },
    { code: "CUS-002", name: "Bayview Offices", contact: "M. Garcia", terms: "Net 15", status: "Active" },
    { code: "CUS-003", name: "Summit Trading", contact: "R. Perez", terms: "COD", status: "Active" },
    { code: "CUS-004", name: "Metro Supply Co.", contact: "L. Ramos", terms: "Net 45", status: "Active" },
    { code: "CUS-005", name: "Harbor Point", contact: "S. Uy", terms: "Net 30", status: "Inactive" },
    { code: "CUS-006", name: "Greenfield Schools", contact: "T. Cruz", terms: "Net 30", status: "Active" },
  ];
  for (const customer of CUSTOMERS) {
    const created = await prisma.customer.create({
      data: { companyId: company.id, code: customer.code, name: customer.name, contactPerson: customer.contact, terms: customer.terms, status: customer.status },
    });
    customerId.set(customer.name, created.id);
  }

  await prisma.permission.createMany({ data: PERMISSIONS.map((code) => ({ code })) });
  const permissionRows = await prisma.permission.findMany();
  const permissionId = new Map(permissionRows.map((entry) => [entry.code, entry.id]));

  const roleId = new Map<string, string>();
  for (const name of ROLES) {
    const role = await prisma.role.create({
      data: {
        companyId: company.id,
        name,
        description: `${name} permission set`,
        permissions: { create: ROLE_PERMISSIONS[name].map((code) => ({ permissionId: permissionId.get(code)! })) },
      },
    });
    roleId.set(name, role.id);
  }

  const branchesFor = (role: RoleName): BranchCode[] =>
    ROLE_BRANCH_SCOPE[role] === "all" ? ["MNL", "QC", "CV"] : ROLE_BRANCH_SCOPE[role];

  let employeeNo = 0;
  const userIdByEmail = new Map<string, string>();
  for (const entry of USERS) {
    employeeNo += 1;
    const user = await prisma.user.create({
      data: {
        companyId: company.id,
        email: entry.email,
        passwordHash: await hashPassword(DEMO_PASSWORD),
        roles: { create: [{ roleId: roleId.get(entry.role)! }] },
        branchAccess: {
          create: branchesFor(entry.role).map((code) => ({ branchId: branches[code].id })),
        },
      },
    });
    userIdByEmail.set(entry.email, user.id);
    await prisma.employee.create({
      data: {
        companyId: company.id,
        userId: user.id,
        branchId: branches[entry.branch].id,
        employeeNo: `EMP-${String(employeeNo).padStart(3, "0")}`,
        firstName: entry.firstName,
        lastName: entry.lastName,
        department: entry.position.split(" ")[0],
        position: entry.position,
        status: "Active",
        hireDate: new Date("2025-01-15"),
      },
    });
  }

  const PURCHASE_ORDERS = [
    {
      number: "PO-2026-0187", supplier: "SUP-001", warehouse: "MNL-MAIN", status: "Submitted", expected: "2026-12-09", terms: "Net 30",
      requestedBy: "ana.alvarez@northstar.ph",
      lines: [{ sku: "MON-24-IPS", qty: 20, cost: 8990 }, { sku: "PRN-LSR-01", qty: 10, cost: 12450 }, { sku: "NET-SW-08", qty: 30, cost: 3180 }],
    },
    {
      number: "PO-2026-0182", supplier: "SUP-002", warehouse: "MNL-MAIN", status: "Approved", expected: "2026-12-08", terms: "Net 15",
      requestedBy: "ana.alvarez@northstar.ph", approvedBy: "ben.tan@northstar.ph",
      lines: [{ sku: "CB-HDMI-2M", qty: 80, cost: 420 }, { sku: "HUB-USB-C4", qty: 40, cost: 1750 }, { sku: "KBM-ERG-01", qty: 12, cost: 2890 }],
    },
    {
      number: "PO-2026-0169", supplier: "SUP-006", warehouse: "MNL-MAIN", status: "Draft", expected: "2026-12-12", terms: "Net 30",
      requestedBy: "ana.alvarez@northstar.ph",
      lines: [{ sku: "CB-HDMI-2M", qty: 30, cost: 420 }, { sku: "NET-SW-08", qty: 10, cost: 3180 }],
    },
    {
      number: "PO-2026-0155", supplier: "SUP-002", warehouse: "QC-MAIN", status: "Approved", expected: "2026-11-30", terms: "Net 15",
      requestedBy: "jenny.reyes@northstar.ph", approvedBy: "ben.tan@northstar.ph",
      lines: [{ sku: "CB-HDMI-2M", qty: 50, cost: 420 }, { sku: "KBM-ERG-01", qty: 10, cost: 2890 }],
    },
  ];
  for (const order of PURCHASE_ORDERS) {
    await prisma.purchaseOrder.create({
      data: {
        companyId: company.id,
        supplierId: supplierId.get(order.supplier)!,
        branchId: branchOfWarehouse.get(order.warehouse)!,
        warehouseId: warehouseId.get(order.warehouse)!,
        number: order.number,
        status: order.status,
        expectedDate: new Date(order.expected),
        terms: order.terms,
        requestedById: userIdByEmail.get(order.requestedBy),
        approvedById: order.approvedBy ? userIdByEmail.get(order.approvedBy) : undefined,
        approvedAt: order.approvedBy ? new Date() : undefined,
        items: {
          create: order.lines.map((line) => ({
            productId: productId.get(line.sku)!,
            quantityOrdered: line.qty,
            unitCost: line.cost,
          })),
        },
      },
    });
  }

  const SALES_ORDERS = [
    {
      number: "SO-2026-0210", customer: "Northgate Retail", warehouse: "MNL-MAIN", status: "Confirmed", invoiceNo: "INV-2026-0311",
      lines: [{ sku: "MON-24-IPS", qty: 10, fulfilled: 0, price: 8990 }, { sku: "KBM-ERG-01", qty: 20, fulfilled: 0, price: 2890 }, { sku: "LOG-M185", qty: 25, fulfilled: 0, price: 1490 }],
    },
    {
      number: "SO-2026-0209", customer: "Bayview Offices", warehouse: "QC-MAIN", status: "Partially Fulfilled", invoiceNo: "INV-2026-0309",
      lines: [{ sku: "CB-HDMI-2M", qty: 100, fulfilled: 60, price: 420 }, { sku: "HUB-USB-C4", qty: 20, fulfilled: 0, price: 1750 }],
    },
    {
      number: "SO-2026-0208", customer: "Summit Trading", warehouse: "CV-MAIN", status: "Fulfilled", invoiceNo: "INV-2026-0310",
      lines: [{ sku: "UPS-650VA", qty: 30, fulfilled: 30, price: 2990 }, { sku: "MON-24-IPS", qty: 15, fulfilled: 15, price: 8990 }, { sku: "PRN-LSR-01", qty: 5, fulfilled: 5, price: 12450 }],
    },
    {
      number: "SO-2026-0207", customer: "Metro Supply Co.", warehouse: "MNL-MAIN", status: "Draft", invoiceNo: "INV-2026-0308",
      lines: [{ sku: "CB-HDMI-2M", qty: 50, fulfilled: 0, price: 420 }, { sku: "LOG-M185", qty: 20, fulfilled: 0, price: 1490 }],
    },
    {
      number: "SO-2026-0206", customer: "Greenfield Schools", warehouse: "MNL-MAIN", status: "Cancelled", invoiceNo: "INV-2026-0307",
      lines: [{ sku: "KBM-ERG-01", qty: 40, fulfilled: 0, price: 2890 }, { sku: "STAND-AL-01", qty: 10, fulfilled: 0, price: 2450 }],
    },
  ];
  const salesOrderId = new Map<string, string>();
  for (const order of SALES_ORDERS) {
    const created = await prisma.salesOrder.create({
      data: {
        companyId: company.id,
        customerId: customerId.get(order.customer)!,
        branchId: branchOfWarehouse.get(order.warehouse)!,
        warehouseId: warehouseId.get(order.warehouse)!,
        number: order.number,
        status: order.status,
        invoiceNo: order.invoiceNo,
        requestedById: userIdByEmail.get("kim.tan@northstar.ph"),
        items: {
          create: order.lines.map((line) => ({
            productId: productId.get(line.sku)!,
            quantity: line.qty,
            quantityFulfilled: line.fulfilled,
            unitPrice: line.price,
          })),
        },
      },
    });
    salesOrderId.set(order.number, created.id);
  }

  const INVOICES = [
    { number: "INV-2026-0311", so: "SO-2026-0210", issue: "2026-12-01", due: "2026-12-31" },
    { number: "INV-2026-0310", so: "SO-2026-0208", issue: "2026-11-28", due: "2026-12-28" },
    { number: "INV-2026-0309", so: "SO-2026-0209", issue: "2026-11-25", due: "2026-12-02" },
    { number: "INV-2026-0308", so: "SO-2026-0207", issue: "2026-12-02", due: "2027-01-01" },
    { number: "INV-2026-0307", so: "SO-2026-0206", issue: "2026-11-20", due: "2026-12-20", voided: true },
  ];
  for (const invoice of INVOICES) {
    const order = await prisma.salesOrder.findUnique({ where: { id: salesOrderId.get(invoice.so)! } });
    if (!order) throw new Error(`Missing sales order for invoice ${invoice.number}`);
    await prisma.invoice.create({
      data: {
        companyId: company.id,
        customerId: order.customerId,
        salesOrderId: order.id,
        branchId: order.branchId,
        number: invoice.number,
        issueDate: new Date(invoice.issue),
        dueDate: new Date(invoice.due),
        voided: invoice.voided ?? false,
      },
    });
  }

  const PAYMENTS = [
    { number: "PAY-2026-0182", invoice: "INV-2026-0310", amount: 200000, method: "Bank transfer", reference: "BDO-44219", date: "2026-12-02", status: "Posted" },
    { number: "PAY-2026-0181", invoice: "INV-2026-0311", amount: 100000, method: "Cash", reference: "OR-88213", date: "2026-12-01", status: "Posted" },
    { number: "PAY-2026-0180", invoice: "INV-2026-0308", amount: 50800, method: "Bank transfer", reference: "BPI-77120", date: "2026-11-30", status: "Pending" },
    { number: "PAY-2026-0179", invoice: "INV-2026-0309", amount: 50000, method: "Check", reference: "CHK-10233", date: "2026-11-28", status: "Posted" },
    { number: "PAY-2026-0178", invoice: "INV-2026-0310", amount: 86800, method: "Cash", reference: "OR-88190", date: "2026-11-25", status: "Posted" },
  ];
  for (const payment of PAYMENTS) {
    const invoice = await prisma.invoice.findFirst({ where: { companyId: company.id, number: payment.invoice } });
    if (!invoice) throw new Error(`Missing invoice for payment ${payment.number}`);
    await prisma.payment.create({
      data: {
        companyId: company.id,
        invoiceId: invoice.id,
        number: payment.number,
        amount: payment.amount,
        method: payment.method,
        reference: payment.reference,
        status: payment.status,
        paidAt: new Date(payment.date),
      },
    });
  }

  const TRANSFERS = [
    {
      number: "TRF-2026-0063", from: "MNL-MAIN", to: "QC-MAIN", status: "Submitted", requestedBy: "jenny.reyes@northstar.ph",
      lines: [{ sku: "LOG-M185", qty: 10 }, { sku: "KB-USB-001", qty: 10 }],
    },
    {
      number: "TRF-2026-0060", from: "MNL-MAIN", to: "CV-MAIN", status: "Approved", requestedBy: "rina.delacruz@northstar.ph",
      lines: [{ sku: "MON-24-IPS", qty: 5 }],
    },
  ];
  for (const transfer of TRANSFERS) {
    await prisma.transfer.create({
      data: {
        companyId: company.id,
        fromWarehouseId: warehouseId.get(transfer.from)!,
        toWarehouseId: warehouseId.get(transfer.to)!,
        number: transfer.number,
        status: transfer.status,
        requestedById: userIdByEmail.get(transfer.requestedBy),
        items: { create: transfer.lines.map((line) => ({ productId: productId.get(line.sku)!, quantityRequested: line.qty })) },
      },
    });
  }

  const QUOTATIONS = [
    {
      number: "QT-2026-0044", customer: "Northgate Retail", warehouse: "MNL-MAIN", status: "Sent", validUntil: "2026-12-20",
      lines: [{ sku: "MON-24-IPS", qty: 5, price: 8990 }, { sku: "HUB-USB-C4", qty: 10, price: 1750 }],
    },
    {
      number: "QT-2026-0043", customer: "Bayview Offices", warehouse: "QC-MAIN", status: "Draft", validUntil: "2026-12-18",
      lines: [{ sku: "KB-USB-001", qty: 20, price: 1260 }],
    },
  ];
  for (const quotation of QUOTATIONS) {
    await prisma.quotation.create({
      data: {
        companyId: company.id,
        customerId: customerId.get(quotation.customer)!,
        branchId: branchOfWarehouse.get(quotation.warehouse)!,
        number: quotation.number,
        status: quotation.status,
        validUntil: new Date(quotation.validUntil),
        items: {
          create: quotation.lines.map((line) => ({ productId: productId.get(line.sku)!, quantity: line.qty, unitPrice: line.price })),
        },
      },
    });
  }

  // DocumentSequence is a counter, not a document: it was reset above, so
  // rebuild it from the explicit numbers the seed inserted. Without this the
  // counter falls behind and a number could be reissued.
  for (const [docType, table] of [["QT", "Quotation"], ["PAY", "Payment"], ["PO", "PurchaseOrder"], ["GR", "GoodsReceipt"], ["SO", "SalesOrder"], ["SD", "SalesDispatch"], ["INV", "Invoice"], ["TRF", "Transfer"], ["CNT", "StockCount"]] as const) {
    await prisma.$executeRawUnsafe(`
      INSERT INTO "DocumentSequence" ("id","companyId","docType","year","lastValue")
      SELECT gen_random_uuid()::text, s."companyId", '${docType}', s.y, s.maxv
      FROM (
        SELECT "companyId", CAST(split_part("number", '-', 2) AS INTEGER) AS y,
               MAX(CAST(split_part("number", '-', 3) AS INTEGER)) AS maxv
        FROM "${table}" WHERE "number" ~ '^${docType}-[0-9]{4}-[0-9]+$'
        GROUP BY "companyId", CAST(split_part("number", '-', 2) AS INTEGER)
      ) s
    `);
  }

  await prisma.auditLog.create({
    data: {
      action: "system.seed",
      entityType: "System",
      metadata: { users: USERS.length, roles: ROLES.length, permissions: PERMISSIONS.length },
    },
  });

  console.log(`Seeded ${USERS.length} users, ${ROLES.length} roles, ${PERMISSIONS.length} permissions, ${PRODUCTS.length} products.`);
  console.log(`Demo password for every account: ${DEMO_PASSWORD}`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
