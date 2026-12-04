import { Global, Module } from '@nestjs/common';
import { StorageService } from '../storage/storage.service';
import { OnboardingController } from './onboarding.controller';
import { OnboardingService } from './onboarding.service';

@Global()
@Module({ controllers: [OnboardingController], providers: [OnboardingService, StorageService], exports: [OnboardingService] })
export class OnboardingModule {}
