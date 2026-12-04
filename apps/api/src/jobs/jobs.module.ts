import { Module } from '@nestjs/common';
import { LeaveModule } from '../leave/leave.module';
import { PerformanceModule } from '../performance/performance.module';
import { JobsService } from './jobs.service';

@Module({ imports: [LeaveModule, PerformanceModule], providers: [JobsService], exports: [JobsService] })
export class JobsModule {}
