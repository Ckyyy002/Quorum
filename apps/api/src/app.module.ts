import { AspirationModule } from './aspiration/aspiration.module';
import { DesignModule } from './design/design.module';
import { PersonaliaModule } from './personalia/personalia.module';
import { AuditModule } from './audit/audit.module';
import { RealtimeModule } from './realtime/realtime.module';
import { DonationModule } from './donation/donation.module';
import { ProgramModule } from './program/program.module';
import { RelationsModule } from './relations/relations.module';
import { CommunityModule } from './community/community.module';
import { CompetitionModule } from './competition/competition.module';
import { InternalEventModule } from './internal-event/internal-event.module';
import { MerchModule } from './merch/merch.module';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { ScheduleModule } from '@nestjs/schedule';
import { AuthModule } from './auth/auth.module';
import { validateEnv } from './config/env.validation';
import { HealthController } from './health/health.controller';
import { OrgModule } from './org/org.module';
import { PolicyModule } from './policy/policy.module';
import { PrismaModule } from './prisma/prisma.module';
import { ProkerModule } from './proker/proker.module';
import { TaskModule } from './task/task.module';
import { CalendarModule } from './calendar/calendar.module';
import { DashboardModule } from './dashboard/dashboard.module';
import { DocumentModule } from './document/document.module';
import { MeetingModule } from './meeting/meeting.module';
import { NotificationModule } from './notification/notification.module';
import { UsersModule } from './users/users.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: validateEnv }),
    EventEmitterModule.forRoot(),
    ScheduleModule.forRoot(),
    PrismaModule,
    PolicyModule,
    OrgModule,
    UsersModule,
    ProkerModule,
    TaskModule,
    DocumentModule,
    MeetingModule,
    NotificationModule,
    CalendarModule,
    DashboardModule,
    AspirationModule,
    RelationsModule,
    ProgramModule,
    DonationModule,
    DesignModule,
    PersonaliaModule,
    AuditModule,
    RealtimeModule,
    CompetitionModule,
    CommunityModule,
    MerchModule,
    InternalEventModule,
    AuthModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
