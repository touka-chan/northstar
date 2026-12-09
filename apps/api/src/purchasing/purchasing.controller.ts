import { Body, Controller, Get, Param, Post, Query } from "@nestjs/common";
import { PurchasingService } from "./purchasing.service";
import { RequirePermissions } from "../common/decorators/require-permissions.decorator";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import type { AuthUser } from "../common/auth-user";
import { CreatePurchaseOrderDto, PoQueryDto, PostReceiptDto, ReceiptQueryDto } from "./dto/purchasing.dto";

@Controller("purchase-orders")
export class PurchaseOrdersController {
  constructor(private readonly purchasing: PurchasingService) {}

  @Get()
  @RequirePermissions("purchase_order.read")
  list(@Query() query: PoQueryDto, @CurrentUser() actor: AuthUser) {
    return this.purchasing.list(query, actor);
  }

  @Get(":id")
  @RequirePermissions("purchase_order.read")
  get(@Param("id") id: string, @CurrentUser() actor: AuthUser) {
    return this.purchasing.get(id, actor);
  }

  @Post()
  @RequirePermissions("purchase_order.create")
  create(@Body() dto: CreatePurchaseOrderDto, @CurrentUser() actor: AuthUser) {
    return this.purchasing.create(dto, actor);
  }

  @Post(":id/submit")
  @RequirePermissions("purchase_order.create")
  submit(@Param("id") id: string, @CurrentUser() actor: AuthUser) {
    return this.purchasing.submit(id, actor);
  }

  @Post(":id/approve")
  @RequirePermissions("purchase_order.approve")
  approve(@Param("id") id: string, @CurrentUser() actor: AuthUser) {
    return this.purchasing.approve(id, actor);
  }

  @Post(":id/reject")
  @RequirePermissions("purchase_order.approve")
  reject(@Param("id") id: string, @CurrentUser() actor: AuthUser) {
    return this.purchasing.reject(id, actor);
  }

  @Post(":id/receipts")
  @RequirePermissions("goods_receipt.post")
  receive(@Param("id") id: string, @Body() dto: PostReceiptDto, @CurrentUser() actor: AuthUser) {
    return this.purchasing.receive(id, dto, actor);
  }
}

@Controller("goods-receipts")
export class GoodsReceiptsController {
  constructor(private readonly purchasing: PurchasingService) {}

  @Get()
  @RequirePermissions("goods_receipt.read")
  list(@Query() query: ReceiptQueryDto, @CurrentUser() actor: AuthUser) {
    return this.purchasing.listReceipts(query, actor);
  }

  @Get(":id")
  @RequirePermissions("goods_receipt.read")
  get(@Param("id") id: string, @CurrentUser() actor: AuthUser) {
    return this.purchasing.getReceipt(id, actor);
  }
}
