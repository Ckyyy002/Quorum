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

interface Program {
  id: string;
  status: string;
  taken: number;
  inTargetBatch: boolean;
  sessions: { id: string }[];
  myRegistration: { id: string; status: string } | null;
}
interface Pass {
  attended: number;
  total: number;
  percent: number;
  status: string;
}
interface Mine {
  registration: { status: string };
  sessions: { id: string; attended: boolean }[];
  pass: Pass;
}
interface Registration {
  id: string;
  status: string;
  pass: Pass;
}
interface Page<T> {
  data: T[];
  meta: { total: number };
}
interface Sent {
  to: string;
  subject: string;
}

const HOUR = 3_600_000;
/** An instant `hours` from now, as the web form sends it. */
const at = (hours: number) => new Date(Date.now() + hours * HOUR).toISOString();
const UNKNOWN = '0190a4f2-0000-7000-8000-000000000000';

describe('SRD programs (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let srdStaff: string;
  let srdLead: string;
  let iaStaff: string;
  let student: { email: string; token: string };
  let student2022: string;
  let guest: string;
  const sent: Sent[] = [];
  const fakeMail = {
    send: (to: Recipient, mail: { subject: string }) => {
      sent.push({ to: to.email, subject: mail.subject });
      return Promise.resolve();
    },
  };
  const http = () => request(app.getHttpServer());
  const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });
  const post = (path: string, token: string, body: object = {}) =>
    http().post(`/api/v1${path}`).set(bearer(token)).send(body);
  const get = (path: string, token: string) => http().get(`/api/v1${path}`).set(bearer(token));
  const patch = (path: string, token: string, body: object) =>
    http().patch(`/api/v1${path}`).set(bearer(token)).send(body);

  const fields = (over: object = {}) => ({
    name: 'Kelas Data Science',
    description: 'Empat sesi pengenalan analisis data.',
    registrationOpensAt: at(-1),
    registrationClosesAt: at(24),
    passThreshold: 50,
    ...over,
  });
  /** A published program with one session starting in 10 minutes (attendance can open). */
  const published = async (over: object = {}) => {
    const p = (await post('/programs', srdStaff, fields(over)).expect(201)).body as Program;
    await post(`/programs/${p.id}/sessions`, srdStaff, {
      title: 'Sesi 1',
      startsAt: at(1 / 6),
      endsAt: at(2),
      place: 'Lab Pemrograman',
    }).expect(201);
    return (await post(`/programs/${p.id}/publish`, srdLead).expect(200)).body as Program;
  };
  const register = (id: string, token: string) => post(`/programs/${id}/registrations`, token);

  async function mailTo(email: string, part: string): Promise<Sent | undefined> {
    const match = (s: Sent) => s.to === email && s.subject.includes(part);
    for (let i = 0; i < 50 && !sent.some(match); i++) {
      await new Promise((r) => setTimeout(r, 20));
    }
    return sent.find(match);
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
    const member = async (position: 'STAFF' | 'KEPALA_DEPARTEMEN', departmentId: string) => {
      const user = await createUser(prisma);
      await prisma.membership.create({
        data: { userId: user.id, periodId: org.period.id, position, departmentId },
      });
      return (await loginAs(app, user)).accessToken;
    };
    const verified = async (batchYear: number) => {
      const user = await createUser(prisma);
      await prisma.studentVerification.create({
        data: { userId: user.id, nrp: user.id.slice(-10), batchYear, status: 'APPROVED' },
      });
      return { email: user.email, token: (await loginAs(app, user)).accessToken };
    };
    srdStaff = await member('STAFF', org.srd.id);
    srdLead = await member('KEPALA_DEPARTEMEN', org.srd.id);
    iaStaff = await member('STAFF', org.ia.id);
    student = await verified(2024);
    student2022 = (await verified(2022)).token;
    guest = (await loginAs(app, await createUser(prisma))).accessToken;
  });

  afterAll(async () => {
    await resetDatabase(prisma);
    await app.close();
  });

  describe('drafting and publishing (US-15.1)', () => {
    it('keeps a draft to SRD until the Kadep publishes it', async () => {
      const draft = (await post('/programs', srdStaff, fields()).expect(201)).body as Program;

      await get(`/programs/${draft.id}`, student.token).expect(404);
      const hidden = (await get('/programs', student.token).expect(200)).body as Page<Program>;
      expect(hidden.meta.total).toBe(0);
      await post(`/programs/${draft.id}/publish`, srdStaff).expect(403);
      await post(`/programs/${draft.id}/publish`, srdLead).expect(200);

      const shown = (await get('/programs', student.token).expect(200)).body as Page<Program>;
      expect(shown.data.map((p) => p.id)).toEqual([draft.id]);
    });

    it('answers 401, 403 outside SRD, 400 for a bad window or threshold, 404 for an unknown program', async () => {
      await http().get('/api/v1/programs').expect(401);
      await post('/programs', iaStaff, fields()).expect(403);
      await post('/programs', srdStaff, fields({ registrationClosesAt: at(-2) })).expect(400);
      await post('/programs', srdStaff, fields({ passThreshold: 0 })).expect(400);
      await get(`/programs/${UNKNOWN}`, srdStaff).expect(404);
      await get('/programs', guest).expect(403);
    });

    it('refuses a quota below the seats taken and any edit once closed (409)', async () => {
      const p = await published({ quota: 5 });
      await register(p.id, student.token).expect(201);

      await patch(`/programs/${p.id}`, srdStaff, { quota: 0 }).expect(400);
      await post(`/programs/${p.id}/close`, srdStaff).expect(403);
      await post(`/programs/${p.id}/close`, srdLead).expect(200);

      await patch(`/programs/${p.id}`, srdStaff, { name: 'Baru' }).expect(409);
      await post(`/programs/${p.id}/close`, srdLead).expect(409);
      await post(`/programs/${p.id}/publish`, srdLead).expect(409);
      await patch(`/program-sessions/${p.sessions[0]?.id}`, srdStaff, { place: 'Aula' }).expect(
        409,
      );
      await post(`/programs/${p.id}/sessions`, srdStaff, {
        title: 'Sesi 2',
        startsAt: at(48),
        endsAt: at(50),
        place: 'Lab',
      }).expect(409);
    });

    it('lowers a quota only down to the registrants', async () => {
      const p = await published({ quota: 5 });
      await register(p.id, student.token).expect(201);
      await register(p.id, student2022).expect(201);

      await patch(`/programs/${p.id}`, srdStaff, { quota: 1 }).expect(409);
      await patch(`/programs/${p.id}`, srdStaff, { quota: 2 }).expect(200);
    });

    it('deletes a program nobody registered for, and only closes one with registrants', async () => {
      const empty = (await post('/programs', srdStaff, fields()).expect(201)).body as Program;
      const taken = await published();
      await register(taken.id, student.token).expect(201);

      await http().delete(`/api/v1/programs/${empty.id}`).set(bearer(srdStaff)).expect(204);
      await http().delete(`/api/v1/programs/${taken.id}`).set(bearer(srdStaff)).expect(409);
    });

    it('refuses a session that ends before it starts or is already over (400)', async () => {
      const p = (await post('/programs', srdStaff, fields()).expect(201)).body as Program;
      const session = { title: 'Sesi', place: 'Lab' };

      await post(`/programs/${p.id}/sessions`, srdStaff, {
        ...session,
        startsAt: at(3),
        endsAt: at(2),
      }).expect(400);
      await post(`/programs/${p.id}/sessions`, srdStaff, {
        ...session,
        startsAt: at(-3),
        endsAt: at(-2),
      }).expect(400);
    });

    it('moves a session and refuses an unknown one (404)', async () => {
      const p = await published();

      const res = await patch(`/program-sessions/${p.sessions[0]?.id}`, srdStaff, {
        place: 'Aula TC',
        endsAt: at(3),
      }).expect(200);

      expect(res.body).toMatchObject({ place: 'Aula TC' });
      await patch(`/program-sessions/${UNKNOWN}`, srdStaff, { place: 'Aula' }).expect(404);
    });
  });

  describe('registering (US-15.2)', () => {
    it('registers a student of a target batch and sends the confirmation', async () => {
      const p = await published({ targetBatches: [2024] });

      const res = await register(p.id, student.token).expect(201);

      expect((res.body as Program).myRegistration?.status).toBe('ACCEPTED');
      expect(await mailTo(student.email, 'Kelas Data Science')).toBeDefined();
      await register(p.id, student.token).expect(409);
    });

    it('refuses other batches and functionaries without a verified batch (403)', async () => {
      const p = await published({ targetBatches: [2024] });

      await register(p.id, student2022).expect(403);
      await register(p.id, iaStaff).expect(403);
      expect(
        ((await get(`/programs/${p.id}`, student2022).expect(200)).body as Program).inTargetBatch,
      ).toBe(false);
    });

    it('lets functionaries register when every batch is welcome', async () => {
      const p = await published();

      await register(p.id, iaStaff).expect(201);
    });

    it('refuses a closed window, a draft and a full program', async () => {
      const draft = (await post('/programs', srdStaff, fields()).expect(201)).body as Program;
      const later = await published({ registrationOpensAt: at(5), registrationClosesAt: at(10) });
      const small = await published({ quota: 1 });
      await register(small.id, student2022).expect(201);

      await register(draft.id, student.token).expect(404);
      await register(later.id, student.token).expect(409);
      await register(small.id, student.token).expect(409);
    });

    it('gives the last seat to exactly one of two people registering at once', async () => {
      const p = await published({ quota: 1 });

      const results = await Promise.all([
        register(p.id, student.token),
        register(p.id, student2022),
      ]);

      expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    });

    it('cancels while the window is open, not after (409), and 404 when not registered', async () => {
      const p = await published();
      await register(p.id, student.token).expect(201);
      const cancel = (token: string) =>
        http().delete(`/api/v1/programs/${p.id}/registrations/me`).set(bearer(token));

      await cancel(student2022).expect(404);
      const res = await cancel(student.token).expect(200);
      expect((res.body as Program).myRegistration).toBeNull();

      await register(p.id, student.token).expect(201);
      await prisma.developmentProgram.update({
        where: { id: p.id },
        data: { registrationClosesAt: new Date(Date.now() - 1000) },
      });
      await cancel(student.token).expect(409);
    });
  });

  describe('selection (US-15.3)', () => {
    it('keeps a selective registration PENDING until SRD accepts it, and emails the result', async () => {
      const p = await published({ selective: true });
      const res = await register(p.id, student.token).expect(201);
      const id = (res.body as Program).myRegistration?.id ?? '';
      expect(await mailTo(student.email, 'menunggu seleksi')).toBeDefined();

      await post(`/program-registrations/${id}/decision`, iaStaff, { status: 'ACCEPTED' }).expect(
        403,
      );
      await post(`/program-registrations/${id}/decision`, srdStaff, { status: 'ACCEPTED' }).expect(
        200,
      );

      expect(await mailTo(student.email, 'Hasil seleksi')).toBeDefined();
      await post(`/program-registrations/${id}/decision`, srdStaff, { status: 'REJECTED' }).expect(
        409,
      );
    });

    it('has no decisions on an open program (409) and 404 for an unknown registration', async () => {
      const p = await published();
      const id = ((await register(p.id, student.token).expect(201)).body as Program).myRegistration
        ?.id;

      await post(`/program-registrations/${id}/decision`, srdStaff, { status: 'REJECTED' }).expect(
        409,
      );
      await post(`/program-registrations/${UNKNOWN}/decision`, srdStaff, {
        status: 'REJECTED',
      }).expect(404);
    });

    it('frees the seat of a rejected registration', async () => {
      const p = await published({ selective: true, quota: 1 });
      const id = ((await register(p.id, student.token).expect(201)).body as Program).myRegistration
        ?.id;

      await post(`/program-registrations/${id}/decision`, srdStaff, { status: 'REJECTED' }).expect(
        200,
      );

      await register(p.id, student2022).expect(201);
    });
  });

  describe('attendance and passing (US-15.3, 15.4)', () => {
    const token = async (sessionId: string) =>
      (
        (await get(`/program-sessions/${sessionId}/attendance/token`, srdStaff).expect(200))
          .body as {
          token: string;
        }
      ).token;
    const checkIn = (sessionId: string, who: string, t: string) =>
      post(`/program-sessions/${sessionId}/check-in`, who, { token: t });

    it('checks in an accepted participant once with the rotating QR', async () => {
      const p = await published();
      const sessionId = p.sessions[0]?.id ?? '';
      await register(p.id, student.token).expect(201);
      await post(`/program-sessions/${sessionId}/attendance/open`, srdStaff).expect(200);
      const t = await token(sessionId);

      await checkIn(sessionId, student.token, 'bad.token').expect(400);
      await checkIn(sessionId, student.token, t).expect(200);
      await checkIn(sessionId, student.token, t).expect(409);
      await checkIn(sessionId, student2022, t).expect(403);

      const mine = (await get(`/programs/${p.id}/me`, student.token).expect(200)).body as Mine;
      expect(mine.sessions[0]?.attended).toBe(true);
      expect(mine.pass).toMatchObject({ attended: 1, total: 1, percent: 100, status: 'PASSED' });
    });

    it('stops check-ins and tokens once the program is closed, even with attendance left open', async () => {
      const p = await published();
      const sessionId = p.sessions[0]?.id ?? '';
      await register(p.id, student.token).expect(201);
      await post(`/program-sessions/${sessionId}/attendance/open`, srdStaff).expect(200);
      const t = await token(sessionId);

      await post(`/programs/${p.id}/close`, srdLead).expect(200);

      await checkIn(sessionId, student.token, t).expect(400);
      await get(`/program-sessions/${sessionId}/attendance/token`, srdStaff).expect(409);
    });

    it('refuses a PENDING participant, closed attendance, and opening too early', async () => {
      const p = await published({ selective: true });
      const sessionId = p.sessions[0]?.id ?? '';
      await register(p.id, student.token).expect(201);
      const later = (
        await post(`/programs/${p.id}/sessions`, srdStaff, {
          title: 'Sesi 2',
          startsAt: at(48),
          endsAt: at(50),
          place: 'Lab',
        }).expect(201)
      ).body as { id: string };

      await post(`/program-sessions/${later.id}/attendance/open`, srdStaff).expect(409);
      await get(`/program-sessions/${sessionId}/attendance/token`, srdStaff).expect(409);
      await post(`/program-sessions/${sessionId}/attendance/open`, srdStaff).expect(200);
      const t = await token(sessionId);
      await checkIn(sessionId, student.token, t).expect(403);
      await post(`/program-sessions/${sessionId}/attendance/close`, srdStaff).expect(200);
      await checkIn(sessionId, student.token, t).expect(400);
    });

    it('marks NOT_PASSED once every session ended below the threshold, for SRD and the participant', async () => {
      const p = await published({ passThreshold: 60 });
      await register(p.id, student.token).expect(201);
      await prisma.programSession.updateMany({
        where: { programId: p.id },
        data: { startsAt: new Date(Date.now() - 3 * HOUR), endsAt: new Date(Date.now() - HOUR) },
      });

      const list = (await get(`/programs/${p.id}/registrations`, srdStaff).expect(200))
        .body as Page<Registration>;
      const mine = (await get(`/programs/${p.id}/me`, student.token).expect(200)).body as Mine;

      expect(list.data[0]?.pass.status).toBe('NOT_PASSED');
      expect(mine.pass.status).toBe('NOT_PASSED');
      await get(`/programs/${p.id}/me`, student2022).expect(404);
      await get(`/programs/${p.id}/registrations`, student.token).expect(403);
    });
  });
});
