import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import { BranchScopeService } from "../common/common.module";
import { assertActive } from "../common/active";
import { withNumberRetry } from "../common/document-number";
import { lockNumberSequence } from "../common/number-lock";
import type { AuthUser } from "../common/auth-user";
import { DispatchDto, CreateSalesOrderDto, SoQueryDto } from "./dto/sales.dto";

const SO_INCLUDE = {
  customer: true,
  warehouse: true,
  branch: true,
  requestedBy: { select: { email: true } },
  items: { include: { product: true }, orderBy: { id: "asc" } },
  dispatches: { orderBy: { postedAt: "desc" } },
} satisfies Prisma.SalesOrderInclude;

type SoWithRefs = Prisma.SalesOrderGetPayload<{ include: typeof SO_INCLUDE }>;

const toSo = (so: SoWithRefs) => ({
  id: so.id,
  number: so.number,
  status: so.status,
  invoiceNo: so.invoiceNo,
  customer: { id: so.customer.id, code: so.customer.code, name: so.customer.name },
  warehouse: { id: so.warehouse.id, code: so.warehouse.code },
  branch: { id: so.branch.id, code: so.branch.code },
  requestedBy: so.requestedBy?.email ?? null,
  expectedDate: so.expectedDate,
  total: so.items.reduce((sum, item) => sum + item.quantity * Number(item.unitPrice), 0),
  ordered: so.items.reduce((sum, item) => sum + item.quantity, 0),
  fulfilled: so.items.reduce((sum, item) => sum + item.quantityFulfilled, 0),
  items: so.items.map((item) => ({
    id: item.id,
    product: { id: item.product.id, sku: item.product.sku, name: item.product.name },
    quantity: item.quantity,
    quantityFulfilled: item.quantityFulfilled,
    outstanding: item.quantity - item.quantityFulfilled,
    unitPrice: Number(item.unitPrice),
  })),
  dispatches: so.dispatches.map((dispatch) => ({
    id: dispatch.id,
    number: dispatch.number,
    postedAt: dispatch.postedAt,
  })),
});

