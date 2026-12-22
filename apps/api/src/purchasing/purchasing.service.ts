import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import { BranchScopeService } from "../common/common.module";
import { resolveBranchFilter } from "../common/branch-filter";
import { assertActive } from "../common/active";
import { withNumberRetry } from "../common/document-number";
import { nextDocumentNumber } from "../common/document-sequence";
import { readOverReceiptTolerancePct } from "../settings/settings-policy";
import type { AuthUser } from "../common/auth-user";
import { CreatePurchaseOrderDto, PoQueryDto, PostReceiptDto, ReceiptQueryDto } from "./dto/purchasing.dto";

const PO_INCLUDE = {
  supplier: true,
  warehouse: true,
  branch: true,
  requestedBy: { select: { email: true } },
  approvedBy: { select: { email: true } },
  items: { include: { product: true }, orderBy: { id: "asc" } },
  receipts: { include: { items: true }, orderBy: { postedAt: "desc" } },
} satisfies Prisma.PurchaseOrderInclude;

type PoWithRefs = Prisma.PurchaseOrderGetPayload<{ include: typeof PO_INCLUDE }>;

const toPo = (po: PoWithRefs) => ({
  id: po.id,
  number: po.number,
  status: po.status,
  supplier: { id: po.supplier.id, code: po.supplier.code, name: po.supplier.name },
  warehouse: { id: po.warehouse.id, code: po.warehouse.code },
  branch: { id: po.branch.id, code: po.branch.code },
  expectedDate: po.expectedDate,
  terms: po.terms,
  notes: po.notes,
  requestedBy: po.requestedBy?.email ?? null,
  approvedBy: po.approvedBy?.email ?? null,
  total: po.items.reduce((sum, item) => sum + item.quantityOrdered * Number(item.unitCost), 0),
  ordered: po.items.reduce((sum, item) => sum + item.quantityOrdered, 0),
  received: po.items.reduce((sum, item) => sum + item.quantityReceived, 0),
  items: po.items.map((item) => ({
    id: item.id,
    product: { id: item.product.id, sku: item.product.sku, name: item.product.name },
    quantityOrdered: item.quantityOrdered,
    quantityReceived: item.quantityReceived,
    outstanding: item.quantityOrdered - item.quantityReceived,
    unitCost: Number(item.unitCost),
  })),
  receipts: po.receipts.map((receipt) => ({
    id: receipt.id,
    number: receipt.number,
    postedAt: receipt.postedAt,
    accepted: receipt.items.reduce((sum, item) => sum + item.accepted, 0),
  })),
});

