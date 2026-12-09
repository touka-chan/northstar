import { Body, Controller, Get, Param, Post, Query } from "@nestjs/common";
import { SalesService } from "./sales.service";
import { RequirePermissions } from "../common/decorators/require-permissions.decorator";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import type { AuthUser } from "../common/auth-user";
import { DispatchDto, CreateSalesOrderDto, SoQueryDto } from "./dto/sales.dto";

@Controller("sales-orders")
export class SalesOrdersController {
  constructor(private readonly sales: SalesService) {}

  @Get()
  @RequirePermissions("sales_order.read")
  list(@Query() query: SoQueryDto, @CurrentUser() actor: AuthUser) {
    return this.sales.list(query, actor);
  }

  @Get(":id")
  @RequirePermissions("sales_order.read")
  get(@Param("id") id: string, @CurrentUser() actor: AuthUser) {
    return this.sales.get(id, actor);
  }

  @Post()
  @RequirePermissions("sales_order.create")
  create(@Body() dto: CreateSalesOrderDto, @CurrentUser() actor: AuthUser) {
    return this.sales.create(dto, actor);
  }

  @Post(":id/confirm")
  @RequirePermissions("sales_order.create")
  confirm(@Param("id") id: string, @CurrentUser() actor: AuthUser) {
    return this.sales.confirm(id, actor);
  }

  @Post(":id/cancel")
  @RequirePermissions("sales_order.create")
  cancel(@Param("id") id: string, @CurrentUser() actor: AuthUser) {
    return this.sales.cancel(id, actor);
  }

  @Post(":id/dispatch")
  @RequirePermissions("sales_order.dispatch")
  dispatch(@Param("id") id: string, @Body() dto: DispatchDto, @CurrentUser() actor: AuthUser) {
    return this.sales.dispatch(id, dto, actor);
  }
}
