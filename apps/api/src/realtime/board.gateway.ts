import { ConfigService } from '@nestjs/config';
import { OnEvent } from '@nestjs/event-emitter';
import { JwtService } from '@nestjs/jwt';
import {
  ConnectedSocket,
  MessageBody,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
  type OnGatewayConnection,
} from '@nestjs/websockets';
import { isUUID } from 'class-validator';
import type { Server, Socket } from 'socket.io';
import { Public } from '../auth/public.decorator';
import { PolicyService } from '../policy/policy.service';
import { TaskChanged } from '../task/task.events';

/** One Socket.IO room per proker board. */
export const boardRoom = (prokerId: string) => `proker:${prokerId}`;

type JoinResult = { ok: true } | { ok: false; error: 'invalid' | 'forbidden' };

/**
 * US-11.1: clients viewing a proker's task board join its room and hear `task.changed` whenever a task of that
 * proker is created, edited, moved or deleted; they then refetch the board through the REST API, so the socket
 * carries no task data and needs no second set of permission rules.
 */
// The HTTP JWT guard cannot read a socket; handleConnection authenticates the handshake instead.
@Public()
@WebSocketGateway({ namespace: '/board' })
export class BoardGateway implements OnGatewayConnection {
  @WebSocketServer()
  private readonly server!: Server;

  constructor(
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly policy: PolicyService,
  ) {}

  /** The access token comes in the handshake (`auth.token`); a missing or expired one closes the socket. */
  async handleConnection(client: Socket): Promise<void> {
    const token: unknown = client.handshake.auth.token;
    try {
      if (typeof token !== 'string') throw new Error('no token');
      const payload = await this.jwt.verifyAsync<{ sub: string }>(token, {
        secret: this.config.getOrThrow<string>('JWT_ACCESS_SECRET'),
      });
      (client.data as { userId?: string }).userId = payload.sub;
    } catch {
      client.emit('unauthorized');
      client.disconnect(true);
    }
  }

  /** Joins one board at a time; the same `proker:view` rule as the REST board decides. */
  @SubscribeMessage('join')
  async join(
    @ConnectedSocket() client: Socket,
    @MessageBody() body: { prokerId?: unknown },
  ): Promise<JoinResult> {
    const userId = (client.data as { userId?: string }).userId;
    const prokerId = body?.prokerId;
    if (!userId || typeof prokerId !== 'string' || !isUUID(prokerId)) {
      return { ok: false, error: 'invalid' };
    }
    if (!(await this.policy.allows(userId, 'proker:view', 'proker', prokerId))) {
      return { ok: false, error: 'forbidden' };
    }
    for (const room of client.rooms) if (room.startsWith('proker:')) await client.leave(room);
    await client.join(boardRoom(prokerId));
    return { ok: true };
  }

  @OnEvent(TaskChanged.event)
  broadcast(e: TaskChanged): void {
    this.server
      .to(boardRoom(e.prokerId))
      .emit('task.changed', { taskId: e.taskId, action: e.action });
  }
}
