import { Body, Controller, Get, Post, Query } from "@nestjs/common";
import { InventoryService } from "./inventory.service";
import { RequirePermissions } from "../common/decorators/require-permissions.decorator";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import type { AuthUser } from "../common/auth-user";
import { AdjustmentDto, BalanceQueryDto, MovementQueryDto } from "./dto/inventory.dto";

@Controller("inventory")
export class InventoryController {
  constructor(private readonly inventory: InventoryService) {}

  @Get("balances")
  @RequirePermissions("inventory.read")
  balances(@Query() query: BalanceQueryDto, @CurrentUser() actor: AuthUser) {
    return this.inventory.balances(query, actor);
  }

  @Get("movements")
  @RequirePermissions("inventory.read")
  movements(@Query() query: MovementQueryDto, @CurrentUser() actor: AuthUser) {
    return this.inventory.movements(query, actor);
  }

  @Post("adjustments")
  @RequirePermissions("inventory.adjust")
  adjust(@Body() dto: AdjustmentDto, @CurrentUser() actor: AuthUser) {
    return this.inventory.adjust(dto, actor);
  }
}
