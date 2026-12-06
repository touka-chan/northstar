import { BadRequestException, Injectable, Logger, UnauthorizedException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { JwtService } from "@nestjs/jwt";
import { createHash, randomBytes } from "node:crypto";
import { PrismaService } from "../prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import { BranchScopeService } from "../common/common.module";
import type { AuthUser } from "../common/auth-user";
import { hashPassword, verifyPassword } from "./password";
import { LoginDto } from "./dto/login.dto";

function expiryFrom(value: string): Date {
  const match = /^(\d+)([smhd])$/.exec(value);
  const amount = match ? Number(match[1]) : 8;
  const unit = (match?.[2] ?? "h") as "s" | "m" | "h" | "d";
  const ms = { s: 1_000, m: 60_000, h: 3_600_000, d: 86_400_000 }[unit];
  return new Date(Date.now() + amount * ms);
}

const sha256 = (value: string): string => createHash("sha256").update(value).digest("hex");

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly audit: AuditService,
    private readonly scope: BranchScopeService
  ) {}

  async login(dto: LoginDto, meta: { ip?: string; userAgent?: string }) {
    const email = dto.email.trim().toLowerCase();
    const user = await this.prisma.user.findUnique({
      where: { email },
      include: {
        roles: { include: { role: { include: { permissions: { include: { permission: true } } } } } },
        branchAccess: { include: { branch: true } },
        employee: true,
      },
    });

    if (!user || user.status !== "Active") {
      await this.audit.log({
        action: "auth.login",
        entityType: "User",
        outcome: "Denied",
        metadata: { email, reason: "unknown_or_inactive" },
      });
      throw new UnauthorizedException("Invalid email or password");
    }

    const valid = await verifyPassword(dto.password, user.passwordHash);
    if (!valid) {
      await this.audit.log({
        actorId: user.id,
        action: "auth.login",
        entityType: "User",
        entityId: user.id,
        outcome: "Denied",
        metadata: { reason: "bad_password" },
      });
      throw new UnauthorizedException("Invalid email or password");
    }

    const expiresIn = this.config.get<string>("JWT_EXPIRES_IN", "8h");
    const expiresAt = expiryFrom(expiresIn);
    const session = await this.prisma.session.create({
      data: { userId: user.id, expiresAt, ip: meta.ip, userAgent: meta.userAgent },
    });
    await this.prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });

    const accessToken = await this.jwt.signAsync({ sub: user.id, sid: session.id });
    const companyWide = await this.scope.isCompanyWide(
      user.companyId,
      user.branchAccess.map((entry) => entry.branchId)
    );

    await this.audit.log({
      actorId: user.id,
      action: "auth.login",
      entityType: "User",
      entityId: user.id,
      metadata: { sessionId: session.id },
    });

    return {
      accessToken,
      tokenType: "Bearer",
      expiresAt,
      user: {
        id: user.id,
        email: user.email,
        name: user.employee ? `${user.employee.firstName} ${user.employee.lastName}` : user.email,
        roles: user.roles.map((entry) => entry.role.name),
        branches: user.branchAccess.map((entry) => ({
          id: entry.branch.id,
          code: entry.branch.code,
          name: entry.branch.name,
        })),
        permissions: [
          ...new Set(user.roles.flatMap((entry) => entry.role.permissions.map((rp) => rp.permission.code))),
        ],
        companyWide,
      },
    };
  }

  async logout(user: AuthUser) {
    await this.prisma.session.update({
      where: { id: user.sessionId },
      data: { revokedAt: new Date() },
    });
    await this.audit.log({
      actorId: user.id,
      action: "auth.logout",
      entityType: "Session",
      entityId: user.sessionId,
    });
    return { ok: true };
  }

  async me(user: AuthUser) {
    const record = await this.prisma.user.findUnique({
      where: { id: user.id },
      include: {
        roles: { include: { role: true } },
        branchAccess: { include: { branch: true } },
        employee: true,
      },
    });
    if (!record) throw new UnauthorizedException("Account not found");

    const companyWide = await this.scope.isCompanyWide(
      record.companyId,
      record.branchAccess.map((entry) => entry.branchId)
    );

    return {
      id: record.id,
      email: record.email,
      name: record.employee ? `${record.employee.firstName} ${record.employee.lastName}` : record.email,
      roles: record.roles.map((entry) => entry.role.name),
      permissions: user.permissions,
      branches: record.branchAccess.map((entry) => ({
        id: entry.branch.id,
        code: entry.branch.code,
        name: entry.branch.name,
      })),
      companyWide,
    };
  }

  async forgotPassword(email: string) {
    const user = await this.prisma.user.findUnique({ where: { email: email.trim().toLowerCase() } });
    if (user && user.status === "Active") {
      const token = randomBytes(32).toString("hex");
      await this.prisma.passwordResetToken.create({
        data: {
          userId: user.id,
          tokenHash: sha256(token),
          expiresAt: new Date(Date.now() + 30 * 60_000),
        },
      });
      // No mail provider in the foundation yet: the token is logged locally.
      this.logger.log(`Password reset token for ${user.email}: ${token}`);
      await this.audit.log({
        actorId: user.id,
        action: "auth.password_reset_requested",
        entityType: "User",
        entityId: user.id,
      });
    }
    // Same answer whether or not the account exists (no enumeration).
    return { ok: true, message: "If the account exists, a reset link has been sent." };
  }

  async resetPassword(token: string, password: string) {
    const record = await this.prisma.passwordResetToken.findUnique({ where: { tokenHash: sha256(token) } });
    if (!record || record.usedAt || record.expiresAt < new Date()) {
      throw new BadRequestException("Invalid or expired reset token");
    }
    const passwordHash = await hashPassword(password);
    await this.prisma.$transaction([
      this.prisma.user.update({ where: { id: record.userId }, data: { passwordHash } }),
      this.prisma.passwordResetToken.update({ where: { id: record.id }, data: { usedAt: new Date() } }),
      this.prisma.session.updateMany({
        where: { userId: record.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);
    await this.audit.log({
      actorId: record.userId,
      action: "auth.password_reset",
      entityType: "User",
      entityId: record.userId,
    });
    return { ok: true };
  }
}