@Injectable()
export class PurchasingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly scope: BranchScopeService
  ) {}

  async list(query: PoQueryDto, actor: AuthUser) {
    const companyWide = await this.scope.isCompanyWide(actor.companyId, actor.branchIds);
    const where: Prisma.PurchaseOrderWhereInput = { companyId: actor.companyId };

    if (query.warehouse) {
      const warehouse = await this.prisma.warehouse.findFirst({
        where: { code: query.warehouse, branch: { companyId: actor.companyId } },
      });
      if (!warehouse) throw new NotFoundException("Warehouse not found");
      this.scope.assertBranch(actor, warehouse.branchId);
      where.warehouseId = warehouse.id;
    }
    // Optional branch narrowing on the order's branch (never widens scope).
    const branchId = await resolveBranchFilter(this.prisma, this.scope, actor, query.branch);
    if (branchId) where.branchId = branchId;
    else if (!query.warehouse && !companyWide) where.branchId = { in: actor.branchIds };
    if (query.status) where.status = query.status;
    if (query.search) {
      where.OR = [
        { number: { contains: query.search, mode: "insensitive" } },
        { supplier: { name: { contains: query.search, mode: "insensitive" } } },
      ];
    }

    const [items, total] = await this.prisma.$transaction([
      this.prisma.purchaseOrder.findMany({
        where,
        include: PO_INCLUDE,
        orderBy: { number: "desc" },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      this.prisma.purchaseOrder.count({ where }),
    ]);
    return { items: items.map(toPo), total, page: query.page, pageSize: query.pageSize };
  }

  async get(id: string, actor: AuthUser) {
    const po = await this.prisma.purchaseOrder.findFirst({
      where: { id, companyId: actor.companyId },
      include: PO_INCLUDE,
    });
    if (!po) throw new NotFoundException("Purchase order not found");
    this.scope.assertBranch(actor, po.branchId);
    return toPo(po);
  }

  async getReceipt(id: string, actor: AuthUser) {
    const receipt = await this.prisma.goodsReceipt.findFirst({
      where: { id, companyId: actor.companyId },
      include: {
        purchaseOrder: { include: { supplier: true } },
        warehouse: true,
        receivedBy: { select: { email: true } },
        items: { include: { product: true }, orderBy: { id: "asc" } },
      },
    });
    if (!receipt) throw new NotFoundException("Goods receipt not found");
    this.scope.assertBranch(actor, receipt.warehouse.branchId);

    const totals = receipt.items.reduce(
      (sum, item) => ({
        received: sum.received + item.received,
        accepted: sum.accepted + item.accepted,
        rejected: sum.rejected + item.rejected,
        damaged: sum.damaged + item.damaged,
      }),
      { received: 0, accepted: 0, rejected: 0, damaged: 0 }
    );

    return {
      id: receipt.id,
      number: receipt.number,
      status: receipt.status,
      purchaseOrder: {
        id: receipt.purchaseOrder.id,
        number: receipt.purchaseOrder.number,
        supplier: receipt.purchaseOrder.supplier.name,
      },
      warehouse: { id: receipt.warehouse.id, code: receipt.warehouse.code, name: receipt.warehouse.name },
      receivedBy: receipt.receivedBy?.email ?? "system",
      postedAt: receipt.postedAt,
      notes: receipt.notes,
      totals,
      items: receipt.items.map((item) => ({
        id: item.id,
        product: { id: item.product.id, sku: item.product.sku, name: item.product.name },
        received: item.received,
        accepted: item.accepted,
        rejected: item.rejected,
        damaged: item.damaged,
      })),
    };
  }

  async listReceipts(query: ReceiptQueryDto, actor: AuthUser) {    const companyWide = await this.scope.isCompanyWide(actor.companyId, actor.branchIds);
    const where: Prisma.GoodsReceiptWhereInput = { companyId: actor.companyId };

    if (query.warehouse) {
      const warehouse = await this.prisma.warehouse.findFirst({
        where: { code: query.warehouse, branch: { companyId: actor.companyId } },
      });
      if (!warehouse) throw new NotFoundException("Warehouse not found");
      this.scope.assertBranch(actor, warehouse.branchId);
      where.warehouseId = warehouse.id;
    }
    // Optional branch narrowing on the warehouse's branch (never widens scope).
    const branchId = await resolveBranchFilter(this.prisma, this.scope, actor, query.branch);
    if (branchId) where.warehouse = { branchId };
    else if (!query.warehouse && !companyWide) where.warehouse = { branchId: { in: actor.branchIds } };
    if (query.search) where.number = { contains: query.search, mode: "insensitive" };

    const [items, total] = await this.prisma.$transaction([
      this.prisma.goodsReceipt.findMany({
        where,
        include: {
          purchaseOrder: { include: { supplier: true } },
          warehouse: true,
          receivedBy: { select: { email: true } },
          items: true,
        },
        orderBy: { postedAt: "desc" },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      this.prisma.goodsReceipt.count({ where }),
    ]);

    return {
      items: items.map((receipt) => ({
        id: receipt.id,
        number: receipt.number,
        status: receipt.status,
        purchaseOrder: {
          id: receipt.purchaseOrder.id,
          number: receipt.purchaseOrder.number,
          supplier: receipt.purchaseOrder.supplier.name,
        },
        warehouse: { id: receipt.warehouse.id, code: receipt.warehouse.code },
        accepted: receipt.items.reduce((sum, item) => sum + item.accepted, 0),
        rejected: receipt.items.reduce((sum, item) => sum + item.rejected, 0),
        damaged: receipt.items.reduce((sum, item) => sum + item.damaged, 0),
        postedAt: receipt.postedAt,
        receivedBy: receipt.receivedBy?.email ?? "system",
      })),
      total,
      page: query.page,
      pageSize: query.pageSize,
    };
  }

  async create(dto: CreatePurchaseOrderDto, actor: AuthUser) {
    const warehouse = await this.prisma.warehouse.findFirst({
      where: { id: dto.warehouseId, branch: { companyId: actor.companyId } },
      include: { branch: true },
    });
    if (!warehouse) throw new BadRequestException("Warehouse not found");
    await this.scope.assertBranch(actor, warehouse.branchId);
    assertActive(warehouse, "Warehouse");
    assertActive(warehouse.branch, "Branch");

    const supplier = await this.prisma.supplier.findFirst({ where: { id: dto.supplierId, companyId: actor.companyId } });
    if (!supplier) throw new BadRequestException("Supplier not found");
    assertActive(supplier, "Supplier");

    const productIds = [...new Set(dto.lines.map((line) => line.productId))];
    const products = await this.prisma.product.findMany({ where: { id: { in: productIds }, companyId: actor.companyId } });
    if (products.length !== productIds.length) throw new BadRequestException("One or more products are unknown");
    for (const product of products) assertActive(product, `Product ${product.sku}`);

    const po = await withNumberRetry(() =>
      this.prisma.$transaction(async (tx) => {
        const number = await nextDocumentNumber(tx, actor.companyId, "PO", "PO", new Date());
        const created = await tx.purchaseOrder.create({
        data: {
          companyId: actor.companyId,
          supplierId: dto.supplierId,
          branchId: warehouse.branchId,
          warehouseId: warehouse.id,
          number,
          status: "Draft",
          expectedDate: dto.expectedDate ? new Date(dto.expectedDate) : undefined,
          terms: dto.terms,
          notes: dto.notes,
          requestedById: actor.id,
          items: {
            create: dto.lines.map((line) => ({
              productId: line.productId,
              quantityOrdered: line.quantity,
              unitCost: line.unitCost,
            })),
          },
        },
        include: PO_INCLUDE,
        });
        await this.audit.log(
          {
            actorId: actor.id,
            branchId: created.branchId,
            action: "purchase_order.created",
            entityType: "PurchaseOrder",
            entityId: created.id,
            metadata: { number: created.number },
          },
          tx
        );
        return created;
      })
    );
    return toPo(po);
  }

  async submit(id: string, actor: AuthUser) {
    return this.transition(id, actor, ["Draft"], "Submitted", "purchase_order.submitted");
  }

  async approve(id: string, actor: AuthUser) {
    const po = await this.prisma.purchaseOrder.findFirst({ where: { id, companyId: actor.companyId } });
    if (po && po.requestedById === actor.id) {
      throw new ForbiddenException("You cannot approve your own purchase order");
    }
    return this.transition(id, actor, ["Submitted"], "Approved", "purchase_order.approved", {
      approvedBy: { connect: { id: actor.id } },
      approvedAt: new Date(),
    });
  }

  async reject(id: string, actor: AuthUser) {
    const po = await this.prisma.purchaseOrder.findFirst({ where: { id, companyId: actor.companyId } });
    if (po && po.requestedById === actor.id) {
      throw new ForbiddenException("You cannot reject your own purchase order");
    }
    return this.transition(id, actor, ["Submitted"], "Rejected", "purchase_order.rejected");
  }

  private async transition(
    id: string,
    actor: AuthUser,
    from: string[],
    to: string,
    action: string,
    extra: Prisma.PurchaseOrderUpdateInput = {}
  ) {
    const po = await this.prisma.purchaseOrder.findFirst({ where: { id, companyId: actor.companyId } });
    if (!po) throw new NotFoundException("Purchase order not found");
    this.scope.assertBranch(actor, po.branchId);
    if (!from.includes(po.status)) {
      throw new BadRequestException(`Cannot move a ${po.status} purchase order to ${to}`);
    }
    const updated = await this.prisma.purchaseOrder.update({
      where: { id },
      data: { status: to, ...extra },
      include: PO_INCLUDE,
    });
    await this.audit.log({
      actorId: actor.id,
      branchId: po.branchId,
      action,
      entityType: "PurchaseOrder",
      entityId: po.id,
      metadata: { number: po.number, from: po.status, to },
    });
    return toPo(updated);
  }

  /**
   * A line may exceed its outstanding quantity by at most tolerance% of the
   * ORDERED quantity. The reported maximum is the absolute quantity allowed.
   */
  private assertWithinReceiptLimit(
    line: { poItemId: string; received: number },
    item: { quantityOrdered: number; quantityReceived: number },
    tolerancePct: number
  ): void {
    const outstanding = item.quantityOrdered - item.quantityReceived;
    const maximum = outstanding + (item.quantityOrdered * tolerancePct) / 100;
    if (line.received > maximum) {
      throw new BadRequestException(
        `Received exceeds the allowed maximum of ${maximum} for line ${line.poItemId} ` +
          `(outstanding ${outstanding}, over-receipt tolerance ${tolerancePct}%).`
      );
    }
  }

  /**
   * Posts a goods receipt: accepted quantities become stock movements and
   * increase the destination balance inside the same transaction that records
   * the receipt and updates the order.
   */
  async receive(id: string, dto: PostReceiptDto, actor: AuthUser) {
    const po = await this.prisma.purchaseOrder.findFirst({
      where: { id, companyId: actor.companyId },
      include: { items: true },
    });
    if (!po) throw new NotFoundException("Purchase order not found");
    this.scope.assertBranch(actor, po.branchId);
    const warehouse = await this.prisma.warehouse.findFirst({ where: { id: po.warehouseId }, include: { branch: true } });
    if (!warehouse) throw new NotFoundException("Warehouse not found");
    assertActive(warehouse, "Warehouse");
    assertActive(warehouse.branch, "Branch");

    // Idempotency first: a retry of a successful receipt returns the result,
    // even when the order is now fully received.
    if (dto.idempotencyKey) {
      const existing = await this.prisma.goodsReceipt.findUnique({ where: { idempotencyKey: dto.idempotencyKey } });
      if (existing) {
        return { id: existing.id, number: existing.number, duplicate: true, purchaseOrderStatus: po.status };
      }
    }
    if (!["Approved", "Partially Received", "Overdue"].includes(po.status)) {
      throw new BadRequestException(`A ${po.status} purchase order cannot be received`);
    }

    const itemById = new Map(po.items.map((item) => [item.id, item]));
    for (const line of dto.lines) {
      const item = itemById.get(line.poItemId);
      if (!item) throw new BadRequestException(`Line ${line.poItemId} does not belong to this order`);
      if (line.accepted + line.rejected + line.damaged !== line.received) {
        throw new BadRequestException("Accepted + rejected + damaged must equal received");
      }
    }
    if (dto.lines.every((line) => line.received === 0)) {
      throw new BadRequestException("Nothing to receive");
    }

    try {
      const result = await withNumberRetry(() => this.prisma.$transaction(async (tx) => {
        if (dto.idempotencyKey) {
          const existing = await tx.goodsReceipt.findUnique({ where: { idempotencyKey: dto.idempotencyKey } });
          if (existing) return { receipt: existing, duplicate: true, complete: false };
        }

        // Serialize receipts for this order and re-validate on fresh data so
        // two concurrent requests cannot over-receive the same line.
        await tx.$queryRaw`SELECT id FROM "PurchaseOrder" WHERE id = ${po.id} FOR UPDATE`;
        const tolerancePct = await readOverReceiptTolerancePct(tx, actor.companyId);
        const freshItems = await tx.purchaseOrderItem.findMany({ where: { purchaseOrderId: po.id } });
        const freshById = new Map(freshItems.map((item) => [item.id, item]));
        for (const line of dto.lines) {
          const item = freshById.get(line.poItemId);
          if (!item) throw new BadRequestException(`Line ${line.poItemId} does not belong to this order`);
          this.assertWithinReceiptLimit(line, item, tolerancePct);
        }

        const receiptNumber = await nextDocumentNumber(tx, actor.companyId, "GR", "GR", new Date());

        const receipt = await tx.goodsReceipt.create({
          data: {
            companyId: actor.companyId,
            purchaseOrderId: po.id,
            warehouseId: po.warehouseId,
            number: receiptNumber,
            receivedById: actor.id,
            idempotencyKey: dto.idempotencyKey,
            notes: dto.notes,
            items: {
              create: dto.lines.map((line) => ({
                poItemId: line.poItemId,
                productId: itemById.get(line.poItemId)!.productId,
                received: line.received,
                accepted: line.accepted,
                rejected: line.rejected,
                damaged: line.damaged,
              })),
            },
          },
        });

        // Lock balances in a stable product order to avoid deadlocks.
        const accepted = dto.lines
          .filter((line) => line.accepted > 0)
          .map((line) => ({ line, item: freshById.get(line.poItemId)! }))
          .sort((a, b) => a.item.productId.localeCompare(b.item.productId));

        for (const { line, item } of accepted) {
          await tx.inventoryBalance.upsert({
            where: { productId_warehouseId: { productId: item.productId, warehouseId: po.warehouseId } },
            create: { companyId: actor.companyId, productId: item.productId, warehouseId: po.warehouseId },
            update: {},
          });
          const locked = await tx.$queryRaw<{ id: string; on_hand: number }[]>`
            SELECT id, "onHand" AS on_hand FROM "InventoryBalance"
            WHERE "productId" = ${item.productId} AND "warehouseId" = ${po.warehouseId}
            FOR UPDATE
          `;
          const next = locked[0].on_hand + line.accepted;
          await tx.inventoryBalance.update({ where: { id: locked[0].id }, data: { onHand: next } });
          await tx.stockMovement.create({
            data: {
              companyId: actor.companyId,
              productId: item.productId,
              warehouseId: po.warehouseId,
              movementType: "Receipt",
              quantity: line.accepted,
              sourceType: "GoodsReceipt",
              sourceId: receipt.id,
              reference: receiptNumber,
              reason: "Goods receipt",
              actorId: actor.id,
              balanceAfter: next,
            },
          });
        }

        for (const line of dto.lines) {
          if (line.received > 0) {
            await tx.purchaseOrderItem.update({
              where: { id: line.poItemId },
              data: { quantityReceived: { increment: line.received } },
            });
          }
        }
        const refreshed = await tx.purchaseOrderItem.findMany({ where: { purchaseOrderId: po.id } });
        const complete = refreshed.every((item) => item.quantityReceived >= item.quantityOrdered);
        await tx.purchaseOrder.update({
          where: { id: po.id },
          data: { status: complete ? "Received" : "Partially Received" },
        });
        await this.audit.log(
          {
            actorId: actor.id,
            branchId: po.branchId,
            action: "goods_receipt.posted",
            entityType: "GoodsReceipt",
            entityId: receipt.id,
            metadata: {
              number: receipt.number,
              purchaseOrder: po.number,
              accepted: dto.lines.reduce((sum, line) => sum + line.accepted, 0),
            },
          },
          tx
        );
        return { receipt, duplicate: false, complete };
      }));

      return {
        id: result.receipt.id,
        number: result.receipt.number,
        duplicate: result.duplicate,
        purchaseOrderStatus: result.complete ? "Received" : "Partially Received",
      };
    } catch (error) {
      if (dto.idempotencyKey && error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        const existing = await this.prisma.goodsReceipt.findUnique({ where: { idempotencyKey: dto.idempotencyKey } });
        if (existing) {
          return { id: existing.id, number: existing.number, duplicate: true, purchaseOrderStatus: po.status };
        }
      }
      throw error;
    }
  }
}
