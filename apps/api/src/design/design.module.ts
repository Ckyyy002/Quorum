import { Module } from '@nestjs/common';
import { UploadModule } from '../upload/upload.module';
import { DesignController } from './design.controller';
import { DesignRepository } from './design.repository';
import { DesignService } from './design.service';

/** US-23.1, 23.2 design requests to Biro Creative Design, CMI (department-stories.md → EP-23). */
@Module({
  imports: [UploadModule],
  controllers: [DesignController],
  providers: [DesignRepository, DesignService],
})
export class DesignModule {}
