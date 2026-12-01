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

interface Partner {
  id: string;
  name: string;
}
interface Alumnus {
  id: string;
  consentToContact: boolean;
  contact: string | null;
}
interface Collaboration {
  id: string;
  status: string;
  endingSoon: boolean;
  mou: { id: string } | null;
}
interface RelationRequest {
  id: string;
  status: string;
  response: string | null;
  collaboration: { id: string } | null;
}
interface Page<T> {
  data: T[];
  meta: { total: number };
}
interface Sent {
  to: string;
  subject: string;
}

const DAY = 24 * 3_600_000;
/** A WIB day `days` from now, as the web form sends it. */
const day = (days: number) => wibYmd(new Date(Date.now() + days * DAY));

describe('EA relations (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let ea: string;
  let ketua: string;
  let swStaff: string;
  let srdLead: { email: string; token: string };
  let srdStaff: string;
  let iaLead: string;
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
  const post = (path: string, token: string, body: object) =>
    http().post(`/api/v1${path}`).set(bearer(token)).send(body);
  const get = (path: string, token: string) => http().get(`/api/v1${path}`).set(bearer(token));

  const newPartner = async (name = 'PT Telkom') =>
    (
      await post('/partners', ea, {
        name,
        kind: 'PERUSAHAAN',
        contactPerson: 'Rina (0812-1111-2222)',
      }).expect(201)
    ).body as Partner;
  const newCollaboration = async (over: object = {}) => {
    const partner = await newPartner(`Mitra ${Math.random()}`);
    return (
      await post('/collaborations', ea, {
        title: 'Sponsorship Schematics',
        kind: 'SPONSORSHIP',
        partnerId: partner.id,
        ...over,
      }).expect(201)
    ).body as Collaboration;
  };
  const fileRequest = (token = srdLead.token, over: object = {}) =>
    post(`/prokers/${prokerId}/relation-requests`, token, {
      need: 'PEMBICARA',
      description: 'Butuh pembicara alumni bidang data.',
      deadline: day(14),
      ...over,
    });

  async function mailTo(email: string): Promise<Sent | undefined> {
    for (let i = 0; i < 50 && !sent.some((s) => s.to === email); i++) {
      await new Promise((r) => setTimeout(r, 20));
    }
    return sent.find((s) => s.to === email);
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
    const dept = (code: string) =>
      prisma.department.create({
        data: { periodId: org.period.id, kesekjenanId: org.relasi.id, code, name: code },
      });
    const eaDept = await dept('EA');
    const sw = await dept('SW');
    const member = async (position: string, departmentId?: string) => {
      const user = await createUser(prisma);
      await prisma.membership.create({
        data: {
          userId: user.id,
          periodId: org.period.id,
          position: position as 'STAFF',
          departmentId,
        },
      });
      return { email: user.email, token: (await loginAs(app, user)).accessToken };
    };
    ea = (await member('STAFF', eaDept.id)).token;
    ketua = (await member('KETUA')).token;
    swStaff = (await member('STAFF', sw.id)).token;
    srdLead = await member('SEKRETARIS_DEPARTEMEN', org.srd.id);
    srdStaff = (await member('STAFF', org.srd.id)).token;
    iaLead = (await member('KEPALA_DEPARTEMEN', org.ia.id)).token;
    prokerId = (
      await prisma.proker.create({
        data: { name: 'Data Talk', type: 'AGENDA_MENENGAH', departmentId: org.srd.id },
      })
    ).id;
  });

  afterAll(async () => {
    await resetDatabase(prisma);
    await app.close();
  });

  describe('partners (US-21.1)', () => {
    it('lets EA record a partner and BPH read it', async () => {
      const partner = await newPartner();

      const res = await get('/partners?q=telkom', ketua).expect(200);

      expect((res.body as Page<Partner>).data.map((p) => p.id)).toEqual([partner.id]);
    });

    it('refuses a second partner with the same name (409)', async () => {
      await newPartner('PT Telkom');

      await post('/partners', ea, {
        name: 'PT Telkom',
        kind: 'INSTANSI',
        contactPerson: 'Budi',
      }).expect(409);
    });

    it('keeps contact data from other functionaries and stops BPH from writing (403)', async () => {
      const partner = await newPartner();

      await get('/partners', swStaff).expect(403);
      await get(`/partners/${partner.id}`, srdLead.token).expect(403);
      await http()
        .patch(`/api/v1/partners/${partner.id}`)
        .set(bearer(ketua))
        .send({ notes: 'x' })
        .expect(403);
    });

    it('answers 401 without a token, 400 for a bad kind and 404 for an unknown partner', async () => {
      await http().get('/api/v1/partners').expect(401);
      await post('/partners', ea, { name: 'X Corp', kind: 'TOKO', contactPerson: 'Budi' }).expect(
        400,
      );
      await get('/partners/0190a4f2-0000-7000-8000-000000000000', ea).expect(404);
    });

    it('updates a partner', async () => {
      const partner = await newPartner();

      const res = await http()
        .patch(`/api/v1/partners/${partner.id}`)
        .set(bearer(ea))
        .send({ notes: 'Sponsor tetap' })
        .expect(200);

      expect(res.body).toMatchObject({ notes: 'Sponsor tetap' });
    });

    it('refuses renaming a partner to a name another partner has (409)', async () => {
      await newPartner('PT Telkom');
      const other = await newPartner('PT Indosat');

      await http()
        .patch(`/api/v1/partners/${other.id}`)
        .set(bearer(ea))
        .send({ name: 'PT Telkom' })
        .expect(409);
    });
  });

  describe('alumni (US-21.2)', () => {
    const alumnus = { name: 'Andi Pratama', batchYear: 2015, company: 'Gojek' };

    it('stores a contact only with consent (400 otherwise)', async () => {
      await post('/alumni', ea, { ...alumnus, contact: 'andi@example.com' }).expect(400);

      const res = await post('/alumni', ea, {
        ...alumnus,
        consentToContact: true,
        contact: 'andi@example.com',
      }).expect(201);

      expect(res.body).toMatchObject({ consentToContact: true, contact: 'andi@example.com' });
    });

    it('erases the stored contact when consent is withdrawn', async () => {
      const created = (
        await post('/alumni', ea, { ...alumnus, consentToContact: true, contact: '0812' }).expect(
          201,
        )
      ).body as Alumnus;

      const res = await http()
        .patch(`/api/v1/alumni/${created.id}`)
        .set(bearer(ea))
        .send({ consentToContact: false })
        .expect(200);

      expect(res.body).toMatchObject({ consentToContact: false, contact: null });
    });

    it('lists alumni by batch for BPH and hides them from other functionaries', async () => {
      await post('/alumni', ea, alumnus).expect(201);
      await post('/alumni', ea, { ...alumnus, name: 'Sari', batchYear: 2018 }).expect(201);

      const res = await get('/alumni?batchYear=2018', ketua).expect(200);

      expect((res.body as Page<Alumnus>).meta.total).toBe(1);
      await get('/alumni', swStaff).expect(403);
    });

    it('finds an alumnus by company and opens it, 404 for an unknown one', async () => {
      const created = (await post('/alumni', ea, alumnus).expect(201)).body as Alumnus;

      const found = await get('/alumni?q=gojek', ketua).expect(200);

      expect((found.body as Page<Alumnus>).data.map((a) => a.id)).toEqual([created.id]);
      await get(`/alumni/${created.id}`, ea).expect(200);
      await get('/alumni/0190a4f2-0000-7000-8000-000000000000', ea).expect(404);
    });
  });

  describe('collaborations (US-21.3)', () => {
    it('needs exactly one counterpart (400) that exists (404)', async () => {
      const partner = await newPartner();
      const base = { title: 'Kunjungan industri', kind: 'KUNJUNGAN' };

      await post('/collaborations', ea, base).expect(400);
      const alumnus = (await post('/alumni', ea, { name: 'Andi', batchYear: 2015 }).expect(201))
        .body as Alumnus;
      await post('/collaborations', ea, {
        ...base,
        partnerId: partner.id,
        alumnusId: alumnus.id,
      }).expect(400);
      await post('/collaborations', ea, {
        ...base,
        partnerId: '0190a4f2-0000-7000-8000-000000000000',
      }).expect(404);
    });

    it('moves the status one step at a time and refuses a skipped step (409)', async () => {
      const c = await newCollaboration();

      await post(`/collaborations/${c.id}/status`, ea, { status: 'DISEPAKATI' }).expect(409);
      const res = await post(`/collaborations/${c.id}/status`, ea, { status: 'NEGOSIASI' }).expect(
        200,
      );

      expect((res.body as Collaboration).status).toBe('NEGOSIASI');
      await post(`/collaborations/${c.id}/status`, ketua, { status: 'BATAL' }).expect(403);
    });

    it('flags and filters collaborations ending within 30 days', async () => {
      const soon = await newCollaboration({ endDate: day(10), prokerId });
      await newCollaboration({ endDate: day(90) });
      await newCollaboration();

      const res = await get('/collaborations?endingSoon=true', ea).expect(200);

      const page = res.body as Page<Collaboration>;
      expect(page.data.map((c) => c.id)).toEqual([soon.id]);
      expect(page.data[0]?.endingSoon).toBe(true);
    });

    it('stops flagging a collaboration once it is finished', async () => {
      const c = await newCollaboration({ endDate: day(5) });
      await prisma.collaboration.update({ where: { id: c.id }, data: { status: 'SELESAI' } });

      const res = await get(`/collaborations/${c.id}`, ea).expect(200);

      expect((res.body as Collaboration).endingSoon).toBe(false);
    });

    it('edits a collaboration end date and refuses an unknown proker (404)', async () => {
      const c = await newCollaboration({ endDate: day(90) });
      const patch = (body: object) =>
        http().patch(`/api/v1/collaborations/${c.id}`).set(bearer(ea)).send(body);

      const res = await patch({ endDate: day(7), value: 2_500_000 }).expect(200);

      expect(res.body).toMatchObject({ endingSoon: true, value: 2_500_000 });
      await patch({ prokerId: '0190a4f2-0000-7000-8000-000000000000' }).expect(404);
    });

    it('stores a MoU PDF and serves it back to BPH', async () => {
      const c = await newCollaboration();

      const res = await http()
        .put(`/api/v1/collaborations/${c.id}/mou`)
        .set(bearer(ea))
        .attach('file', PDF, 'mou.pdf')
        .expect(200);

      expect((res.body as Collaboration).mou).not.toBeNull();
      const file = await get(`/collaborations/${c.id}/mou`, ketua).expect(200);
      expect(file.headers['content-type']).toBe('application/pdf');
    });

    it('refuses a MoU that is missing or not a PDF (400) or over 10 MB (413)', async () => {
      const c = await newCollaboration();
      const put = () => http().put(`/api/v1/collaborations/${c.id}/mou`).set(bearer(ea));

      await put().expect(400);
      await put().attach('file', PNG, 'mou.png').expect(400);
      await put()
        .attach('file', Buffer.concat([PDF, Buffer.alloc(10 * 1024 * 1024)]), 'big.pdf')
        .expect(413);
    });

    it('answers 404 for the MoU of a collaboration without one', async () => {
      const c = await newCollaboration();

      await get(`/collaborations/${c.id}/mou`, ea).expect(404);
    });
  });

  describe('relation requests (US-21.4)', () => {
    it('lets the Sekdep of the proker department file a request', async () => {
      const res = await fileRequest().expect(201);

      expect(res.body).toMatchObject({ status: 'DITERIMA', need: 'PEMBICARA' });
    });

    it('refuses staff and leads of another department (403)', async () => {
      await fileRequest(srdStaff).expect(403);
      await fileRequest(iaLead).expect(403);
    });

    it('answers 404 for an unknown proker and 400 for a past deadline', async () => {
      await post('/prokers/0190a4f2-0000-7000-8000-000000000000/relation-requests', srdLead.token, {
        need: 'PEMBICARA',
        description: 'Butuh pembicara alumni.',
        deadline: day(14),
      }).expect(404);
      await fileRequest(srdLead.token, { deadline: day(-2) }).expect(400);
    });

    it('shows a proker requests to its department and EA, not to other departments', async () => {
      await fileRequest().expect(201);

      const own = await get(`/prokers/${prokerId}/relation-requests`, srdStaff).expect(200);
      const inbox = await get('/relation-requests?status=DITERIMA', ea).expect(200);

      expect((own.body as Page<RelationRequest>).meta.total).toBe(1);
      expect((inbox.body as Page<RelationRequest>).meta.total).toBe(1);
      await get(`/prokers/${prokerId}/relation-requests`, swStaff).expect(403);
      await get('/relation-requests', srdLead.token).expect(403);
    });

    it('lets EA meet the request with a collaboration and emails the requester', async () => {
      const req = (await fileRequest().expect(201)).body as RelationRequest;
      const c = await newCollaboration();
      await post(`/relation-requests/${req.id}/status`, ea, { status: 'DIPROSES' }).expect(200);

      const res = await post(`/relation-requests/${req.id}/status`, ea, {
        status: 'TERPENUHI',
        response: 'Sudah dapat pembicara.',
        collaborationId: c.id,
      }).expect(200);

      expect(res.body).toMatchObject({
        status: 'TERPENUHI',
        response: 'Sudah dapat pembicara.',
        collaboration: { id: c.id },
      });
      expect((await mailTo(srdLead.email))?.subject).toContain('Data Talk');
    });

    it('refuses a move the status table forbids (409) and a non-EA member (403)', async () => {
      const req = (await fileRequest().expect(201)).body as RelationRequest;

      await post(`/relation-requests/${req.id}/status`, ea, { status: 'TERPENUHI' }).expect(409);
      await post(`/relation-requests/${req.id}/status`, srdLead.token, {
        status: 'DIPROSES',
      }).expect(403);
      await get(`/relation-requests/${req.id}`, ketua).expect(200);
    });

    it('answers 404 for an unknown request or linked collaboration', async () => {
      const req = (await fileRequest().expect(201)).body as RelationRequest;
      const unknown = '0190a4f2-0000-7000-8000-000000000000';

      await post(`/relation-requests/${unknown}/status`, ea, { status: 'DIPROSES' }).expect(404);
      await post(`/relation-requests/${req.id}/status`, ea, {
        status: 'DIPROSES',
        collaborationId: unknown,
      }).expect(404);
    });
  });
});
