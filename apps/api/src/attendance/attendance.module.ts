import { Global, Module } from '@nestjs/common';
import { AttendanceController } from './attendance.controller';
import { AttendanceService } from './attendance.service';
import { WorkCalendarService } from './work-calendar.service';

@Global()
@Module({
  controllers: [AttendanceController],
  providers: [AttendanceService, WorkCalendarService],
  exports: [AttendanceService, WorkCalendarService],
})
export class AttendanceModule {}
