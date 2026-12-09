import { ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import type { AuthUser } from "../common/auth-user";
import { CreatePartyDto, UpdatePartyDto } from "./dto/party.dto";

const clean = (dto: CreatePartyDto) => ({
  code: dto.code.trim().toUpperCase(),
  name: dto.name.trim(),
  contactPerson: dto.contactPerson?.trim() || undefined,
  phone: dto.phone?.trim() || undefined,
  email: dto.email?.trim() || undefined,
  address: dto.address?.trim() || undefined,
  terms: dto.terms?.trim() || undefined,
  status: dto.status ?? "Active",
});

const patch = (dto: UpdatePartyDto) => ({
  name: dto.name?.trim(),
  contactPerson: dto.contactPerson?.trim(),
  phone: dto.phone?.trim(),
  email: dto.email?.trim(),
  address: dto.address?.trim(),
  terms: dto.terms?.trim(),
  status: dto.status,
});

@Injectable()
export class PartiesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService
  ) {}

  listSuppliers(user: AuthUser) {
    return this.prisma.supplier.findMany({ where: { companyId: user.companyId }, orderBy: { code: "asc" } });
  }

  async createSupplier(dto: CreatePartyDto, user: AuthUser) {
    try {
      const supplier = await this.prisma.supplier.create({ data: { companyId: user.companyId, ...clean(dto) } });
      await this.audit.log({ actorId: user.id, action: "supplier.created", entityType: "Supplier", entityId: supplier.id, metadata: { code: supplier.code } });
      return supplier;
    } catch (error) {
      this.handleUnique(error, dto.code);
      throw error;
    }
  }

  async updateSupplier(id: string, dto: UpdatePartyDto, user: AuthUser) {
    const existing = await this.prisma.supplier.findFirst({ where: { id, companyId: user.companyId } });
    if (!existing) throw new NotFoundException("Supplier not found");
    const supplier = await this.prisma.supplier.update({ where: { id }, data: patch(dto) });
    await this.audit.log({ actorId: user.id, action: "supplier.updated", entityType: "Supplier", entityId: supplier.id, metadata: { code: supplier.code, fields: Object.keys(dto) } });
    return supplier;
  }

  listCustomers(user: AuthUser) {
    return this.prisma.customer.findMany({ where: { companyId: user.companyId }, orderBy: { code: "asc" } });
  }

  async createCustomer(dto: CreatePartyDto, user: AuthUser) {
    try {
      const customer = await this.prisma.customer.create({ data: { companyId: user.companyId, ...clean(dto) } });
      await this.audit.log({ actorId: user.id, action: "customer.created", entityType: "Customer", entityId: customer.id, metadata: { code: customer.code } });
      return customer;
    } catch (error) {
      this.handleUnique(error, dto.code);
      throw error;
    }
  }

  async updateCustomer(id: string, dto: UpdatePartyDto, user: AuthUser) {
    const existing = await this.prisma.customer.findFirst({ where: { id, companyId: user.companyId } });
    if (!existing) throw new NotFoundException("Customer not found");
    const customer = await this.prisma.customer.update({ where: { id }, data: patch(dto) });
    await this.audit.log({ actorId: user.id, action: "customer.updated", entityType: "Customer", entityId: customer.id, metadata: { code: customer.code, fields: Object.keys(dto) } });
    return customer;
  }

  private handleUnique(error: unknown, value: string) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new ConflictException(`${value} already exists`);
    }
  }
}
