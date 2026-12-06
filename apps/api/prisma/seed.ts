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
  "customer.read",
  "employee.read",
  "inventory.read",
  "inventory.adjust",
  "stock_count.read",
  "transfer.read",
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
] as const;

const READS = PERMISSIONS.filter((permission) => permission.endsWith(".read"));
const WRITES = PERMISSIONS.filter((permission) => !permission.endsWith(".read"));

const ROLE_PERMISSIONS: Record<RoleName, string[]> = {
  "Company Owner": [...PERMISSIONS],
  "Super Admin": [...PERMISSIONS],
  "Company Admin": [...PERMISSIONS],
  "Branch Manager": [...READS, "purchase_order.create", "purchase_order.approve", "approval.decide", "goods_receipt.post", "inventory.adjust", "report.export"],
  "Purchasing Officer": [
    "dashboard.read", "product.read", "supplier.read", "customer.read", "inventory.read",
    "purchase_order.read", "purchase_order.create", "goods_receipt.read", "approval.read",
    "quotation.read", "sales_order.read", "invoice.read", "report.read",
  ],
  "Warehouse Staff": ["dashboard.read", "product.read", "inventory.read", "stock_count.read", "transfer.read", "purchase_order.read", "goods_receipt.read", "goods_receipt.post"],
  "Inventory Officer": ["dashboard.read", "product.read", "inventory.read", "inventory.adjust", "stock_count.read", "transfer.read", "goods_receipt.read", "purchase_order.read", "report.read"],
  "Sales Staff": ["dashboard.read", "product.read", "customer.read", "inventory.read", "quotation.read", "sales_order.read", "sales_order.create", "invoice.read", "payment.read", "report.read"],
  "Finance Officer": ["dashboard.read", "customer.read", "supplier.read", "inventory.read", "purchase_order.read", "invoice.read", "payment.read", "payment.record", "expense.read", "report.read", "report.export"],
  "HR Officer": ["dashboard.read", "employee.read", "report.read"],
  Auditor: [...READS],
};

type BranchCode = "MNL" | "QC" | "CV";

const ROLE_BRANCH_SCOPE: Record<RoleName, "all" | BranchCode[]> = {
  "Company Owner": "all",
  "Super Admin": "all",
  "Company Admin": "all",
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
  await prisma.user.deleteMany();
  await prisma.warehouse.deleteMany();
  await prisma.branch.deleteMany();
  await prisma.role.deleteMany();
  await prisma.permission.deleteMany();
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
  for (const entry of branchData) {
    const branch = await prisma.branch.create({
      data: { companyId: company.id, code: entry.code, name: entry.name, address: entry.address },
    });
    branches[entry.code] = branch;
    await prisma.warehouse.create({
      data: { branchId: branch.id, code: entry.warehouse, name: `${entry.name} Main Warehouse`, address: entry.address },
    });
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

  await prisma.auditLog.create({
    data: {
      action: "system.seed",
      entityType: "System",
      metadata: { users: USERS.length, roles: ROLES.length, permissions: PERMISSIONS.length },
    },
  });

  console.log(`Seeded ${USERS.length} users, ${ROLES.length} roles, ${PERMISSIONS.length} permissions.`);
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
