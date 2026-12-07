import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import type { AuthUser } from "../common/auth-user";
import {
  CreateCategoryDto,
  CreateProductDto,
  CreateUnitDto,
  ProductQueryDto,
  UpdateProductDto,
} from "./dto/catalog.dto";

const PRODUCT_INCLUDE = { category: true, uom: true } satisfies Prisma.ProductInclude;
type ProductWithRefs = Prisma.ProductGetPayload<{ include: typeof PRODUCT_INCLUDE }>;

const toProduct = (product: ProductWithRefs) => ({
  id: product.id,
  sku: product.sku,
  name: product.name,
  description: product.description,
  category: product.category ? { id: product.category.id, name: product.category.name } : null,
  uom: product.uom ? { id: product.uom.id, code: product.uom.code, name: product.uom.name } : null,
  sellingPrice: Number(product.sellingPrice),
  purchaseCost: product.purchaseCost === null ? null : Number(product.purchaseCost),
  reorderLevel: product.reorderLevel,
  status: product.status,
  updatedAt: product.updatedAt,
});

@Injectable()
export class CatalogService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService
  ) {}

  /* Products ------------------------------------------------------- */

  async listProducts(query: ProductQueryDto, user: AuthUser) {
    const where: Prisma.ProductWhereInput = { companyId: user.companyId };
    if (query.search) {
      where.OR = [
        { sku: { contains: query.search, mode: "insensitive" } },
        { name: { contains: query.search, mode: "insensitive" } },
      ];
    }
    if (query.categoryId) where.categoryId = query.categoryId;
    if (query.status) where.status = query.status;

    const [items, total] = await this.prisma.$transaction([
      this.prisma.product.findMany({
        where,
        include: PRODUCT_INCLUDE,
        orderBy: { sku: "asc" },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      this.prisma.product.count({ where }),
    ]);

    return { items: items.map(toProduct), total, page: query.page, pageSize: query.pageSize };
  }

  async getProduct(id: string, user: AuthUser) {
    const product = await this.prisma.product.findFirst({
      where: { id, companyId: user.companyId },
      include: PRODUCT_INCLUDE,
    });
    if (!product) throw new NotFoundException("Product not found");
    return toProduct(product);
  }

  async createProduct(dto: CreateProductDto, user: AuthUser) {
    await this.assertRefs(user.companyId, dto.categoryId, dto.uomId);
    try {
      const product = await this.prisma.product.create({
        data: {
          companyId: user.companyId,
          sku: dto.sku.trim().toUpperCase(),
          name: dto.name.trim(),
          description: dto.description?.trim(),
          categoryId: dto.categoryId,
          uomId: dto.uomId,
          sellingPrice: dto.sellingPrice,
          purchaseCost: dto.purchaseCost,
          reorderLevel: dto.reorderLevel ?? 0,
          status: dto.status ?? "Active",
        },
        include: PRODUCT_INCLUDE,
      });
      await this.audit.log({
        actorId: user.id,
        action: "product.created",
        entityType: "Product",
        entityId: product.id,
        metadata: { sku: product.sku },
      });
      return toProduct(product);
    } catch (error) {
      this.handleUnique(error, dto.sku);
      throw error;
    }
  }

  async updateProduct(id: string, dto: UpdateProductDto, user: AuthUser) {
    const existing = await this.prisma.product.findFirst({ where: { id, companyId: user.companyId } });
    if (!existing) throw new NotFoundException("Product not found");
    await this.assertRefs(user.companyId, dto.categoryId, dto.uomId);

    const product = await this.prisma.product.update({
      where: { id },
      data: {
        name: dto.name?.trim(),
        description: dto.description?.trim(),
        categoryId: dto.categoryId,
        uomId: dto.uomId,
        sellingPrice: dto.sellingPrice,
        purchaseCost: dto.purchaseCost,
        reorderLevel: dto.reorderLevel,
        status: dto.status,
      },
      include: PRODUCT_INCLUDE,
    });
    await this.audit.log({
      actorId: user.id,
      action: "product.updated",
      entityType: "Product",
      entityId: product.id,
      metadata: { sku: product.sku, fields: Object.keys(dto) },
    });
    return toProduct(product);
  }

  /* Categories and units ------------------------------------------- */

  listCategories(user: AuthUser) {
    return this.prisma.category.findMany({
      where: { companyId: user.companyId },
      include: { _count: { select: { products: true } } },
      orderBy: { name: "asc" },
    }).then((rows) => rows.map((row) => ({
      id: row.id,
      name: row.name,
      parentId: row.parentId,
      status: row.status,
      products: row._count.products,
    })));
  }

  async createCategory(dto: CreateCategoryDto, user: AuthUser) {
    if (dto.parentId) {
      const parent = await this.prisma.category.findFirst({ where: { id: dto.parentId, companyId: user.companyId } });
      if (!parent) throw new BadRequestException("Parent category not found");
    }
    try {
      const category = await this.prisma.category.create({
        data: { companyId: user.companyId, name: dto.name.trim(), parentId: dto.parentId },
      });
      await this.audit.log({ actorId: user.id, action: "category.created", entityType: "Category", entityId: category.id, metadata: { name: category.name } });
      return category;
    } catch (error) {
      this.handleUnique(error, dto.name);
      throw error;
    }
  }

  listUnits(user: AuthUser) {
    return this.prisma.unitOfMeasure.findMany({
      where: { companyId: user.companyId },
      include: { _count: { select: { products: true } } },
      orderBy: { code: "asc" },
    }).then((rows) => rows.map((row) => ({
      id: row.id,
      code: row.code,
      name: row.name,
      precision: row.precision,
      status: row.status,
      products: row._count.products,
    })));
  }

  async createUnit(dto: CreateUnitDto, user: AuthUser) {
    try {
      const unit = await this.prisma.unitOfMeasure.create({
        data: { companyId: user.companyId, code: dto.code.trim().toUpperCase(), name: dto.name.trim(), precision: dto.precision ?? 0 },
      });
      await this.audit.log({ actorId: user.id, action: "unit.created", entityType: "UnitOfMeasure", entityId: unit.id, metadata: { code: unit.code } });
      return unit;
    } catch (error) {
      this.handleUnique(error, dto.code);
      throw error;
    }
  }

  /* Helpers --------------------------------------------------------- */

  private async assertRefs(companyId: string, categoryId?: string, uomId?: string) {
    if (categoryId) {
      const category = await this.prisma.category.findFirst({ where: { id: categoryId, companyId } });
      if (!category) throw new BadRequestException("Category not found");
    }
    if (uomId) {
      const unit = await this.prisma.unitOfMeasure.findFirst({ where: { id: uomId, companyId } });
      if (!unit) throw new BadRequestException("Unit of measure not found");
    }
  }

  private handleUnique(error: unknown, value: string) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new ConflictException(`${value} already exists`);
    }
  }
}
