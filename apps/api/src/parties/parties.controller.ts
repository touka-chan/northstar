import { Body, Controller, Get, Param, Patch, Post } from "@nestjs/common";
import { PartiesService } from "./parties.service";
import { RequirePermissions } from "../common/decorators/require-permissions.decorator";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import type { AuthUser } from "../common/auth-user";
import { CreatePartyDto, UpdatePartyDto } from "./dto/party.dto";

@Controller("suppliers")
export class SuppliersController {
  constructor(private readonly parties: PartiesService) {}

  @Get()
  @RequirePermissions("supplier.read")
  list(@CurrentUser() user: AuthUser) {
    return this.parties.listSuppliers(user);
  }

  @Post()
  @RequirePermissions("supplier.create")
  create(@Body() dto: CreatePartyDto, @CurrentUser() user: AuthUser) {
    return this.parties.createSupplier(dto, user);
  }

  @Patch(":id")
  @RequirePermissions("supplier.create")
  update(@Param("id") id: string, @Body() dto: UpdatePartyDto, @CurrentUser() user: AuthUser) {
    return this.parties.updateSupplier(id, dto, user);
  }
}

@Controller("customers")
export class CustomersController {
  constructor(private readonly parties: PartiesService) {}

  @Get()
  @RequirePermissions("customer.read")
  list(@CurrentUser() user: AuthUser) {
    return this.parties.listCustomers(user);
  }

  @Post()
  @RequirePermissions("customer.create")
  create(@Body() dto: CreatePartyDto, @CurrentUser() user: AuthUser) {
    return this.parties.createCustomer(dto, user);
  }

  @Patch(":id")
  @RequirePermissions("customer.create")
  update(@Param("id") id: string, @Body() dto: UpdatePartyDto, @CurrentUser() user: AuthUser) {
    return this.parties.updateCustomer(id, dto, user);
  }
}
