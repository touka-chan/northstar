import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import { BranchScopeService } from "../common/common.module";
import { resolveBranchFilter } from "../common/branch-filter";
import { assertActive } from "../common/active";
import { withNumberRetry } from "../common/document-number";
import { nextDocumentNumber } from "../common/document-sequence";
import { lockBalances, withDeadlockRetry } from "../common/stock-lock";
import type { AuthUser } from "../common/auth-user";
import { CreateTransferDto, PostingKeyDto, ReceiveTransferDto, TransferQueryDto } from "./dto/stock.dto";

const TRANSFER_INCLUDE = {
  fromWarehouse: true,
  toWarehouse: true,
  requestedBy: { select: { email: true } },
  approvedBy: { select: { email: true } },
  items: { include: { product: true }, orderBy: { id: "asc" } },
} satisfies Prisma.TransferInclude;

type TransferWithRefs = Prisma.TransferGetPayload<{ include: typeof TRANSFER_INCLUDE }>;

const toTransfer = (transfer: TransferWithRefs) => ({
  id: transfer.id,
  number: transfer.number,
  status: transfer.status,
  from: { id: transfer.fromWarehouse.id, code: transfer.fromWarehouse.code },
  to: { id: transfer.toWarehouse.id, code: transfer.toWarehouse.code },
  requestedBy: transfer.requestedBy?.email ?? null,
  approvedBy: transfer.approvedBy?.email ?? null,
  notes: transfer.notes,
  createdAt: transfer.createdAt,
  requested: transfer.items.reduce((sum, item) => sum + item.quantityRequested, 0),
  dispatched: transfer.items.reduce((sum, item) => sum + item.quantityDispatched, 0),
  received: transfer.items.reduce((sum, item) => sum + item.quantityReceived, 0),
  items: transfer.items.map((item) => ({
    id: item.id,
    product: { id: item.product.id, sku: item.product.sku, name: item.product.name },
    requested: item.quantityRequested,
    dispatched: item.quantityDispatched,
    received: item.quantityReceived,
    outstanding: item.quantityRequested - item.quantityReceived,
  })),
});


