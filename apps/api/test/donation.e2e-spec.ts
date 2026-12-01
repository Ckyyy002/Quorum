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

interface Drive {
  id: string;
  status: string;
  target: number;
  collected: number;
  percent: number;
  disbursed: number;
  balance: number;
}
interface Donation {
  id: string;
  status: string;
  displayName: string;
  donor: { id: string } | null;
  reason: string | null;
}
interface Report {
  drive: Drive;
  donations: { data: Record<string, unknown>[]; meta: { total: number } };
  disbursements: { id: string; amount: number }[];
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
/** A WIB day `days` from today, as the web form sends it. */
const day = (days: number) => wibYmd(new Date(Date.now() + days * DAY));
const UNKNOWN = '0190a4f2-0000-7000-8000-000000000000';

describe('SSD donations (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let ssdLead: string;
  let ssdStaff: string;
  let srdStaff: string;
  let student: { email: string; token: string };
  let other: string;
  const sent: Sent[] = [];
  const fakeMail = {
    send: (to: Recipient, mail: { subject: string }) => {
      sent.push({ to: to.email, subject: mail.subject });
      return Promise.resolve();
    },
  };
  const http = () => request(app.getHttpServer());
  const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });
  const get = (path: string, token: string) => http().get(`/api/v1${path}`).set(bearer(token));
  const post = (path: string, token: string, body: object = {}) =>
    http().post(`/api/v1${path}`).set(bearer(token)).send(body);

  /** Multipart like the web form sends it. */
  function form(path: string, token: string, fields: object, file?: Buffer, name = 'bukti.pdf') {
    const req = http().post(`/api/v1${path}`).set(bearer(token));
    for (const [key, value] of Object.entries(fields)) void req.field(key, String(value));
    if (file) void req.attach('file', file, name);
    return req;
  }
  const driveFields = (over: object = {}) => ({
    title: 'Galang Dana Banjir',
    description: 'Bantuan logistik untuk warga terdampak.',
    target: 1_000_000,
    startsOn: day(-1),
    endsOn: day(7),
    officialAccount: 'BNI 0123456789 a.n. HMTC ITS',
    ...over,
  });
  const newDrive = async (over: object = {}) =>
    (await form('/donation-drives', ssdLead, driveFields(over)).expect(201)).body as Drive;
  const donate = (driveId: string, token: string, over: object = {}, file: Buffer | null = PDF) =>
    form(
      `/donation-drives/${driveId}/donations`,
      token,
      { amount: 300_000, transferredOn: day(0), displayName: 'Budi TC 2024', ...over },
      file ?? undefined,
    );
  const verified = async (driveId: string, amount: number) => {
    const d = (await donate(driveId, student.token, { amount }).expect(201)).body as Donation;
    await post(`/donations/${d.id}/decision`, ssdStaff, { status: 'VERIFIED' }).expect(200);
    return d;
  };
  const disburse = (driveId: string, amount: number, token = ssdLead, file: Buffer | null = PDF) =>
    form(
      `/donation-drives/${driveId}/disbursements`,
      token,
      {
        disbursedOn: day(0),
        recipient: 'Posko Tanggulangin',
        amount,
        description: 'Beras 100 kg.',
      },
      file ?? undefined,
    );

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
    const ssd = await prisma.department.create({
      data: { periodId: org.period.id, kesekjenanId: org.relasi.id, code: 'SSD', name: 'SSD' },
    });
    const member = async (position: 'STAFF' | 'KEPALA_DEPARTEMEN', departmentId: string) => {
      const user = await createUser(prisma);
      await prisma.membership.create({
        data: { userId: user.id, periodId: org.period.id, position, departmentId },
      });
      return (await loginAs(app, user)).accessToken;
    };
    const verifiedStudent = async () => {
      const user = await createUser(prisma);
      await prisma.studentVerification.create({
        data: { userId: user.id, nrp: user.id.slice(-10), batchYear: 2024, status: 'APPROVED' },
      });
      return { email: user.email, token: (await loginAs(app, user)).accessToken };
    };
    ssdLead = await member('KEPALA_DEPARTEMEN', ssd.id);
    ssdStaff = await member('STAFF', ssd.id);
    srdStaff = await member('STAFF', org.srd.id);
    student = await verifiedStudent();
    other = (await verifiedStudent()).token;
  });

  afterAll(async () => {
    await resetDatabase(prisma);
    await app.close();
  });

  describe('drives (US-22.1)', () => {
    it('lets the Kadep SSD open a drive with a poster that students then see', async () => {
      const res = await form('/donation-drives', ssdLead, driveFields(), PNG, 'poster.png').expect(
        201,
      );
      const drive = res.body as Drive;

      const list = (await get('/donation-drives', student.token).expect(200)).body as Page<Drive>;

      expect(list.data.map((d) => d.id)).toEqual([drive.id]);
      expect(list.data[0]).toMatchObject({ collected: 0, percent: 0 });
      await get(`/donation-drives/${drive.id}/poster`, student.token).expect(200);
    });

    it('answers 401, 403 for SSD staff and other departments, 400 for an inverted period, 404 unknown', async () => {
      await http().get('/api/v1/donation-drives').expect(401);
      await form('/donation-drives', ssdStaff, driveFields()).expect(403);
      await form('/donation-drives', srdStaff, driveFields()).expect(403);
      await form('/donation-drives', ssdLead, driveFields({ endsOn: day(-3) })).expect(400);
      await get(`/donation-drives/${UNKNOWN}`, student.token).expect(404);
    });

    it('edits an open drive, and refuses edits and a second close once closed (409)', async () => {
      const drive = await newDrive();
      const edit = (fields: object) =>
        http()
          .patch(`/api/v1/donation-drives/${drive.id}`)
          .set(bearer(ssdLead))
          .field(Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, String(v)])));

      const res = await edit({ target: 2_000_000, endsOn: day(10) }).expect(200);
      expect((res.body as Drive).target).toBe(2_000_000);
      await post(`/donation-drives/${drive.id}/close`, ssdLead).expect(200);

      await edit({ target: 3_000_000 }).expect(409);
      await post(`/donation-drives/${drive.id}/close`, ssdLead).expect(409);
    });
  });

  describe('reporting a donation (US-22.2)', () => {
    it('records a donation with its proof as PENDING', async () => {
      const drive = await newDrive();

      const res = await donate(drive.id, student.token).expect(201);

      expect(res.body).toMatchObject({ status: 'PENDING', displayName: 'Budi TC 2024' });
    });

    it('refuses a missing or wrong proof (400), a proof over 2 MB (413), a missing name and a future transfer', async () => {
      const drive = await newDrive();

      await donate(drive.id, student.token, {}, null).expect(400);
      await donate(drive.id, student.token, {}, Buffer.from('not a file')).expect(400);
      await donate(
        drive.id,
        student.token,
        {},
        Buffer.concat([PDF, Buffer.alloc(2 * 1024 * 1024)]),
      ).expect(413);
      await donate(drive.id, student.token, { displayName: '' }).expect(400);
      await donate(drive.id, student.token, { transferredOn: day(2) }).expect(400);
    });

    it('refuses a closed drive and one that has not started (409)', async () => {
      const closed = await newDrive();
      await post(`/donation-drives/${closed.id}/close`, ssdLead).expect(200);
      const later = await newDrive({ startsOn: day(3), endsOn: day(9) });

      await donate(closed.id, student.token).expect(409);
      await donate(later.id, student.token).expect(409);
      await donate(UNKNOWN, student.token).expect(404);
    });

    it('never names an anonymous donor, not even to SSD', async () => {
      const drive = await newDrive();
      const d = (
        await donate(drive.id, student.token, { anonymous: 'true', displayName: '' }).expect(201)
      ).body as Donation;
      await post(`/donations/${d.id}/decision`, ssdStaff, { status: 'VERIFIED' }).expect(200);

      const queue = (await get(`/donation-drives/${drive.id}/donations`, ssdStaff).expect(200))
        .body as Page<Donation>;
      const report = (await get(`/donation-drives/${drive.id}/report`, other).expect(200))
        .body as Report;

      expect(queue.data[0]).toMatchObject({ displayName: 'Anonim', donor: null });
      expect(report.donations.data[0]).toMatchObject({ name: 'Anonim', amount: 300_000 });
    });
  });

  describe('verification (US-22.3)', () => {
    it('lets SSD staff verify and emails the donor; a second decision is 409', async () => {
      const drive = await newDrive();
      const d = (await donate(drive.id, student.token).expect(201)).body as Donation;

      await post(`/donations/${d.id}/decision`, srdStaff, { status: 'VERIFIED' }).expect(403);
      await post(`/donations/${d.id}/decision`, ssdStaff, { status: 'VERIFIED' }).expect(200);

      expect(await mailTo(student.email, 'diverifikasi')).toBeDefined();
      await post(`/donations/${d.id}/decision`, ssdStaff, {
        status: 'REJECTED',
        reason: 'Terlambat diputuskan.',
      }).expect(409);
      await post(`/donations/${UNKNOWN}/decision`, ssdStaff, { status: 'VERIFIED' }).expect(404);
    });

    it('needs a reason to reject, which the donor then sees in Donasiku', async () => {
      const drive = await newDrive();
      const d = (await donate(drive.id, student.token).expect(201)).body as Donation;

      await post(`/donations/${d.id}/decision`, ssdStaff, { status: 'REJECTED' }).expect(400);
      await post(`/donations/${d.id}/decision`, ssdStaff, {
        status: 'REJECTED',
        reason: 'Nominal di bukti tidak sama.',
      }).expect(200);

      const mine = (await get('/me/donations', student.token).expect(200)).body as Page<Donation>;
      expect(mine.data[0]).toMatchObject({
        status: 'REJECTED',
        reason: 'Nominal di bukti tidak sama.',
      });
      expect(await mailTo(student.email, 'ditolak')).toBeDefined();
    });

    it('shows the transfer proof only to SSD and the donor', async () => {
      const drive = await newDrive();
      const d = (await donate(drive.id, student.token).expect(201)).body as Donation;

      await get(`/donations/${d.id}/proof`, student.token).expect(200);
      await get(`/donations/${d.id}/proof`, ssdStaff).expect(200);
      await get(`/donations/${d.id}/proof`, other).expect(403);
      await get(`/donations/${UNKNOWN}/proof`, ssdStaff).expect(404);
      await get(`/donation-drives/${drive.id}/donations`, other).expect(403);
    });
  });

  describe('disbursements and the report (US-22.4, 22.5)', () => {
    it('counts only verified donations and keeps disbursements within them (409)', async () => {
      const drive = await newDrive();
      await verified(drive.id, 400_000);
      await donate(drive.id, other, { amount: 999_000 }).expect(201); // still PENDING

      await disburse(drive.id, 400_001).expect(409);
      await disburse(drive.id, 150_000, ssdStaff).expect(403);
      await disburse(drive.id, 150_000, ssdLead, null).expect(400);
      const paid = await disburse(drive.id, 150_000).expect(201);

      const report = (await get(`/donation-drives/${drive.id}/report`, other).expect(200))
        .body as Report;
      expect(report.drive).toMatchObject({
        target: 1_000_000,
        collected: 400_000,
        percent: 40,
        disbursed: 150_000,
        balance: 250_000,
      });
      expect(report.donations.meta.total).toBe(1);
      const list = (await get('/donation-drives', other).expect(200)).body as Page<Drive>;
      expect(list.data[0]).toMatchObject({ collected: 400_000, percent: 40 });
      expect(Object.keys(report.donations.data[0] ?? {})).not.toContain('proof');
      await get(`/disbursements/${(paid.body as { id: string }).id}/proof`, other).expect(200);
    });

    it('lets only one of two disbursements through when together they exceed the balance', async () => {
      const drive = await newDrive();
      await verified(drive.id, 300_000);

      const results = await Promise.all([disburse(drive.id, 200_000), disburse(drive.id, 200_000)]);

      expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    });

    it('still records disbursements after the drive is closed', async () => {
      const drive = await newDrive();
      await verified(drive.id, 100_000);
      await post(`/donation-drives/${drive.id}/close`, ssdLead).expect(200);

      await disburse(drive.id, 100_000).expect(201);
      await disburse(UNKNOWN, 1).expect(404);
    });
  });
});
