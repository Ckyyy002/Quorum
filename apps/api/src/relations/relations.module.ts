import { Module } from '@nestjs/common';
import { UploadModule } from '../upload/upload.module';
import {
  AlumnusController,
  CollaborationController,
  PartnerController,
  ProkerRelationRequestController,
  RelationRequestController,
} from './relations.controller';
import { RelationsRepository } from './relations.repository';
import { RelationsService } from './relations.service';

/** US-21 partners, alumni, collaborations and relation requests, run by Departemen EA (EP-21). */
@Module({
  imports: [UploadModule],
  controllers: [
    PartnerController,
    AlumnusController,
    CollaborationController,
    RelationRequestController,
    ProkerRelationRequestController,
  ],
  providers: [RelationsRepository, RelationsService],
})
export class RelationsModule {}
