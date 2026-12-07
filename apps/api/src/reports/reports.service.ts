import { Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { BranchScopeService } from "../common/common.module";
import type { AuthUser } from "../common/auth-user";
import { ReportQueryDto } from "./dto/report.dto";

const OPEN_PO = ["Submitted", "Approved", "Partially Received", "Overdue"];

@Injectable()
export class ReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly scope: BranchScopeService
  ) {}

  /** Resolves the branch filter for the caller: one branch, their branches, or all. */
  private async branchFilter(actor: AuthUser, requested?: string): Promise<Prisma.StringFilter | string | undefined> {
    if (requested) {
      const branch = await this.prisma.branch.findFirst({ where: { companyId: actor.companyId, code: requested } });
      if (!branch) throw new NotFoundException("Branch not found");
      this.scope.assertBranch(actor, branch.id);
      return branch.id;
    }
    const companyWide = await this.scope.isCompanyWide(actor.companyId, actor.branchIds);
    return companyWide ? undefined : { in: actor.branchIds };
  }

  private dateRange(query: ReportQueryDto): Prisma.DateTimeFilter | undefined {
    if (!query.from && !query.to) return undefined;
    const range: Prisma.DateTimeFilter = {};
    if (query.from) range.gte = new Date(query.from);
    if (query.to) {
      const end = new Date(query.to);
      end.setHours(23, 59, 59, 999);
      range.lte = end;
    }
    return range;
  }

  async sales(query: ReportQueryDto, actor: AuthUser) {
    const branchId = await this.branchFilter(actor, query.branch);
    const createdAt = this.dateRange(query);
    const orders = await this.prisma.salesOrder.findMany({
      where: { companyId: actor.companyId, ...(branchId ? { branchId } : {}), ...(createdAt ? { createdAt } : {}) },
      include: { customer: true, branch: true, items: true },
    });

    const value = (order: (typeof orders)[number]) =>
      order.items.reduce((sum, item) => sum + item.quantity * Number(item.unitPrice), 0);

    const byStatus = new Map<string, { count: number; value: number }>();
    const byCustomer = new Map<string, { count: number; value: number }>();
    const byBranch = new Map<string, { count: number; value: number }>();
    for (const order of orders) {
      const amount = value(order);
      const status = byStatus.get(order.status) ?? { count: 0, value: 0 };
      byStatus.set(order.status, { count: status.count + 1, value: status.value + amount });
      const customer = byCustomer.get(order.customer.name) ?? { count: 0, value: 0 };
      byCustomer.set(order.customer.name, { count: customer.count + 1, value: customer.value + amount });
      const branch = byBranch.get(order.branch.code) ?? { count: 0, value: 0 };
      byBranch.set(order.branch.code, { count: branch.count + 1, value: branch.value + amount });
    }

    return {
      from: query.from ?? null,
      to: query.to ?? null,
      orderCount: orders.length,
      orderValue: orders.reduce((sum, order) => sum + value(order), 0),
      byStatus: [...byStatus].map(([status, entry]) => ({ status, ...entry })).sort((a, b) => b.value - a.value),
      topCustomers: [...byCustomer].map(([customer, entry]) => ({ customer, ...entry })).sort((a, b) => b.value - a.value).slice(0, 5),
      byBranch: [...byBranch].map(([branch, entry]) => ({ branch, ...entry })).sort((a, b) => b.value - a.value),
    };
  }

  async inventory(query: ReportQueryDto, actor: AuthUser) {
    const branchId = await this.branchFilter(actor, query.branch);
    const balances = await this.prisma.inventoryBalance.findMany({
      where: {
        companyId: actor.companyId,
        ...(branchId ? { warehouse: { branchId } } : {}),
      },
      include: { product: true, warehouse: true },
    });

    const byWarehouse = new Map<string, { onHand: number; reserved: number; inTransit: number; value: number }>();
    for (const balance of balances) {
      const entry = byWarehouse.get(balance.warehouse.code) ?? { onHand: 0, reserved: 0, inTransit: 0, value: 0 };
      byWarehouse.set(balance.warehouse.code, {
        onHand: entry.onHand + balance.onHand,
        reserved: entry.reserved + balance.reserved,
        inTransit: entry.inTransit + balance.inTransit,
        value: entry.value + balance.onHand * Number(balance.product.sellingPrice),
      });
    }

    return {
      totalValue: [...byWarehouse.values()].reduce((sum, entry) => sum + entry.value, 0),
      byWarehouse: [...byWarehouse].map(([warehouse, entry]) => ({ warehouse, ...entry })).sort((a, b) => a.warehouse.localeCompare(b.warehouse)),
      lowStock: balances
        .filter((balance) => balance.onHand <= balance.product.reorderLevel)
        .map((balance) => ({
          sku: balance.product.sku,
          name: balance.product.name,
          warehouse: balance.warehouse.code,
          onHand: balance.onHand,
          reorderLevel: balance.product.reorderLevel,
        })),
    };
  }

  async products(query: ReportQueryDto, actor: AuthUser) {
    const branchId = await this.branchFilter(actor, query.branch);
    const items = await this.prisma.salesOrderItem.findMany({
      where: {
        salesOrder: {
          companyId: actor.companyId,
          ...(branchId ? { branchId } : {}),
        },
      },
      include: { product: true },
    });

    const byProduct = new Map<string, { units: number; revenue: number }>();
    for (const item of items) {
      const entry = byProduct.get(item.product.sku) ?? { units: 0, revenue: 0 };
      byProduct.set(item.product.sku, {
        units: entry.units + item.quantity,
        revenue: entry.revenue + item.quantity * Number(item.unitPrice),
      });
    }

    return {
      products: await this.prisma.product.count({ where: { companyId: actor.companyId } }),
      unitsSold: items.reduce((sum, item) => sum + item.quantity, 0),
      revenue: items.reduce((sum, item) => sum + item.quantity * Number(item.unitPrice), 0),
      topProducts: [...byProduct]
        .map(([sku, entry]) => ({ sku, ...entry }))
        .sort((a, b) => b.revenue - a.revenue)
        .slice(0, 10),
    };
  }

  async purchasing(query: ReportQueryDto, actor: AuthUser) {    const branchId = await this.branchFilter(actor, query.branch);
    const createdAt = this.dateRange(query);
    const orders = await this.prisma.purchaseOrder.findMany({
      where: { companyId: actor.companyId, ...(branchId ? { branchId } : {}), ...(createdAt ? { createdAt } : {}) },
      include: { items: true, supplier: true },
    });

    const ordered = (order: (typeof orders)[number]) =>
      order.items.reduce((sum, item) => sum + item.quantityOrdered * Number(item.unitCost), 0);
    const received = (order: (typeof orders)[number]) =>
      order.items.reduce((sum, item) => sum + item.quantityReceived * Number(item.unitCost), 0);

    const byStatus = new Map<string, { count: number; value: number }>();
    for (const order of orders) {
      const entry = byStatus.get(order.status) ?? { count: 0, value: 0 };
      byStatus.set(order.status, { count: entry.count + 1, value: entry.value + ordered(order) });
    }

    const open = orders.filter((order) => OPEN_PO.includes(order.status));
    return {
      purchaseOrders: orders.length,
      openOrders: open.length,
      openValue: open.reduce((sum, order) => sum + ordered(order), 0),
      overdue: orders.filter((order) => order.status === "Overdue").length,
      receivedValue: orders.reduce((sum, order) => sum + received(order), 0),
      byStatus: [...byStatus].map(([status, entry]) => ({ status, ...entry })).sort((a, b) => b.value - a.value),
      topSuppliers: [...orders.reduce((map, order) => {
        const entry = map.get(order.supplier.name) ?? { count: 0, value: 0 };
        map.set(order.supplier.name, { count: entry.count + 1, value: entry.value + ordered(order) });
        return map;
      }, new Map<string, { count: number; value: number }>())]
        .map(([supplier, entry]) => ({ supplier, ...entry }))
        .sort((a, b) => b.value - a.value)
        .slice(0, 5),
    };
  }
}
