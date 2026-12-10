import { Injectable } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import type { AuthUser } from "../common/auth-user";
import type { UpdateSettingsDto } from "./dto/settings.dto";

export const KEY_ALLOW_NEGATIVE = "stock.allowNegative";
export const KEY_OVER_RECEIPT = "stock.overReceiptTolerancePct";

@Injectable()
export class SettingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService
  ) {}

  async get(user: AuthUser) {
    const [company, rows] = await Promise.all([
      this.prisma.company.findUniqueOrThrow({ where: { id: user.companyId } }),
      this.prisma.companySetting.findMany({ where: { companyId: user.companyId } }),
    ]);
    const stored = new Map(rows.map((row) => [row.key, row.value as unknown]));
    const allowNegative = stored.get(KEY_ALLOW_NEGATIVE);
    const tolerance = stored.get(KEY_OVER_RECEIPT);
    return {
      company: {
        displayName: company.displayName,
        legalName: company.legalName,
        address: company.address ?? null,
        baseCurrency: company.baseCurrency,
        timezone: company.timezone,
      },
      stock: {
        allowNegative: typeof allowNegative === "boolean" ? allowNegative : false,
        overReceiptTolerancePct: typeof tolerance === "number" ? tolerance : 0,
      },
    };
  }

  async update(dto: UpdateSettingsDto, user: AuthUser) {
    const current = await this.get(user);
    const changes: Record<string, { from: unknown; to: unknown }> = {};

    const companyData: Prisma.CompanyUpdateInput = {};
    for (const field of ["displayName", "legalName", "address"] as const) {
      const next = dto.company?.[field];
      if (next !== undefined && next !== current.company[field]) {
        companyData[field] = next;
        changes[`company.${field}`] = { from: current.company[field], to: next };
      }
    }

    const settingWrites: { key: string; value: boolean | number }[] = [];
    if (dto.stock?.allowNegative !== undefined && dto.stock.allowNegative !== current.stock.allowNegative) {
      settingWrites.push({ key: KEY_ALLOW_NEGATIVE, value: dto.stock.allowNegative });
      changes[KEY_ALLOW_NEGATIVE] = { from: current.stock.allowNegative, to: dto.stock.allowNegative };
    }
    if (
      dto.stock?.overReceiptTolerancePct !== undefined &&
      dto.stock.overReceiptTolerancePct !== current.stock.overReceiptTolerancePct
    ) {
      settingWrites.push({ key: KEY_OVER_RECEIPT, value: dto.stock.overReceiptTolerancePct });
      changes[KEY_OVER_RECEIPT] = { from: current.stock.overReceiptTolerancePct, to: dto.stock.overReceiptTolerancePct };
    }

    if (Object.keys(changes).length === 0) return current;

    await this.prisma.$transaction(async (tx) => {
      if (Object.keys(companyData).length > 0) {
        await tx.company.update({ where: { id: user.companyId }, data: companyData });
      }
      for (const write of settingWrites) {
        await tx.companySetting.upsert({
          where: { companyId_key: { companyId: user.companyId, key: write.key } },
          create: { companyId: user.companyId, key: write.key, value: write.value, updatedById: user.id },
          update: { value: write.value, updatedById: user.id },
        });
      }
    });

    await this.audit.log({
      actorId: user.id,
      action: "settings.updated",
      entityType: "Settings",
      entityId: user.companyId,
      metadata: { changes } as unknown as Record<string, unknown>,
    });

    return this.get(user);
  }
}
