import { Module } from '@nestjs/common';
import { UploadModule } from '../upload/upload.module';
import { InternalEventController } from './internal-event.controller';
import { InternalEventRepository } from './internal-event.repository';
import { InternalEventService } from './internal-event.service';

/** US-20 internal events of Departemen IA (department-stories.md → EP-20). */
@Module({
  imports: [UploadModule],
  controllers: [InternalEventController],
  providers: [InternalEventRepository, InternalEventService],
})
export class InternalEventModule {}
