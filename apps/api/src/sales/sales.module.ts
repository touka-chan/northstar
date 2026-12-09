import { Module } from "@nestjs/common";
import { SalesOrdersController } from "./sales.controller";
import { SalesService } from "./sales.service";

@Module({
  controllers: [SalesOrdersController],
  providers: [SalesService],
})
export class SalesModule {}
