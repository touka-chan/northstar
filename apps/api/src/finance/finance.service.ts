import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import { BranchScopeService } from "../common/common.module";
import { withNumberRetry } from "../common/document-number";
import { lockNumberSequence } from "../common/number-lock";
import type { AuthUser } from "../common/auth-user";
import { InvoiceQueryDto, PaymentDto, PaymentQueryDto } from "./dto/finance.dto";

const INVOICE_INCLUDE = {
  customer: true,
  branch: true,
  salesOrder: { include: { items: true } },
  payments: { orderBy: { paidAt: "desc" } },
} satisfies Prisma.InvoiceInclude;

type InvoiceWithRefs = Prisma.InvoiceGetPayload<{ include: typeof INVOICE_INCLUDE }>;

const totalOf = (invoice: InvoiceWithRefs): number =>
  invoice.salesOrder
    ? invoice.salesOrder.items.reduce((sum, item) => sum + item.quantity * Number(item.unitPrice), 0)
    : 0;

const postedPaid = (invoice: { payments: { amount: Prisma.Decimal; status: string }[] }): number =>
  invoice.payments
    .filter((payment) => payment.status === "Posted")
    .reduce((sum, payment) => sum + Number(payment.amount), 0);

function statusOf(invoice: { voided: boolean; dueDate: Date }, total: number, paid: number): string {
  if (invoice.voided) return "Voided";
  if (total > 0 && paid >= total) return "Paid";
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  if (invoice.dueDate < today) return "Overdue";
  if (paid > 0) return "Partially Paid";
  return "Issued";
}

const toInvoice = (invoice: InvoiceWithRefs) => {
  const total = totalOf(invoice);
  const paid = postedPaid(invoice);
  return {
    id: invoice.id,
    number: invoice.number,
    customer: { id: invoice.customer.id, code: invoice.customer.code, name: invoice.customer.name },
    branch: { id: invoice.branch.id, code: invoice.branch.code },
    salesOrder: invoice.salesOrder ? { id: invoice.salesOrder.id, number: invoice.salesOrder.number } : null,
    issueDate: invoice.issueDate,
    dueDate: invoice.dueDate,
    voided: invoice.voided,
    total,
    paid,
    balance: total - paid,
    status: statusOf(invoice, total, paid),
    payments: invoice.payments.map((payment) => ({
      id: payment.id,
      number: payment.number,
      amount: Number(payment.amount),
      method: payment.method,
      reference: payment.reference,
      status: payment.status,
      paidAt: payment.paidAt,
    })),
  };
};

