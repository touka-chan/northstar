import { Controller, Get, Query } from "@nestjs/common";
import { ReportsService } from "./reports.service";
import { RequirePermissions } from "../common/decorators/require-permissions.decorator";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import type { AuthUser } from "../common/auth-user";
import { ReportQueryDto } from "./dto/report.dto";

@Controller("reports")
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Get("sales")
  @RequirePermissions("report.read")
  sales(@Query() query: ReportQueryDto, @CurrentUser() actor: AuthUser) {
    return this.reports.sales(query, actor);
  }

  @Get("inventory")
  @RequirePermissions("report.read")
  inventory(@Query() query: ReportQueryDto, @CurrentUser() actor: AuthUser) {
    return this.reports.inventory(query, actor);
  }

  @Get("purchasing")
  @RequirePermissions("report.read")
  purchasing(@Query() query: ReportQueryDto, @CurrentUser() actor: AuthUser) {
    return this.reports.purchasing(query, actor);
  }

  @Get("products")
  @RequirePermissions("report.read")
  products(@Query() query: ReportQueryDto, @CurrentUser() actor: AuthUser) {
    return this.reports.products(query, actor);
  }
}
