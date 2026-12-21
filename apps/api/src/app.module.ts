import { Module } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import { ConfigModule, ConfigService } from "@nestjs/config";
import { JwtModule } from "@nestjs/jwt";
import { ThrottlerModule } from "@nestjs/throttler";
import { PrismaModule } from "./prisma/prisma.module";
import { CommonModule } from "./common/common.module";
import { AuditModule } from "./audit/audit.module";
import { AuthModule } from "./auth/auth.module";
import { OrgModule } from "./org/org.module";
import { UsersModule } from "./users/users.module";
import { CatalogModule } from "./catalog/catalog.module";
import { PartiesModule } from "./parties/parties.module";
import { HrModule } from "./hr/hr.module";
import { InventoryModule } from "./inventory/inventory.module";
import { PurchasingModule } from "./purchasing/purchasing.module";
import { SalesModule } from "./sales/sales.module";
import { FinanceModule } from "./finance/finance.module";
import { StockModule } from "./stock/stock.module";
import { ReportsModule } from "./reports/reports.module";
import { QuotationsModule } from "./quotations/quotations.module";
import { SettingsModule } from "./settings/settings.module";
import { HealthController } from "./health/health.controller";
import { JwtAuthGuard } from "./common/guards/jwt-auth.guard";
import { PermissionsGuard } from "./common/guards/permissions.guard";
import { ClientIpThrottlerGuard } from "./common/guards/client-ip-throttler.guard";
import { throttleLimit } from "./common/throttle";

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    // 120/min per client and route by default; the e2e harnesses raise it
    // through THROTTLE_LIMIT (tests share one API process), production keeps 120.
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: throttleLimit(process.env.THROTTLE_LIMIT) }]),
    JwtModule.registerAsync({
      global: true,
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const secret = config.get<string>("JWT_SECRET");
        if (!secret) throw new Error("JWT_SECRET is not configured");
        return {
          secret,
          signOptions: { expiresIn: config.get<string>("JWT_EXPIRES_IN", "8h") as `${number}${"s" | "m" | "h" | "d"}` },
        };
      },
    }),
    PrismaModule,
    CommonModule,
    AuditModule,
    AuthModule,
    OrgModule,
    UsersModule,
    CatalogModule,
    PartiesModule,
    HrModule,
    InventoryModule,
    PurchasingModule,
    SalesModule,
    FinanceModule,
    StockModule,
    ReportsModule,
    QuotationsModule,
    SettingsModule,
  ],
  controllers: [HealthController],
  providers: [
    { provide: APP_GUARD, useClass: ClientIpThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: PermissionsGuard },
  ],
})
export class AppModule {}
