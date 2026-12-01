import { Module } from '@nestjs/common';
import {
  ProgramController,
  ProgramRegistrationController,
  ProgramSessionController,
} from './program.controller';
import { ProgramRepository } from './program.repository';
import { ProgramService } from './program.service';

/** US-15 development programs run by Departemen SRD (department-stories.md → EP-15). */
@Module({
  controllers: [ProgramController, ProgramSessionController, ProgramRegistrationController],
  providers: [ProgramRepository, ProgramService],
})
export class ProgramModule {}
