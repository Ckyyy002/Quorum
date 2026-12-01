import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { BoardGateway } from './board.gateway';

/** US-11 live task board over Socket.IO (namespace `/board`); the secret is read per verify from config. */
@Module({
  imports: [JwtModule.register({})],
  providers: [BoardGateway],
})
export class RealtimeModule {}
