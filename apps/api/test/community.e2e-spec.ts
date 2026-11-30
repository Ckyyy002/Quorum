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
import { PNG } from './files';

interface Community {
  id: string;
  name: string;
  archivedAt: string | null;
  logo: { id: string } | null;
}
interface CommunityEvent {
  id: string;
  title: string;
  phase: 'UPCOMING' | 'PAST';
  signupLink: string | null;
  poster: { id: string } | null;
  community: { id: string };
}
interface Page<T> {
  data: T[];
  meta: { total: number };
}

const HOUR = 3_600_000;
/** An instant `hours` from now, as the web form sends it. */
const at = (hours: number) => new Date(Date.now() + hours * HOUR).toISOString();

describe('Communities and events (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let sti: { id: string; token: string };
  let rtStaff: string;
  let student: string;
  const http = () => request(app.getHttpServer());
  const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

  function send(
    method: 'post' | 'patch',
    path: string,
    token: string,
    data: Record<string, string>,
    file?: Buffer,
  ) {
    const req = http()[method](`/api/v1${path}`).set(bearer(token));
    for (const [key, value] of Object.entries(data)) void req.field(key, value);
    if (file) void req.attach('file', file, 'image.png');
    return req;
  }
  const communityFields = (over: Record<string, string> = {}) => ({
    name: 'TC Futsal',
    kind: 'OLAHRAGA',
    description: 'Latihan futsal tiap Jumat sore.',
    contactPerson: 'Budi (0812-3456-7890)',
    ...over,
  });
  const newCommunity = async (over: Record<string, string> = {}) =>
    (await send('post', '/communities', sti.token, communityFields(over)).expect(201))
      .body as Community;
  const eventFields = (communityId: string, over: Record<string, string> = {}) => ({
    communityId,
    title: 'Sparing TC vs SI',
    description: 'Sparing persahabatan untuk semua angkatan.',
    startsAt: at(24),
    endsAt: at(26),
    place: 'Lapangan futsal ITS',
    signupLink: 'https://forms.gle/abc',
    ...over,
  });
  const newEvent = async (communityId: string, over: Record<string, string> = {}) =>
    (await send('post', '/community-events', sti.token, eventFields(communityId, over)).expect(201))
      .body as CommunityEvent;
  /** A finished event cannot be posted through the API, so it is inserted directly. */
  const pastEvent = (communityId: string, title: string) =>
    prisma.communityEvent.create({
      data: {
        communityId,
        title,
        description: 'Sudah selesai.',
        startsAt: new Date(Date.now() - 50 * HOUR),
        endsAt: new Date(Date.now() - 48 * HOUR),
        place: 'GOR',
        createdById: sti.id,
        updatedById: sti.id,
      },
    });
  const events = async (query = '') =>
    (await http().get(`/api/v1/community-events${query}`).set(bearer(student)).expect(200))
      .body as Page<CommunityEvent>;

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
    const dept = (code: string) =>
      prisma.department.create({
        data: { periodId: org.period.id, kesekjenanId: org.pengembangan.id, code, name: code },
      });
    sti = await staffOf(org.period.id, (await dept('STI')).id);
    rtStaff = (await staffOf(org.period.id, (await dept('RT')).id)).token;
    const user = await createUser(prisma);
    await prisma.studentVerification.create({
      data: { userId: user.id, nrp: '5025241002', batchYear: 2024, status: 'APPROVED' },
    });
    student = (await loginAs(app, user)).accessToken;
  });

  afterAll(async () => {
    await resetDatabase(prisma);
    await app.close();
  });

  describe('communities (US-18.1)', () => {
    it('creates a community with its logo, readable by any Mahasiswa TC', async () => {
      const res = await send('post', '/communities', sti.token, communityFields(), PNG);

      expect(res.status).toBe(201);
      const c = res.body as Community;
      await http().get(`/api/v1/communities/${c.id}/logo`).set(bearer(student)).expect(200);
      await http().get(`/api/v1/communities/${c.id}`).set(bearer(student)).expect(200);
    });

    it('answers 409 for a name another community has, on create and on rename', async () => {
      await newCommunity();
      const other = await newCommunity({ name: 'TC Mobile Legends', kind: 'ESPORT' });

      await send('post', '/communities', sti.token, communityFields()).expect(409);
      await send('patch', `/communities/${other.id}`, sti.token, { name: 'TC Futsal' }).expect(409);
    });

    it('replaces the logo on edit and deletes the old file', async () => {
      const c = (await send('post', '/communities', sti.token, communityFields(), PNG).expect(201))
        .body as Community;

      const res = await send('patch', `/communities/${c.id}`, sti.token, {}, PNG).expect(200);

      expect((res.body as Community).logo?.id).not.toBe(c.logo?.id);
      expect(await prisma.fileAttachment.count({ where: { id: c.logo?.id } })).toBe(0);
    });

    it('moves an archived community out of the main list into ?archived=true', async () => {
      const c = await newCommunity();
      const list = async (q = '') =>
        (await http().get(`/api/v1/communities${q}`).set(bearer(student)).expect(200))
          .body as Page<Community>;

      await http().post(`/api/v1/communities/${c.id}/archive`).set(bearer(sti.token)).expect(200);

      expect((await list()).meta.total).toBe(0);
      expect((await list('?archived=true')).data[0]?.id).toBe(c.id);
      await http().post(`/api/v1/communities/${c.id}/archive`).set(bearer(sti.token)).expect(409);
    });

    it('answers 400 for an unknown kind, 404 for an unknown id, 403 outside STI and 401 without a token', async () => {
      const unknown = '0190d6c2-0000-7000-8000-000000000000';

      await send('post', '/communities', sti.token, communityFields({ kind: 'CATUR' })).expect(400);
      await send('patch', `/communities/${unknown}`, sti.token, { name: 'Baru' }).expect(404);
      await http().get(`/api/v1/communities/${unknown}`).set(bearer(student)).expect(404);
      await http()
        .post(`/api/v1/communities/${unknown}/archive`)
        .set(bearer(sti.token))
        .expect(404);
      await send('post', '/communities', rtStaff, communityFields()).expect(403);
      await send('post', '/communities', student, communityFields()).expect(403);
      await http().get('/api/v1/communities').expect(401);
    });
  });

  describe('events (US-18.2)', () => {
    it('posts an upcoming event with a poster', async () => {
      const c = await newCommunity();

      const res = await send('post', '/community-events', sti.token, eventFields(c.id), PNG);

      expect(res.status).toBe(201);
      const e = res.body as CommunityEvent;
      expect(e.phase).toBe('UPCOMING');
      const detail = await http()
        .get(`/api/v1/community-events/${e.id}`)
        .set(bearer(student))
        .expect(200);
      expect((detail.body as CommunityEvent).community.id).toBe(c.id);
      await http().get(`/api/v1/community-events/${e.id}/poster`).set(bearer(student)).expect(200);
    });

    it('answers 400 for an end before the start or an event that is already over', async () => {
      const c = await newCommunity();

      await send(
        'post',
        '/community-events',
        sti.token,
        eventFields(c.id, { endsAt: at(23) }),
      ).expect(400);
      await send(
        'post',
        '/community-events',
        sti.token,
        eventFields(c.id, { startsAt: at(-5), endsAt: at(-3) }),
      ).expect(400);
    });

    it('answers 404 for an unknown community and 409 for an archived one', async () => {
      const c = await newCommunity();
      await http().post(`/api/v1/communities/${c.id}/archive`).set(bearer(sti.token)).expect(200);

      await send(
        'post',
        '/community-events',
        sti.token,
        eventFields('0190d6c2-0000-7000-8000-000000000000'),
      ).expect(404);
      await send('post', '/community-events', sti.token, eventFields(c.id)).expect(409);
    });

    it('edits an event, checking a moved start against the stored end, and clears the link', async () => {
      const c = await newCommunity();
      const e = await newEvent(c.id);

      await send('patch', `/community-events/${e.id}`, sti.token, { startsAt: at(30) }).expect(400);
      const res = await send('patch', `/community-events/${e.id}`, sti.token, {
        signupLink: '',
        place: 'GOR ITS',
      }).expect(200);

      expect((res.body as CommunityEvent).signupLink).toBeNull();
    });

    it('lets only STI post or edit events (403) and answers 404 for an unknown event', async () => {
      const c = await newCommunity();
      const e = await newEvent(c.id);

      await send('post', '/community-events', rtStaff, eventFields(c.id)).expect(403);
      await send('patch', `/community-events/${e.id}`, student, { place: 'GOR' }).expect(403);
      await send('patch', '/community-events/0190d6c2-0000-7000-8000-000000000000', sti.token, {
        place: 'GOR',
      }).expect(404);
    });
  });

  describe('event posters (US-18.2)', () => {
    it('replaces the poster on edit and deletes the old file', async () => {
      const c = await newCommunity();
      const e = (
        await send('post', '/community-events', sti.token, eventFields(c.id), PNG).expect(201)
      ).body as CommunityEvent;

      const res = await send('patch', `/community-events/${e.id}`, sti.token, {}, PNG).expect(200);

      expect((res.body as CommunityEvent).poster?.id).not.toBe(e.poster?.id);
      expect(await prisma.fileAttachment.count({ where: { id: e.poster?.id } })).toBe(0);
    });
  });

  describe('browsing (US-18.3)', () => {
    it('lists upcoming events soonest first and moves finished ones to the archive', async () => {
      const c = await newCommunity();
      await newEvent(c.id, { title: 'Lusa', startsAt: at(48), endsAt: at(50) });
      await newEvent(c.id, { title: 'Besok', startsAt: at(24), endsAt: at(26) });
      await pastEvent(c.id, 'Minggu lalu');

      const upcoming = await events();
      const archive = await events('?past=true');

      expect(upcoming.data.map((e) => e.title)).toEqual(['Besok', 'Lusa']);
      expect(archive.data.map((e) => [e.title, e.phase])).toEqual([['Minggu lalu', 'PAST']]);
    });

    it('filters by community, kind and start day', async () => {
      const futsal = await newCommunity();
      const esport = await newCommunity({ name: 'TC Valorant', kind: 'ESPORT' });
      await newEvent(futsal.id, { title: 'Futsal' });
      await newEvent(esport.id, { title: 'Scrim', startsAt: at(24 * 5), endsAt: at(24 * 5 + 2) });
      const in5days = wibYmd(new Date(Date.now() + 5 * 24 * HOUR));

      expect((await events(`?communityId=${esport.id}`)).data[0]?.title).toBe('Scrim');
      expect((await events('?kind=OLAHRAGA')).data[0]?.title).toBe('Futsal');
      expect((await events(`?from=${in5days}&to=${in5days}`)).data.map((e) => e.title)).toEqual([
        'Scrim',
      ]);
    });

    it('answers 400 for a malformed day, 403 to an unverified guest and 404 for an unknown event', async () => {
      const guest = (await loginAs(app, await createUser(prisma))).accessToken;

      await http().get('/api/v1/community-events?from=besok').set(bearer(student)).expect(400);
      await http().get('/api/v1/community-events').set(bearer(guest)).expect(403);
      await http()
        .get('/api/v1/community-events/0190d6c2-0000-7000-8000-000000000000')
        .set(bearer(student))
        .expect(404);
    });
  });
});