@Injectable()
export class TransfersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly scope: BranchScopeService
  ) {}

  async list(query: TransferQueryDto, actor: AuthUser) {
    const companyWide = await this.scope.isCompanyWide(actor.companyId, actor.branchIds);
    const where: Prisma.TransferWhereInput = { companyId: actor.companyId };
    // Optional branch narrowing: a transfer matches EITHER its source or its
    // destination branch. resolveBranchFilter asserts assignment first, so the
    // filter can never show a branch the caller is not assigned to.
    const branchId = await resolveBranchFilter(this.prisma, this.scope, actor, query.branch);
    if (branchId) {
      where.OR = [{ fromWarehouse: { branchId } }, { toWarehouse: { branchId } }];
    } else if (!companyWide) {
      where.OR = [
        { fromWarehouse: { branchId: { in: actor.branchIds } } },
        { toWarehouse: { branchId: { in: actor.branchIds } } },
      ];
    }
    if (query.status) where.status = query.status;
    if (query.search) where.number = { contains: query.search, mode: "insensitive" };

    const [items, total] = await this.prisma.$transaction([
      this.prisma.transfer.findMany({
        where,
        include: TRANSFER_INCLUDE,
        orderBy: { number: "desc" },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      this.prisma.transfer.count({ where }),
    ]);
    return { items: items.map(toTransfer), total, page: query.page, pageSize: query.pageSize };
  }

  async get(id: string, actor: AuthUser) {
    const transfer = await this.prisma.transfer.findFirst({
      where: { id, companyId: actor.companyId },
      include: TRANSFER_INCLUDE,
    });
    if (!transfer) throw new NotFoundException("Transfer not found");
    this.scope.assertAnyBranch(actor, [transfer.fromWarehouse.branchId, transfer.toWarehouse.branchId]);
    return toTransfer(transfer);
  }

  async create(dto: CreateTransferDto, actor: AuthUser) {
    if (dto.fromWarehouseId === dto.toWarehouseId) {
      throw new BadRequestException("Source and destination warehouses must differ");
    }
    const [from, to] = await Promise.all([
      this.prisma.warehouse.findFirst({ where: { id: dto.fromWarehouseId, branch: { companyId: actor.companyId } }, include: { branch: true } }),
      this.prisma.warehouse.findFirst({ where: { id: dto.toWarehouseId, branch: { companyId: actor.companyId } }, include: { branch: true } }),
    ]);
    if (!from || !to) throw new BadRequestException("Warehouse not found");
    this.scope.assertBranch(actor, from.branchId);
    assertActive(from, "Source warehouse");
    assertActive(from.branch, "Source branch");
    assertActive(to, "Destination warehouse");
    assertActive(to.branch, "Destination branch");

    const productIds = [...new Set(dto.lines.map((line) => line.productId))];
    const products = await this.prisma.product.findMany({ where: { id: { in: productIds }, companyId: actor.companyId } });
    if (products.length !== productIds.length) throw new BadRequestException("One or more products are unknown");
    for (const product of products) assertActive(product, `Product ${product.sku}`);

    const transfer = await withNumberRetry(() =>
      this.prisma.$transaction(async (tx) => {
        const number = await nextDocumentNumber(tx, actor.companyId, "TRF", "TRF", new Date());
        const created = await tx.transfer.create({
          data: {
            companyId: actor.companyId,
            fromWarehouseId: from.id,
            toWarehouseId: to.id,
            number,
            status: "Submitted",
            requestedById: actor.id,
            notes: dto.notes,
            items: {
              create: dto.lines.map((line) => ({ productId: line.productId, quantityRequested: line.quantity })),
            },
          },
          include: TRANSFER_INCLUDE,
        });
        await this.audit.log(
          {
            actorId: actor.id,
            branchId: from.branchId,
            action: "transfer.created",
            entityType: "Transfer",
            entityId: created.id,
            metadata: { number: created.number },
          },
          tx
        );
        return created;
      })
    );
    return toTransfer(transfer);
  }

  async approve(id: string, actor: AuthUser) {
    const transfer = await this.prisma.transfer.findFirst({ where: { id, companyId: actor.companyId }, include: { fromWarehouse: true } });
    if (!transfer) throw new NotFoundException("Transfer not found");
    this.scope.assertBranch(actor, transfer.fromWarehouse.branchId);
    if (transfer.requestedById === actor.id) {
      throw new ForbiddenException("You cannot approve your own transfer");
    }
    if (transfer.status !== "Submitted") throw new BadRequestException(`Cannot approve a ${transfer.status} transfer`);
    const updated = await this.prisma.transfer.update({
      where: { id },
      data: { status: "Approved", approvedById: actor.id },
      include: TRANSFER_INCLUDE,
    });
    await this.audit.log({
      actorId: actor.id,
      branchId: transfer.fromWarehouse.branchId,
      action: "transfer.approved",
      entityType: "Transfer",
      entityId: id,
      metadata: { number: transfer.number },
    });
    return toTransfer(updated);
  }

  /** Dispatch: stock leaves the source and becomes in-transit at the destination. */
  async dispatch(id: string, dto: PostingKeyDto, actor: AuthUser) {
    const transfer = await this.prisma.transfer.findFirst({
      where: { id, companyId: actor.companyId },
      include: { fromWarehouse: true, toWarehouse: true, items: true },
    });
    if (!transfer) throw new NotFoundException("Transfer not found");
    this.scope.assertBranch(actor, transfer.fromWarehouse.branchId);

    // Idempotency first: a retry of a successful dispatch returns the result.
    if (dto.idempotencyKey) {
      const existing = await this.prisma.transfer.findFirst({ where: { dispatchKey: dto.idempotencyKey } });
      if (existing) return { ...(await this.get(existing.id, actor)), duplicate: true };
    }
    if (transfer.status !== "Approved") throw new BadRequestException(`Cannot dispatch a ${transfer.status} transfer`);

    const result = await withDeadlockRetry(() =>
      this.prisma.$transaction(async (tx) => {
      // Serialize postings for this transfer: the status must still be
      // Approved once we hold the row lock.
      const lockedTransfer = await tx.$queryRaw<{ status: string }[]>`
        SELECT status FROM "Transfer" WHERE id = ${transfer.id} FOR UPDATE
      `;
      if (!lockedTransfer[0] || lockedTransfer[0].status !== "Approved") {
        throw new BadRequestException("Transfer is no longer approved for dispatch");
      }

      for (const item of transfer.items) {
        await tx.inventoryBalance.upsert({
          where: { productId_warehouseId: { productId: item.productId, warehouseId: transfer.fromWarehouseId } },
          create: { companyId: actor.companyId, productId: item.productId, warehouseId: transfer.fromWarehouseId },
          update: {},
        });
        await tx.inventoryBalance.upsert({
          where: { productId_warehouseId: { productId: item.productId, warehouseId: transfer.toWarehouseId } },
          create: { companyId: actor.companyId, productId: item.productId, warehouseId: transfer.toWarehouseId },
          update: {},
        });
      }
      const locked = await lockBalances(
        tx,
        transfer.items.flatMap((item) => [
          { productId: item.productId, warehouseId: transfer.fromWarehouseId },
          { productId: item.productId, warehouseId: transfer.toWarehouseId },
        ])
      );

      for (const item of [...transfer.items].sort((a, b) => a.productId.localeCompare(b.productId))) {
        const source = locked.get(`${item.productId}:${transfer.fromWarehouseId}`);
        const destination = locked.get(`${item.productId}:${transfer.toWarehouseId}`);
        if (!source || !destination) throw new NotFoundException("Stock balance not found");
        if (source.onHand < item.quantityRequested) {
          throw new BadRequestException(`Insufficient stock at ${transfer.fromWarehouse.code}`);
        }
        await tx.inventoryBalance.update({ where: { id: source.id }, data: { onHand: source.onHand - item.quantityRequested } });
        await tx.inventoryBalance.update({ where: { id: destination.id }, data: { inTransit: destination.inTransit + item.quantityRequested } });
        await tx.stockMovement.create({
          data: {
            companyId: actor.companyId,
            productId: item.productId,
            warehouseId: transfer.fromWarehouseId,
            movementType: "TransferOut",
            quantity: -item.quantityRequested,
            sourceType: "Transfer",
            sourceId: transfer.id,
            reference: transfer.number,
            reason: "Transfer dispatch",
            actorId: actor.id,
            balanceAfter: source.onHand - item.quantityRequested,
          },
        });
        await tx.transferItem.update({ where: { id: item.id }, data: { quantityDispatched: item.quantityRequested } });
        source.onHand -= item.quantityRequested;
        destination.inTransit += item.quantityRequested;
      }
      const updated = await tx.transfer.update({
        where: { id },
        data: { status: "In Transit", dispatchKey: dto.idempotencyKey },
        include: TRANSFER_INCLUDE,
      });
      await this.audit.log(
        {
          actorId: actor.id,
          branchId: transfer.fromWarehouse.branchId,
          action: "transfer.dispatched",
          entityType: "Transfer",
          entityId: updated.id,
          metadata: { number: updated.number },
        },
        tx
      );
      return updated;
    }));

    return { ...toTransfer(result), duplicate: false };
  }

  /** Receive: in-transit quantity becomes on-hand at the destination. */
  async receive(id: string, dto: ReceiveTransferDto, actor: AuthUser) {
    const transfer = await this.prisma.transfer.findFirst({
      where: { id, companyId: actor.companyId },
      include: { fromWarehouse: true, toWarehouse: true, items: true },
    });
    if (!transfer) throw new NotFoundException("Transfer not found");
    this.scope.assertBranch(actor, transfer.toWarehouse.branchId);

    // Idempotency first: a retry of a successful receipt returns the result.
    if (dto.idempotencyKey) {
      const existing = await this.prisma.transfer.findFirst({ where: { receiveKey: dto.idempotencyKey } });
      if (existing) return { ...(await this.get(existing.id, actor)), duplicate: true, complete: existing.status === "Received" };
    }
    if (!["In Transit", "Partially Received"].includes(transfer.status)) {
      throw new BadRequestException(`Cannot receive a ${transfer.status} transfer`);
    }

    const itemById = new Map(transfer.items.map((item) => [item.id, item]));
    for (const line of dto.lines) {
      const item = itemById.get(line.transferItemId);
      if (!item) throw new BadRequestException(`Line ${line.transferItemId} does not belong to this transfer`);
      if (line.quantity > item.quantityDispatched - item.quantityReceived) {
        throw new BadRequestException("Received exceeds the dispatched quantity");
      }
    }
    if (dto.lines.every((line) => line.quantity === 0)) throw new BadRequestException("Nothing to receive");

    const result = await this.prisma.$transaction(async (tx) => {
      // Serialize receipts for this transfer and re-validate on fresh data.
      await tx.$queryRaw`SELECT id FROM "Transfer" WHERE id = ${transfer.id} FOR UPDATE`;
      const freshItems = await tx.transferItem.findMany({ where: { transferId: transfer.id } });
      const freshById = new Map(freshItems.map((entry) => [entry.id, entry]));
      for (const line of dto.lines) {
        const item = freshById.get(line.transferItemId);
        if (!item) throw new BadRequestException(`Line ${line.transferItemId} does not belong to this transfer`);
        if (line.quantity > item.quantityDispatched - item.quantityReceived) {
          throw new BadRequestException("Received exceeds the dispatched quantity");
        }
      }

      for (const line of [...dto.lines].filter((entry) => entry.quantity > 0).sort((a, b) => freshById.get(a.transferItemId)!.productId.localeCompare(freshById.get(b.transferItemId)!.productId))) {
        const item = freshById.get(line.transferItemId)!;
        const locked = await tx.$queryRaw<{ id: string; on_hand: number; in_transit: number }[]>`
          SELECT id, "onHand" AS on_hand, "inTransit" AS in_transit FROM "InventoryBalance"
          WHERE "productId" = ${item.productId} AND "warehouseId" = ${transfer.toWarehouseId}
          FOR UPDATE
        `;
        if (!locked[0]) throw new NotFoundException("Destination balance not found");
        if (locked[0].in_transit < line.quantity) {
          throw new BadRequestException("Received exceeds the in-transit quantity");
        }
        const nextOnHand = locked[0].on_hand + line.quantity;
        await tx.inventoryBalance.update({
          where: { id: locked[0].id },
          data: { onHand: nextOnHand, inTransit: locked[0].in_transit - line.quantity },
        });
        await tx.stockMovement.create({
          data: {
            companyId: actor.companyId,
            productId: item.productId,
            warehouseId: transfer.toWarehouseId,
            movementType: "TransferIn",
            quantity: line.quantity,
            sourceType: "Transfer",
            sourceId: transfer.id,
            reference: transfer.number,
            reason: "Transfer receipt",
            actorId: actor.id,
            balanceAfter: nextOnHand,
          },
        });
        await tx.transferItem.update({ where: { id: item.id }, data: { quantityReceived: { increment: line.quantity } } });
      }

      const refreshed = await tx.transferItem.findMany({ where: { transferId: transfer.id } });
      const complete = refreshed.every((item) => item.quantityReceived >= item.quantityDispatched);
      const updated = await tx.transfer.update({
        where: { id },
        data: { status: complete ? "Received" : "Partially Received", receiveKey: dto.idempotencyKey },
        include: TRANSFER_INCLUDE,
      });
      await this.audit.log(
        {
          actorId: actor.id,
          branchId: transfer.toWarehouse.branchId,
          action: "transfer.received",
          entityType: "Transfer",
          entityId: updated.id,
          metadata: { number: updated.number },
        },
        tx
      );
      return { transfer: updated, complete };
    });

    return { ...toTransfer(result.transfer), duplicate: false, complete: result.complete };
  }
}
