import { Module } from "@nestjs/common";
import { CustomersController, SuppliersController } from "./parties.controller";
import { PartiesService } from "./parties.service";

@Module({
  controllers: [SuppliersController, CustomersController],
  providers: [PartiesService],
})
export class PartiesModule {}
