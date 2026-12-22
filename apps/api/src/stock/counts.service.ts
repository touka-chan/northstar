import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import { BranchScopeService } from "../common/common.module";
import { resolveBranchFilter } from "../common/branch-filter";
import { withNumberRetry } from "../common/document-number";
import { nextDocumentNumber } from "../common/document-sequence";
import { assertActive } from "../common/active";
import type { AuthUser } from "../common/auth-user";
import { CreateCountDto, PostingKeyDto, SaveCountLinesDto } from "./dto/stock.dto";

const COUNT_INCLUDE = {
  warehouse: true,
  countedBy: { select: { email: true } },
  approvedBy: { select: { email: true } },
  items: { include: { product: true }, orderBy: { id: "asc" } },
} satisfies Prisma.StockCountInclude;

type CountWithRefs = Prisma.StockCountGetPayload<{ include: typeof COUNT_INCLUDE }>;

const toCount = (count: CountWithRefs) => ({
  id: count.id,
  number: count.number,
  status: count.status,
  warehouse: { id: count.warehouse.id, code: count.warehouse.code },
  countedBy: count.countedBy?.email ?? null,
  approvedBy: count.approvedBy?.email ?? null,
  notes: count.notes,
  createdAt: count.createdAt,
  itemsCount: count.items.length,
  countedLines: count.items.filter((item) => item.countedQuantity !== null).length,
  variance: count.items.reduce((sum, item) => sum + (item.countedQuantity === null ? 0 : item.countedQuantity - item.systemQuantity), 0),
  items: count.items.map((item) => ({
    id: item.id,
    product: { id: item.product.id, sku: item.product.sku, name: item.product.name },
    system: item.systemQuantity,
    counted: item.countedQuantity,
    variance: item.countedQuantity === null ? null : item.countedQuantity - item.systemQuantity,
  })),
});

