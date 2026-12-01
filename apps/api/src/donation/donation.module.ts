import { Module } from '@nestjs/common';
import { UploadModule } from '../upload/upload.module';
import { DonationController, DonationDriveController } from './donation.controller';
import { DonationRepository } from './donation.repository';
import { DonationService } from './donation.service';

/** US-22 donation drives of Departemen SSD (department-stories.md → EP-22). */
@Module({
  imports: [UploadModule],
  controllers: [DonationDriveController, DonationController],
  providers: [DonationRepository, DonationService],
})
export class DonationModule {}
