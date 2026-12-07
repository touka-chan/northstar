import { Body, Controller, Get, Param, Post, Query } from "@nestjs/common";
import { FinanceService } from "./finance.service";
import { RequirePermissions } from "../common/decorators/require-permissions.decorator";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import type { AuthUser } from "../common/auth-user";
import { InvoiceQueryDto, PaymentDto, PaymentQueryDto } from "./dto/finance.dto";

@Controller("invoices")
export class InvoicesController {
  constructor(private readonly finance: FinanceService) {}

  @Get()
  @RequirePermissions("invoice.read")
  list(@Query() query: InvoiceQueryDto, @CurrentUser() actor: AuthUser) {
    return this.finance.listInvoices(query, actor);
  }

  @Get(":id")
  @RequirePermissions("invoice.read")
  get(@Param("id") id: string, @CurrentUser() actor: AuthUser) {
    return this.finance.getInvoice(id, actor);
  }

  @Post(":id/payments")
  @RequirePermissions("payment.record")
  pay(@Param("id") id: string, @Body() dto: PaymentDto, @CurrentUser() actor: AuthUser) {
    return this.finance.recordPayment(id, dto, actor);
  }
}

@Controller("payments")
export class PaymentsController {
  constructor(private readonly finance: FinanceService) {}

  @Get()
  @RequirePermissions("payment.read")
  list(@Query() query: PaymentQueryDto, @CurrentUser() actor: AuthUser) {
    return this.finance.listPayments(query, actor);
  }
}
