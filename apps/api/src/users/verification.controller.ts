import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { CurrentUser, type AuthUser } from '../auth/current-user.decorator';
import { CheckPolicy } from '../policy/check-policy.decorator';
import {
  ListVerificationsQueryDto,
  RequestVerificationDto,
  VerificationReasonDto,
} from './dto/verification.dto';
import { VerificationService } from './verification.service';

@ApiTags('verification')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Missing or invalid access token.' })
@Controller()
export class VerificationController {
  constructor(private readonly verifications: VerificationService) {}

  /** US-14.1: my latest request (null when none). Any logged-in user. */
  @Get('me/verification')
  mine(@CurrentUser() user: AuthUser) {
    return this.verifications.mine(user.userId);
  }

  @Post('me/verification')
  @ApiCreatedResponse({ description: 'The new PENDING request.' })
  @ApiBadRequestResponse({
    description: 'NRP not 10 digits, or batch year outside 2000 … this year.',
  })
  @ApiConflictResponse({
    description: 'Functionary, pending or verified already, or NRP of another account.',
  })
  request(@Body() dto: RequestVerificationDto, @CurrentUser() user: AuthUser) {
    return this.verifications.request(user.userId, dto);
  }

  /** US-14.2: Admin only. */
  @Get('verifications')
  @CheckPolicy('verification:manage')
  @ApiForbiddenResponse({ description: 'Not the Admin.' })
  list(@Query() query: ListVerificationsQueryDto) {
    return this.verifications.list(query);
  }

  @Post('verifications/:id/approve')
  @HttpCode(HttpStatus.OK)
  @CheckPolicy('verification:manage')
  @ApiNotFoundResponse({ description: 'Unknown request.' })
  @ApiConflictResponse({ description: 'Not PENDING, or the NRP was taken meanwhile.' })
  approve(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() admin: AuthUser) {
    return this.verifications.decide(id, 'approve', admin.userId, null);
  }

  @Post('verifications/:id/reject')
  @HttpCode(HttpStatus.OK)
  @CheckPolicy('verification:manage')
  @ApiNotFoundResponse({ description: 'Unknown request.' })
  @ApiConflictResponse({ description: 'Not PENDING.' })
  reject(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: VerificationReasonDto,
    @CurrentUser() admin: AuthUser,
  ) {
    return this.verifications.decide(id, 'reject', admin.userId, dto.reason);
  }

  @Post('verifications/:id/revoke')
  @HttpCode(HttpStatus.OK)
  @CheckPolicy('verification:manage')
  @ApiNotFoundResponse({ description: 'Unknown request.' })
  @ApiConflictResponse({ description: 'Not APPROVED.' })
  revoke(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: VerificationReasonDto,
    @CurrentUser() admin: AuthUser,
  ) {
    return this.verifications.decide(id, 'revoke', admin.userId, dto.reason);
  }
}
