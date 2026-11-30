import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module';
import { wibDay, wibYmd } from '../src/common/wib';
import { PrismaService } from '../src/prisma/prisma.service';
import { setupApp } from '../src/setup-app';
import { resetDatabase } from './database';
import { createStructure, createUser, loginAs } from './factories';
import { PDF, PNG } from './files';

interface Competition {
  id: string;
  name: string;
  status: 'OPEN' | 'CLOSED';
  fee: number;
  archivedAt: string | null;
  poster: { id: string } | null;
}
interface Page {
  data: Competition[];
  meta: { total: number };
}

/** A WIB day `n` days from today, as the API expects it. */
const day = (n: number) => wibYmd(new Date(Date.now() + n * 86_400_000));

describe('Competitions (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let rtStaff: { id: string; token: string };
  let srdStaff: string;
  let student: string;
  const http = () => request(app.getHttpServer());
  const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });
  const fields = (over: Record<string, string> = {}) => ({
    name: 'Gemastik XIX',
    organizer: 'Puspresnas',
    category: 'CP',
    level: 'NASIONAL',
    registrationDeadline: day(10),
    fee: '150000',
    link: 'https://gemastik.kemdikbud.go.id',
    ...over,
  });

  /** Multipart like the web form; the poster travels as `file`. */
  function send(
    method: 'post' | 'patch',
    path: string,
    token: string,
    data: Record<string, string>,
    file?: { buffer: Buffer; name: string },
  ) {
    const req = http()[method](`/api/v1/competitions${path}`).set(bearer(token));
    for (const [key, value] of Object.entries(data)) void req.field(key, value);
    if (file) void req.attach('file', file.buffer, file.name);
    return req;
  }
  const create = async (over: Record<string, string> = {}) =>
    (await send('post', '', rtStaff.token, fields(over)).expect(201)).body as Competition;
  const list = async (query = '', token = student) =>
    (await http().get(`/api/v1/competitions${query}`).set(bearer(token)).expect(200)).body as Page;

  /** A closed competition cannot be posted through the API (past deadline), so it is inserted directly. */
  const closed = (name: string) =>
    prisma.competition.create({
      data: {
        name,
        organizer: 'Lama',
        category: 'CTF',
        level: 'INTERNASIONAL',
        registrationDeadline: wibDay(day(-3)),
        fee: 0,
        link: 'https://example.com',
        createdById: rtStaff.id,
        updatedById: rtStaff.id,
      },
    });

  async function staffOf(periodId: string, departmentId: string) {
    const user = await createUser(prisma);
    await prisma.membership.create({
      data: { userId: user.id, periodId, departmentId, position: 'STAFF' },
    });
    return { id: user.id, token: (await loginAs(app, user)).accessToken };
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
    const rt = await prisma.department.create({
      data: { periodId: org.period.id, kesekjenanId: org.pengembangan.id, code: 'RT', name: 'RT' },
    });
    rtStaff = await staffOf(org.period.id, rt.id);
    srdStaff = (await staffOf(org.period.id, org.srd.id)).token;
    const user = await createUser(prisma);
    await prisma.studentVerification.create({
      data: { userId: user.id, nrp: '5025241001', batchYear: 2024, status: 'APPROVED' },
    });
    student = (await loginAs(app, user)).accessToken;
  });

  afterAll(async () => {
    await resetDatabase(prisma);
    await app.close();
  });

  describe('posting (US-17.1)', () => {
    it('creates an OPEN competition with its poster', async () => {
      const res = await send('post', '', rtStaff.token, fields(), { buffer: PNG, name: 'p.png' });

      expect(res.status).toBe(201);
      const c = res.body as Competition;
      expect(c.status).toBe('OPEN');
      expect(c.fee).toBe(150000);
      await http().get(`/api/v1/competitions/${c.id}/poster`).set(bearer(student)).expect(200);
    });

    it('answers 400 for a past deadline, a bad link, an unknown category or a PDF poster', async () => {
      await send('post', '', rtStaff.token, fields({ registrationDeadline: day(-1) })).expect(400);
      await send('post', '', rtStaff.token, fields({ link: 'gemastik' })).expect(400);
      await send('post', '', rtStaff.token, fields({ category: 'ESPORT' })).expect(400);
      await send('post', '', rtStaff.token, fields(), { buffer: PDF, name: 'p.pdf' }).expect(400);
    });

    it('answers 413 for a poster over 2 MB', async () => {
      const big = Buffer.concat([PNG, Buffer.alloc(2 * 1024 * 1024)]);

      await send('post', '', rtStaff.token, fields(), { buffer: big, name: 'p.png' }).expect(413);
    });

    it('answers 401 without a token and 403 outside Departemen RT', async () => {
      await http().post('/api/v1/competitions').send(fields()).expect(401);
      await send('post', '', srdStaff, fields()).expect(403);
      await send('post', '', student, fields()).expect(403);
    });

    it('answers 403 to an unverified guest who browses', async () => {
      const guest = (await loginAs(app, await createUser(prisma))).accessToken;

      await http().get('/api/v1/competitions').set(bearer(guest)).expect(403);
    });
  });

  describe('editing and archiving (US-17.2)', () => {
    it('updates fields and replaces the poster, deleting the old one', async () => {
      const c = (
        await send('post', '', rtStaff.token, fields(), { buffer: PNG, name: 'a.png' }).expect(201)
      ).body as Competition;

      const res = await send(
        'patch',
        `/${c.id}`,
        rtStaff.token,
        { fee: '0' },
        {
          buffer: PNG,
          name: 'b.png',
        },
      ).expect(200);

      const updated = res.body as Competition;
      expect(updated.fee).toBe(0);
      expect(updated.poster?.id).not.toBe(c.poster?.id);
      expect(await prisma.fileAttachment.count({ where: { id: c.poster?.id } })).toBe(0);
    });

    it('answers 400 when the deadline moves into the past and 404 for an unknown id', async () => {
      const c = await create();

      await send('patch', `/${c.id}`, rtStaff.token, { registrationDeadline: day(-2) }).expect(400);
      await send('patch', '/0190d6c2-0000-7000-8000-000000000000', rtStaff.token, {
        fee: '0',
      }).expect(404);
    });

    it('hides an archived competition from the main list but a search still finds it', async () => {
      const c = await create();

      await http()
        .post(`/api/v1/competitions/${c.id}/archive`)
        .set(bearer(rtStaff.token))
        .expect(200);

      expect((await list()).meta.total).toBe(0);
      const found = await list('?q=gemastik');
      expect(found.data[0]?.archivedAt).not.toBeNull();
    });

    it('answers 409 when archiving twice, 404 for an unknown id and 403 outside RT', async () => {
      const c = await create();
      const archive = (id: string, token = rtStaff.token) =>
        http().post(`/api/v1/competitions/${id}/archive`).set(bearer(token));

      await archive(c.id, srdStaff).expect(403);
      await archive(c.id).expect(200);
      await archive(c.id).expect(409);
      await archive('0190d6c2-0000-7000-8000-000000000000').expect(404);
    });
  });

  describe('browsing (US-17.3)', () => {
    it('lists the nearest deadline first and derives CLOSED for a past one', async () => {
      await create({ name: 'Jauh', registrationDeadline: day(20) });
      await create({ name: 'Dekat', registrationDeadline: day(2) });
      await closed('Lewat');

      const names = (await list()).data.map((c) => [c.name, c.status]);

      expect(names).toEqual([
        ['Lewat', 'CLOSED'],
        ['Dekat', 'OPEN'],
        ['Jauh', 'OPEN'],
      ]);
    });

    it('filters by status, category, level and deadline range', async () => {
      await create({ name: 'Dekat', registrationDeadline: day(2) });
      await create({ name: 'Jauh', registrationDeadline: day(20), category: 'UIUX' });
      await closed('Lewat');

      expect((await list('?status=OPEN')).meta.total).toBe(2);
      expect((await list('?status=CLOSED')).data[0]?.name).toBe('Lewat');
      expect((await list('?category=UIUX')).data[0]?.name).toBe('Jauh');
      expect((await list('?level=INTERNASIONAL')).data[0]?.name).toBe('Lewat');
      expect((await list(`?deadlineFrom=${day(1)}&deadlineTo=${day(5)}`)).data[0]?.name).toBe(
        'Dekat',
      );
    });

    it('answers 400 for an unknown sort field or a malformed day', async () => {
      await http().get('/api/v1/competitions?sort=fee:asc').set(bearer(student)).expect(400);
      await http().get('/api/v1/competitions?deadlineFrom=besok').set(bearer(student)).expect(400);
    });

    it('answers 404 for an unknown competition or one without a poster', async () => {
      const c = await create();

      await http()
        .get('/api/v1/competitions/0190d6c2-0000-7000-8000-000000000000')
        .set(bearer(student))
        .expect(404);
      await http().get(`/api/v1/competitions/${c.id}/poster`).set(bearer(student)).expect(404);
      await http().get(`/api/v1/competitions/${c.id}`).set(bearer(student)).expect(200);
    });
  });
});
