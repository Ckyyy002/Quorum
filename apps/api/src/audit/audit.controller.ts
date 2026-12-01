import { Controller, Get, Query } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { CheckPolicy } from '../policy/check-policy.decorator';
import { ListAuditLogsQueryDto } from './dto/audit.dto';
import { AuditService } from './audit.service';

/** US-12.1: who changed which proker, task or document, and how. */
@ApiTags('audit')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Missing or invalid access token.' })
@ApiForbiddenResponse({ description: 'Only BPH and the Admin read the audit log.' })
@Controller('audit-logs')
export class AuditController {
  constructor(private readonly audit: AuditService) {}

  @Get()
  @CheckPolicy('audit:view')
  list(@Query() query: ListAuditLogsQueryDto) {
    return this.audit.list(query);
  }
}
