import { Module } from '@nestjs/common';
import { LeaveModule } from '../leave/leave.module';
import { JobsService } from './jobs.service';

@Module({ imports: [LeaveModule], providers: [JobsService], exports: [JobsService] })
export class JobsModule {}
