import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module';
import type { Recipient } from '../src/notification/domain/audience';
import { MailService } from '../src/notification/mail.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { setupApp } from '../src/setup-app';
import { resetDatabase } from './database';
import { createStructure, createUser, loginAs } from './factories';
import { PDF } from './files';

interface Aspiration {
  id: string;
  title: string;
  status: string;
  trackingCode?: string;
  author?: { id: string; name: string } | null;
  responses: { status: string; body: string }[];
}
interface Page {
  data: Aspiration[];
  meta: { total: number };
}
interface Sent {
  to: string;
  subject: string;
}

describe('Aspirations (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let student: { id: string; email: string; token: string };
  let swStaff: string;
  let srdStaff: string;
  const sent: Sent[] = [];
  const fakeMail = {
    send: (to: Recipient, mail: { subject: string }) => {
      sent.push({ to: to.email, subject: mail.subject });
      return Promise.resolve();
    },
  };
  const http = () => request(app.getHttpServer());
  const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });
  const fields = {
    category: 'FASILITAS',
    title: 'AC ruang IF-105 mati',
    body: 'Sudah dua minggu AC di IF-105 tidak menyala saat kuliah siang.',
  };
  const response = (status: string) => ({ status, body: 'Sudah kami sampaikan ke Kaprodi.' });

  /** Multipart like the web form sends it; `anonymous` travels as text. */
  function submit(token: string, extra: Record<string, string> = {}, file?: Buffer) {
    const req = http().post('/api/v1/aspirations').set(bearer(token));
    for (const [key, value] of Object.entries({ ...fields, ...extra })) void req.field(key, value);
    if (file) void req.attach('file', file, 'bukti.pdf');
    return req;
  }
  const created = async (token: string, extra: Record<string, string> = {}, file?: Buffer) =>
    (await submit(token, extra, file).expect(201)).body as Aspiration;
  const respond = (id: string, data: object, token = swStaff) =>
    http().post(`/api/v1/aspirations/${id}/responses`).set(bearer(token)).send(data);
  const list = async (token: string, query = '') =>
    (await http().get(`/api/v1/aspirations${query}`).set(bearer(token)).expect(200)).body as Page;

  async function mailTo(email: string): Promise<Sent | undefined> {
    for (let i = 0; i < 50 && !sent.some((s) => s.to === email); i++) {
      await new Promise((r) => setTimeout(r, 20));
    }
    return sent.find((s) => s.to === email);
  }

  async function verifiedStudent() {
    const user = await createUser(prisma);
    await prisma.studentVerification.create({
      data: { userId: user.id, nrp: user.id.slice(-10), batchYear: 2024, status: 'APPROVED' },
    });
    return { id: user.id, email: user.email, token: (await loginAs(app, user)).accessToken };
  }

  async function staffOf(periodId: string, departmentId: string) {
    const user = await createUser(prisma);
    await prisma.membership.create({
      data: { userId: user.id, periodId, departmentId, position: 'STAFF' },
    });
    return (await loginAs(app, user)).accessToken;
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(MailService)
      .useValue(fakeMail)
      .compile();
    app = moduleRef.createNestApplication();
    setupApp(app);
    await app.init();
    prisma = app.get(PrismaService);
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
    sent.length = 0;
    const org = await createStructure(prisma);
    const sw = await prisma.department.create({
      data: { periodId: org.period.id, kesekjenanId: org.relasi.id, code: 'SW', name: 'SW' },
    });
    swStaff = await staffOf(org.period.id, sw.id);
    srdStaff = await staffOf(org.period.id, org.srd.id);
    student = await verifiedStudent();
  });

  afterAll(async () => {
    await resetDatabase(prisma);
    await app.close();
  });

  describe('submitting (US-16.1)', () => {
    it('stores a named aspiration with its author and returns a tracking code', async () => {
      const a = await created(student.token);

      expect(a.status).toBe('RECEIVED');
      expect(a.trackingCode).toMatch(/^ASP-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
      const row = await prisma.aspiration.findUniqueOrThrow({ where: { id: a.id } });
      expect(row.authorId).toBe(student.id);
    });

    it('stores no author at all for an anonymous aspiration, not even on its file', async () => {
      const a = await created(student.token, { anonymous: 'true' }, PDF);

      const row = await prisma.aspiration.findUniqueOrThrow({
        where: { id: a.id },
        include: { file: true },
      });
      expect(row.authorId).toBeNull();
      expect(row.file?.uploadedById).toBeNull();
    });

    it('lets a functionary send one too, because every functionary is Mahasiswa TC', async () => {
      await created(srdStaff);
    });

    it('answers 429 to the fourth aspiration of the day, anonymous ones included', async () => {
      await created(student.token);
      await created(student.token, { anonymous: 'true' });
      await created(student.token);

      await submit(student.token).expect(429);
    });

    it('answers 400 for an unknown category or a body that is too short', async () => {
      await submit(student.token, { category: 'KANTIN' }).expect(400);
      await submit(student.token, { body: 'pendek' }).expect(400);
    });

    it('answers 413 for an attachment over 5 MB', async () => {
      const big = Buffer.concat([PDF, Buffer.alloc(5 * 1024 * 1024)]);

      await submit(student.token, {}, big).expect(413);
    });

    it('answers 401 without a token and 403 to an unverified guest', async () => {
      const guest = await createUser(prisma);
      const token = (await loginAs(app, guest)).accessToken;

      await http().post('/api/v1/aspirations').send(fields).expect(401);
      await submit(token).expect(403);
      await http().get('/api/v1/aspirations').set(bearer(token)).expect(403);
    });
  });

  describe('browsing (US-16.3) and tracking (US-16.4)', () => {
    it('never shows the author or the tracking code in the public list, but SW sees the author', async () => {
      await created(student.token);

      const [publicRow] = (await list(srdStaff)).data;
      const [swRow] = (await list(swStaff)).data;

      expect(publicRow).not.toHaveProperty('author');
      expect(publicRow).not.toHaveProperty('trackingCode');
      expect(swRow?.author?.id).toBe(student.id);
    });

    it('filters by category and status and searches title and body', async () => {
      await created(student.token);
      await created(student.token, { category: 'AKADEMIK', title: 'Jadwal UAS bentrok' });

      expect((await list(srdStaff, '?category=AKADEMIK')).data).toHaveLength(1);
      expect((await list(srdStaff, '?status=RESOLVED')).meta.total).toBe(0);
      expect((await list(srdStaff, '?q=uas')).data[0]?.title).toBe('Jadwal UAS bentrok');
    });

    it('sorts by createdAt or updatedAt and refuses any other field with 400', async () => {
      await created(student.token, { title: 'Aspirasi pertama' });
      await created(student.token, { title: 'Aspirasi kedua' });

      expect((await list(srdStaff, '?sort=createdAt:asc')).data[0]?.title).toBe('Aspirasi pertama');
      await http().get('/api/v1/aspirations?sort=title:asc').set(bearer(srdStaff)).expect(400);
    });

    it('counts visible aspirations per category and status', async () => {
      await created(student.token);
      await created(student.token);

      const res = await http().get('/api/v1/aspirations/stats').set(bearer(student.token));

      expect(res.body).toEqual({ byCategory: { FASILITAS: 2 }, byStatus: { RECEIVED: 2 } });
    });

    it('lists my named aspirations; an anonymous one is found only by its code', async () => {
      await created(student.token);
      const anonymous = await created(student.token, { anonymous: 'true' });

      const mine = await http().get('/api/v1/me/aspirations').set(bearer(student.token));
      const tracked = await http()
        .get(`/api/v1/aspirations/track/${anonymous.trackingCode?.toLowerCase()}`)
        .set(bearer(student.token))
        .expect(200);

      expect((mine.body as Page).meta.total).toBe(1);
      expect((tracked.body as Aspiration).id).toBe(anonymous.id);
    });

    it('answers 400 for a malformed code and 404 for an unknown one', async () => {
      await http().get('/api/v1/aspirations/track/abc').set(bearer(student.token)).expect(400);
      await http()
        .get('/api/v1/aspirations/track/ASP-2222-2222')
        .set(bearer(student.token))
        .expect(404);
    });

    it('serves the attachment to its author and SW, not to another student', async () => {
      const a = await created(student.token, {}, PDF);
      const other = await verifiedStudent();
      const file = (token: string) =>
        http().get(`/api/v1/aspirations/${a.id}/file`).set(bearer(token));

      await file(student.token).expect(200);
      await file(swStaff).expect(200);
      await file(other.token).expect(403);
      await http()
        .get('/api/v1/aspirations/0190d6c2-0000-7000-8000-000000000000/file')
        .set(bearer(student.token))
        .expect(404);
    });
  });

  describe('responding (US-16.2)', () => {
    it('moves the status with a written response and emails the named author', async () => {
      const a = await created(student.token);

      const res = await respond(a.id, response('IN_PROGRESS')).expect(200);

      expect((res.body as Aspiration).status).toBe('IN_PROGRESS');
      expect((res.body as Aspiration).responses).toHaveLength(1);
      expect((await mailTo(student.email))?.subject).toContain('sedang diproses');
    });

    it('lets the aspiration skip FORWARDED but never jump from RECEIVED to RESOLVED', async () => {
      const a = await created(student.token);

      await respond(a.id, response('RESOLVED')).expect(409);
      await respond(a.id, response('IN_PROGRESS')).expect(200);
      await respond(a.id, response('RESOLVED')).expect(200);
      await respond(a.id, response('REJECTED')).expect(409);
    });

    it('emails nobody for an anonymous aspiration', async () => {
      const a = await created(student.token, { anonymous: 'true' });

      await respond(a.id, response('IN_PROGRESS')).expect(200);

      expect(await mailTo(student.email)).toBeUndefined();
    });

    it('needs a real response (400), an existing aspiration (404) and a SW functionary (403)', async () => {
      const a = await created(student.token);

      await respond(a.id, { status: 'IN_PROGRESS', body: '' }).expect(400);
      await respond('0190d6c2-0000-7000-8000-000000000000', response('IN_PROGRESS')).expect(404);
      await respond(a.id, response('IN_PROGRESS'), srdStaff).expect(403);
      await respond(a.id, response('IN_PROGRESS'), student.token).expect(403);
    });
  });

  describe('hiding (US-16.2)', () => {
    const hide = (id: string, token = swStaff) =>
      http()
        .post(`/api/v1/aspirations/${id}/hide`)
        .set(bearer(token))
        .send({ reason: 'Berisi serangan pribadi ke dosen' });

    it('removes it for everyone outside SW, its author included', async () => {
      const a = await created(student.token);

      await hide(a.id).expect(200);

      expect((await list(student.token)).meta.total).toBe(0);
      await http().get(`/api/v1/aspirations/${a.id}`).set(bearer(student.token)).expect(404);
      await http()
        .get(`/api/v1/aspirations/track/${a.trackingCode}`)
        .set(bearer(student.token))
        .expect(404);
      expect((await list(swStaff)).meta.total).toBe(1);
      await http().get(`/api/v1/aspirations/${a.id}`).set(bearer(swStaff)).expect(200);
    });

    it('answers 409 when it is hidden already and 403 outside SW', async () => {
      const a = await created(student.token);

      await hide(a.id, srdStaff).expect(403);
      await hide(a.id).expect(200);
      await hide(a.id).expect(409);
    });
  });
});
