import { Module } from '@nestjs/common';
import { UploadModule } from '../upload/upload.module';
import { AspirationLimitStore } from './aspiration-limit.store';
import { AspirationController } from './aspiration.controller';
import { AspirationRepository } from './aspiration.repository';
import { AspirationService } from './aspiration.service';

/** US-16 student aspirations handled by Departemen SW (department-stories.md → EP-16). */
@Module({
  imports: [UploadModule],
  controllers: [AspirationController],
  providers: [AspirationRepository, AspirationService, AspirationLimitStore],
})
export class AspirationModule {}
