import { Module } from '@nestjs/common';
import { GdpfController } from './gdpf.controller';
import { GdpfRepository } from './gdpf.repository';
import { GdpfService } from './gdpf.service';

/** US-24 Biro Personalia GDPF assessment (department-stories.md → EP-24). */
@Module({
  controllers: [GdpfController],
  providers: [GdpfRepository, GdpfService],
})
export class PersonaliaModule {}
