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

interface DesignRequest {
  id: string;
  status: string;
  revisions: number;
  nextMoves: string[];
  designer: { id: string } | null;
  resultFile: { id: string } | null;
}
interface Page<T> {
  data: T[];
  meta: { total: number };
}
interface Sent {
  to: string;
  subject: string;
}
interface Person {
  email: string;
  token: string;
  membershipId: string;
}

const DAY = 24 * 3_600_000;
const day = (days: number) => wibYmd(new Date(Date.now() + days * DAY));
const UNKNOWN = '0190a4f2-0000-7000-8000-000000000000';

describe('CMI design requests (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let srdLead: Person;
  let pic: Person;
  let srdStaff: Person;
  let designer: Person;
  let sosmed: Person;
  let iaStaff: Person;
  let ketua: Person;
  let prokerId: string;
  const sent: Sent[] = [];
  const fakeMail = {
    send: (to: Recipient, mail: { subject: string }) => {
      sent.push({ to: to.email, subject: mail.subject });
      return Promise.resolve();
    },
  };
  const http = () => request(app.getHttpServer());
  const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });
  const get = (path: string, who: Person) => http().get(`/api/v1${path}`).set(bearer(who.token));

  const ask = (who: Person, fields: object = {}, file?: Buffer) => {
    const req = http().post(`/api/v1/prokers/${prokerId}/design-requests`).set(bearer(who.token));
    const all = {
      kind: 'FEED',
      brief: 'Poster open recruitment panitia.',
      size: '1080×1350 PNG',
      deadline: day(5),
      ...fields,
    };
    for (const [key, value] of Object.entries(all)) void req.field(key, String(value));
    if (file) void req.attach('file', file, 'brief.pdf');
    return req;
  };
  const asked = async () => (await ask(srdLead).expect(201)).body as DesignRequest;
  const move = (id: string, who: Person, body: object) =>
    http().post(`/api/v1/design-requests/${id}/status`).set(bearer(who.token)).send(body);
  const upload = (id: string, who = designer) =>
    http()
      .put(`/api/v1/design-requests/${id}/result`)
      .set(bearer(who.token))
      .attach('file', PNG, 'desain.png');
  /** Accepted, worked on, result uploaded and sent for approval. */
  const awaiting = async () => {
    const r = await asked();
    await move(r.id, designer, {
      status: 'ACCEPTED',
      designerMembershipId: designer.membershipId,
    }).expect(200);
    await move(r.id, designer, { status: 'IN_PROGRESS' }).expect(200);
    await upload(r.id).expect(200);
    await move(r.id, designer, { status: 'AWAITING_APPROVAL' }).expect(200);
    return r;
  };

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
    const cmi = await prisma.department.create({
      data: { periodId: org.period.id, kesekjenanId: org.relasi.id, code: 'CMI', name: 'CMI' },
    });
    const biro = (code: string) =>
      prisma.biro.create({ data: { departmentId: cmi.id, code, name: code } });
    const creative = await biro('CREATIVE_DESIGN');
    const social = await biro('SOSIAL_MEDIA');
    const member = async (
      position: 'STAFF' | 'KEPALA_DEPARTEMEN' | 'KETUA',
      departmentId?: string,
      biroId?: string,
    ): Promise<Person> => {
      const user = await createUser(prisma);
      const m = await prisma.membership.create({
        data: { userId: user.id, periodId: org.period.id, position, departmentId, biroId },
      });
      return {
        email: user.email,
        token: (await loginAs(app, user)).accessToken,
        membershipId: m.id,
      };
    };
    srdLead = await member('KEPALA_DEPARTEMEN', org.srd.id);
    pic = await member('STAFF', org.srd.id);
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
          picMembershipId: pic.membershipId,
        },
      })
    ).id;
  });

  afterAll(async () => {
    await resetDatabase(prisma);
    await app.close();
  });

  describe('requesting (US-23.1)', () => {
    it('lets the Kadep and the PIC ask, with an optional brief attachment', async () => {
      const res = await ask(srdLead, {}, PDF).expect(201);
      await ask(pic).expect(201);

      expect(res.body).toMatchObject({ status: 'SUBMITTED', nextMoves: [] });
      await get(`/design-requests/${(res.body as DesignRequest).id}/brief`, designer).expect(200);
    });

    it('answers 401, 403 for other staff, 400 under three days, 404 for an unknown proker', async () => {
      await http().get('/api/v1/design-requests').expect(401);
      await ask(srdStaff).expect(403);
      await ask(srdLead, { deadline: day(2) }).expect(400);
      await http()
        .post(`/api/v1/prokers/${UNKNOWN}/design-requests`)
        .set(bearer(srdLead.token))
        .field('kind', 'FEED')
        .expect(404);
    });

    it('shows a proker requests to its department, Creative Design and BPH only', async () => {
      await asked();
      const list = (who: Person) => get(`/prokers/${prokerId}/design-requests`, who);

      expect(((await list(srdStaff).expect(200)).body as Page<DesignRequest>).meta.total).toBe(1);
      await list(designer).expect(200);
      await list(ketua).expect(200);
      await list(iaStaff).expect(403);
    });
  });

  describe('processing (US-23.2)', () => {
    it('gives the queue to Creative Design only, not Sosial Media', async () => {
      await asked();

      const queue = (await get('/design-requests', designer).expect(200))
        .body as Page<DesignRequest>;

      expect(queue.data[0]?.nextMoves).toEqual(['ACCEPTED', 'REJECTED']);
      await get('/design-requests', sosmed).expect(403);
      await get('/design-designers', designer).expect(200);
    });

    it('accepts only with a Creative Design designer and emails the requester', async () => {
      const r = await asked();

      await move(r.id, designer, { status: 'ACCEPTED' }).expect(400);
      await move(r.id, designer, {
        status: 'ACCEPTED',
        designerMembershipId: sosmed.membershipId,
      }).expect(400);
      await move(r.id, srdLead, {
        status: 'ACCEPTED',
        designerMembershipId: designer.membershipId,
      }).expect(403);
      const res = await move(r.id, designer, {
        status: 'ACCEPTED',
        designerMembershipId: designer.membershipId,
      }).expect(200);

      expect((res.body as DesignRequest).designer?.id).toBe(designer.membershipId);
      expect(await mailTo(srdLead.email, 'diterima')).toBeDefined();
    });

    it('needs the result before approval, and only while being worked on', async () => {
      const r = await asked();
      await upload(r.id).expect(409);
      await move(r.id, designer, {
        status: 'ACCEPTED',
        designerMembershipId: designer.membershipId,
      }).expect(200);
      await move(r.id, designer, { status: 'IN_PROGRESS' }).expect(200);

      await move(r.id, designer, { status: 'AWAITING_APPROVAL' }).expect(409);
      await http()
        .put(`/api/v1/design-requests/${r.id}/result`)
        .set(bearer(designer.token))
        .expect(400);
      await upload(r.id, sosmed).expect(403);
      await upload(r.id).expect(200);
      await move(r.id, designer, { status: 'AWAITING_APPROVAL' }).expect(200);
    });

    it('rejects with a reason, after which nothing moves (409)', async () => {
      const r = await asked();

      await move(r.id, designer, { status: 'REJECTED' }).expect(400);
      await move(r.id, designer, {
        status: 'REJECTED',
        note: 'Brief belum lengkap, kirim ulang.',
      }).expect(200);

      expect(await mailTo(srdLead.email, 'ditolak')).toBeDefined();
      await move(r.id, designer, {
        status: 'ACCEPTED',
        designerMembershipId: designer.membershipId,
      }).expect(409);
    });
  });

  describe('approval and revisions (US-23.2, 23.3)', () => {
    it('lets only the requester approve, and emails the designer', async () => {
      const r = await awaiting();

      await move(r.id, designer, { status: 'DONE' }).expect(403);
      await move(r.id, pic, { status: 'DONE' }).expect(403);
      const res = await move(r.id, srdLead, { status: 'DONE' }).expect(200);

      expect((res.body as DesignRequest).status).toBe('DONE');
      expect(await mailTo(designer.email, 'disetujui')).toBeDefined();
      await get(`/design-requests/${r.id}/result`, srdStaff).expect(200);
    });

    it('allows two revisions with a note, then only approval', async () => {
      const r = await awaiting();
      const revise = (note?: string) => move(r.id, srdLead, { status: 'REVISION', note });
      const redo = async () => {
        await move(r.id, designer, { status: 'IN_PROGRESS' }).expect(200);
        await move(r.id, designer, { status: 'AWAITING_APPROVAL' }).expect(200);
      };

      await revise().expect(400);
      await revise('Warna logo terlalu gelap.').expect(200);
      await redo();
      await revise('Font judul kurang besar.').expect(200);
      await redo();

      await revise('Sekali lagi ganti warna.').expect(409);
      const detail = (await get(`/design-requests/${r.id}`, srdLead).expect(200))
        .body as DesignRequest;
      expect(detail).toMatchObject({ revisions: 2, nextMoves: ['DONE', 'REVISION'] });
    });

    it('shows a request to its requester, Creative Design and the department, not to others (403)', async () => {
      const r = await asked();

      await get(`/design-requests/${r.id}`, srdStaff).expect(200);
      await get(`/design-requests/${r.id}`, designer).expect(200);
      await get(`/design-requests/${r.id}`, iaStaff).expect(403);
      await move(r.id, iaStaff, { status: 'ACCEPTED' }).expect(403);
      await get(`/design-requests/${UNKNOWN}`, designer).expect(404);
      await move(UNKNOWN, designer, { status: 'ACCEPTED' }).expect(404);

      const mine = (await get('/me/design-requests', srdLead).expect(200))
        .body as Page<DesignRequest>;
      expect(mine.meta.total).toBe(1);
    });
  });
});
