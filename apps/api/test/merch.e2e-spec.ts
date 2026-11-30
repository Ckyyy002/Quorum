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
import { PDF, PNG } from './files';

interface Variant {
  id: string;
  name: string;
  availability: string;
  stock?: number;
}
interface Product {
  id: string;
  name: string;
  price: number;
  costPrice?: number;
  variants: Variant[];
  photos: { id: string }[];
}
interface Sale {
  id: string;
  unitPrice: number;
  cancelledAt: string | null;
}

const UNKNOWN = '0190d6c2-0000-7000-8000-000000000000';

describe('Merch (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let eddStaff: string;
  let eddLead: string;
  let sekjenKeu: string;
  let rtStaff: string;
  let student: string;
  const http = () => request(app.getHttpServer());
  const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });
  const hoodie = {
    name: 'Hoodie HMTC 2026',
    description: 'Hoodie fleece navy dengan bordir logo.',
    price: 150_000,
    costPrice: 90_000,
    variants: [
      { name: 'M', stock: 10 },
      { name: 'L', stock: 3 },
    ],
  };
  const createProduct = async (body: object = hoodie) =>
    (await http().post('/api/v1/products').set(bearer(eddStaff)).send(body).expect(201))
      .body as Product;
  const variant = (p: Product, name: string) => {
    const found = p.variants.find((v) => v.name === name);
    if (!found) throw new Error(`variant ${name} missing`);
    return found;
  };
  const sell = (variantId: string, quantity: number, extra: object = {}, token = eddStaff) =>
    http()
      .post('/api/v1/sales')
      .set(bearer(token))
      .send({ variantId, quantity, method: 'TUNAI', ...extra });
  const stockOf = async (variantId: string) =>
    (await prisma.productVariant.findUniqueOrThrow({ where: { id: variantId } })).stock;
  const movementSum = async (variantId: string) =>
    (await prisma.stockMovement.aggregate({ where: { variantId }, _sum: { delta: true } }))._sum
      .delta ?? 0;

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
    const edd = await dept('EDD');
    const rt = await dept('RT');
    const memberToken = async (data: {
      position: 'STAFF' | 'KEPALA_DEPARTEMEN' | 'SEKJEN_KEUANGAN_1';
      departmentId?: string;
    }) => {
      const user = await createUser(prisma);
      await prisma.membership.create({
        data: { userId: user.id, periodId: org.period.id, ...data },
      });
      return (await loginAs(app, user)).accessToken;
    };
    eddStaff = await memberToken({ position: 'STAFF', departmentId: edd.id });
    eddLead = await memberToken({ position: 'KEPALA_DEPARTEMEN', departmentId: edd.id });
    sekjenKeu = await memberToken({ position: 'SEKJEN_KEUANGAN_1' });
    rtStaff = await memberToken({ position: 'STAFF', departmentId: rt.id });
    const user = await createUser(prisma);
    await prisma.studentVerification.create({
      data: { userId: user.id, nrp: '5025241003', batchYear: 2024, status: 'APPROVED' },
    });
    student = (await loginAs(app, user)).accessToken;
  });

  afterAll(async () => {
    await resetDatabase(prisma);
    await app.close();
  });

  describe('products (US-19.1, 19.3)', () => {
    it('creates a product whose opening stock is logged as INITIAL movements', async () => {
      const p = await createProduct();

      const m = variant(p, 'M');
      expect(m.stock).toBe(10);
      expect(await movementSum(m.id)).toBe(10);
    });

    it('shows Mahasiswa TC availability but never the stock number or cost price', async () => {
      const p = await createProduct();

      const res = await http().get(`/api/v1/products/${p.id}`).set(bearer(student)).expect(200);

      const seen = res.body as Product;
      expect(seen).not.toHaveProperty('costPrice');
      expect(seen.variants.map((v) => [v.name, v.availability])).toEqual([
        ['L', 'HAMPIR_HABIS'],
        ['M', 'TERSEDIA'],
      ]);
      expect(seen.variants[0]).not.toHaveProperty('stock');
    });

    it('shows the cost price to the Sekjen Keuangan', async () => {
      await createProduct();

      const res = await http().get('/api/v1/products').set(bearer(sekjenKeu)).expect(200);

      expect((res.body as { data: Product[] }).data[0]?.costPrice).toBe(90_000);
    });

    it('answers 409 for a duplicate product or variant name and 400 for two variants named alike', async () => {
      const p = await createProduct();
      const add = (name: string) =>
        http()
          .post(`/api/v1/products/${p.id}/variants`)
          .set(bearer(eddStaff))
          .send({ name, stock: 0 });

      await http().post('/api/v1/products').set(bearer(eddStaff)).send(hoodie).expect(409);
      await add('M').expect(409);
      const withXl = (
        await http()
          .post(`/api/v1/products/${p.id}/variants`)
          .set(bearer(eddStaff))
          .send({ name: 'XL', stock: 2 })
          .expect(201)
      ).body as Product;
      expect(await movementSum(variant(withXl, 'XL').id)).toBe(2);
      const kaos = await createProduct({ ...hoodie, name: 'Kaos HMTC' });
      await http()
        .patch(`/api/v1/products/${kaos.id}`)
        .set(bearer(eddStaff))
        .send({ name: hoodie.name })
        .expect(409);
      await http()
        .post('/api/v1/products')
        .set(bearer(eddStaff))
        .send({
          ...hoodie,
          name: 'Kaos',
          variants: [
            { name: 'M', stock: 1 },
            { name: 'm', stock: 1 },
          ],
        })
        .expect(400);
    });

    it('edits prices, keeps at most 3 photos and deletes a removed photo file', async () => {
      const p = await createProduct();
      const upload = () =>
        http()
          .post(`/api/v1/products/${p.id}/photos`)
          .set(bearer(eddStaff))
          .attach('file', PNG, 'p.png');

      await http()
        .patch(`/api/v1/products/${p.id}`)
        .set(bearer(eddStaff))
        .send({ price: 160_000 })
        .expect(200);
      await http().post(`/api/v1/products/${p.id}/photos`).set(bearer(eddStaff)).expect(400);
      await upload().expect(201);
      await upload().expect(201);
      const third = (await upload().expect(201)).body as Product;
      await upload().expect(409);
      const photo = third.photos[0]?.id ?? '';
      await http().get(`/api/v1/products/${p.id}/photos/${photo}`).set(bearer(student)).expect(200);
      await http()
        .delete(`/api/v1/products/${p.id}/photos/${photo}`)
        .set(bearer(eddStaff))
        .expect(200);

      expect(await prisma.productPhoto.count({ where: { productId: p.id } })).toBe(2);
      await http()
        .delete(`/api/v1/products/${p.id}/photos/${photo}`)
        .set(bearer(eddStaff))
        .expect(404);
    });

    it('moves an archived product to ?archived=true and refuses new variants (409)', async () => {
      const p = await createProduct();

      await http().post(`/api/v1/products/${p.id}/archive`).set(bearer(eddStaff)).expect(200);

      const list = async (q: string) =>
        (
          (await http().get(`/api/v1/products${q}`).set(bearer(student))).body as {
            meta: { total: number };
          }
        ).meta.total;
      expect(await list('')).toBe(0);
      expect(await list('?archived=true')).toBe(1);
      await http().post(`/api/v1/products/${p.id}/archive`).set(bearer(eddStaff)).expect(409);
      await http()
        .post(`/api/v1/products/${p.id}/variants`)
        .set(bearer(eddStaff))
        .send({ name: 'XL', stock: 1 })
        .expect(409);
    });

    it('answers 401, 403 outside EDD, 400 for a negative price and 404 for an unknown product', async () => {
      await http().get('/api/v1/products').expect(401);
      await http().post('/api/v1/products').set(bearer(rtStaff)).send(hoodie).expect(403);
      await http().post('/api/v1/products').set(bearer(student)).send(hoodie).expect(403);
      await http()
        .post('/api/v1/products')
        .set(bearer(eddStaff))
        .send({ ...hoodie, price: -1 })
        .expect(400);
      await http().get(`/api/v1/products/${UNKNOWN}`).set(bearer(student)).expect(404);
      await http()
        .patch(`/api/v1/products/${UNKNOWN}`)
        .set(bearer(eddStaff))
        .send({ price: 1 })
        .expect(404);
    });
  });

  describe('stock and sales (US-19.2)', () => {
    it('decrements stock with the sale and logs it, at the product price by default', async () => {
      const p = await createProduct();
      const m = variant(p, 'M');

      const res = await sell(m.id, 4).expect(201);

      expect((res.body as Sale).unitPrice).toBe(150_000);
      expect(await stockOf(m.id)).toBe(6);
      expect(await movementSum(m.id)).toBe(6);
    });

    it('answers 409 when the sale would oversell, leaving the stock untouched', async () => {
      const p = await createProduct();
      const l = variant(p, 'L');

      await sell(l.id, 4).expect(409);

      expect(await stockOf(l.id)).toBe(3);
    });

    it('never oversells when two sales race for the last items', async () => {
      // Arrange: 3 left, two sales of 2 at the same moment
      const p = await createProduct();
      const l = variant(p, 'L');

      // Act
      const results = await Promise.all([sell(l.id, 2), sell(l.id, 2)]);

      // Assert: exactly one wins, the stock never goes below zero
      expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
      expect(await stockOf(l.id)).toBe(1);
      expect(await movementSum(l.id)).toBe(1);
    });

    it('cancelling restores the stock once (409 the second time)', async () => {
      const p = await createProduct();
      const m = variant(p, 'M');
      const sale = (await sell(m.id, 2).expect(201)).body as Sale;
      const cancel = () => http().post(`/api/v1/sales/${sale.id}/cancel`).set(bearer(eddStaff));

      await cancel().expect(200);
      await cancel().expect(409);

      expect(await stockOf(m.id)).toBe(10);
      expect(await movementSum(m.id)).toBe(10);
    });

    it('restocks with a note and shows the movement log newest first', async () => {
      const p = await createProduct();
      const l = variant(p, 'L');

      await http()
        .post(`/api/v1/variants/${l.id}/restock`)
        .set(bearer(eddStaff))
        .send({ quantity: 7, note: 'Produksi batch 2' })
        .expect(200);
      const log = await http()
        .get(`/api/v1/products/${p.id}/movements`)
        .set(bearer(eddStaff))
        .expect(200);

      expect(await stockOf(l.id)).toBe(10);
      expect((log.body as { data: { reason: string }[] }).data[0]?.reason).toBe('RESTOCK');
    });

    it('answers 404 for an unknown variant or sale, 409 for an archived product, 403 outside EDD and 400 for quantity 0', async () => {
      const p = await createProduct();
      const m = variant(p, 'M');

      await sell(UNKNOWN, 1).expect(404);
      await http().post(`/api/v1/sales/${UNKNOWN}/cancel`).set(bearer(eddStaff)).expect(404);
      await http()
        .post(`/api/v1/variants/${UNKNOWN}/restock`)
        .set(bearer(eddStaff))
        .send({ quantity: 1, note: 'Baru' })
        .expect(404);
      await sell(m.id, 0).expect(400);
      await sell(m.id, 1, {}, rtStaff).expect(403);
      await http().get(`/api/v1/products/${UNKNOWN}/movements`).set(bearer(eddStaff)).expect(404);
      await http().post(`/api/v1/products/${p.id}/archive`).set(bearer(eddStaff)).expect(200);
      await sell(m.id, 1).expect(409);
      await http()
        .post(`/api/v1/variants/${m.id}/restock`)
        .set(bearer(eddStaff))
        .send({ quantity: 1, note: 'Baru' })
        .expect(409);
    });
  });

  describe('report and deposits (US-19.4)', () => {
    it('reports revenue, cost and profit per product, leaving out cancelled sales and later price changes', async () => {
      const p = await createProduct();
      const m = variant(p, 'M');
      await sell(m.id, 2).expect(201);
      await sell(m.id, 1, { unitPrice: 140_000, method: 'TRANSFER', buyerName: 'Andi' }).expect(
        201,
      );
      const cancelled = (await sell(m.id, 5).expect(201)).body as Sale;
      await http().post(`/api/v1/sales/${cancelled.id}/cancel`).set(bearer(eddStaff)).expect(200);
      await http()
        .patch(`/api/v1/products/${p.id}`)
        .set(bearer(eddStaff))
        .send({ price: 999_000 })
        .expect(200);
      const today = wibYmd(new Date());

      const res = await http()
        .get(`/api/v1/merch/report?from=${today}&to=${today}`)
        .set(bearer(sekjenKeu))
        .expect(200);

      expect(res.body).toEqual({
        products: [
          {
            productId: p.id,
            productName: 'Hoodie HMTC 2026',
            quantity: 3,
            revenue: 440_000,
            cost: 270_000,
            profit: 170_000,
          },
        ],
        totals: { quantity: 3, revenue: 440_000, cost: 270_000, profit: 170_000 },
        deposited: 0,
      });
      const sales = await http()
        .get(`/api/v1/sales?productId=${p.id}`)
        .set(bearer(sekjenKeu))
        .expect(200);
      expect((sales.body as { meta: { total: number } }).meta.total).toBe(3);
    });

    it('lets the Kadep EDD record a deposit with proof that the Sekjen Keuangan can read', async () => {
      const deposit = () =>
        http()
          .post('/api/v1/profit-deposits')
          .set(bearer(eddLead))
          .field('depositedOn', wibYmd(new Date()))
          .field('amount', '170000');

      await deposit().expect(400);
      const created = (await deposit().attach('file', PDF, 'bukti.pdf').expect(201)).body as {
        id: string;
      };

      const list = await http().get('/api/v1/profit-deposits').set(bearer(sekjenKeu)).expect(200);
      expect((list.body as { meta: { total: number } }).meta.total).toBe(1);
      await http()
        .get(`/api/v1/profit-deposits/${created.id}/proof`)
        .set(bearer(sekjenKeu))
        .expect(200);
      const report = await http().get('/api/v1/merch/report').set(bearer(eddStaff)).expect(200);
      expect((report.body as { deposited: number }).deposited).toBe(170_000);
    });

    it('keeps deposits to the Kadep/Sekdep EDD and the report away from other members (403)', async () => {
      await http()
        .post('/api/v1/profit-deposits')
        .set(bearer(eddStaff))
        .field('depositedOn', wibYmd(new Date()))
        .field('amount', '1000')
        .attach('file', PDF, 'bukti.pdf')
        .expect(403);
      await http().get('/api/v1/merch/report').set(bearer(rtStaff)).expect(403);
      await http().get('/api/v1/sales').set(bearer(student)).expect(403);
      await http().get('/api/v1/merch/report?from=kemarin').set(bearer(eddStaff)).expect(400);
    });
  });
});
