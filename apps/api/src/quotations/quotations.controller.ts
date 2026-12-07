import { Body, Controller, Get, Param, Patch, Post, Query } from "@nestjs/common";
import { QuotationsService } from "./quotations.service";
import { RequirePermissions } from "../common/decorators/require-permissions.decorator";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import type { AuthUser } from "../common/auth-user";
import { CreateQuotationDto, QuotationQueryDto, UpdateQuotationStatusDto } from "./dto/quotation.dto";

@Controller("quotations")
export class QuotationsController {
  constructor(private readonly quotations: QuotationsService) {}

  @Get()
  @RequirePermissions("quotation.read")
  list(@Query() query: QuotationQueryDto, @CurrentUser() actor: AuthUser) {
    return this.quotations.list(query, actor);
  }

  @Get(":id")
  @RequirePermissions("quotation.read")
  get(@Param("id") id: string, @CurrentUser() actor: AuthUser) {
    return this.quotations.get(id, actor);
  }

  @Post()
  @RequirePermissions("sales_order.create")
  create(@Body() dto: CreateQuotationDto, @CurrentUser() actor: AuthUser) {
    return this.quotations.create(dto, actor);
  }

  @Patch(":id/status")
  @RequirePermissions("sales_order.create")
  setStatus(@Param("id") id: string, @Body() dto: UpdateQuotationStatusDto, @CurrentUser() actor: AuthUser) {
    return this.quotations.setStatus(id, dto, actor);
  }
}
