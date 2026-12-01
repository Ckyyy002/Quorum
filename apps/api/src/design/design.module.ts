import { Module } from '@nestjs/common';
import { UploadModule } from '../upload/upload.module';
import { DesignController } from './design.controller';
import { DesignRepository } from './design.repository';
import { DesignService } from './design.service';
import { PublicationController } from './publication.controller';
import { PublicationRepository } from './publication.repository';
import { PublicationService } from './publication.service';

/** US-23 design requests, publications and documentation of CMI (department-stories.md → EP-23). */
@Module({
  imports: [UploadModule],
  controllers: [DesignController, PublicationController],
  providers: [DesignRepository, DesignService, PublicationRepository, PublicationService],
})
export class DesignModule {}
