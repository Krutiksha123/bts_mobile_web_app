import { Module } from '@nestjs/common';
import { StorageService } from '../storage/storage.service';
import { TasksController } from './tasks.controller';
import { TasksService } from './tasks.service';

@Module({ controllers: [TasksController], providers: [TasksService, StorageService], exports: [TasksService] })
export class TasksModule {}
