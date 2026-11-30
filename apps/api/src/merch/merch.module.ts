import { Module } from '@nestjs/common';
import { UploadModule } from '../upload/upload.module';
import { ProductController, SalesController } from './merch.controller';
import { MerchRepository } from './merch.repository';
import { MerchService } from './merch.service';

/** US-19 EDD merch: catalogue, stock log, sales, report and profit deposits (department-stories.md → EP-19). */
@Module({
  imports: [UploadModule],
  controllers: [ProductController, SalesController],
  providers: [MerchRepository, MerchService],
})
export class MerchModule {}
