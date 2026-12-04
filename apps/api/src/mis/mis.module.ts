import { Module } from '@nestjs/common';
import { AttendanceModule } from '../attendance/attendance.module';
import { MisController } from './mis.controller';
import { MisService } from './mis.service';
import { ReportsService } from './reports.service';

@Module({ imports: [AttendanceModule], controllers: [MisController], providers: [MisService, ReportsService], exports: [MisService, ReportsService] })
export class MisModule {}
