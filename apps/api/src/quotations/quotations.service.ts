import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import { BranchScopeService } from "../common/common.module";
import { assertActive } from "../common/active";
import { withNumberRetry } from "../common/document-number";
import type { AuthUser } from "../common/auth-user";
import { CreateQuotationDto, QuotationQueryDto, UpdateQuotationStatusDto } from "./dto/quotation.dto";

const QUOTATION_INCLUDE = {
  customer: true,
  branch: true,
  items: { include: { product: true }, orderBy: { id: "asc" } },
} satisfies Prisma.QuotationInclude;

type QuotationWithRefs = Prisma.QuotationGetPayload<{ include: typeof QUOTATION_INCLUDE }>;

const toQuotation = (quotation: QuotationWithRefs) => ({
  id: quotation.id,
  number: quotation.number,
  status: quotation.status,
  customer: { id: quotation.customer.id, code: quotation.customer.code, name: quotation.customer.name },
  branch: { id: quotation.branch.id, code: quotation.branch.code },
  validUntil: quotation.validUntil,
  notes: quotation.notes,
  total: quotation.items.reduce((sum, item) => sum + item.quantity * Number(item.unitPrice), 0),
  items: quotation.items.map((item) => ({
    id: item.id,
    product: { id: item.product.id, sku: item.product.sku, name: item.product.name },
    quantity: item.quantity,
    unitPrice: Number(item.unitPrice),
  })),
});

@Injectable()
export class QuotationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly scope: BranchScopeService
  ) {}

  async list(query: QuotationQueryDto, actor: AuthUser) {
    const companyWide = await this.scope.isCompanyWide(actor.companyId, actor.branchIds);
    const where: Prisma.QuotationWhereInput = {
      companyId: actor.companyId,
      ...(companyWide ? {} : { branchId: { in: actor.branchIds } }),
    };
    if (query.status) where.status = query.status;
    if (query.customerId) where.customerId = query.customerId;
    if (query.search) {
      where.OR = [
        { number: { contains: query.search, mode: "insensitive" } },
        { customer: { name: { contains: query.search, mode: "insensitive" } } },
      ];
    }

    const [items, total] = await this.prisma.$transaction([
      this.prisma.quotation.findMany({
        where,
        include: QUOTATION_INCLUDE,
        orderBy: { number: "desc" },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      this.prisma.quotation.count({ where }),
    ]);
    return { items: items.map(toQuotation), total, page: query.page, pageSize: query.pageSize };
  }

  async get(id: string, actor: AuthUser) {
    const quotation = await this.prisma.quotation.findFirst({
      where: { id, companyId: actor.companyId },
      include: QUOTATION_INCLUDE,
    });
    if (!quotation) throw new NotFoundException("Quotation not found");
    this.scope.assertBranch(actor, quotation.branchId);
    return toQuotation(quotation);
  }

  async create(dto: CreateQuotationDto, actor: AuthUser) {
    this.scope.assertBranch(actor, dto.branchId);
    const branch = await this.prisma.branch.findFirst({ where: { id: dto.branchId, companyId: actor.companyId } });
    if (!branch) throw new BadRequestException("Branch not found");
    assertActive(branch, "Branch");
    const customer = await this.prisma.customer.findFirst({ where: { id: dto.customerId, companyId: actor.companyId } });
    if (!customer) throw new BadRequestException("Customer not found");
    assertActive(customer, "Customer");
    const productIds = [...new Set(dto.lines.map((line) => line.productId))];
    const found = await this.prisma.product.findMany({ where: { id: { in: productIds }, companyId: actor.companyId } });
    if (found.length !== productIds.length) throw new BadRequestException("One or more products are unknown");
    for (const product of found) assertActive(product, `Product ${product.sku}`);

    const last = await this.prisma.quotation.findFirst({
      where: { companyId: actor.companyId },
      orderBy: { number: "desc" },
      select: { number: true },
    });
    let next = last ? Number(last.number.split("-").pop()) + 1 : 1;
    let number = `QT-2026-${String(next).padStart(4, "0")}`;

    const quotation = await withNumberRetry(
      () =>
        this.prisma.quotation.create({
      data: {
        companyId: actor.companyId,
        customerId: dto.customerId,
        branchId: dto.branchId,
        number,
        status: "Draft",
        validUntil: dto.validUntil ? new Date(dto.validUntil) : undefined,
        notes: dto.notes,
        items: {
          create: dto.lines.map((line) => ({
            productId: line.productId,
            quantity: line.quantity,
            unitPrice: line.unitPrice,
          })),
        },
      },
      include: QUOTATION_INCLUDE,
      }),
      async () => {
        const latest = await this.prisma.quotation.findFirst({
          where: { companyId: actor.companyId },
          orderBy: { number: "desc" },
          select: { number: true },
        });
        next = latest ? Number(latest.number.split("-").pop()) + 1 : 1;
        number = `QT-2026-${String(next).padStart(4, "0")}`;
      }
    );
    await this.audit.log({
      actorId: actor.id,
      branchId: dto.branchId,
      action: "quotation.created",
      entityType: "Quotation",
      entityId: quotation.id,
      metadata: { number: quotation.number },
    });
    return toQuotation(quotation);
  }

  async setStatus(id: string, dto: UpdateQuotationStatusDto, actor: AuthUser) {
    const quotation = await this.prisma.quotation.findFirst({ where: { id, companyId: actor.companyId } });
    if (!quotation) throw new NotFoundException("Quotation not found");
    this.scope.assertBranch(actor, quotation.branchId);
    const updated = await this.prisma.quotation.update({
      where: { id },
      data: { status: dto.status },
      include: QUOTATION_INCLUDE,
    });
    await this.audit.log({
      actorId: actor.id,
      branchId: quotation.branchId,
      action: "quotation.status_changed",
      entityType: "Quotation",
      entityId: id,
      metadata: { number: quotation.number, from: quotation.status, to: dto.status },
    });
    return toQuotation(updated);
  }
}
