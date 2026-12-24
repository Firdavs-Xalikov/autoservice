import { Test } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from '../src/app.module';

/**
 * API tests against a real PostgreSQL database (DATABASE_URL).
 * Run `docker compose up -d postgres` and `prisma migrate deploy` first.
 */
describe('API (e2e)', () => {
  let app: INestApplication;
  let adminToken: string;
  let cashierToken: string;
  const run = Date.now().toString(36);

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.init();
    await app.listen(0);

    const admin = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: 'admin@autoservice.uz', password: 'Admin123!' });
    adminToken = admin.body.accessToken;
    const cashier = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: 'cashier@autoservice.uz', password: 'Cashier123!' });
    cashierToken = cashier.body.accessToken;
  });

  afterAll(async () => {
    await app.close();
  });

  it('rejects unauthenticated requests', async () => {
    const res = await request(app.getHttpServer()).get('/api/products');
    expect(res.status).toBe(401);
  });

  it('rejects invalid login', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: 'admin@autoservice.uz', password: 'wrong' });
    expect(res.status).toBe(401);
  });

  it('cashier cannot access finance endpoints', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/expenses')
      .set('Authorization', `Bearer ${cashierToken}`);
    expect([401, 403]).toContain(res.status);
  });

  it('creates and lists products', async () => {
    const create = await request(app.getHttpServer())
      .post('/api/products')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        sku: `TEST-${run}`,
        name: 'Test Spark Plug',
        purchasePrice: '10000',
        salePrice: '15000',
        stockQty: 20,
        minStockQty: 5,
      });
    expect(create.status).toBe(201);

    const list = await request(app.getHttpServer())
      .get(`/api/products?search=TEST-${run}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(list.body.items.length).toBe(1);
    expect(Number(list.body.items[0].stockQty)).toBe(20);
  });

  it('sells product and decrements stock atomically', async () => {
    const product = await request(app.getHttpServer())
      .get(`/api/products?search=TEST-${run}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .then((r) => r.body.items[0]);

    const sale = await request(app.getHttpServer())
      .post('/api/sales')
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({
        items: [{ productId: product.id, name: product.name, qty: 3, unitPrice: '15000' }],
        payments: [{ amount: '45000', method: 'CASH' }],
      });
    expect(sale.status).toBe(201);
    expect(sale.body.status).toBe('COMPLETED');

    const after = await request(app.getHttpServer())
      .get(`/api/products/${product.id}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(Number(after.body.stockQty)).toBe(17);
  });

  it('rejects sale with insufficient stock', async () => {
    const product = await request(app.getHttpServer())
      .get(`/api/products?search=TEST-${run}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .then((r) => r.body.items[0]);

    const res = await request(app.getHttpServer())
      .post('/api/sales')
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({
        items: [{ productId: product.id, name: product.name, qty: 9999, unitPrice: '15000' }],
        payments: [{ amount: '1', method: 'CASH' }],
      });
    expect(res.status).toBe(400);
    // stock must remain unchanged
    const after = await request(app.getHttpServer())
      .get(`/api/products/${product.id}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(Number(after.body.stockQty)).toBe(17);
  });

  it('dashboard returns stats', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/dashboard/stats')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(200);
    expect(res.body.periods.month.revenue).toBeDefined();
    expect(res.body.inventoryValue).toBeDefined();
  });

  it('financial report computes revenue/expenses/profit', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/reports/financial')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(200);
    expect(res.body.totalRevenue).toBeDefined();
    expect(res.body.netProfit).toBeDefined();
  });
});
