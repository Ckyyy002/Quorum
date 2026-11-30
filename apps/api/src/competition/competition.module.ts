import { Module } from '@nestjs/common';
import { UploadModule } from '../upload/upload.module';
import { CompetitionController } from './competition.controller';
import { CompetitionRepository } from './competition.repository';
import { CompetitionService } from './competition.service';

/** US-17 competitions posted by Departemen RT (department-stories.md → EP-17). */
@Module({
  imports: [UploadModule],
  controllers: [CompetitionController],
  providers: [CompetitionRepository, CompetitionService],
})
export class CompetitionModule {}
