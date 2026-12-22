import { Body, Controller, Get, Param, Patch, Post, Query } from "@nestjs/common";
import { TransfersService } from "./transfers.service";
import { CountsService } from "./counts.service";
import { RequirePermissions } from "../common/decorators/require-permissions.decorator";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import type { AuthUser } from "../common/auth-user";
import { BranchFilterDto } from "../common/dto/branch-filter.dto";
import {
  CreateCountDto,
  CreateTransferDto,
  PostingKeyDto,
  ReceiveTransferDto,
  SaveCountLinesDto,
  TransferQueryDto,
} from "./dto/stock.dto";

@Controller("transfers")
export class TransfersController {
  constructor(private readonly transfers: TransfersService) {}

  @Get()
  @RequirePermissions("transfer.read")
  list(@Query() query: TransferQueryDto, @CurrentUser() actor: AuthUser) {
    return this.transfers.list(query, actor);
  }

  @Get(":id")
  @RequirePermissions("transfer.read")
  get(@Param("id") id: string, @CurrentUser() actor: AuthUser) {
    return this.transfers.get(id, actor);
  }

  @Post()
  @RequirePermissions("transfer.manage")
  create(@Body() dto: CreateTransferDto, @CurrentUser() actor: AuthUser) {
    return this.transfers.create(dto, actor);
  }

  @Post(":id/approve")
  @RequirePermissions("transfer.manage")
  approve(@Param("id") id: string, @CurrentUser() actor: AuthUser) {
    return this.transfers.approve(id, actor);
  }

  @Post(":id/dispatch")
  @RequirePermissions("transfer.manage")
  dispatch(@Param("id") id: string, @Body() dto: PostingKeyDto, @CurrentUser() actor: AuthUser) {
    return this.transfers.dispatch(id, dto, actor);
  }

  @Post(":id/receive")
  @RequirePermissions("transfer.manage")
  receive(@Param("id") id: string, @Body() dto: ReceiveTransferDto, @CurrentUser() actor: AuthUser) {
    return this.transfers.receive(id, dto, actor);
  }
}

@Controller("stock-counts")
export class CountsController {
  constructor(private readonly counts: CountsService) {}

  @Get()
  @RequirePermissions("stock_count.read")
  list(@CurrentUser() actor: AuthUser, @Query() query: BranchFilterDto) {
    return this.counts.list(actor, query.branch);
  }

  @Get(":id")
  @RequirePermissions("stock_count.read")
  get(@Param("id") id: string, @CurrentUser() actor: AuthUser) {
    return this.counts.get(id, actor);
  }

  @Post()
  @RequirePermissions("inventory.adjust")
  create(@Body() dto: CreateCountDto, @CurrentUser() actor: AuthUser) {
    return this.counts.create(dto, actor);
  }

  @Patch(":id")
  @RequirePermissions("inventory.adjust")
  save(@Param("id") id: string, @Body() dto: SaveCountLinesDto, @CurrentUser() actor: AuthUser) {
    return this.counts.saveLines(id, dto, actor);
  }

  @Post(":id/approve")
  @RequirePermissions("inventory.adjust")
  approve(@Param("id") id: string, @CurrentUser() actor: AuthUser) {
    return this.counts.approve(id, actor);
  }

  @Post(":id/post")
  @RequirePermissions("inventory.adjust")
  post(@Param("id") id: string, @Body() dto: PostingKeyDto, @CurrentUser() actor: AuthUser) {
    return this.counts.post(id, dto, actor);
  }
}
