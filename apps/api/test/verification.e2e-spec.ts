import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module';
import type { ErrorBody } from '../src/common/filters/http-exception.filter';
import type { Recipient } from '../src/notification/domain/audience';
import { MailService } from '../src/notification/mail.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { setupApp } from '../src/setup-app';
import { resetDatabase } from './database';
import { createStructure, createUser, loginAs } from './factories';

interface Verification {
  id: string;
  status: string;
  reason: string | null;
  user: { id: string; nrp: string | null };
}
interface Sent {
  to: string;
  subject: string;
  html: string;
}

describe('Mahasiswa TC verification (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let adminToken: string;
  // The mailer is replaced by a fake that records what would be sent (CLAUDE.md: mock the mailer).
  const sent: Sent[] = [];
  const fakeMail = {
    send: (to: Recipient, mail: { subject: string; html: string }) => {
      sent.push({ to: to.email, ...mail });
      return Promise.resolve();
    },
  };
  const http = () => request(app.getHttpServer());
  const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });
  const body = { nrp: '5025241001', batchYear: 2024 };

  /** Listeners run after the response is sent, so wait until the expected mail arrived. */
  async function mailTo(email: string): Promise<Sent | undefined> {
    for (let i = 0; i < 50 && !sent.some((s) => s.to === email); i++) {
      await new Promise((r) => setTimeout(r, 20));
    }
    return sent.find((s) => s.to === email);
  }

  async function guest() {
    const user = await createUser(prisma);
    return { user, token: (await loginAs(app, user)).accessToken };
  }

  const ask = (token: string, data: object = body) =>
    http().post('/api/v1/me/verification').set(bearer(token)).send(data);
  const decide = (id: string, action: string, data: object = {}, token = adminToken) =>
    http().post(`/api/v1/verifications/${id}/${action}`).set(bearer(token)).send(data);
  const reason = { reason: 'NRP tidak ada di data jurusan' };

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
    adminToken = (await loginAs(app, await createUser(prisma, { isAdmin: true }))).accessToken;
  });

  afterAll(async () => {
    await resetDatabase(prisma);
    await app.close();
  });

  it('lets a guest request verification and the Admin approve it, setting the NRP and emailing the applicant', async () => {
    // Arrange
    const { user, token } = await guest();

    // Act
    const asked = await ask(token);
    const approved = await decide((asked.body as Verification).id, 'approve');

    // Assert
    expect(asked.status).toBe(201);
    expect((asked.body as Verification).status).toBe('PENDING');
    expect(approved.status).toBe(200);
    expect((approved.body as Verification).status).toBe('APPROVED');
    expect((approved.body as Verification).user.nrp).toBe(body.nrp);
    const me = await http().get('/api/v1/me').set(bearer(token)).expect(200);
    expect((me.body as { isMahasiswaTc: boolean }).isMahasiswaTc).toBe(true);
    expect((await mailTo(user.email))?.subject).toBe('Verifikasi Mahasiswa TC: disetujui');
  });

  it('counts an active functionary as Mahasiswa TC and refuses their request with 409', async () => {
    const org = await createStructure(prisma);
    const { user, token } = await guest();
    await prisma.membership.create({
      data: {
        userId: user.id,
        periodId: org.period.id,
        position: 'STAFF',
        departmentId: org.srd.id,
      },
    });

    const me = await http().get('/api/v1/me').set(bearer(token)).expect(200);

    expect((me.body as { isMahasiswaTc: boolean }).isMahasiswaTc).toBe(true);
    await ask(token).expect(409);
  });

  it('lets a rejected user re-apply with a new request, and shows the latest to them', async () => {
    const { user, token } = await guest();
    const first = (await ask(token).expect(201)).body as Verification;

    const rejected = await decide(first.id, 'reject', reason);
    const again = await ask(token, { ...body, batchYear: 2023 });

    expect(rejected.status).toBe(200);
    expect((rejected.body as Verification).reason).toBe(reason.reason);
    expect((await mailTo(user.email))?.html).toContain(reason.reason);
    expect(again.status).toBe(201);
    const mine = await http().get('/api/v1/me/verification').set(bearer(token)).expect(200);
    expect((mine.body as Verification).id).toBe((again.body as Verification).id);
  });

  it('revokes an approved verification with a reason', async () => {
    const { token } = await guest();
    const asked = (await ask(token).expect(201)).body as Verification;
    await decide(asked.id, 'approve').expect(200);

    const revoked = await decide(asked.id, 'revoke', reason);

    expect(revoked.status).toBe(200);
    expect((revoked.body as Verification).status).toBe('REVOKED');
    const me = await http().get('/api/v1/me').set(bearer(token)).expect(200);
    expect((me.body as { isMahasiswaTc: boolean }).isMahasiswaTc).toBe(false);
  });

  it('sorts the list by batch year when asked', async () => {
    const a = await guest();
    const b = await guest();
    await ask(a.token, { nrp: '5025241011', batchYear: 2022 }).expect(201);
    await ask(b.token, { nrp: '5025241012', batchYear: 2020 }).expect(201);

    const res = await http()
      .get('/api/v1/verifications?sort=batchYear:asc')
      .set(bearer(adminToken))
      .expect(200);

    expect((res.body as { data: { batchYear: number }[] }).data.map((v) => v.batchYear)).toEqual([
      2020, 2022,
    ]);
  });

  it('refuses a second pending request, a taken NRP and a decision in the wrong state with 409', async () => {
    const a = await guest();
    const b = await guest();
    const asked = (await ask(a.token).expect(201)).body as Verification;

    await ask(a.token).expect(409);
    await ask(b.token).expect(409); // the same NRP is in a's live request
    const neverApproved = await decide(asked.id, 'revoke', reason);
    expect(neverApproved.status).toBe(409);
    expect((neverApproved.body as ErrorBody).message).toBe('A PENDING request cannot be revoked');
    await decide(asked.id, 'approve').expect(200);
    await decide(asked.id, 'approve').expect(409);
    await ask(a.token, { ...body, nrp: '5025241002' }).expect(409); // verified already
  });

  it('refuses the approval with 409 when another account took the NRP while the request waited', async () => {
    // Arrange: a pending request, then someone else puts the same NRP on their profile
    const { token } = await guest();
    const asked = (await ask(token).expect(201)).body as Verification;
    const other = await guest();
    await http().patch('/api/v1/me').set(bearer(other.token)).send({ nrp: body.nrp }).expect(200);

    // Act
    const res = await decide(asked.id, 'approve');

    // Assert: still pending, nothing half-written
    expect(res.status).toBe(409);
    const stored = await prisma.studentVerification.findUniqueOrThrow({ where: { id: asked.id } });
    expect(stored.status).toBe('PENDING');
  });

  it('validates NRP, batch year and reason with 400', async () => {
    const { token } = await guest();
    const asked = (await ask(token).expect(201)).body as Verification;
    const other = await guest();

    await ask(other.token, { ...body, nrp: '12345' }).expect(400);
    const future = await ask(other.token, { nrp: '5025241003', batchYear: 2999 });
    expect(future.status).toBe(400);
    expect((future.body as ErrorBody).message).toMatch(/batchYear/);
    await decide(asked.id, 'reject', { reason: 'no' }).expect(400);
    await decide(asked.id, 'reject').expect(400);
  });

  it('limits the list and decisions to the Admin (403), needs a token (401) and finds requests', async () => {
    const { user, token } = await guest();
    const asked = (await ask(token).expect(201)).body as Verification;

    const list = await http()
      .get(`/api/v1/verifications?status=PENDING&batchYear=2024&q=${body.nrp}`)
      .set(bearer(adminToken))
      .expect(200);
    expect((list.body as { data: Verification[] }).data.map((v) => v.user.id)).toEqual([user.id]);
    await http().get('/api/v1/verifications?sort=nrp:asc').set(bearer(adminToken)).expect(400);
    await http().get('/api/v1/verifications').set(bearer(token)).expect(403);
    await decide(asked.id, 'approve', {}, token).expect(403);
    await http().get('/api/v1/verifications').expect(401);
    await http().post('/api/v1/me/verification').send(body).expect(401);
  });

  it('returns 404 for an unknown request and null when I never asked', async () => {
    const { token } = await guest();

    await decide('01936c2e-0000-7000-8000-000000000000', 'approve').expect(404);
    const mine = await http().get('/api/v1/me/verification').set(bearer(token)).expect(200);
    expect(mine.body).toEqual({});
  });
});
