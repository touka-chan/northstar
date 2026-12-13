import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import { BranchScopeService } from "../common/common.module";
import type { AuthUser } from "../common/auth-user";
import type { CreateBranchDto, CreateWarehouseDto, UpdateBranchDto, UpdateWarehouseDto } from "./dto/org.dto";

/** Statuses that still tie a document to its warehouse (terminal ones are omitted). */
export const OPEN_PURCHASE_ORDER = ["Draft", "Submitted", "Approved", "Partially Received", "Overdue"];
export const OPEN_SALES_ORDER = ["Draft", "Confirmed", "Partially Fulfilled"];
export const OPEN_TRANSFER = ["Submitted", "Approved", "In Transit", "Partially Received"];
export const OPEN_STOCK_COUNT = ["Counting", "Submitted", "Approved"];

const normalizeCode = (code: string): string => code.trim().toUpperCase();

type Changes = Record<string, { from: unknown; to: unknown }>;

@Injectable()
export class OrgService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly scope: BranchScopeService
  ) {}

  private async requireCompanyWide(actor: AuthUser): Promise<void> {
    if (!(await this.scope.isCompanyWide(actor.companyId, actor.branchIds))) {
      throw new ForbiddenException("Branch management requires company-wide access");
    }
  }

  private async assertBranchCanDeactivate(tx: Prisma.TransactionClient, branchId: string): Promise<void> {
    const active = await tx.warehouse.count({ where: { branchId, status: "Active" } });
    if (active > 0) {
      throw new BadRequestException(`Branch has ${active} active warehouse(s); deactivate them first`);
    }
  }

  private async assertWarehouseCanDeactivate(tx: Prisma.TransactionClient, warehouseId: string): Promise<void> {
    const stock = await tx.inventoryBalance.count({
      where: { warehouseId, OR: [{ onHand: { not: 0 } }, { reserved: { not: 0 } }, { inTransit: { not: 0 } }] },
    });
    if (stock > 0) throw new BadRequestException("Warehouse still holds stock (on hand, reserved or in transit)");

    const open = {
      purchaseOrders: await tx.purchaseOrder.count({ where: { warehouseId, status: { in: OPEN_PURCHASE_ORDER } } }),
      salesOrders: await tx.salesOrder.count({ where: { warehouseId, status: { in: OPEN_SALES_ORDER } } }),
      transfers: await tx.transfer.count({
        where: { OR: [{ fromWarehouseId: warehouseId }, { toWarehouseId: warehouseId }], status: { in: OPEN_TRANSFER } },
      }),
      stockCounts: await tx.stockCount.count({ where: { warehouseId, status: { in: OPEN_STOCK_COUNT } } }),
    };
    const total = Object.values(open).reduce((sum, count) => sum + count, 0);
    if (total > 0) {
      throw new BadRequestException(
        `Warehouse has open documents (purchase orders ${open.purchaseOrders}, sales orders ${open.salesOrders}, transfers ${open.transfers}, stock counts ${open.stockCounts})`
      );
    }
  }

  /* Branches --------------------------------------------------------- */

  async createBranch(dto: CreateBranchDto, actor: AuthUser) {
    await this.requireCompanyWide(actor);
    const code = normalizeCode(dto.code);
    if (await this.prisma.branch.findFirst({ where: { companyId: actor.companyId, code } })) {
      throw new ConflictException(`Branch ${code} already exists`);
    }
    return this.prisma.$transaction(async (tx) => {
      const branch = await tx.branch.create({
        data: { companyId: actor.companyId, code, name: dto.name.trim(), address: dto.address?.trim(), status: dto.status ?? "Active" },
      });
      await this.audit.log(
        {
          actorId: actor.id,
          branchId: branch.id,
          action: "branch.created",
          entityType: "Branch",
          entityId: branch.id,
          metadata: { code: branch.code },
        },
        tx
      );
      return branch;
    });
  }

  async updateBranch(id: string, dto: UpdateBranchDto, actor: AuthUser) {
    return this.prisma.$transaction(async (tx) => {
      const branch = await tx.branch.findFirst({ where: { id, companyId: actor.companyId } });
      if (!branch) throw new NotFoundException("Branch not found");
      if (dto.code !== undefined && normalizeCode(dto.code) !== branch.code) {
        throw new BadRequestException("Branch code cannot be changed after creation");
      }

      const data: Prisma.BranchUpdateInput = {};
      const changes: Changes = {};
      if (dto.name !== undefined && dto.name.trim() !== branch.name) {
        data.name = dto.name.trim();
        changes.name = { from: branch.name, to: data.name };
      }
      if (dto.address !== undefined && (dto.address.trim() || null) !== branch.address) {
        data.address = dto.address.trim() || null;
        changes.address = { from: branch.address, to: data.address };
      }
      if (dto.status !== undefined && dto.status !== branch.status) {
        if (dto.status === "Inactive") await this.assertBranchCanDeactivate(tx, branch.id);
        data.status = dto.status;
        changes.status = { from: branch.status, to: dto.status };
      }
      if (Object.keys(changes).length === 0) return branch;

      const updated = await tx.branch.update({ where: { id }, data });
      const action = changes.status
        ? dto.status === "Active"
          ? "branch.reactivated"
          : "branch.deactivated"
        : "branch.updated";
      await this.audit.log(
        { actorId: actor.id, branchId: branch.id, action, entityType: "Branch", entityId: branch.id, metadata: { code: branch.code, changes } },
        tx
      );
      return updated;
    });
  }

  /* Warehouses ------------------------------------------------------- */

  async createWarehouse(dto: CreateWarehouseDto, actor: AuthUser) {
    const branch = await this.prisma.branch.findFirst({ where: { id: dto.branchId, companyId: actor.companyId } });
    if (!branch) throw new BadRequestException("Branch not found in this company");
    this.scope.assertBranch(actor, branch.id);

    const code = normalizeCode(dto.code);
    if (await this.prisma.warehouse.findFirst({ where: { code } })) {
      throw new ConflictException(`Warehouse ${code} already exists`);
    }
    return this.prisma.$transaction(async (tx) => {
      const warehouse = await tx.warehouse.create({
        data: { branchId: branch.id, code, name: dto.name.trim(), address: dto.address?.trim(), status: dto.status ?? "Active" },
      });
      await this.audit.log(
        {
          actorId: actor.id,
          branchId: warehouse.branchId,
          action: "warehouse.created",
          entityType: "Warehouse",
          entityId: warehouse.id,
          metadata: { code: warehouse.code },
        },
        tx
      );
      return warehouse;
    });
  }

  async updateWarehouse(id: string, dto: UpdateWarehouseDto, actor: AuthUser) {
    return this.prisma.$transaction(async (tx) => {
      const warehouse = await tx.warehouse.findFirst({ where: { id, branch: { companyId: actor.companyId } }, include: { branch: true } });
      if (!warehouse) throw new NotFoundException("Warehouse not found");
      this.scope.assertBranch(actor, warehouse.branchId);
      if (dto.branchId !== undefined && dto.branchId !== warehouse.branchId) {
        throw new BadRequestException("Warehouse branch cannot be changed; use a transfer to move stock");
      }
      if (dto.code !== undefined && normalizeCode(dto.code) !== warehouse.code) {
        throw new BadRequestException("Warehouse code cannot be changed after creation");
      }

      const data: Prisma.WarehouseUpdateInput = {};
      const changes: Changes = {};
      if (dto.name !== undefined && dto.name.trim() !== warehouse.name) {
        data.name = dto.name.trim();
        changes.name = { from: warehouse.name, to: data.name };
      }
      if (dto.address !== undefined && (dto.address.trim() || null) !== warehouse.address) {
        data.address = dto.address.trim() || null;
        changes.address = { from: warehouse.address, to: data.address };
      }
      if (dto.status !== undefined && dto.status !== warehouse.status) {
        if (dto.status === "Inactive") await this.assertWarehouseCanDeactivate(tx, warehouse.id);
        data.status = dto.status;
        changes.status = { from: warehouse.status, to: dto.status };
      }
      if (Object.keys(changes).length === 0) return warehouse;

      const updated = await tx.warehouse.update({ where: { id }, data });
      const action = changes.status
        ? dto.status === "Active"
          ? "warehouse.reactivated"
          : "warehouse.deactivated"
        : "warehouse.updated";
      await this.audit.log(
        {
          actorId: actor.id,
          branchId: warehouse.branchId,
          action,
          entityType: "Warehouse",
          entityId: warehouse.id,
          metadata: { code: warehouse.code, changes },
        },
        tx
      );
      return updated;
    });
  }
}
