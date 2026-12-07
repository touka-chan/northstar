import { Module } from "@nestjs/common";
import { CatalogController, ProductsController } from "./catalog.controller";
import { CatalogService } from "./catalog.service";

@Module({
  controllers: [ProductsController, CatalogController],
  providers: [CatalogService],
})
export class CatalogModule {}
