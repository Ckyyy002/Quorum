import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { setupApp } from '../src/setup-app';
import { resetDatabase } from './database';
import { createStructure, createUser, loginAs } from './factories';
import { PNG } from './files';

interface InternalEvent {
  id: string;
  status: 'DRAFT' | 'PUBLISHED';
  registered: number;
  seatsLeft: number | null;
  inAudience?: boolean;
  myRegistration?: { id: string } | null;
  poster: { id: string } | null;
}
interface Page {
  data: InternalEvent[];
  meta: { total: number };
}
interface Recap {
  total: { registered: number; attended: number };
  byDepartment: { label: string; registered: number; attended: number }[];
  byBatch: { label: string; registered: number; attended: number }[];
}

const HOUR = 3_600_000;
const at = (hours: number) => new Date(Date.now() + hours * HOUR).toISOString();
const UNKNOWN = '0190d6c2-0000-7000-8000-000000000000';

describe('Internal events (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let iaStaff: string;
  let iaLead: string;
  let srdStaff: string;
  let student: string;
  const http = () => request(app.getHttpServer());
  const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });
  const fields = (over: Record<string, string> = {}) => ({
    name: 'Makrab Kabinet',
    description: 'Malam keakraban fungsionaris dan mahasiswa TC.',
    startsAt: at(48),
    endsAt: at(52),
    place: 'Aula Informatika',
    audience: 'FUNGSIONARIS_DAN_MAHASISWA',
    registrationDeadline: at(24),
    ...over,
  });

  function send(method: 'post' | 'patch', path: string, data: object, file?: Buffer) {
    const req = http()[method](`/api/v1/internal-events${path}`).set(bearer(iaStaff));
    for (const [key, value] of Object.entries(data)) void req.field(key, String(value));
    if (file) void req.attach('file', file, 'poster.png');
    return req;
  }
  const draft = async (over: Record<string, string> = {}) =>
    (await send('post', '', fields(over)).expect(201)).body as InternalEvent;
  const publish = (id: string, token = iaLead) =>
    http().post(`/api/v1/internal-events/${id}/publish`).set(bearer(token));
  const published = async (over: Record<string, string> = {}) => {
    const e = await draft(over);
    await publish(e.id).expect(200);
    return e;
  };
  const register = (id: string, token: string) =>
    http().post(`/api/v1/internal-events/${id}/registrations`).set(bearer(token));
  const detail = async (id: string, token: string) =>
    (await http().get(`/api/v1/internal-events/${id}`).set(bearer(token)).expect(200))
      .body as InternalEvent;

  let org: Awaited<ReturnType<typeof createStructure>>;
  let ia: { id: string };

  async function member(departmentId: string, position: 'STAFF' | 'KEPALA_DEPARTEMEN' = 'STAFF') {
    const user = await createUser(prisma);
    await prisma.membership.create({
      data: { userId: user.id, periodId: org.period.id, departmentId, position },
    });
    return (await loginAs(app, user)).accessToken;
  }
  async function verifiedStudent(batchYear: number) {
    const user = await createUser(prisma);
    await prisma.studentVerification.create({
      data: { userId: user.id, nrp: user.id.slice(-10), batchYear, status: 'APPROVED' },
    });
    return (await loginAs(app, user)).accessToken;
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
    org = await createStructure(prisma);
    ia = org.ia;
    iaStaff = await member(ia.id);
    iaLead = await member(ia.id, 'KEPALA_DEPARTEMEN');
    srdStaff = await member(org.srd.id);
    student = await verifiedStudent(2024);
  });

  afterAll(async () => {
    await resetDatabase(prisma);
    await app.close();
  });

  describe('drafting and publishing (US-20.1)', () => {
    it('keeps a draft visible to IA only, then the Kadep IA publishes it', async () => {
      const e = await draft();

      await http().get(`/api/v1/internal-events/${e.id}`).set(bearer(student)).expect(404);
      expect((await detail(e.id, iaStaff)).status).toBe('DRAFT');
      await publish(e.id, iaStaff).expect(403);
      await publish(e.id).expect(200);
      await publish(e.id).expect(409);

      expect((await detail(e.id, student)).status).toBe('PUBLISHED');
    });

    it('stores a poster and answers 400 for a deadline after the start or an end before the start', async () => {
      const e = (await send('post', '', fields(), PNG).expect(201)).body as InternalEvent;

      await http().get(`/api/v1/internal-events/${e.id}/poster`).set(bearer(student)).expect(200);
      await send('post', '', fields({ registrationDeadline: at(49) })).expect(400);
      await send('post', '', fields({ endsAt: at(47) })).expect(400);
      await send('post', '', fields({ quota: '0' })).expect(400);
    });

    it('refuses a quota below the people already registered (409) and edits the rest', async () => {
      const e = await published({ quota: '5' });
      await register(e.id, student).expect(200);
      await register(e.id, srdStaff).expect(200);

      await send('patch', `/${e.id}`, { quota: '1' }).expect(409);
      await send('patch', `/${e.id}`, { quota: '2', place: 'GOR ITS' }, PNG).expect(200);
      await send('patch', `/${e.id}`, { startsAt: at(20) }).expect(400);

      expect((await detail(e.id, student)).seatsLeft).toBe(0);
    });

    it('answers 401, 403 outside IA and 404 for an unknown event', async () => {
      await http().get('/api/v1/internal-events').expect(401);
      await http().post('/api/v1/internal-events').set(bearer(srdStaff)).send(fields()).expect(403);
      await send('patch', `/${UNKNOWN}`, { place: 'GOR' }).expect(404);
      await publish(UNKNOWN).expect(404);
      await http().get(`/api/v1/internal-events/${UNKNOWN}`).set(bearer(student)).expect(404);
    });

    it('lists upcoming published events to students and drafts too to IA', async () => {
      await published({ name: 'Terbit' });
      await draft({ name: 'Draf' });
      const list = async (token: string, q = '') =>
        (await http().get(`/api/v1/internal-events${q}`).set(bearer(token)).expect(200))
          .body as Page;

      expect((await list(student)).meta.total).toBe(1);
      expect((await list(iaStaff)).meta.total).toBe(2);
      expect((await list(student, '?past=true')).meta.total).toBe(0);
    });
  });

  describe('registering (US-20.2)', () => {
    it('registers a student once and lets them cancel before the deadline', async () => {
      const e = await published();

      const res = await register(e.id, student).expect(200);
      await register(e.id, student).expect(409);
      expect((res.body as InternalEvent).myRegistration).not.toBeNull();

      await http()
        .delete(`/api/v1/internal-events/${e.id}/registrations/me`)
        .set(bearer(student))
        .expect(200);
      await http()
        .delete(`/api/v1/internal-events/${e.id}/registrations/me`)
        .set(bearer(student))
        .expect(404);
    });

    it('keeps one registration when the same person double-clicks', async () => {
      const e = await published();

      const results = await Promise.all([register(e.id, student), register(e.id, student)]);

      expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
      expect(await prisma.eventRegistration.count({ where: { eventId: e.id } })).toBe(1);
    });

    it('keeps a functionaries-only event closed to students (403)', async () => {
      const e = await published({ audience: 'FUNGSIONARIS' });

      expect((await detail(e.id, student)).inAudience).toBe(false);
      await register(e.id, student).expect(403);
      await register(e.id, srdStaff).expect(200);
    });

    it('never lets two people take the last seat', async () => {
      const e = await published({ quota: '1' });
      const other = await verifiedStudent(2023);

      const results = await Promise.all([register(e.id, student), register(e.id, other)]);

      expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
      expect(await prisma.eventRegistration.count({ where: { eventId: e.id } })).toBe(1);
    });

    it('answers 409 after the deadline, for registering and for cancelling, and 404 for a draft', async () => {
      const e = await published();
      await register(e.id, srdStaff).expect(200);
      await prisma.internalEvent.update({
        where: { id: e.id },
        data: { registrationDeadline: new Date(Date.now() - HOUR) },
      });
      const d = await draft({ name: 'Draf' });

      await register(e.id, student).expect(409);
      await http()
        .delete(`/api/v1/internal-events/${e.id}/registrations/me`)
        .set(bearer(srdStaff))
        .expect(409);
      await register(d.id, student).expect(404);
    });

    it('shows IA the registrants', async () => {
      const e = await published();
      await register(e.id, student).expect(200);

      const res = await http()
        .get(`/api/v1/internal-events/${e.id}/registrations`)
        .set(bearer(iaStaff))
        .expect(200);

      expect((res.body as { meta: { total: number } }).meta.total).toBe(1);
      await http()
        .get(`/api/v1/internal-events/${e.id}/registrations`)
        .set(bearer(student))
        .expect(403);
    });
  });

  describe('attendance (US-20.3)', () => {
    /** An event starting in 10 minutes, so attendance may open now. */
    const soon = () =>
      published({ startsAt: at(1 / 6), endsAt: at(3), registrationDeadline: at(1 / 12) });
    const token = async (id: string) =>
      (
        (
          await http()
            .get(`/api/v1/internal-events/${id}/attendance/token`)
            .set(bearer(iaStaff))
            .expect(200)
        ).body as { token: string }
      ).token;
    const checkIn = (id: string, who: string, qr: string) =>
      http().post(`/api/v1/internal-events/${id}/check-in`).set(bearer(who)).send({ token: qr });
    const open = (id: string) =>
      http().post(`/api/v1/internal-events/${id}/attendance/open`).set(bearer(iaStaff));

    it('checks a registered person in once with the rotating QR and recaps by department and batch', async () => {
      const e = await soon();
      await register(e.id, student).expect(200);
      await register(e.id, srdStaff).expect(200);
      await open(e.id).expect(200);
      const qr = await token(e.id);

      await checkIn(e.id, student, qr).expect(200);
      await checkIn(e.id, student, qr).expect(409);
      const recap = (
        await http()
          .get(`/api/v1/internal-events/${e.id}/attendance/recap`)
          .set(bearer(iaStaff))
          .expect(200)
      ).body as Recap;

      expect(recap.total).toEqual({ registered: 2, attended: 1 });
      expect(recap.byBatch).toContainEqual({ label: '2024', registered: 1, attended: 1 });
      expect(recap.byDepartment).toContainEqual({ label: 'SRD', registered: 1, attended: 0 });
    });

    it('refuses a forged token or a closed attendance (400) and an unregistered person (403)', async () => {
      const e = await soon();
      await register(e.id, student).expect(200);
      await open(e.id).expect(200);
      const qr = await token(e.id);

      await checkIn(e.id, student, '123.forged').expect(400);
      await checkIn(e.id, srdStaff, qr).expect(403);
      await http()
        .post(`/api/v1/internal-events/${e.id}/attendance/close`)
        .set(bearer(iaStaff))
        .expect(200);
      await checkIn(e.id, student, qr).expect(400);
      await http()
        .get(`/api/v1/internal-events/${e.id}/attendance/token`)
        .set(bearer(iaStaff))
        .expect(409);
    });

    it('opens attendance only for a published event from 30 minutes before it starts (409)', async () => {
      const later = await published();
      const d = await draft({
        startsAt: at(1 / 6),
        endsAt: at(3),
        registrationDeadline: at(1 / 12),
      });

      await open(later.id).expect(409);
      await open(d.id).expect(409);
      await checkIn(d.id, student, 'x').expect(404);
    });
  });
});
