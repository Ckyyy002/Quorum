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
import { PDF, PNG } from './files';

interface Publication {
  id: string;
  status: string;
  platform: string;
  scheduledAt: string;
  postLink: string | null;
  reach: number | null;
}
interface Documentation {
  id: string;
  title: string;
  videoLink: string | null;
  file: { id: string } | null;
}
interface Person {
  userId: string;
  email: string;
  token: string;
}

const HOUR = 3_600_000;
const at = (hours: number) => new Date(Date.now() + hours * HOUR).toISOString();
const UNKNOWN = '0190a4f2-0000-7000-8000-000000000000';

describe('CMI publications and documentation (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let pic: Person;
  let srdStaff: Person;
  let sosmed: Person;
  let designer: Person;
  let iaStaff: Person;
  let ketua: Person;
  let prokerId: string;
  let srdId: string;
  let designId: string;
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
  const publish = (who: Person, body: object = {}, id = designId) =>
    post(`/design-requests/${id}/publications`, who, {
      platform: 'INSTAGRAM',
      caption: 'Open recruitment panitia dibuka!',
      scheduledAt: at(48),
      ...body,
    });
  const scheduled = async () => (await publish(pic).expect(201)).body as Publication;
  const document = (who: Person, fields: object, file?: Buffer, name = 'foto.png') => {
    const req = http().post(`/api/v1/prokers/${prokerId}/documentation`).set(bearer(who));
    for (const [key, value] of Object.entries({ title: 'Sesi pembukaan', ...fields })) {
      void req.field(key, String(value));
    }
    if (file) void req.attach('file', file, name);
    return req;
  };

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
    srdId = org.srd.id;
    const cmi = await prisma.department.create({
      data: { periodId: org.period.id, kesekjenanId: org.relasi.id, code: 'CMI', name: 'CMI' },
    });
    const biro = (code: string) =>
      prisma.biro.create({ data: { departmentId: cmi.id, code, name: code } });
    const creative = await biro('CREATIVE_DESIGN');
    const social = await biro('SOSIAL_MEDIA');
    const member = async (
      position: 'STAFF' | 'KETUA',
      departmentId?: string,
      biroId?: string,
    ): Promise<Person & { membershipId: string }> => {
      const user = await createUser(prisma);
      const m = await prisma.membership.create({
        data: { userId: user.id, periodId: org.period.id, position, departmentId, biroId },
      });
      return {
        userId: user.id,
        email: user.email,
        token: (await loginAs(app, user)).accessToken,
        membershipId: m.id,
      };
    };
    const picMember = await member('STAFF', org.srd.id);
    pic = picMember;
    srdStaff = await member('STAFF', org.srd.id);
    designer = await member('STAFF', cmi.id, creative.id);
    sosmed = await member('STAFF', cmi.id, social.id);
    iaStaff = await member('STAFF', org.ia.id);
    ketua = await member('KETUA');
    prokerId = (
      await prisma.proker.create({
        data: {
          name: 'Open Recruitment',
          type: 'AGENDA_MENENGAH',
          departmentId: org.srd.id,
          picMembershipId: picMember.membershipId,
        },
      })
    ).id;
    designId = (
      await prisma.designRequest.create({
        data: {
          prokerId,
          kind: 'FEED',
          brief: 'Poster open recruitment panitia.',
          size: '1080×1350 PNG',
          deadline: new Date(),
          status: 'DONE',
          resultLink: 'https://drive.example.com/desain',
          requesterId: pic.userId,
        },
      })
    ).id;
  });

  afterAll(async () => {
    await resetDatabase(prisma);
    await app.close();
  });

  describe('requesting a post (US-23.3)', () => {
    it('lets the requester schedule an approved design and shows it on the design', async () => {
      // Arrange + Act
      const res = await publish(pic).expect(201);

      // Assert
      expect(res.body).toMatchObject({ status: 'SCHEDULED', platform: 'INSTAGRAM' });
      const list = await get(`/design-requests/${designId}/publications`, pic).expect(200);
      expect((list.body as Publication[]).map((p) => p.id)).toEqual([(res.body as Publication).id]);
    });

    it('allows one live post per platform, and another platform beside it', async () => {
      await scheduled();
      await publish(pic).expect(409);
      await publish(pic, { platform: 'LINKEDIN' }).expect(201);
    });

    it('lets the platform be requested again after a cancellation', async () => {
      const p = await scheduled();
      await post(`/publications/${p.id}/cancel`, pic).expect(200);
      await publish(pic).expect(201);
    });

    it('refuses a design that is not approved yet with 409', async () => {
      await prisma.designRequest.update({ where: { id: designId }, data: { status: 'REVISION' } });
      await publish(pic).expect(409);
    });

    it('refuses anyone but the requester with 403', async () => {
      await publish(srdStaff).expect(403);
    });

    it('refuses a schedule in the past and an unknown platform with 400', async () => {
      await publish(pic, { scheduledAt: at(-1) }).expect(400);
      await publish(pic, { platform: 'TIKTOK' }).expect(400);
    });

    it('answers 404 for an unknown design and 401 without a token', async () => {
      await publish(pic, {}, UNKNOWN).expect(404);
      await http().post(`/api/v1/design-requests/${designId}/publications`).expect(401);
    });
  });

  describe('the social media calendar and posting (US-23.4)', () => {
    const today = () => wibYmd(new Date());
    const inAWeek = () => wibYmd(new Date(Date.now() + 7 * 24 * HOUR));

    it('shows live posts to CMI and BPH, filtered by platform, without cancelled ones', async () => {
      const ig = await scheduled();
      const li = (await publish(pic, { platform: 'LINKEDIN' }).expect(201)).body as Publication;
      await post(`/publications/${li.id}/cancel`, sosmed).expect(200);
      await publish(pic, { platform: 'X' }).expect(201);

      const all = await get(`/publications?from=${today()}&to=${inAWeek()}`, designer).expect(200);
      expect((all.body as Publication[]).map((p) => p.platform).sort()).toEqual(['INSTAGRAM', 'X']);
      const only = await get(
        `/publications?from=${today()}&to=${inAWeek()}&platform=INSTAGRAM`,
        ketua,
      ).expect(200);
      expect((only.body as Publication[]).map((p) => p.id)).toEqual([ig.id]);
    });

    it('hides the calendar from other departments and refuses a range over 42 days', async () => {
      await get(`/publications?from=${today()}&to=${inAWeek()}`, srdStaff).expect(403);
      await get(`/publications?from=2026-01-01&to=2026-03-01`, sosmed).expect(400);
    });

    it('lets Sosial Media reschedule a waiting post, not into the past', async () => {
      const p = await scheduled();
      const later = at(72);
      const res = await http()
        .patch(`/api/v1/publications/${p.id}`)
        .set(bearer(sosmed))
        .send({ scheduledAt: later })
        .expect(200);
      expect(new Date((res.body as Publication).scheduledAt).toISOString()).toBe(later);
      await http()
        .patch(`/api/v1/publications/${p.id}`)
        .set(bearer(sosmed))
        .send({ scheduledAt: at(-2) })
        .expect(400);
      await http()
        .patch(`/api/v1/publications/${p.id}`)
        .set(bearer(designer))
        .send({ scheduledAt: later })
        .expect(403);
    });

    it('marks a post POSTED with its link and emails the requester', async () => {
      const p = await scheduled();

      const res = await post(`/publications/${p.id}/posted`, sosmed, {
        postLink: 'https://www.instagram.com/p/abc',
      }).expect(200);

      expect(res.body).toMatchObject({
        status: 'POSTED',
        postLink: 'https://www.instagram.com/p/abc',
      });
      for (let i = 0; i < 50 && sent.length === 0; i++) await new Promise((r) => setTimeout(r, 20));
      expect(sent).toHaveLength(1);
      expect(sent[0]).toMatchObject({ to: pic.email });
      expect(sent[0]?.subject).toContain('INSTAGRAM');
    });

    it('refuses to post, reschedule or cancel twice with 409', async () => {
      const p = await scheduled();
      await post(`/publications/${p.id}/posted`, sosmed, { postLink: 'https://x.com/a' }).expect(
        200,
      );
      await post(`/publications/${p.id}/posted`, sosmed, { postLink: 'https://x.com/a' }).expect(
        409,
      );
      await post(`/publications/${p.id}/cancel`, pic).expect(409);
    });

    it('records engagement only after posting', async () => {
      const p = await scheduled();
      const numbers = { reach: 1200, likes: 150, comments: 12 };
      const put = () =>
        http().put(`/api/v1/publications/${p.id}/engagement`).set(bearer(sosmed)).send(numbers);
      await put().expect(409);
      await post(`/publications/${p.id}/posted`, sosmed, { postLink: 'https://x.com/a' }).expect(
        200,
      );

      const res = await put().expect(200);

      expect(res.body).toMatchObject(numbers);
      await http()
        .put(`/api/v1/publications/${p.id}/engagement`)
        .set(bearer(sosmed))
        .send({ ...numbers, likes: -1 })
        .expect(400);
    });

    it('lets only the requester or Sosial Media cancel, and 404 for an unknown post', async () => {
      const p = await scheduled();
      await post(`/publications/${p.id}/cancel`, srdStaff).expect(403);
      await post(`/publications/${UNKNOWN}/cancel`, pic).expect(404);
      await post(`/publications/${UNKNOWN}/posted`, sosmed, { postLink: 'https://x.com/a' }).expect(
        404,
      );
      await http()
        .put(`/api/v1/publications/${UNKNOWN}/engagement`)
        .set(bearer(sosmed))
        .send({ reach: 1, likes: 1, comments: 1 })
        .expect(404);
    });
  });

  describe('documentation (US-23.5)', () => {
    it('takes a photo from CMI and a video link from the department, newest first', async () => {
      const photo = await document(designer, { designRequestId: designId }, PNG).expect(201);
      await document(srdStaff, { title: 'Rekaman', videoLink: 'https://youtu.be/x' }).expect(201);

      const list = await get(`/prokers/${prokerId}/documentation`, ketua).expect(200);

      expect((list.body as { data: Documentation[] }).data.map((d) => d.title)).toEqual([
        'Rekaman',
        'Sesi pembukaan',
      ]);
      const file = await get(`/documentation/${(photo.body as Documentation).id}/file`, pic);
      expect(file.status).toBe(200);
      expect(file.headers['content-type']).toBe('image/png');
    });

    it('refuses neither or both media, a PDF, and a design of another proker with 400', async () => {
      await document(designer, {}).expect(400);
      await document(designer, { videoLink: 'https://youtu.be/x' }, PNG).expect(400);
      await document(designer, {}, PDF, 'foto.pdf').expect(400);
      const other = await prisma.proker.create({
        data: {
          name: 'Lain',
          type: 'AGENDA_MENENGAH',
          departmentId: srdId,
        },
      });
      const otherDesign = await prisma.designRequest.create({
        data: {
          prokerId: other.id,
          kind: 'FEED',
          brief: 'Desain lain.',
          size: 'A4',
          deadline: new Date(),
          requesterId: pic.userId,
        },
      });
      await document(designer, { designRequestId: otherDesign.id }, PNG).expect(400);
      await document(designer, { designRequestId: UNKNOWN }, PNG).expect(404);
    });

    it('refuses a photo over 10 MB with 413', async () => {
      await document(designer, {}, Buffer.concat([PNG, Buffer.alloc(10 * 1024 * 1024)])).expect(
        413,
      );
    });

    it('keeps documentation from other departments (403) and unknown proker (404)', async () => {
      const photo = (await document(designer, {}, PNG).expect(201)).body as Documentation;
      await document(iaStaff, {}, PNG).expect(403);
      await get(`/prokers/${prokerId}/documentation`, iaStaff).expect(403);
      await get(`/documentation/${photo.id}/file`, iaStaff).expect(403);
      await get(`/documentation/${UNKNOWN}/file`, pic).expect(404);
      await get(`/prokers/${UNKNOWN}/documentation`, ketua).expect(404);
    });
  });
});
