import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module';
import { wibDay, wibYmd } from '../src/common/wib';
import type { Recipient } from '../src/notification/domain/audience';
import { MailService } from '../src/notification/mail.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { setupApp } from '../src/setup-app';
import { resetDatabase } from './database';
import { createStructure, createUser, loginAs } from './factories';

interface Person {
  userId: string;
  token: string;
  membershipId: string;
}
interface PersonView {
  evidence: {
    attendance: { invited: number; present: number; percent: number | null };
    tasks: { due: number; onTime: number };
    lateChecklistItems: number;
    lateDocumentSteps: number;
  };
  objectiveScores: { indicatorId: string; score: number }[];
  oneOnOnes: { summary: string; pic: { id: string } }[];
  report: { overall: number } | null;
}
interface Report {
  overall: number | null;
  scores: { aspects: { aspect: string; score: number | null }[] };
  membership: { id: string };
}

const DAY = 24 * 3_600_000;
const day = (days: number) => wibDay(wibYmd(new Date(Date.now() + days * DAY)));
const UNKNOWN = '0190a4f2-0000-7000-8000-000000000000';

describe('Personalia GDPF reports (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let asisten: Person;
  let kadepSrd: Person;
  let kadepIa: Person;
  let staff: Person;
  let iaStaff: Person;
  let assessmentId: string;
  let subjectiveId: string;
  let objectiveId: string;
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
  const personPath = (m: Person, rest = '') =>
    `/assessments/${assessmentId}/people/${m.membershipId}${rest}`;
  const oneOnOne = (m: Person, body: object = {}) =>
    post(personPath(m, '/one-on-ones'), asisten, {
      heldOn: wibYmd(new Date()),
      summary: 'Membahas beban kerja dan target semester.',
      ...body,
    });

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
      position: 'ASISTEN_BIRO' | 'KEPALA_DEPARTEMEN' | 'STAFF',
      departmentId: string,
    ): Promise<Person> => {
      const user = await createUser(prisma);
      const m = await prisma.membership.create({
        data: { userId: user.id, periodId: org.period.id, position, departmentId },
      });
      return { userId: user.id, token: (await loginAs(app, user)).accessToken, membershipId: m.id };
    };
    asisten = await member('ASISTEN_BIRO', org.biroPersonalia.id);
    kadepSrd = await member('KEPALA_DEPARTEMEN', org.srd.id);
    kadepIa = await member('KEPALA_DEPARTEMEN', org.ia.id);
    staff = await member('STAFF', org.srd.id);
    iaStaff = await member('STAFF', org.ia.id);

    const sub = await prisma.gdpfSubValue.create({
      data: { aspect: 'HARMONIS', name: 'Kerja sama' },
    });
    const indicator = (kind: 'SUBJECTIVE_360' | 'OBJECTIVE', label: string) =>
      prisma.gdpfIndicator.create({ data: { subValueId: sub.id, label, kind, weight: 1 } });
    subjectiveId = (await indicator('SUBJECTIVE_360', 'Membantu rekan')).id;
    objectiveId = (await indicator('OBJECTIVE', 'Kehadiran rapat')).id;

    // Opened yesterday: the supporting data runs from the period start until then.
    const assessment = await prisma.assessment.create({
      data: { periodId: org.period.id, name: 'GDPF Ganjil', opensAt: day(-1), closesAt: day(10) },
    });
    assessmentId = assessment.id;
    const rater = await prisma.raterAssignment.create({
      data: {
        assessmentId,
        raterMembershipId: kadepSrd.membershipId,
        rateeMembershipId: staff.membershipId,
        relation: 'SUPERIOR',
      },
    });
    await prisma.rating.create({
      data: {
        assignmentId: rater.id,
        indicatorId: subjectiveId,
        score: 4,
        comment: 'Sigap membantu.',
      },
    });

    const peer = await prisma.raterAssignment.create({
      data: {
        assessmentId,
        raterMembershipId: iaStaff.membershipId,
        rateeMembershipId: staff.membershipId,
        relation: 'PEER',
      },
    });
    await prisma.rating.create({
      data: {
        assignmentId: peer.id,
        indicatorId: subjectiveId,
        score: 4,
        comment: 'Aktif di rapat.',
      },
    });

    // Two meetings before the assessment opened (one attended) and one after it (ignored).
    const meeting = async (startsAt: Date, present: boolean) => {
      const m = await prisma.meeting.create({
        data: {
          periodId: org.period.id,
          type: 'DEPARTEMEN',
          title: 'Rapat departemen',
          agenda: [],
          startsAt,
          durationMin: 60,
          location: 'Sekre',
          qrSecret: 'secret',
          organizerMembershipId: kadepSrd.membershipId,
          departmentId: org.srd.id,
        },
      });
      await prisma.invitation.create({
        data: { meetingId: m.id, membershipId: staff.membershipId },
      });
      if (present) {
        await prisma.attendance.create({
          data: {
            meetingId: m.id,
            membershipId: staff.membershipId,
            status: 'PRESENT',
            method: 'QR',
          },
        });
      }
    };
    await meeting(new Date(day(-5).getTime() + 10 * 3_600_000), true);
    await meeting(new Date(day(-4).getTime() + 10 * 3_600_000), false);
    await meeting(new Date(Date.now() - 3_600_000), true);

    // One task done on time, one late; a checklist item never done on a proker the staff is PIC of.
    const proker = await prisma.proker.create({
      data: {
        name: 'Open Recruitment',
        type: 'AGENDA_MENENGAH',
        departmentId: org.srd.id,
        picMembershipId: staff.membershipId,
      },
    });
    const task = (deadline: Date, completedAt: Date) =>
      prisma.task.create({
        data: {
          title: 'Tugas',
          source: 'PROKER',
          prokerId: proker.id,
          status: 'DONE',
          deadline,
          completedAt,
          assigneeMembershipId: staff.membershipId,
        },
      });
    await task(day(-6), day(-7));
    await task(day(-6), day(-3));
    await prisma.checklistItem.create({
      data: { prokerId: proker.id, key: 'wbs', label: 'WBS', dueDate: day(-8) },
    });
  });

  afterAll(async () => {
    await resetDatabase(prisma);
    await app.close();
  });

  describe('objective scores with supporting data (US-24.4)', () => {
    it('shows Personalia the Quorum data from the period start until the assessment opened', async () => {
      const res = await get(personPath(staff), asisten).expect(200);

      const view = res.body as PersonView;
      expect(view.evidence.attendance).toMatchObject({ invited: 2, present: 1, percent: 50 });
      expect(view.evidence.tasks).toEqual({ due: 2, onTime: 1 });
      expect(view.evidence.lateChecklistItems).toBe(1);
      expect(view.evidence.lateDocumentSteps).toBe(0);
      expect(view.report).toBeNull();
    });

    it('saves and replaces objective scores', async () => {
      const put = (score: number) =>
        http()
          .put(`/api/v1${personPath(staff, '/objective-scores')}`)
          .set(bearer(asisten))
          .send({ scores: [{ indicatorId: objectiveId, score, note: 'Hadir 50%.' }] });
      await put(2).expect(200);

      const res = await put(3).expect(200);

      expect(res.body).toEqual([{ indicatorId: objectiveId, score: 3, note: 'Hadir 50%.' }]);
    });

    it('refuses a 360 indicator or a repeated one with 400', async () => {
      const put = (scores: object[]) =>
        http()
          .put(`/api/v1${personPath(staff, '/objective-scores')}`)
          .set(bearer(asisten))
          .send({ scores });
      await put([{ indicatorId: subjectiveId, score: 3 }]).expect(400);
      await put([
        { indicatorId: objectiveId, score: 3 },
        { indicatorId: objectiveId, score: 4 },
      ]).expect(400);
    });

    it('answers 404 for an unknown assessment or person and 403 outside Personalia', async () => {
      await get(`/assessments/${UNKNOWN}/people/${staff.membershipId}`, asisten).expect(404);
      await get(`/assessments/${assessmentId}/people/${UNKNOWN}`, asisten).expect(404);
      await get(personPath(staff), kadepSrd).expect(403);
      await http()
        .get(`/api/v1${personPath(staff)}`)
        .expect(401);
    });
  });

  describe('1-on-1 notes (US-24.5)', () => {
    it('records the Personalia member as PIC and shows the note only to that person', async () => {
      await oneOnOne(staff).expect(201);

      const mine = await get('/me/one-on-ones', staff).expect(200);
      expect((mine.body as PersonView['oneOnOnes'])[0]?.pic.id).toBe(asisten.membershipId);
      expect((await get('/me/one-on-ones', iaStaff).expect(200)).body).toEqual([]);
      const view = (await get(personPath(staff), asisten)).body as PersonView;
      expect(view.oneOnOnes).toHaveLength(1);
    });

    it('refuses a day in the future or a short summary with 400', async () => {
      await oneOnOne(staff, { heldOn: wibYmd(new Date(Date.now() + 2 * DAY)) }).expect(400);
      await oneOnOne(staff, { summary: 'Singkat' }).expect(400);
    });
  });

  describe('publishing the semester report (US-24.6)', () => {
    it('refuses to publish before a 1-on-1 with 409', async () => {
      await post(personPath(staff, '/report'), asisten).expect(409);
    });

    it('computes the scores server-side and recomputes on a second publish', async () => {
      // Arrange
      await oneOnOne(staff).expect(201);
      await http()
        .put(`/api/v1${personPath(staff, '/objective-scores')}`)
        .set(bearer(asisten))
        .send({ scores: [{ indicatorId: objectiveId, score: 2 }] })
        .expect(200);

      // Act
      const first = (await post(personPath(staff, '/report'), asisten).expect(200)).body as Report;

      // Assert: (360 mean 4 + objective 2) with equal weights = 3
      expect(first.overall).toBe(3);
      expect(first.scores.aspects.find((a) => a.aspect === 'HARMONIS')?.score).toBe(3);
      await http()
        .put(`/api/v1${personPath(staff, '/objective-scores')}`)
        .set(bearer(asisten))
        .send({ scores: [{ indicatorId: objectiveId, score: 4 }] });
      const again = (await post(personPath(staff, '/report'), asisten).expect(200)).body as Report;
      expect(again.overall).toBe(4);
    });

    it('lists every report to Personalia and only their department to a Kadep', async () => {
      await oneOnOne(staff).expect(201);
      await oneOnOne(iaStaff).expect(201);
      await post(personPath(staff, '/report'), asisten).expect(200);
      await post(personPath(iaStaff, '/report'), asisten).expect(200);
      const ids = async (who: Person) =>
        (
          (await get(`/assessments/${assessmentId}/reports`, who).expect(200)).body as {
            data: Report[];
          }
        ).data.map((r) => r.membership.id);

      expect((await ids(asisten)).sort()).toEqual(
        [staff.membershipId, iaStaff.membershipId].sort(),
      );
      expect(await ids(kadepIa)).toEqual([iaStaff.membershipId]);
      await get(`/assessments/${assessmentId}/reports`, staff).expect(403);
      await get('/assessments', kadepIa).expect(200);
      await get('/assessments', staff).expect(403);
      await get(`/assessments/${UNKNOWN}/reports`, kadepSrd).expect(404);
    });

    it('never returns a single rater score in the report', async () => {
      await oneOnOne(staff).expect(201);

      const res = await post(personPath(staff, '/report'), asisten).expect(200);

      expect(JSON.stringify(res.body)).not.toContain(kadepSrd.membershipId);
    });
  });

  describe('my report (US-24.7)', () => {
    it('shows my published report with anonymous comments and my 1-on-1, and emails me', async () => {
      // Arrange
      await oneOnOne(staff).expect(201);

      // Act
      await post(personPath(staff, '/report'), asisten).expect(200);

      // Assert
      const mine = (await get('/me/gdpf-reports', staff).expect(200)).body as {
        comments: string[];
        oneOnOnes: unknown[];
        overall: number;
      }[];
      expect(mine).toHaveLength(1);
      expect(mine[0]).toMatchObject({
        comments: ['Aktif di rapat.', 'Sigap membantu.'],
        overall: 4,
      });
      expect(mine[0]?.oneOnOnes).toHaveLength(1);
      expect(JSON.stringify(mine)).not.toContain(kadepSrd.membershipId);
      expect(JSON.stringify(mine)).not.toContain(iaStaff.membershipId);
      for (let i = 0; i < 50 && sent.length === 0; i++) await new Promise((r) => setTimeout(r, 20));
      expect(sent[0]?.subject).toContain('GDPF Ganjil');
      expect((await get('/me/gdpf-reports', iaStaff).expect(200)).body).toEqual([]);
    });
  });

  describe('appreciation (US-24.8)', () => {
    const publishFor = async (who: Person) => {
      await oneOnOne(who).expect(201);
      await post(personPath(who, '/report'), asisten).expect(200);
    };

    it('ranks the published reports, confirms them and shows the winners to every functionary', async () => {
      // Arrange
      await publishFor(staff);
      await publishFor(kadepSrd);

      // Act
      const preview = await get(`/assessments/${assessmentId}/appreciation`, asisten).expect(200);
      await post(`/assessments/${assessmentId}/appreciation/confirm`, asisten).expect(200);

      // Assert: the staff's report scored, the Kadep's has nothing to score and is not ranked
      expect(
        (preview.body as { category: string; membershipId: string }[]).map((w) => [
          w.category,
          w.membershipId,
        ]),
      ).toEqual([['STAFF', staff.membershipId]]);
      const latest = await get('/appreciation/latest', iaStaff).expect(200);
      expect((latest.body as { membership: { id: string } }[]).map((w) => w.membership.id)).toEqual(
        [staff.membershipId],
      );
    });

    it('replaces the winners when confirmed again', async () => {
      await publishFor(staff);
      await post(`/assessments/${assessmentId}/appreciation/confirm`, asisten).expect(200);
      await post(`/assessments/${assessmentId}/appreciation/confirm`, asisten).expect(200);

      expect(await prisma.appreciation.count()).toBe(1);
    });

    it('refuses to confirm without a ranked report (409), an unknown assessment (404) and others (403)', async () => {
      await post(`/assessments/${assessmentId}/appreciation/confirm`, asisten).expect(409);
      await post(`/assessments/${UNKNOWN}/appreciation/confirm`, asisten).expect(404);
      await get(`/assessments/${assessmentId}/appreciation`, kadepSrd).expect(403);
      expect((await get('/appreciation/latest', staff).expect(200)).body).toEqual([]);
    });
  });
});
