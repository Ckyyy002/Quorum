import { Module } from '@nestjs/common';
import { UploadModule } from '../upload/upload.module';
import { CommunityController, CommunityEventController } from './community.controller';
import { CommunityRepository } from './community.repository';
import { CommunityService } from './community.service';

/** US-18 communities and their events, run by Departemen STI (department-stories.md → EP-18). */
@Module({
  imports: [UploadModule],
  controllers: [CommunityController, CommunityEventController],
  providers: [CommunityRepository, CommunityService],
})
export class CommunityModule {}
