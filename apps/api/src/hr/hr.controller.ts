import { Body, Controller, Get, Param, Patch, Post, Query } from "@nestjs/common";
import { HrService } from "./hr.service";
import { RequirePermissions } from "../common/decorators/require-permissions.decorator";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import type { AuthUser } from "../common/auth-user";
import { CreateEmployeeDto, EmployeeQueryDto, UpdateEmployeeDto } from "./dto/employee.dto";

@Controller("employees")
export class EmployeesController {
  constructor(private readonly hr: HrService) {}

  @Get()
  @RequirePermissions("employee.read")
  list(@Query() query: EmployeeQueryDto, @CurrentUser() actor: AuthUser) {
    return this.hr.list(query, actor);
  }

  @Get(":id")
  @RequirePermissions("employee.read")
  get(@Param("id") id: string, @CurrentUser() actor: AuthUser) {
    return this.hr.get(id, actor);
  }

  @Post()
  @RequirePermissions("employee.manage")
  create(@Body() dto: CreateEmployeeDto, @CurrentUser() actor: AuthUser) {
    return this.hr.create(dto, actor);
  }

  @Patch(":id")
  @RequirePermissions("employee.manage")
  update(@Param("id") id: string, @Body() dto: UpdateEmployeeDto, @CurrentUser() actor: AuthUser) {
    return this.hr.update(id, dto, actor);
  }
}
