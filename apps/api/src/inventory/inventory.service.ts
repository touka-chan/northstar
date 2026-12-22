import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import { BranchScopeService } from "../common/common.module";
import { resolveBranchFilter } from "../common/branch-filter";
import { assertActive } from "../common/active";
import type { AuthUser } from "../common/auth-user";
import { AdjustmentDto, BalanceQueryDto, MovementQueryDto } from "./dto/inventory.dto";

const stockStatus = (onHand: number, reorder: number): string =>
  onHand === 0 ? "Out of Stock" : onHand <= reorder ? "Low Stock" : "In Stock";

@Injectable()
export class InventoryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly scope: BranchScopeService
  ) {}

  async balances(query: BalanceQueryDto, actor: AuthUser) {
    const companyWide = await this.scope.isCompanyWide(actor.companyId, actor.branchIds);
    const where: Prisma.InventoryBalanceWhereInput = { companyId: actor.companyId };

    if (query.warehouse) {
      const warehouse = await this.prisma.warehouse.findFirst({
        where: { code: query.warehouse, branch: { companyId: actor.companyId } },
      });
      if (!warehouse) throw new NotFoundException("Warehouse not found");
      this.scope.assertBranch(actor, warehouse.branchId);
      where.warehouseId = warehouse.id;
    }
    // Optional branch narrowing (the warehouse's branch). It can never widen
    // the caller's scope: resolveBranchFilter asserts the assignment first.
    const branchId = await resolveBranchFilter(this.prisma, this.scope, actor, query.branch);
    if (branchId) where.warehouse = { branchId };
    else if (!query.warehouse && !companyWide) where.warehouse = { branchId: { in: actor.branchIds } };

    if (query.search) {
      where.product = {
        OR: [
          { sku: { contains: query.search, mode: "insensitive" } },
          { name: { contains: query.search, mode: "insensitive" } },
        ],
      };
    }

    const [items, total] = await this.prisma.$transaction([
      this.prisma.inventoryBalance.findMany({
        where,
        include: { product: true, warehouse: true },
        orderBy: [{ product: { sku: "asc" } }, { warehouse: { code: "asc" } }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      this.prisma.inventoryBalance.count({ where }),
    ]);

    const mapped = items.map((entry) => ({
      id: entry.id,
      product: { id: entry.product.id, sku: entry.product.sku, name: entry.product.name, reorderLevel: entry.product.reorderLevel },
      warehouse: { id: entry.warehouse.id, code: entry.warehouse.code, name: entry.warehouse.name },
      onHand: entry.onHand,
      reserved: entry.reserved,
      inTransit: entry.inTransit,
      available: entry.onHand - entry.reserved,
      status: stockStatus(entry.onHand, entry.product.reorderLevel),
    }));

    return {
      items: query.status ? mapped.filter((entry) => entry.status === query.status) : mapped,
      total,
      page: query.page,
      pageSize: query.pageSize,
    };
  }

  async movements(query: MovementQueryDto, actor: AuthUser) {
    const companyWide = await this.scope.isCompanyWide(actor.companyId, actor.branchIds);
    const where: Prisma.StockMovementWhereInput = { companyId: actor.companyId };

    if (query.warehouse) {
      const warehouse = await this.prisma.warehouse.findFirst({
        where: { code: query.warehouse, branch: { companyId: actor.companyId } },
      });
      if (!warehouse) throw new NotFoundException("Warehouse not found");
      this.scope.assertBranch(actor, warehouse.branchId);
      where.warehouseId = warehouse.id;
    }
    // Optional branch narrowing (the warehouse's branch), never widening scope.
    const branchId = await resolveBranchFilter(this.prisma, this.scope, actor, query.branch);
    if (branchId) where.warehouse = { branchId };
    else if (!query.warehouse && !companyWide) where.warehouse = { branchId: { in: actor.branchIds } };
    if (query.productId) where.productId = query.productId;
    if (query.type) where.movementType = query.type;

    const [items, total] = await this.prisma.$transaction([
      this.prisma.stockMovement.findMany({
        where,
        include: { product: true, warehouse: true, actor: { select: { email: true } } },
        orderBy: { postedAt: "desc" },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      this.prisma.stockMovement.count({ where }),
    ]);

    return {
      items: items.map((entry) => ({
        id: entry.id,
        movementType: entry.movementType,
        quantity: entry.quantity,
        balanceAfter: entry.balanceAfter,
        sourceType: entry.sourceType,
        reference: entry.reference,
        reason: entry.reason,
        postedAt: entry.postedAt,
        actor: entry.actor?.email ?? "system",
        product: { id: entry.product.id, sku: entry.product.sku, name: entry.product.name },
        warehouse: { id: entry.warehouse.id, code: entry.warehouse.code },
      })),
      total,
      page: query.page,
      pageSize: query.pageSize,
    };
  }

  /**
   * Posts an adjustment: locks the balance row, appends a movement and updates
   * the projection in one transaction. Idempotency keys make retries safe.
   */
  async adjust(dto: AdjustmentDto, actor: AuthUser) {
    const [product, warehouse] = await Promise.all([
      this.prisma.product.findFirst({ where: { id: dto.productId, companyId: actor.companyId } }),
      this.prisma.warehouse.findFirst({
        where: { id: dto.warehouseId, branch: { companyId: actor.companyId } },
        include: { branch: true },
      }),
    ]);
    if (!product) throw new NotFoundException("Product not found");
    if (!warehouse) throw new NotFoundException("Warehouse not found");
    this.scope.assertBranch(actor, warehouse.branchId);
    assertActive(product, `Product ${product.sku}`);
    assertActive(warehouse, "Warehouse");
    assertActive(warehouse.branch, "Branch");

    const delta = dto.type === "decrease" ? -dto.quantity : dto.quantity;

    try {
      const result = await this.prisma.$transaction(async (tx) => {
        if (dto.idempotencyKey) {
          const existing = await tx.stockMovement.findUnique({ where: { idempotencyKey: dto.idempotencyKey } });
          if (existing) return { movement: existing, onHand: existing.balanceAfter, duplicate: true };
        }

        await tx.inventoryBalance.upsert({
          where: { productId_warehouseId: { productId: dto.productId, warehouseId: dto.warehouseId } },
          create: { companyId: actor.companyId, productId: dto.productId, warehouseId: dto.warehouseId },
          update: {},
        });

        // Serialize concurrent postings for this product/warehouse pair.
        const locked = await tx.$queryRaw<{ id: string; on_hand: number; reserved: number }[]>`
          SELECT id, "onHand" AS on_hand, reserved FROM "InventoryBalance"
          WHERE "productId" = ${dto.productId} AND "warehouseId" = ${dto.warehouseId}
          FOR UPDATE
        `;
        const current = locked[0];
        if (!current) throw new NotFoundException("Stock balance not found");

        const next = current.on_hand + delta;
        if (next < 0) {
          throw new BadRequestException(`Adjustment would make stock negative (${current.on_hand} on hand)`);
        }

        await tx.inventoryBalance.update({ where: { id: current.id }, data: { onHand: next } });
        const movement = await tx.stockMovement.create({
          data: {
            companyId: actor.companyId,
            productId: dto.productId,
            warehouseId: dto.warehouseId,
            movementType: dto.type === "decrease" ? "AdjustmentDecrease" : "AdjustmentIncrease",
            quantity: delta,
            sourceType: "Adjustment",
            reference: dto.reference,
            reason: dto.reason,
            idempotencyKey: dto.idempotencyKey,
            actorId: actor.id,
            balanceAfter: next,
          },
        });

        // BR-026 policy: an adjustment may drop on-hand below reserved. List
        // every open order holding a reservation (not a guess of which is short).
        const openOrders =
          current.reserved > next
            ? await tx.salesOrder.findMany({
                where: {
                  companyId: actor.companyId,
                  warehouseId: dto.warehouseId,
                  status: { in: ["Confirmed", "Partially Fulfilled"] },
                  items: { some: { productId: dto.productId } },
                },
                select: { id: true, number: true },
                orderBy: { number: "asc" },
              })
            : [];

        const shortage = Math.max(0, current.reserved - next);
        await this.audit.log(
          {
            actorId: actor.id,
            branchId: warehouse.branchId,
            action: "inventory.adjusted",
            entityType: "StockMovement",
            entityId: movement.id,
            metadata: {
              product: product.sku,
              warehouse: warehouse.code,
              quantity: delta,
              reason: dto.reason,
            },
          },
          tx
        );
        if (shortage > 0) {
          await this.audit.log(
            {
              actorId: actor.id,
              branchId: warehouse.branchId,
              action: "inventory.below_reserved",
              entityType: "StockMovement",
              entityId: movement.id,
              metadata: {
                product: product.sku,
                warehouse: warehouse.code,
                onHand: next,
                reserved: current.reserved,
                shortage,
                orders: openOrders.map((order) => order.number),
              },
            },
            tx
          );
        }

        return { movement, onHand: next, reserved: current.reserved, openOrders, duplicate: false };
      });

      const openOrders = ("openOrders" in result ? result.openOrders : []) ?? [];
      const reserved = ("reserved" in result ? result.reserved : 0) ?? 0;
      const shortage = Math.max(0, reserved - result.onHand);

      return {
        id: result.movement.id,
        duplicate: result.duplicate,
        quantity: result.movement.quantity,
        onHand: result.onHand,
        reserved,
        shortage,
        affectedOrders: openOrders.map((order) => ({ id: order.id, number: order.number })),
        available: result.onHand,
        product: { id: product.id, sku: product.sku, name: product.name },
        warehouse: { id: warehouse.id, code: warehouse.code },
        postedAt: result.movement.postedAt,
      };
    } catch (error) {
      // A concurrent retry with the same key loses the unique race: return the
      // movement that won instead of failing.
      if (dto.idempotencyKey && error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        const existing = await this.prisma.stockMovement.findUnique({ where: { idempotencyKey: dto.idempotencyKey } });
        if (existing) {
          return {
            id: existing.id,
            duplicate: true,
            quantity: existing.quantity,
            onHand: existing.balanceAfter,
            available: existing.balanceAfter,
            product: { id: product.id, sku: product.sku, name: product.name },
            warehouse: { id: warehouse.id, code: warehouse.code },
            postedAt: existing.postedAt,
          };
        }
      }
      throw error;
    }
  }
}
