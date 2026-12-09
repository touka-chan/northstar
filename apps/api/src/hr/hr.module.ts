import { Module } from "@nestjs/common";
import { EmployeesController } from "./hr.controller";
import { HrService } from "./hr.service";

@Module({
  controllers: [EmployeesController],
  providers: [HrService],
})
export class HrModule {}
