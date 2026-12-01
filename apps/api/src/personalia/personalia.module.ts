import { Module } from '@nestjs/common';
import { GdpfController } from './gdpf.controller';
import { GdpfRepository } from './gdpf.repository';
import { GdpfService } from './gdpf.service';
import { ReportController } from './report.controller';
import { ReportRepository } from './report.repository';
import { ReportService } from './report.service';

/** US-24 Biro Personalia GDPF assessment (department-stories.md → EP-24). */
@Module({
  controllers: [GdpfController, ReportController],
  providers: [GdpfRepository, GdpfService, ReportRepository, ReportService],
})
export class PersonaliaModule {}