@Injectable()
export class FinanceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly scope: BranchScopeService
  ) {}

  async listInvoices(query: InvoiceQueryDto, actor: AuthUser) {
    const companyWide = await this.scope.isCompanyWide(actor.companyId, actor.branchIds);
    const where: Prisma.InvoiceWhereInput = { companyId: actor.companyId };

    if (query.branch) {
      const branch = await this.prisma.branch.findFirst({ where: { companyId: actor.companyId, code: query.branch } });
      if (!branch) throw new NotFoundException("Branch not found");
      this.scope.assertBranch(actor, branch.id);
      where.branchId = branch.id;
    } else if (!companyWide) {
      where.branchId = { in: actor.branchIds };
    }

    // Status is derived, so it is filtered after mapping (small dataset).
    const invoices = await this.prisma.invoice.findMany({ where, include: INVOICE_INCLUDE, orderBy: { number: "desc" } });
    const needle = query.search?.trim().toLowerCase();
    const mapped = invoices
      .map(toInvoice)
      .filter((invoice) => !query.status || invoice.status === query.status)
      .filter(
        (invoice) =>
          !needle || `${invoice.number} ${invoice.customer.name} ${invoice.salesOrder?.number ?? ""}`.toLowerCase().includes(needle)
      );

    const start = (query.page - 1) * query.pageSize;
    return { items: mapped.slice(start, start + query.pageSize), total: mapped.length, page: query.page, pageSize: query.pageSize };
  }

  async getInvoice(id: string, actor: AuthUser) {
    const invoice = await this.prisma.invoice.findFirst({ where: { id, companyId: actor.companyId }, include: INVOICE_INCLUDE });
    if (!invoice) throw new NotFoundException("Invoice not found");
    this.scope.assertBranch(actor, invoice.branchId);
    return toInvoice(invoice);
  }

  /**
   * Records a payment against an invoice. The invoice row is locked so two
   * concurrent payments cannot overpay the same balance.
   */
  async recordPayment(invoiceId: string, dto: PaymentDto, actor: AuthUser) {
    const invoice = await this.prisma.invoice.findFirst({ where: { id: invoiceId, companyId: actor.companyId } });
    if (!invoice) throw new NotFoundException("Invoice not found");
    this.scope.assertBranch(actor, invoice.branchId);
    if (invoice.voided) throw new BadRequestException("Voided invoices cannot receive payments");

    try {
      const result = await withNumberRetry(() => this.prisma.$transaction(async (tx) => {
        await lockNumberSequence(tx, `PAY:${actor.companyId}`);
        if (dto.idempotencyKey) {
          const existing = await tx.payment.findUnique({ where: { idempotencyKey: dto.idempotencyKey } });
          if (existing) return { payment: existing, duplicate: true };
        }

        await tx.$queryRaw`SELECT id FROM "Invoice" WHERE id = ${invoiceId} FOR UPDATE`;

        const fresh = await tx.invoice.findUniqueOrThrow({
          where: { id: invoiceId },
          include: { payments: true, salesOrder: { include: { items: true } } },
        });
        const total = fresh.salesOrder
          ? fresh.salesOrder.items.reduce((sum, item) => sum + item.quantity * Number(item.unitPrice), 0)
          : 0;
        const paid = postedPaid(fresh);
        if (dto.amount > total - paid) {
          throw new BadRequestException(`Payment exceeds the balance (${(total - paid).toFixed(2)})`);
        }

        const last = await tx.payment.findFirst({
          where: { companyId: actor.companyId },
          orderBy: { number: "desc" },
          select: { number: true },
        });
        const next = last ? Number(last.number.split("-").pop()) + 1 : 1;
        const number = `PAY-2026-${String(next).padStart(4, "0")}`;

        const payment = await tx.payment.create({
          data: {
            companyId: actor.companyId,
            invoiceId,
            number,
            amount: dto.amount,
            method: dto.method,
            reference: dto.reference,
            status: "Posted",
            paidAt: dto.paidAt ? new Date(dto.paidAt) : new Date(),
            recordedById: actor.id,
            idempotencyKey: dto.idempotencyKey,
          },
        });
        return { payment, duplicate: false };
      }));

      if (!result.duplicate) {
        await this.audit.log({
          actorId: actor.id,
          branchId: invoice.branchId,
          action: "payment.recorded",
          entityType: "Payment",
          entityId: result.payment.id,
          metadata: { number: result.payment.number, invoice: invoice.number, amount: dto.amount },
        });
      }

      const refreshed = await this.getInvoice(invoiceId, actor);
      return { payment: { id: result.payment.id, number: result.payment.number, duplicate: result.duplicate }, invoice: refreshed };
    } catch (error) {
      if (dto.idempotencyKey && error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        const existing = await this.prisma.payment.findUnique({ where: { idempotencyKey: dto.idempotencyKey } });
        if (existing) return { payment: { id: existing.id, number: existing.number, duplicate: true }, invoice: await this.getInvoice(invoiceId, actor) };
      }
      throw error;
    }
  }

  async listPayments(query: PaymentQueryDto, actor: AuthUser) {
    const companyWide = await this.scope.isCompanyWide(actor.companyId, actor.branchIds);
    const where: Prisma.PaymentWhereInput = {
      companyId: actor.companyId,
      ...(companyWide ? {} : { invoice: { branchId: { in: actor.branchIds } } }),
    };
    if (query.status) where.status = query.status;
    if (query.invoice) where.invoice = { ...(where.invoice as object), number: query.invoice };

    const [items, total] = await this.prisma.$transaction([
      this.prisma.payment.findMany({
        where,
        include: { invoice: { include: { customer: true } } },
        orderBy: { paidAt: "desc" },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      this.prisma.payment.count({ where }),
    ]);

    return {
      items: items.map((payment) => ({
        id: payment.id,
        number: payment.number,
        invoice: { id: payment.invoice.id, number: payment.invoice.number, customer: payment.invoice.customer.name },
        amount: Number(payment.amount),
        method: payment.method,
        reference: payment.reference,
        status: payment.status,
        paidAt: payment.paidAt,
      })),
      total,
      page: query.page,
      pageSize: query.pageSize,
    };
  }
}