@Injectable()
export class SalesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly scope: BranchScopeService
  ) {}

  async list(query: SoQueryDto, actor: AuthUser) {
    const companyWide = await this.scope.isCompanyWide(actor.companyId, actor.branchIds);
    const where: Prisma.SalesOrderWhereInput = { companyId: actor.companyId };

    if (query.warehouse) {
      const warehouse = await this.prisma.warehouse.findFirst({
        where: { code: query.warehouse, branch: { companyId: actor.companyId } },
      });
      if (!warehouse) throw new NotFoundException("Warehouse not found");
      this.scope.assertBranch(actor, warehouse.branchId);
      where.warehouseId = warehouse.id;
    } else if (!companyWide) {
      where.branchId = { in: actor.branchIds };
    }
    if (query.status) where.status = query.status;
    if (query.search) {
      where.OR = [
        { number: { contains: query.search, mode: "insensitive" } },
        { customer: { name: { contains: query.search, mode: "insensitive" } } },
      ];
    }

    const [items, total] = await this.prisma.$transaction([
      this.prisma.salesOrder.findMany({
        where,
        include: SO_INCLUDE,
        orderBy: { number: "desc" },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      this.prisma.salesOrder.count({ where }),
    ]);
    return { items: items.map(toSo), total, page: query.page, pageSize: query.pageSize };
  }

  async get(id: string, actor: AuthUser) {
    const so = await this.prisma.salesOrder.findFirst({
      where: { id, companyId: actor.companyId },
      include: SO_INCLUDE,
    });
    if (!so) throw new NotFoundException("Sales order not found");
    this.scope.assertBranch(actor, so.branchId);
    return toSo(so);
  }

  async create(dto: CreateSalesOrderDto, actor: AuthUser) {
    const warehouse = await this.prisma.warehouse.findFirst({
      where: { id: dto.warehouseId, branch: { companyId: actor.companyId } },
      include: { branch: true },
    });
    if (!warehouse) throw new BadRequestException("Warehouse not found");
    await this.scope.assertBranch(actor, warehouse.branchId);
    assertActive(warehouse, "Warehouse");
    assertActive(warehouse.branch, "Branch");

    const customer = await this.prisma.customer.findFirst({ where: { id: dto.customerId, companyId: actor.companyId } });
    if (!customer) throw new BadRequestException("Customer not found");
    assertActive(customer, "Customer");

    const productIds = [...new Set(dto.lines.map((line) => line.productId))];
    const catalog = await this.prisma.product.findMany({ where: { id: { in: productIds }, companyId: actor.companyId } });
    if (catalog.length !== productIds.length) throw new BadRequestException("One or more products are unknown");
    for (const product of catalog) assertActive(product, `Product ${product.sku}`);

    const order = await withNumberRetry(() =>
      this.prisma.$transaction(async (tx) => {
        await lockNumberSequence(tx, `SO:${actor.companyId}`);
        const last = await tx.salesOrder.findFirst({
        where: { companyId: actor.companyId },
        orderBy: { number: "desc" },
        select: { number: true },
      });
      const next = last ? Number(last.number.split("-").pop()) + 1 : 1;
      const number = `SO-2026-${String(next).padStart(4, "0")}`;
      return tx.salesOrder.create({
        data: {
          companyId: actor.companyId,
          customerId: dto.customerId,
          branchId: warehouse.branchId,
          warehouseId: warehouse.id,
          number,
          status: "Draft",
          requestedById: actor.id,
          expectedDate: dto.expectedDate ? new Date(dto.expectedDate) : undefined,
          notes: dto.notes,
          items: {
            create: dto.lines.map((line) => ({
              productId: line.productId,
              quantity: line.quantity,
              unitPrice: line.unitPrice,
            })),
          },
        },
        include: SO_INCLUDE,
        });
      })
    );
    await this.audit.log({ actorId: actor.id, branchId: warehouse.branchId, action: "sales_order.created", entityType: "SalesOrder", entityId: order.id, metadata: { number: order.number } });
    return toSo(order);
  }

  /**
   * Confirm reserves stock (BR-007): available decreases, on-hand does not.
   * The balance rows are locked so two confirmations cannot oversell.
   */
  async confirm(id: string, actor: AuthUser) {
    const so = await this.prisma.salesOrder.findFirst({
      where: { id, companyId: actor.companyId },
      include: { items: true },
    });
    if (!so) throw new NotFoundException("Sales order not found");
    this.scope.assertBranch(actor, so.branchId);
    if (so.status !== "Draft") throw new BadRequestException(`Only draft orders can be confirmed (this is ${so.status})`);

    await this.prisma.$transaction(async (tx) => {
      for (const item of [...so.items].sort((a, b) => a.productId.localeCompare(b.productId))) {
        await tx.inventoryBalance.upsert({
          where: { productId_warehouseId: { productId: item.productId, warehouseId: so.warehouseId } },
          create: { companyId: actor.companyId, productId: item.productId, warehouseId: so.warehouseId },
          update: {},
        });
        const locked = await tx.$queryRaw<{ id: string; on_hand: number; reserved: number }[]>`
          SELECT id, "onHand" AS on_hand, reserved FROM "InventoryBalance"
          WHERE "productId" = ${item.productId} AND "warehouseId" = ${so.warehouseId}
          FOR UPDATE
        `;
        const row = locked[0];
        if (!row) throw new NotFoundException("Stock balance not found");
        const available = row.on_hand - row.reserved;
        if (available < item.quantity) {
          throw new BadRequestException(`Insufficient available stock (${available} available)`);
        }
        await tx.inventoryBalance.update({ where: { id: row.id }, data: { reserved: row.reserved + item.quantity } });
      }
      await tx.salesOrder.update({ where: { id }, data: { status: "Confirmed" } });
    });

    await this.audit.log({ actorId: actor.id, branchId: so.branchId, action: "sales_order.confirmed", entityType: "SalesOrder", entityId: id, metadata: { number: so.number } });
    return this.get(id, actor);
  }

  /** Cancel releases any reservation still held by the order. */
  async cancel(id: string, actor: AuthUser) {
    const so = await this.prisma.salesOrder.findFirst({
      where: { id, companyId: actor.companyId },
      include: { items: true },
    });
    if (!so) throw new NotFoundException("Sales order not found");
    this.scope.assertBranch(actor, so.branchId);
    if (!["Draft", "Confirmed", "Partially Fulfilled"].includes(so.status)) {
      throw new BadRequestException(`A ${so.status} order cannot be cancelled`);
    }

    await this.prisma.$transaction(async (tx) => {
      if (so.status !== "Draft") {
        for (const item of [...so.items].sort((a, b) => a.productId.localeCompare(b.productId))) {
          const locked = await tx.$queryRaw<{ id: string; reserved: number }[]>`
            SELECT id, reserved FROM "InventoryBalance"
            WHERE "productId" = ${item.productId} AND "warehouseId" = ${so.warehouseId}
            FOR UPDATE
          `;
          if (!locked[0]) continue;
          const release = Math.min(locked[0].reserved, item.quantity - item.quantityFulfilled);
          if (release > 0) {
            await tx.inventoryBalance.update({ where: { id: locked[0].id }, data: { reserved: locked[0].reserved - release } });
          }
        }
      }
      await tx.salesOrder.update({ where: { id }, data: { status: "Cancelled" } });
    });

    await this.audit.log({ actorId: actor.id, branchId: so.branchId, action: "sales_order.cancelled", entityType: "SalesOrder", entityId: id, metadata: { number: so.number } });
    return this.get(id, actor);
  }

  /**
   * Dispatch posting (BR-008): deducts on-hand stock exactly once per request.
   * The dispatch document holds the idempotency key; movements reference it.
   */
  async dispatch(id: string, dto: DispatchDto, actor: AuthUser) {
    const so = await this.prisma.salesOrder.findFirst({
      where: { id, companyId: actor.companyId },
      include: { items: true },
    });
    if (!so) throw new NotFoundException("Sales order not found");
    this.scope.assertBranch(actor, so.branchId);
    const warehouse = await this.prisma.warehouse.findFirst({ where: { id: so.warehouseId }, include: { branch: true } });
    if (!warehouse) throw new NotFoundException("Warehouse not found");
    assertActive(warehouse, "Warehouse");
    assertActive(warehouse.branch, "Branch");

    // Idempotency first: a retry of a posted dispatch returns the original
    // result even when the order is now fulfilled.
    if (dto.idempotencyKey) {
      const existing = await this.prisma.salesDispatch.findUnique({ where: { idempotencyKey: dto.idempotencyKey } });
      if (existing) return { id: existing.id, number: existing.number, duplicate: true, status: so.status };
    }
    if (!["Confirmed", "Partially Fulfilled"].includes(so.status)) {
      throw new BadRequestException(`A ${so.status} sales order cannot be dispatched`);
    }

    const itemById = new Map(so.items.map((item) => [item.id, item]));
    for (const line of dto.lines) {
      const item = itemById.get(line.soItemId);
      if (!item) throw new BadRequestException(`Line ${line.soItemId} does not belong to this order`);
      if (line.quantity > item.quantity - item.quantityFulfilled) {
        throw new BadRequestException("Dispatch exceeds the outstanding quantity");
      }
    }

    try {
      const result = await withNumberRetry(() => this.prisma.$transaction(async (tx) => {
        if (dto.idempotencyKey) {
          const existing = await tx.salesDispatch.findUnique({ where: { idempotencyKey: dto.idempotencyKey } });
          if (existing) return { dispatch: existing, duplicate: true, complete: false };
        }

        // Serialize dispatches for this order and re-validate on fresh data so
        // two concurrent requests cannot over-dispatch the same line.
        await tx.$queryRaw`SELECT id FROM "SalesOrder" WHERE id = ${so.id} FOR UPDATE`;
        const freshItems = await tx.salesOrderItem.findMany({ where: { salesOrderId: so.id } });
        const freshById = new Map(freshItems.map((item) => [item.id, item]));
        for (const line of dto.lines) {
          const item = freshById.get(line.soItemId);
          if (!item) throw new BadRequestException(`Line ${line.soItemId} does not belong to this order`);
          if (line.quantity > item.quantity - item.quantityFulfilled) {
            throw new BadRequestException("Dispatch exceeds the outstanding quantity");
          }
        }

        await lockNumberSequence(tx, `SD:${actor.companyId}`);
        const last = await tx.salesDispatch.findFirst({
          where: { companyId: actor.companyId },
          orderBy: { number: "desc" },
          select: { number: true },
        });
        const next = last ? Number(last.number.split("-").pop()) + 1 : 1;
        const dispatchNumber = `SD-2026-${String(next).padStart(4, "0")}`;

        const dispatch = await tx.salesDispatch.create({
          data: {
            companyId: actor.companyId,
            salesOrderId: so.id,
            warehouseId: so.warehouseId,
            number: dispatchNumber,
            idempotencyKey: dto.idempotencyKey,
            dispatchedById: actor.id,
          },
        });

        const sorted = dto.lines
          .map((line) => ({ line, item: freshById.get(line.soItemId)! }))
          .sort((a, b) => a.item.productId.localeCompare(b.item.productId));

        for (const { line, item } of sorted) {
          const locked = await tx.$queryRaw<{ id: string; on_hand: number; reserved: number }[]>`
            SELECT id, "onHand" AS on_hand, reserved FROM "InventoryBalance"
            WHERE "productId" = ${item.productId} AND "warehouseId" = ${so.warehouseId}
            FOR UPDATE
          `;
          if (!locked[0]) throw new BadRequestException("No stock balance for this product at the dispatch warehouse");
          if (locked[0].on_hand < line.quantity) {
            throw new BadRequestException(`Insufficient stock: ${locked[0].on_hand} on hand`);
          }
          const nextOnHand = locked[0].on_hand - line.quantity;
          await tx.inventoryBalance.update({
            where: { id: locked[0].id },
            data: { onHand: nextOnHand, reserved: Math.max(0, locked[0].reserved - line.quantity) },
          });
          await tx.stockMovement.create({
            data: {
              companyId: actor.companyId,
              productId: item.productId,
              warehouseId: so.warehouseId,
              movementType: "Dispatch",
              quantity: -line.quantity,
              sourceType: "SalesDispatch",
              sourceId: dispatch.id,
              reference: dispatchNumber,
              reason: "Sales dispatch",
              actorId: actor.id,
              balanceAfter: nextOnHand,
            },
          });
          await tx.salesOrderItem.update({
            where: { id: item.id },
            data: { quantityFulfilled: { increment: line.quantity } },
          });
        }

        const refreshed = await tx.salesOrderItem.findMany({ where: { salesOrderId: so.id } });
        const complete = refreshed.every((item) => item.quantityFulfilled >= item.quantity);
        await tx.salesOrder.update({
          where: { id: so.id },
          data: { status: complete ? "Fulfilled" : "Partially Fulfilled" },
        });

        // Billing point = dispatch: create the invoice once per order.
        let invoiceNumber: string | undefined;
        const existingInvoice = await tx.invoice.findUnique({ where: { salesOrderId: so.id } });
        if (!existingInvoice) {
          await lockNumberSequence(tx, `INV:${actor.companyId}`);
          const lastInvoice = await tx.invoice.findFirst({
            where: { companyId: actor.companyId },
            orderBy: { number: "desc" },
            select: { number: true },
          });
          const nextInvoice = lastInvoice ? Number(lastInvoice.number.split("-").pop()) + 1 : 1;
          invoiceNumber = `INV-2026-${String(nextInvoice).padStart(4, "0")}`;
          const issueDate = new Date();
          await tx.invoice.create({
            data: {
              companyId: actor.companyId,
              customerId: so.customerId,
              salesOrderId: so.id,
              branchId: so.branchId,
              number: invoiceNumber,
              issueDate,
              dueDate: new Date(issueDate.getTime() + 30 * 86_400_000),
            },
          });
        }
        return { dispatch, duplicate: false, complete, invoiceNumber };
      }));

      if (!result.duplicate) {
        await this.audit.log({
          actorId: actor.id,
          branchId: so.branchId,
          action: "sales_order.dispatched",
          entityType: "SalesDispatch",
          entityId: result.dispatch.id,
          metadata: {
            number: result.dispatch.number,
            salesOrder: so.number,
            units: dto.lines.reduce((sum, line) => sum + line.quantity, 0),
          },
        });
      }

      return {
        id: result.dispatch.id,
        number: result.dispatch.number,
        duplicate: result.duplicate,
        status: result.complete ? "Fulfilled" : "Partially Fulfilled",
        invoiceNumber: result.invoiceNumber,
      };
    } catch (error) {
      if (dto.idempotencyKey && error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        const existing = await this.prisma.salesDispatch.findUnique({ where: { idempotencyKey: dto.idempotencyKey } });
        if (existing) return { id: existing.id, number: existing.number, duplicate: true, status: so.status };
      }
      throw error;
    }
  }
}
