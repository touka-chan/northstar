import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { randomBytes } from "node:crypto";
import { PrismaService } from "../prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import { BranchScopeService } from "../common/common.module";
import type { AuthUser } from "../common/auth-user";
import { hashPassword } from "../auth/password";
import { CreateEmployeeDto, EmployeeQueryDto, UpdateEmployeeDto } from "./dto/employee.dto";

const EMPLOYEE_INCLUDE = {
  branch: true,
  user: { include: { roles: { include: { role: true } } } },
} satisfies Prisma.EmployeeInclude;

type EmployeeWithRefs = Prisma.EmployeeGetPayload<{ include: typeof EMPLOYEE_INCLUDE }>;

const toEmployee = (employee: EmployeeWithRefs) => ({
  id: employee.id,
  employeeNo: employee.employeeNo,
  firstName: employee.firstName,
  lastName: employee.lastName,
  name: `${employee.firstName} ${employee.lastName}`,
  department: employee.department,
  position: employee.position,
  status: employee.status,
  hireDate: employee.hireDate,
  branch: { id: employee.branch.id, code: employee.branch.code, name: employee.branch.name },
  account: employee.user
    ? {
        id: employee.user.id,
        email: employee.user.email,
        role: employee.user.roles[0]?.role.name ?? null,
      }
    : null,
});

const temporaryPassword = (): string => randomBytes(6).toString("base64url");

@Injectable()
export class HrService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly scope: BranchScopeService
  ) {}

  async list(query: EmployeeQueryDto, actor: AuthUser) {
    const companyWide = await this.scope.isCompanyWide(actor.companyId, actor.branchIds);
    const where: Prisma.EmployeeWhereInput = { companyId: actor.companyId };

    if (query.branch) {
      const branch = await this.prisma.branch.findFirst({
        where: { companyId: actor.companyId, code: query.branch },
      });
      if (!branch) throw new NotFoundException("Branch not found");
      this.scope.assertBranch(actor, branch.id);
      where.branchId = branch.id;
    } else if (!companyWide) {
      where.branchId = { in: actor.branchIds };
    }

    if (query.department) where.department = query.department;
    if (query.status) where.status = query.status;
    if (query.search) {
      where.OR = [
        { firstName: { contains: query.search, mode: "insensitive" } },
        { lastName: { contains: query.search, mode: "insensitive" } },
        { employeeNo: { contains: query.search, mode: "insensitive" } },
      ];
    }

    const [items, total] = await this.prisma.$transaction([
      this.prisma.employee.findMany({
        where,
        include: EMPLOYEE_INCLUDE,
        orderBy: { employeeNo: "asc" },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      this.prisma.employee.count({ where }),
    ]);

    return { items: items.map(toEmployee), total, page: query.page, pageSize: query.pageSize };
  }

  async get(id: string, actor: AuthUser) {
    const employee = await this.prisma.employee.findFirst({
      where: { id, companyId: actor.companyId },
      include: EMPLOYEE_INCLUDE,
    });
    if (!employee) throw new NotFoundException("Employee not found");
    this.scope.assertBranch(actor, employee.branchId);
    return toEmployee(employee);
  }

  async create(dto: CreateEmployeeDto, actor: AuthUser) {
    await this.scope.assertBranch(actor, dto.branchId);

    let password: string | undefined;
    let passwordHash: string | undefined;
    if (dto.email) {
      if (!dto.roleId) throw new BadRequestException("A role is required when creating a login account");
      if (!actor.permissions.includes("user.manage")) {
        throw new ForbiddenException("user.manage is required to create login accounts");
      }
      const role = await this.prisma.role.findFirst({ where: { id: dto.roleId, companyId: actor.companyId } });
      if (!role) throw new BadRequestException("Unknown role");
      password = temporaryPassword();
      passwordHash = await hashPassword(password);
    }

    try {
      const result = await this.prisma.$transaction(async (tx) => {
        const user = dto.email
          ? await tx.user.create({
              data: {
                companyId: actor.companyId,
                email: dto.email.toLowerCase(),
                passwordHash: passwordHash!,
                roles: { create: [{ roleId: dto.roleId! }] },
                branchAccess: { create: [{ branchId: dto.branchId }] },
              },
            })
          : null;
        const employee = await tx.employee.create({
          data: {
            companyId: actor.companyId,
            userId: user?.id,
            branchId: dto.branchId,
            employeeNo: dto.employeeNo.trim().toUpperCase(),
            firstName: dto.firstName.trim(),
            lastName: dto.lastName.trim(),
            department: dto.department?.trim(),
            position: dto.position?.trim(),
            status: dto.status ?? "Active",
            hireDate: dto.hireDate ? new Date(dto.hireDate) : undefined,
          },
          include: EMPLOYEE_INCLUDE,
        });
        await this.audit.log(
          {
            actorId: actor.id,
            branchId: dto.branchId,
            action: "employee.created",
            entityType: "Employee",
            entityId: employee.id,
            metadata: {
              employeeNo: employee.employeeNo,
              accountCreated: Boolean(user),
            },
          },
          tx
        );
        return { employee, user };
      });

      return {
        ...toEmployee(result.employee),
        accountCreated: result.user ? { email: result.user.email, temporaryPassword: password } : undefined,
      };
    } catch (error) {
      this.handleUnique(error);
      throw error;
    }
  }

  async update(id: string, dto: UpdateEmployeeDto, actor: AuthUser) {
    const existing = await this.prisma.employee.findFirst({ where: { id, companyId: actor.companyId } });
    if (!existing) throw new NotFoundException("Employee not found");
    this.scope.assertBranch(actor, existing.branchId);
    if (dto.branchId) await this.scope.assertBranch(actor, dto.branchId);

    const employee = await this.prisma.employee.update({
      where: { id },
      data: {
        firstName: dto.firstName?.trim(),
        lastName: dto.lastName?.trim(),
        branchId: dto.branchId,
        department: dto.department?.trim(),
        position: dto.position?.trim(),
        status: dto.status,
        hireDate: dto.hireDate ? new Date(dto.hireDate) : undefined,
      },
      include: EMPLOYEE_INCLUDE,
    });

    await this.audit.log({
      actorId: actor.id,
      branchId: employee.branchId,
      action: "employee.updated",
      entityType: "Employee",
      entityId: employee.id,
      metadata: { employeeNo: employee.employeeNo, fields: Object.keys(dto) },
    });
    return toEmployee(employee);
  }

  private handleUnique(error: unknown) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new ConflictException("Employee number or email already exists");
    }
  }
}
