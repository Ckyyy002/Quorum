import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module';
import { wibDay } from '../src/common/wib';
import type { Prisma } from '../src/generated/prisma/client';
import { PrismaService } from '../src/prisma/prisma.service';
import { setupApp } from '../src/setup-app';
import { resetDatabase } from './database';
import { createStructure, createUser, loginAs } from './factories';

type Structure = Awaited<ReturnType<typeof createStructure>>;
interface Member {
  token: string;
  membershipId: string;
}
interface Calendar {
  prokers: { name: string; eventDate: string }[];
  meetings: { title: string }[];
  clashDays: string[];
}

/** Fixed December 2026 days: the calendar takes any range, so the tests do not need today's date. */
const RANGE = 'from=2026-11-30&to=2027-01-10';

describe('Cabinet calendar (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let org: Structure;
  let ketua: Member;
  let adm: Member;
  let kadepSrd: Member;
  let staffIa: Member;
  const http = () => request(app.getHttpServer());
  const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });
  const calendar = async (token: string, query = '') =>
    (await http().get(`/api/v1/calendar?${RANGE}${query}`).set(bearer(token)).expect(200))
      .body as Calendar;

  async function memberOf(
    data: Omit<Prisma.MembershipUncheckedCreateInput, 'userId' | 'periodId'>,
  ): Promise<Member> {
    const user = await createUser(prisma);
    const m = await prisma.membership.create({
      data: { ...data, userId: user.id, periodId: org.period.id },
    });
    return { token: (await loginAs(app, user)).accessToken, membershipId: m.id };
  }

  const proker = (name: string, departmentId: string, day: string, status?: 'CANCELLED') =>
    prisma.proker.create({
      data: { name, departmentId, type: 'AGENDA_MENENGAH', eventDate: wibDay(day), status },
    });

  const meeting = (title: string, organizer: Member, invitees: Member[], departmentId?: string) =>
    prisma.meeting.create({
      data: {
        title,
        periodId: org.period.id,
        type: departmentId ? 'DEPARTEMEN' : 'BPH',
        departmentId,
        agenda: [],
        startsAt: new Date('2026-12-10T19:00:00+07:00'),
        durationMin: 60,
        location: 'Sekre',
        qrSecret: 'test-secret',
        organizerMembershipId: organizer.membershipId,
        invitations: { create: invitees.map((i) => ({ membershipId: i.membershipId })) },
      },
    });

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
    ketua = await memberOf({ position: 'KETUA' });
    adm = await memberOf({ position: 'SEKJEN_ADMINISTRASI_1', coversKesekjenanId: org.relasi.id });
    kadepSrd = await memberOf({ position: 'KEPALA_DEPARTEMEN', departmentId: org.srd.id });
    staffIa = await memberOf({ position: 'STAFF', departmentId: org.ia.id });

    await proker('Bluecamp', org.srd.id, '2026-12-05');
    await proker('Alumni Gathering', org.ia.id, '2026-12-05');
    await proker('LKMM', org.srd.id, '2026-12-20');
    await proker('Cancelled Expo', org.ia.id, '2026-12-20', 'CANCELLED');
    await proker('Next year', org.srd.id, '2027-02-01');
    await meeting('Rapat Departemen SRD', kadepSrd, [kadepSrd], org.srd.id);
    await meeting('Rapat BPH', ketua, [ketua, adm]);
  });

  afterAll(async () => {
    await resetDatabase(prisma);
    await app.close();
  });

  it('lists proker events and my meetings in the range', async () => {
    // Act
    const result = await calendar(kadepSrd.token);

    // Assert
    expect(result.prokers.map((p) => p.name)).toEqual(['Alumni Gathering', 'Bluecamp', 'LKMM']);
    expect(result.meetings.map((m) => m.title)).toEqual(['Rapat Departemen SRD']);
  });

  it('shows every meeting to the Ketua and Sekjen Adm but only invited ones to staff', async () => {
    const titles = async (token: string) =>
      (await calendar(token)).meetings.map((m) => m.title).sort();

    expect(await titles(ketua.token)).toEqual(['Rapat BPH', 'Rapat Departemen SRD']);
    expect(await titles(adm.token)).toEqual(['Rapat BPH', 'Rapat Departemen SRD']);
    expect(await titles(staffIa.token)).toEqual([]);
  });

  it('flags clash days across the cabinet even when filtered, ignoring cancelled proker', async () => {
    const result = await calendar(staffIa.token, `&departmentId=${org.srd.id}`);

    expect(result.prokers.map((p) => p.name)).toEqual(['Bluecamp', 'LKMM']);
    // 5 Dec: Bluecamp (SRD) + Alumni Gathering (IA). 20 Dec: LKMM + a cancelled proker → no clash.
    expect(result.clashDays).toEqual([wibDay('2026-12-05').toISOString()]);
  });

  it('filters by kesekjenan and kind', async () => {
    const relasi = await calendar(ketua.token, `&kesekjenanId=${org.relasi.id}`);
    const onlyMeetings = await calendar(ketua.token, '&kind=MEETING');

    expect(relasi.prokers.map((p) => p.name)).toEqual(['Alumni Gathering']);
    expect(relasi.meetings).toEqual([]);
    expect(onlyMeetings.prokers).toEqual([]);
    expect(onlyMeetings.meetings).toHaveLength(2);
  });

  it('lets the Admin see proker only, without meetings, when kind=PROKER', async () => {
    const admin = (await loginAs(app, await createUser(prisma, { isAdmin: true }))).accessToken;

    const result = await calendar(admin, '&kind=PROKER');

    expect(result.prokers).toHaveLength(3);
    expect(result.meetings).toEqual([]);
  });

  it('returns 400 for a bad range, 401 without a token and 403 for a guest', async () => {
    const guest = (await loginAs(app, await createUser(prisma))).accessToken;

    await http()
      .get('/api/v1/calendar?from=2026-12-02&to=2026-12-01')
      .set(bearer(ketua.token))
      .expect(400);
    await http()
      .get('/api/v1/calendar?from=2026-11-01&to=2026-12-31')
      .set(bearer(ketua.token))
      .expect(400);
    await http()
      .get('/api/v1/calendar?from=12/01/2026&to=2026-12-31')
      .set(bearer(ketua.token))
      .expect(400);
    await http().get(`/api/v1/calendar?${RANGE}&kind=TASK`).set(bearer(ketua.token)).expect(400);
    await http().get(`/api/v1/calendar?${RANGE}`).expect(401);
    await http().get(`/api/v1/calendar?${RANGE}`).set(bearer(guest)).expect(403);
  });

  it('warns about clashes when a proker event date is set, and still saves it', async () => {
    // Arrange
    const lkmm = await prisma.proker.findFirstOrThrow({ where: { name: 'LKMM' } });

    // Act
    const moved = await http()
      .patch(`/api/v1/prokers/${lkmm.id}`)
      .set(bearer(kadepSrd.token))
      .send({ eventDate: '2026-12-05' });
    const created = await http()
      .post(`/api/v1/departments/${org.srd.id}/prokers`)
      .set(bearer(kadepSrd.token))
      .send({ name: 'Quiet day', type: 'AGENDA_MENENGAH', eventDate: '2026-12-21' });

    // Assert
    expect(moved.status).toBe(200);
    expect((moved.body as { eventDate: string }).eventDate).toBe(
      wibDay('2026-12-05').toISOString(),
    );
    const clashes = (moved.body as { eventClashes: { name: string }[] }).eventClashes;
    expect(clashes.map((c) => c.name)).toEqual(['Alumni Gathering', 'Bluecamp']);
    expect(created.status).toBe(201);
    expect((created.body as { eventClashes: unknown[] }).eventClashes).toEqual([]);
  });
});
