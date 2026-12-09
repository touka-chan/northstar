import { Module } from "@nestjs/common";
import { PurchaseOrdersController, GoodsReceiptsController } from "./purchasing.controller";
import { PurchasingService } from "./purchasing.service";

@Module({
  controllers: [PurchaseOrdersController, GoodsReceiptsController],
  providers: [PurchasingService],
})
export class PurchasingModule {}
