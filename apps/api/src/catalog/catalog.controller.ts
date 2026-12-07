import { Body, Controller, Get, Param, Patch, Post, Query } from "@nestjs/common";
import { CatalogService } from "./catalog.service";
import { RequirePermissions } from "../common/decorators/require-permissions.decorator";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import type { AuthUser } from "../common/auth-user";
import {
  CreateCategoryDto,
  CreateProductDto,
  CreateUnitDto,
  ProductQueryDto,
  UpdateProductDto,
} from "./dto/catalog.dto";

@Controller("products")
export class ProductsController {
  constructor(private readonly catalog: CatalogService) {}

  @Get()
  @RequirePermissions("product.read")
  list(@Query() query: ProductQueryDto, @CurrentUser() user: AuthUser) {
    return this.catalog.listProducts(query, user);
  }

  @Get(":id")
  @RequirePermissions("product.read")
  get(@Param("id") id: string, @CurrentUser() user: AuthUser) {
    return this.catalog.getProduct(id, user);
  }

  @Post()
  @RequirePermissions("product.create")
  create(@Body() dto: CreateProductDto, @CurrentUser() user: AuthUser) {
    return this.catalog.createProduct(dto, user);
  }

  @Patch(":id")
  @RequirePermissions("product.create")
  update(@Param("id") id: string, @Body() dto: UpdateProductDto, @CurrentUser() user: AuthUser) {
    return this.catalog.updateProduct(id, dto, user);
  }
}

@Controller()
export class CatalogController {
  constructor(private readonly catalog: CatalogService) {}

  @Get("categories")
  @RequirePermissions("product.read")
  categories(@CurrentUser() user: AuthUser) {
    return this.catalog.listCategories(user);
  }

  @Post("categories")
  @RequirePermissions("product.create")
  createCategory(@Body() dto: CreateCategoryDto, @CurrentUser() user: AuthUser) {
    return this.catalog.createCategory(dto, user);
  }

  @Get("units")
  @RequirePermissions("product.read")
  units(@CurrentUser() user: AuthUser) {
    return this.catalog.listUnits(user);
  }

  @Post("units")
  @RequirePermissions("product.create")
  createUnit(@Body() dto: CreateUnitDto, @CurrentUser() user: AuthUser) {
    return this.catalog.createUnit(dto, user);
  }
}
