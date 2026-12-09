import { Module } from "@nestjs/common";
import { CountsController, TransfersController } from "./stock.controller";
import { TransfersService } from "./transfers.service";
import { CountsService } from "./counts.service";

@Module({
  controllers: [TransfersController, CountsController],
  providers: [TransfersService, CountsService],
})
export class StockModule {}
