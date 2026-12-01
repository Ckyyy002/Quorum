import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module';
import { wibYmd } from '../src/common/wib';
import type { Recipient } from '../src/notification/domain/audience';
import { MailService } from '../src/notification/mail.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { setupApp } from '../src/setup-app';
import { resetDatabase } from './database';
import { createStructure, createUser, loginAs } from './factories';

interface Person {
  email: string;
  token: string;
  membershipId: string;
}
interface Assignment {
  id: string;
  relation: string;
  rater: { id: string } | null;
  ratee: { id: string };
  rated: boolean;
}
interface MyAssignment {
  id: string;
  ratee: { id: string };
  ratings: { indicatorId: string; score: number }[];
}

const DAY = 24 * 3_600_000;
const day = (days: number) => wibYmd(new Date(Date.now() + days * DAY));
const UNKNOWN = '0190a4f2-0000-7000-8000-000000000000';

describe('Personalia GDPF assessment (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let ketua: Person;
  let sekjenPersonalia: Person;
  let asisten: Person;
  let kadep: Person;
  let kabiro: Person;
  let staff1: Person;
  let staff2: Person;
  let iaStaff: Person;
  let subjective: string[];
  const sent: { to: string; subject: string }[] = [];
  const fakeMail = {
    send: (to: Recipient, mail: { subject: string }) => {
      sent.push({ to: to.email, subject: mail.subject });
      return Promise.resolve();
    },
  };
  const http = () => request(app.getHttpServer());
  const bearer = (who: Person) => ({ Authorization: `Bearer ${who.token}` });
  const get = (path: string, who: Person) => http().get(`/api/v1${path}`).set(bearer(who));
  const post = (path: string, who: Person, body: object = {}) =>
    http().post(`/api/v1${path}`).set(bearer(who)).send(body);
  const send = (method: 'put' | 'patch' | 'delete', path: string, who: Person, body?: object) =>
    http()[method](`/api/v1${path}`).set(bearer(who)).send(body);
  const open = async (fields: object = {}) =>
    (
      await post('/assessments', asisten, {
        name: 'GDPF Semester Ganjil',
        opensOn: day(0),
        lastDay: day(10),
        ...fields,
      }).expect(201)
    ).body as { id: string; status: string; assignments: number };
  const assignmentOf = async (rater: Person, ratee: Person) =>
    ((await get('/me/assessment-assignments', rater).expect(200)).body as MyAssignment[]).find(
      (a) => a.ratee.id === ratee.membershipId,
    )!;
  const fullRatings = () => subjective.map((indicatorId) => ({ indicatorId, score: 4 }));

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
    const member = async (
      position:
        'KETUA' | 'SEKJEN_BIDANG' | 'ASISTEN_BIRO' | 'KEPALA_DEPARTEMEN' | 'KEPALA_BIRO' | 'STAFF',
      place: { departmentId?: string; biroId?: string; kesekjenanId?: string } = {},
    ): Promise<Person> => {
      const user = await createUser(prisma);
      const m = await prisma.membership.create({
        data: { userId: user.id, periodId: org.period.id, position, ...place },
      });
      return {
        email: user.email,
        token: (await loginAs(app, user)).accessToken,
        membershipId: m.id,
      };
    };
    ketua = await member('KETUA');
    sekjenPersonalia = await member('SEKJEN_BIDANG', { kesekjenanId: org.personalia.id });
    asisten = await member('ASISTEN_BIRO', { departmentId: org.biroPersonalia.id });
    kadep = await member('KEPALA_DEPARTEMEN', { departmentId: org.srd.id });
    kabiro = await member('KEPALA_BIRO', { departmentId: org.srd.id, biroId: org.kaderisasi.id });
    staff1 = await member('STAFF', { departmentId: org.srd.id, biroId: org.kaderisasi.id });
    staff2 = await member('STAFF', { departmentId: org.srd.id, biroId: org.kaderisasi.id });
    iaStaff = await member('STAFF', { departmentId: org.ia.id });

    const sub = await prisma.gdpfSubValue.create({
      data: { aspect: 'HARMONIS', name: 'Kerja sama' },
    });
    const ind = (label: string, kind: 'SUBJECTIVE_360' | 'OBJECTIVE', active = true) =>
      prisma.gdpfIndicator.create({
        data: { subValueId: sub.id, label, kind, weight: 50, active },
      });
    subjective = [(await ind('Membantu rekan', 'SUBJECTIVE_360')).id];
    subjective.push((await ind('Menjaga suasana', 'SUBJECTIVE_360')).id);
    await ind('Kehadiran rapat', 'OBJECTIVE');
    await ind('Indikator lama', 'SUBJECTIVE_360', false);
  });

  afterAll(async () => {
    await resetDatabase(prisma);
    await app.close();
  });

  describe('indicators (US-24.1)', () => {
    it('lets Biro Personalia add a sub-value and an indicator that every functionary reads', async () => {
      // Arrange + Act
      const sub = await post('/gdpf/sub-values', sekjenPersonalia, {
        aspect: 'PENDIDIKAN',
        name: 'Pengembangan diri',
      }).expect(201);
      await post('/gdpf/indicators', asisten, {
        subValueId: (sub.body as { id: string }).id,
        label: 'Mengikuti pelatihan',
        kind: 'OBJECTIVE',
        weight: 30,
      }).expect(201);

      // Assert
      const list = await get('/gdpf/sub-values', staff1).expect(200);
      const names = (list.body as { name: string; indicators: unknown[] }[]).map((s) => [
        s.name,
        s.indicators.length,
      ]);
      expect(names).toEqual([
        ['Pengembangan diri', 1],
        ['Kerja sama', 4],
      ]);
    });

    it('refuses other functionaries with 403 and a missing token with 401', async () => {
      await post('/gdpf/sub-values', ketua, { aspect: 'HARMONIS', name: 'Lain' }).expect(403);
      await http().get('/api/v1/gdpf/sub-values').expect(401);
    });

    it('answers 400 for a bad weight, 404 for unknown rows and 409 for a taken name', async () => {
      const sub = (await get('/gdpf/sub-values', asisten)).body as { id: string }[];
      const subValueId = sub[0]!.id;
      await post('/gdpf/indicators', asisten, {
        subValueId,
        label: 'Tanpa bobot',
        kind: 'OBJECTIVE',
        weight: 0,
      }).expect(400);
      await post('/gdpf/indicators', asisten, {
        subValueId: UNKNOWN,
        label: 'Sub-nilai hilang',
        kind: 'OBJECTIVE',
        weight: 10,
      }).expect(404);
      await send('patch', `/gdpf/indicators/${UNKNOWN}`, asisten, { weight: 10 }).expect(404);
      await send('patch', `/gdpf/sub-values/${UNKNOWN}`, asisten, { name: 'Apa saja' }).expect(404);
      await post('/gdpf/sub-values', asisten, { aspect: 'SUPORTIF', name: 'Kerja sama' }).expect(
        409,
      );
      await send('patch', `/gdpf/indicators/${subjective[0]}`, asisten, {
        label: 'Membantu rekan kerja',
        active: false,
      }).expect(200);
    });

    it('locks sub-values and indicators while an assessment is open', async () => {
      await open();
      const sub = (await get('/gdpf/sub-values', asisten)).body as { id: string }[];

      await post('/gdpf/sub-values', asisten, { aspect: 'SUPORTIF', name: 'Baru' }).expect(409);
      await send('patch', `/gdpf/sub-values/${sub[0]!.id}`, asisten, { name: 'Baru' }).expect(409);
      await send('patch', `/gdpf/indicators/${subjective[0]}`, asisten, { weight: 10 }).expect(409);
      await post('/gdpf/indicators', asisten, {
        subValueId: sub[0]!.id,
        label: 'Indikator baru',
        kind: 'OBJECTIVE',
        weight: 10,
      }).expect(409);
    });
  });

  describe('opening an assessment (US-24.2)', () => {
    it('plans superiors, peers and reports and emails every rater', async () => {
      // Act
      const a = await open();

      // Assert
      expect(a.status).toBe('OPEN');
      const raters = await get(
        `/assessments/${a.id}/assignments?rateeMembershipId=${staff1.membershipId}`,
        sekjenPersonalia,
      ).expect(200);
      const rows = (raters.body as { data: Assignment[] }).data;
      expect(rows.map((r) => [r.relation, r.rater?.id]).sort()).toEqual(
        [
          ['PEER', staff2.membershipId],
          ['SUPERIOR', kabiro.membershipId],
        ].sort(),
      );
      for (let i = 0; i < 50 && !sent.some((s) => s.to === staff2.email); i++) {
        await new Promise((r) => setTimeout(r, 20));
      }
      expect(sent.find((s) => s.to === staff2.email)?.subject).toContain('kamu menilai');
      const listed = await get('/assessments', asisten).expect(200);
      expect((listed.body as { assignments: number }[])[0]?.assignments).toBe(a.assignments);
    });

    it('hides the raters of a Personalia member from that member', async () => {
      const a = await open();

      const res = await get(
        `/assessments/${a.id}/assignments?rateeMembershipId=${asisten.membershipId}`,
        asisten,
      ).expect(200);

      const rows = (res.body as { data: Assignment[] }).data;
      expect(rows.length).toBeGreaterThan(0);
      expect(rows.every((r) => r.rater === null)).toBe(true);
    });

    it('refuses a past or reversed window with 400 and a second running one with 409', async () => {
      await post('/assessments', asisten, {
        name: 'Lama',
        opensOn: day(-1),
        lastDay: day(3),
      }).expect(400);
      await post('/assessments', asisten, {
        name: 'Balik',
        opensOn: day(3),
        lastDay: day(2),
      }).expect(400);
      await open();
      await post('/assessments', asisten, {
        name: 'Kedua',
        opensOn: day(1),
        lastDay: day(5),
      }).expect(409);
    });

    it('refuses everyone outside Biro Personalia with 403', async () => {
      await post('/assessments', kadep, { name: 'Coba', opensOn: day(0), lastDay: day(1) }).expect(
        403,
      );
      await get('/assessments', ketua).expect(403);
    });

    it('lets Personalia add and remove a rater', async () => {
      const a = await open();
      const added = await post(`/assessments/${a.id}/assignments`, asisten, {
        raterMembershipId: iaStaff.membershipId,
        rateeMembershipId: staff1.membershipId,
        relation: 'PEER',
      }).expect(201);
      await post(`/assessments/${a.id}/assignments`, asisten, {
        raterMembershipId: iaStaff.membershipId,
        rateeMembershipId: staff1.membershipId,
        relation: 'PEER',
      }).expect(409);

      await send(
        'delete',
        `/assessment-assignments/${(added.body as Assignment).id}`,
        asisten,
      ).expect(204);
      await send('delete', `/assessment-assignments/${UNKNOWN}`, asisten).expect(404);
    });

    it('finds active members by name for the rater picker, for Personalia only', async () => {
      const name = (
        await prisma.membership.findUniqueOrThrow({
          where: { id: kabiro.membershipId },
          select: { user: { select: { name: true } } },
        })
      ).user.name;

      const res = await get(`/gdpf/members?q=${encodeURIComponent(name)}`, asisten).expect(200);

      expect((res.body as { id: string }[]).map((m) => m.id)).toEqual([kabiro.membershipId]);
      await get('/gdpf/members', staff1).expect(403);
    });

    it('refuses a self-rating or an unknown member with 400 and an unknown assessment with 404', async () => {
      const a = await open();
      const body = (rater: string, ratee: string) => ({
        raterMembershipId: rater,
        rateeMembershipId: ratee,
        relation: 'PEER',
      });
      await post(
        `/assessments/${a.id}/assignments`,
        asisten,
        body(staff1.membershipId, staff1.membershipId),
      ).expect(400);
      await post(
        `/assessments/${a.id}/assignments`,
        asisten,
        body(UNKNOWN, staff1.membershipId),
      ).expect(400);
      await post(
        `/assessments/${UNKNOWN}/assignments`,
        asisten,
        body(iaStaff.membershipId, staff1.membershipId),
      ).expect(404);
      await get(`/assessments/${UNKNOWN}/assignments`, asisten).expect(404);
    });

    it('keeps a closed assessment and an answered rater as they are (409)', async () => {
      const a = await open();
      const mine = await assignmentOf(staff2, staff1);
      await send('put', `/assessment-assignments/${mine.id}/ratings`, staff2, {
        ratings: fullRatings(),
      }).expect(200);
      await send('delete', `/assessment-assignments/${mine.id}`, asisten).expect(409);

      await prisma.assessment.update({ where: { id: a.id }, data: { closesAt: new Date() } });

      await send('delete', `/assessment-assignments/${mine.id}`, asisten).expect(409);
      await post(`/assessments/${a.id}/assignments`, asisten, {
        raterMembershipId: iaStaff.membershipId,
        rateeMembershipId: staff1.membershipId,
        relation: 'PEER',
      }).expect(409);
    });
  });

  describe('filling 360 ratings (US-24.3)', () => {
    it('saves every active 360 indicator and shows the rater their answers', async () => {
      await open();
      const mine = await assignmentOf(staff2, staff1);

      await send('put', `/assessment-assignments/${mine.id}/ratings`, staff2, {
        ratings: [
          { indicatorId: subjective[0], score: 5, comment: 'Sigap membantu.' },
          { indicatorId: subjective[1], score: 3 },
        ],
      }).expect(200);

      const again = await assignmentOf(staff2, staff1);
      expect(again.ratings.map((r) => r.score).sort()).toEqual([3, 5]);
    });

    it('refuses a missing indicator or a score outside 1–5 with 400', async () => {
      await open();
      const mine = await assignmentOf(staff2, staff1);
      const put = (ratings: object[]) =>
        send('put', `/assessment-assignments/${mine.id}/ratings`, staff2, { ratings });

      await put([{ indicatorId: subjective[0], score: 4 }]).expect(400);
      await put([...fullRatings().slice(1), { indicatorId: subjective[0], score: 6 }]).expect(400);
    });

    it('refuses someone else with 403, an unknown assignment with 404 and a closed window with 409', async () => {
      const a = await open();
      const mine = await assignmentOf(staff2, staff1);
      const put = (who: Person, id = mine.id) =>
        send('put', `/assessment-assignments/${id}/ratings`, who, { ratings: fullRatings() });

      await put(iaStaff).expect(403);
      await put(staff2, UNKNOWN).expect(404);
      await prisma.assessment.update({ where: { id: a.id }, data: { closesAt: new Date() } });
      await put(staff2).expect(409);
    });

    it('never tells the rated person who rates them', async () => {
      await open();

      const mine = (await get('/me/assessment-assignments', staff1).expect(200))
        .body as MyAssignment[];

      expect(mine.map((a) => a.ratee.id)).not.toContain(staff1.membershipId);
      await get('/assessments', staff1).expect(403);
    });
  });
});
