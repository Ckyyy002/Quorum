import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { io, type Socket } from 'socket.io-client';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module';
import { wibYmd } from '../src/common/wib';
import { PrismaService } from '../src/prisma/prisma.service';
import { setupApp } from '../src/setup-app';
import { resetDatabase } from './database';
import { createStructure, createUser, loginAs } from './factories';

interface Person {
  token: string;
  membershipId: string;
}

const DAY = 24 * 3_600_000;
const UNKNOWN = '0190a4f2-0000-7000-8000-000000000000';

describe('Live task board (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let url: string;
  let kadep: Person;
  let staff: Person;
  let outsider: Person;
  let guestToken: string;
  let prokerId: string;
  const sockets: Socket[] = [];

  /** A connected client; resolves once the server accepted (or rejected) the handshake. */
  function connect(token?: string): Promise<Socket> {
    const socket = io(`${url}/board`, { auth: token ? { token } : {}, transports: ['websocket'] });
    sockets.push(socket);
    return new Promise((resolve) => {
      socket.on('connect', () => resolve(socket));
      socket.on('unauthorized', () => resolve(socket));
    });
  }
  const join = (socket: Socket, body: object) =>
    socket.emitWithAck('join', body) as Promise<{ ok: boolean; error?: string }>;
  const next = (socket: Socket, event: string, ms = 2000) =>
    new Promise<unknown>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`no ${event}`)), ms);
      socket.once(event, (payload: unknown) => {
        clearTimeout(timer);
        resolve(payload);
      });
    });
  const createTask = (who: Person) =>
    request(app.getHttpServer())
      .post(`/api/v1/prokers/${prokerId}/tasks`)
      .set({ Authorization: `Bearer ${who.token}` })
      .send({
        title: 'Susun rundown',
        deadline: wibYmd(new Date(Date.now() + 3 * DAY)),
        assigneeMembershipId: staff.membershipId,
      })
      .expect(201);

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    setupApp(app);
    await app.listen(0);
    url = await app.getUrl();
    prisma = app.get(PrismaService);
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
    const org = await createStructure(prisma);
    const member = async (
      position: 'KEPALA_DEPARTEMEN' | 'STAFF',
      departmentId: string,
    ): Promise<Person> => {
      const user = await createUser(prisma);
      const m = await prisma.membership.create({
        data: { userId: user.id, periodId: org.period.id, position, departmentId },
      });
      return { token: (await loginAs(app, user)).accessToken, membershipId: m.id };
    };
    kadep = await member('KEPALA_DEPARTEMEN', org.srd.id);
    staff = await member('STAFF', org.srd.id);
    outsider = await member('STAFF', org.ia.id);
    guestToken = (await loginAs(app, await createUser(prisma))).accessToken;
    prokerId = (
      await prisma.proker.create({
        data: { name: 'Bluecamp', type: 'AGENDA_MENENGAH', departmentId: org.srd.id },
      })
    ).id;
  });

  afterEach(() => {
    for (const s of sockets.splice(0)) s.disconnect();
  });

  afterAll(async () => {
    await resetDatabase(prisma);
    await app.close();
  });

  it('tells every client on the board when a task is created and moved', async () => {
    // Arrange
    const viewer = await connect(staff.token);
    expect(await join(viewer, { prokerId })).toEqual({ ok: true });

    // Act + Assert: created
    const created = next(viewer, 'task.changed');
    const task = (await createTask(kadep)).body as { id: string };
    expect(await created).toEqual({ taskId: task.id, action: 'CREATE' });

    // Act + Assert: moved
    const moved = next(viewer, 'task.changed');
    await request(app.getHttpServer())
      .post(`/api/v1/tasks/${task.id}/status`)
      .set({ Authorization: `Bearer ${staff.token}` })
      .send({ status: 'IN_PROGRESS' })
      .expect(200);
    expect(await moved).toEqual({ taskId: task.id, action: 'STATUS' });
  });

  it('refuses a Guest (no jabatan, like the REST board), a malformed id and an unknown proker', async () => {
    const socket = await connect(guestToken);

    expect(await join(socket, { prokerId })).toEqual({ ok: false, error: 'forbidden' });
    expect(await join(socket, { prokerId: 'not-a-uuid' })).toEqual({ ok: false, error: 'invalid' });
    expect(await join(socket, { prokerId: UNKNOWN })).toEqual({ ok: false, error: 'forbidden' });
  });

  it('does not tell a client who has not joined that board', async () => {
    const elsewhere = await connect(outsider.token);
    const heard = next(elsewhere, 'task.changed', 300);

    await createTask(kadep);

    await expect(heard).rejects.toThrow('no task.changed');
  });

  it('leaves the previous board when the client opens another proker', async () => {
    // Arrange
    const other = await prisma.proker.create({
      data: {
        name: 'Techno Fair',
        type: 'AGENDA_MENENGAH',
        departmentId: (await prisma.proker.findUniqueOrThrow({ where: { id: prokerId } }))
          .departmentId,
      },
    });
    const viewer = await connect(staff.token);
    await join(viewer, { prokerId });

    // Act
    expect(await join(viewer, { prokerId: other.id })).toEqual({ ok: true });

    // Assert: a change on the first board no longer reaches it
    const heard = next(viewer, 'task.changed', 300);
    await createTask(kadep);
    await expect(heard).rejects.toThrow('no task.changed');
  });

  it('disconnects a client without a valid token', async () => {
    const noToken = await connect();
    const badToken = await connect('not-a-jwt');
    await new Promise((r) => setTimeout(r, 100));

    expect(noToken.connected).toBe(false);
    expect(badToken.connected).toBe(false);
  });
});
