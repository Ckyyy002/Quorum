import { Module } from '@nestjs/common';
import { UploadModule } from '../upload/upload.module';
import { OrgModule } from '../org/org.module';
import { MeController } from './me.controller';
import { UsersRepository } from './users.repository';
import { VerificationController } from './verification.controller';
import { VerificationRepository } from './verification.repository';
import { VerificationService } from './verification.service';
import { UsersService } from './users.service';

@Module({
  imports: [OrgModule, UploadModule],
  controllers: [MeController, VerificationController],
  providers: [UsersRepository, UsersService, VerificationRepository, VerificationService],
  exports: [UsersRepository],
})
export class UsersModule {}