@Injectable()
export class CountsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly scope: BranchScopeService
  ) {}

  async list(actor: AuthUser, branch?: string) {
    const companyWide = await this.scope.isCompanyWide(actor.companyId, actor.branchIds);
    // Optional branch narrowing on the warehouse's branch (never widens scope).
    const branchId = await resolveBranchFilter(this.prisma, this.scope, actor, branch);
    const where: Prisma.StockCountWhereInput = {
      companyId: actor.companyId,
      ...(branchId ? { warehouse: { branchId } } : companyWide ? {} : { warehouse: { branchId: { in: actor.branchIds } } }),
    };
    const counts = await this.prisma.stockCount.findMany({
      where,
      include: COUNT_INCLUDE,
      orderBy: { number: "desc" },
    });
    return counts.map(toCount);
  }

  async get(id: string, actor: AuthUser) {
    const count = await this.prisma.stockCount.findFirst({
      where: { id, companyId: actor.companyId },
      include: COUNT_INCLUDE,
    });
    if (!count) throw new NotFoundException("Stock count not found");
    this.scope.assertBranch(actor, count.warehouse.branchId);
    return toCount(count);
  }

  async create(dto: CreateCountDto, actor: AuthUser) {
    const warehouse = await this.prisma.warehouse.findFirst({
      where: { id: dto.warehouseId, branch: { companyId: actor.companyId } },
      include: { branch: true },
    });
    if (!warehouse) throw new BadRequestException("Warehouse not found");
    this.scope.assertBranch(actor, warehouse.branchId);
    assertActive(warehouse, "Warehouse");
    assertActive(warehouse.branch, "Branch");

    const balances = await this.prisma.inventoryBalance.findMany({
      where: { companyId: actor.companyId, warehouseId: warehouse.id, onHand: { gt: 0 } },
      orderBy: { productId: "asc" },
    });
    if (balances.length === 0) throw new BadRequestException("There is no stock to count in this warehouse");

    const count = await withNumberRetry(() =>
      this.prisma.$transaction(async (tx) => {
        const number = await nextDocumentNumber(tx, actor.companyId, "CNT", "CNT", new Date());
        const created = await tx.stockCount.create({
      data: {
        companyId: actor.companyId,
        warehouseId: warehouse.id,
        number,
        status: "Counting",
        countedById: actor.id,
        notes: dto.notes,
        items: {
          create: balances.map((balance) => ({ productId: balance.productId, systemQuantity: balance.onHand })),
        },
      },
          include: COUNT_INCLUDE,
        });
        await this.audit.log(
          { actorId: actor.id, branchId: warehouse.branchId, action: "stock_count.created", entityType: "StockCount", entityId: created.id, metadata: { number: created.number } },
          tx
        );
        return created;
      })
    );
    return toCount(count);
  }

  async saveLines(id: string, dto: SaveCountLinesDto, actor: AuthUser) {
    const count = await this.prisma.stockCount.findFirst({
      where: { id, companyId: actor.companyId },
      include: { warehouse: true, items: true },
    });
    if (!count) throw new NotFoundException("Stock count not found");
    this.scope.assertBranch(actor, count.warehouse.branchId);
    if (!["Counting", "Submitted"].includes(count.status)) {
      throw new BadRequestException(`Cannot edit a ${count.status} count`);
    }
    const itemIds = new Set(count.items.map((item) => item.id));
    for (const line of dto.lines) {
      if (!itemIds.has(line.itemId)) throw new BadRequestException(`Line ${line.itemId} does not belong to this count`);
    }
    await this.prisma.$transaction(
      dto.lines.map((line) =>
        this.prisma.stockCountItem.update({ where: { id: line.itemId }, data: { countedQuantity: line.countedQuantity } })
      )
    );
    await this.audit.log({
      actorId: actor.id,
      branchId: count.warehouse.branchId,
      action: "stock_count.lines_saved",
      entityType: "StockCount",
      entityId: count.id,
      metadata: { number: count.number, lines: dto.lines.length },
    });
    return this.get(id, actor);
  }

  async approve(id: string, actor: AuthUser) {
    const count = await this.prisma.stockCount.findFirst({
      where: { id, companyId: actor.companyId },
      include: { warehouse: true, items: true },
    });
    if (!count) throw new NotFoundException("Stock count not found");
    this.scope.assertBranch(actor, count.warehouse.branchId);
    if (!["Counting", "Submitted"].includes(count.status)) {
      throw new BadRequestException(`Cannot approve a ${count.status} count`);
    }
    if (count.items.some((item) => item.countedQuantity === null)) {
      throw new BadRequestException("Every line must be counted before approval");
    }
    const updated = await this.prisma.stockCount.update({
      where: { id },
      data: { status: "Approved", approvedById: actor.id },
      include: COUNT_INCLUDE,
    });
    await this.audit.log({ actorId: actor.id, branchId: count.warehouse.branchId, action: "stock_count.approved", entityType: "StockCount", entityId: id, metadata: { number: count.number } });
    return toCount(updated);
  }

  /** Posts compensating movements for every variance, in one transaction. */
  async post(id: string, dto: PostingKeyDto, actor: AuthUser) {
    const count = await this.prisma.stockCount.findFirst({
      where: { id, companyId: actor.companyId },
      include: { warehouse: true, items: true },
    });
    if (!count) throw new NotFoundException("Stock count not found");
    this.scope.assertBranch(actor, count.warehouse.branchId);

    // Idempotency first: a retry of a successful post returns the result.
    if (dto.idempotencyKey) {
      const existing = await this.prisma.stockCount.findFirst({ where: { postKey: dto.idempotencyKey } });
      if (existing) return { ...(await this.get(existing.id, actor)), duplicate: true };
    }
    if (count.status !== "Approved") throw new BadRequestException(`Cannot post a ${count.status} count`);

    const updated = await this.prisma.$transaction(async (tx) => {
      // Serialize posting on the count row: only one post may proceed.
      const locked = await tx.$queryRaw<{ status: string }[]>`
        SELECT status FROM "StockCount" WHERE id = ${count.id} FOR UPDATE
      `;
      if (!locked[0] || locked[0].status !== "Approved") {
        throw new BadRequestException("Stock count is no longer approved for posting");
      }

      const variances = count.items
        .filter((item) => item.countedQuantity !== null && item.countedQuantity !== item.systemQuantity)
        .sort((a, b) => a.productId.localeCompare(b.productId));

      for (const item of variances) {
        const variance = (item.countedQuantity ?? 0) - item.systemQuantity;
        const locked = await tx.$queryRaw<{ id: string; on_hand: number }[]>`
          SELECT id, "onHand" AS on_hand FROM "InventoryBalance"
          WHERE "productId" = ${item.productId} AND "warehouseId" = ${count.warehouseId}
          FOR UPDATE
        `;
        if (!locked[0]) throw new NotFoundException("Stock balance not found");
        const next = locked[0].on_hand + variance;
        if (next < 0) throw new BadRequestException("Variance would make stock negative");
        await tx.inventoryBalance.update({ where: { id: locked[0].id }, data: { onHand: next } });
        await tx.stockMovement.create({
          data: {
            companyId: actor.companyId,
            productId: item.productId,
            warehouseId: count.warehouseId,
            movementType: variance > 0 ? "AdjustmentIncrease" : "AdjustmentDecrease",
            quantity: variance,
            sourceType: "StockCount",
            sourceId: count.id,
            reference: count.number,
            reason: "Stock count variance",
            actorId: actor.id,
            balanceAfter: next,
          },
        });
      }

      const posted = await tx.stockCount.update({
        where: { id },
        data: { status: "Posted", postKey: dto.idempotencyKey },
        include: COUNT_INCLUDE,
      });
      await this.audit.log(
        { actorId: actor.id, branchId: count.warehouse.branchId, action: "stock_count.posted", entityType: "StockCount", entityId: posted.id, metadata: { number: posted.number } },
        tx
      );
      return posted;
    });

    return { ...toCount(updated), duplicate: false };
  }
}
