import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module';
import { wibYmd } from '../src/common/wib';
import { PrismaService } from '../src/prisma/prisma.service';
import { setupApp } from '../src/setup-app';
import { resetDatabase } from './database';
import { createStructure, createUser, loginAs } from './factories';
import { PDF } from './files';

interface Entry {
  entity: string;
  entityId: string;
  action: string;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  actor: { id: string; name: string };
}
interface Person {
  userId: string;
  token: string;
  membershipId: string;
}

const DAY = 24 * 3_600_000;

describe('Audit log (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let ketua: Person;
  let kadep: Person;
  let staff: Person;
  let adminToken: string;
  let departmentId: string;
  const http = () => request(app.getHttpServer());
  const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });
  const send = (method: 'post' | 'patch' | 'delete', path: string, who: Person, body?: object) =>
    http()[method](`/api/v1${path}`).set(bearer(who.token)).send(body);

  /** Entries are written by an event listener, so wait until `count` of them exist. */
  async function entries(query: string, token: string, count: number): Promise<Entry[]> {
    let rows: Entry[] = [];
    for (let i = 0; i < 50; i++) {
      const res = await http().get(`/api/v1/audit-logs?${query}`).set(bearer(token)).expect(200);
      rows = (res.body as { data: Entry[] }).data;
      if (rows.length >= count) break;
      await new Promise((r) => setTimeout(r, 20));
    }
    return rows;
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    setupApp(app);
    await app.init();
    prisma = app.get(PrismaService);
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
    const org = await createStructure(prisma);
    departmentId = org.srd.id;
    const member = async (
      position: 'KETUA' | 'KEPALA_DEPARTEMEN' | 'STAFF',
      dept?: string,
    ): Promise<Person> => {
      const user = await createUser(prisma);
      const m = await prisma.membership.create({
        data: { userId: user.id, periodId: org.period.id, position, departmentId: dept },
      });
      return { userId: user.id, token: (await loginAs(app, user)).accessToken, membershipId: m.id };
    };
    ketua = await member('KETUA');
    kadep = await member('KEPALA_DEPARTEMEN', org.srd.id);
    staff = await member('STAFF', org.srd.id);
    adminToken = (await loginAs(app, await createUser(prisma, { isAdmin: true }))).accessToken;
  });

  afterAll(async () => {
    await resetDatabase(prisma);
    await app.close();
  });

  const createProker = async () =>
    (
      (
        await send('post', `/departments/${departmentId}/prokers`, kadep, {
          name: 'Bluecamp',
          type: 'AGENDA_MENENGAH',
        }).expect(201)
      ).body as { id: string }
    ).id;

  it('records a proker created, edited and moved, with only the changed fields', async () => {
    // Arrange + Act
    const id = await createProker();
    await send('patch', `/prokers/${id}`, kadep, {
      description: 'Kaderisasi angkatan baru',
    }).expect(200);
    await send('post', `/prokers/${id}/status`, kadep, { status: 'ONGOING' }).expect(200);

    // Assert
    const rows = await entries(`entity=PROKER&entityId=${id}`, ketua.token, 3);
    const byAction = Object.fromEntries(rows.map((r) => [r.action, r]));
    expect(Object.keys(byAction).sort()).toEqual(['CREATE', 'STATUS', 'UPDATE']);
    expect(byAction.CREATE).toMatchObject({ before: null, actor: { id: kadep.userId } });
    expect(byAction.CREATE?.after).toMatchObject({ name: 'Bluecamp', status: 'PLANNED' });
    expect(byAction.UPDATE).toMatchObject({
      before: { description: '' },
      after: { description: 'Kaderisasi angkatan baru' },
    });
    expect(byAction.STATUS).toMatchObject({
      before: { status: 'PLANNED' },
      after: { status: 'ONGOING' },
    });
  });

  it('records a task moved and deleted, keeping what the deleted task was', async () => {
    const prokerId = await createProker();
    const task = await send('post', `/prokers/${prokerId}/tasks`, kadep, {
      title: 'Susun rundown',
      deadline: wibYmd(new Date(Date.now() + 3 * DAY)),
      assigneeMembershipId: staff.membershipId,
    }).expect(201);
    const taskId = (task.body as { id: string }).id;

    await send('post', `/tasks/${taskId}/status`, staff, { status: 'IN_PROGRESS' }).expect(200);
    await send('delete', `/tasks/${taskId}`, kadep).expect(204);

    const rows = await entries(`entity=TASK&entityId=${taskId}`, adminToken, 3);
    expect(rows.map((r) => r.action).sort()).toEqual(['CREATE', 'DELETE', 'STATUS']);
    expect(rows.find((r) => r.action === 'DELETE')).toMatchObject({
      before: { title: 'Susun rundown', status: 'IN_PROGRESS' },
      after: null,
    });
    expect(rows.find((r) => r.action === 'STATUS')?.actor.id).toBe(staff.userId);
  });

  it('records a document draft and a workflow decision with its note', async () => {
    // Arrange: a draft by the Kadep, moved to REVIEWED directly (both reviews are another story)
    const prokerId = await createProker();
    const req = http().post(`/api/v1/prokers/${prokerId}/documents`).set(bearer(kadep.token));
    for (const [k, v] of Object.entries({
      type: 'PROPOSAL',
      title: 'Proposal Bluecamp',
      totalBudget: '1500000',
      fundingSource: 'KAS_HMTC',
    })) {
      void req.field(k, v);
    }
    const docId = (
      (await req.attach('file', PDF, 'proposal.pdf').expect(201)).body as { id: string }
    ).id;
    await prisma.document.update({ where: { id: docId }, data: { status: 'REVIEWED' } });

    // Act
    await send('post', `/documents/${docId}/pengesahan`, ketua, { decision: 'APPROVE' }).expect(
      200,
    );

    // Assert
    const rows = await entries(`entity=DOCUMENT&entityId=${docId}`, ketua.token, 2);
    expect(rows.find((r) => r.action === 'APPROVE')).toMatchObject({
      before: { status: 'REVIEWED' },
      after: { status: 'APPROVED', note: null },
      actor: { id: ketua.userId },
    });
    expect(rows.find((r) => r.action === 'CREATE')?.after).toMatchObject({ status: 'DRAFT' });
  });

  it('filters by actor and by day, newest first', async () => {
    const id = await createProker();
    await send('post', `/prokers/${id}/status`, kadep, { status: 'ONGOING' }).expect(200);
    await entries(`actorId=${kadep.userId}`, ketua.token, 2);

    const today = wibYmd(new Date());
    const mine = await entries(`actorId=${kadep.userId}&from=${today}&to=${today}`, ketua.token, 2);
    expect(mine.map((r) => r.action)).toEqual(['STATUS', 'CREATE']);
    expect(await entries(`actorId=${staff.userId}`, ketua.token, 0)).toEqual([]);
    const tomorrow = wibYmd(new Date(Date.now() + DAY));
    expect(await entries(`from=${tomorrow}`, ketua.token, 0)).toEqual([]);
  });

  it('is closed to everyone outside BPH and the Admin (403), needs a token (401) and checks filters (400)', async () => {
    await http().get('/api/v1/audit-logs').set(bearer(kadep.token)).expect(403);
    await http().get('/api/v1/audit-logs').expect(401);
    await http().get('/api/v1/audit-logs?entity=MEETING').set(bearer(ketua.token)).expect(400);
    await http().get('/api/v1/audit-logs?from=1-12-2026').set(bearer(ketua.token)).expect(400);
  });
});
