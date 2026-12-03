/**
 * End-to-end tests for the Phase 1 foundation. Needs a database seeded with
 * SEED_DEMO=true (see README).
 */
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';

const PASS = 'Demo@1234';

describe('BuildINT One foundation (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const tokens: Record<string, string> = {};
  const createdEmails: string[] = [];

  const login = async (email: string, password = PASS) =>
    request(app.getHttpServer()).post('/api/v1/auth/login').send({ email, password });
  const api = (who: string) => ({
    get: (url: string) => request(app.getHttpServer()).get(`/api/v1${url}`).set('Authorization', `Bearer ${tokens[who]}`),
    post: (url: string, body: object) =>
      request(app.getHttpServer()).post(`/api/v1${url}`).set('Authorization', `Bearer ${tokens[who]}`).send(body),
    patch: (url: string, body: object) =>
      request(app.getHttpServer()).patch(`/api/v1${url}`).set('Authorization', `Bearer ${tokens[who]}`).send(body),
  });

  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.init();
    prisma = app.get(PrismaService);
    for (const [who, email] of Object.entries({
      director: 'director@buildint.local',
      hr: 'hr@buildint.local',
      hod: 'hod@buildint.local',
      tl: 'tl@buildint.local',
      emp: 'employee@buildint.local',
      ops: 'omkar@buildint.local',
    })) {
      const res = await login(email);
      expect(res.status).toBe(200);
      tokens[who] = res.body.accessToken;
    }
  });

  afterAll(async () => {
    for (const email of createdEmails) {
      await prisma.employee.deleteMany({ where: { workEmail: email } });
      await prisma.user.deleteMany({ where: { email } });
    }
    await app.close();
  });

  it('rejects a wrong password and unauthenticated calls', async () => {
    expect((await login('employee@buildint.local', 'nope')).status).toBe(401);
    expect((await request(app.getHttpServer()).get('/api/v1/employees')).status).toBe(401);
  });

  it('returns the logged-in user with permissions and scope', async () => {
    const res = await api('tl').get('/auth/me');
    expect(res.status).toBe(200);
    expect(res.body.roles).toContain('TEAM_LEADER');
    expect(res.body.scope).toBe('TEAM');
    expect(res.body.permissions).toContain('leave.approve');
  });

  describe('role-based visibility', () => {
    const codes = async (who: string) =>
      (await api(who).get('/employees?pageSize=200')).body.items.map((e: { employeeCode: string }) => e.employeeCode).sort();

    it('employee sees only themselves', async () => {
      expect(await codes('emp')).toEqual(['BI-0005']);
    });
    it('team leader sees their reporting tree', async () => {
      expect(await codes('tl')).toEqual(['BI-0004', 'BI-0005', 'BI-0006']);
    });
    it('HOD sees their department and reports', async () => {
      // Other Engineering staff may exist in a dev database, so check inclusion and exclusion.
      const seen = await codes('hod');
      expect(seen).toEqual(expect.arrayContaining(['BI-0003', 'BI-0004', 'BI-0005', 'BI-0006']));
      expect(seen).not.toContain('BI-0001');
      expect(seen).not.toContain('BI-0002');
      expect(seen).not.toContain('BI-0007');
    });
    it('director sees the whole company', async () => {
      expect((await codes('director')).length).toBeGreaterThanOrEqual(7);
    });
    it('hides records outside scope as not found', async () => {
      const ops = (await api('ops').get('/employees/me')).body;
      expect((await api('emp').get(`/employees/${ops.id}`)).status).toBe(404);
      expect((await api('tl').get(`/employees/${ops.id}`)).status).toBe(404);
      expect((await api('director').get(`/employees/${ops.id}`)).status).toBe(200);
    });
  });

  describe('employee master', () => {
    it('lets HR create an employee with a temporary password that forces a change', async () => {
      const email = `new.joiner.${Date.now()}@buildint.local`;
      createdEmails.push(email);
      const res = await api('hr').post('/employees', {
        firstName: 'New',
        lastName: 'Joiner',
        workEmail: email,
        dateOfJoining: '2026-12-01',
        roles: ['EMPLOYEE'],
      });
      expect(res.status).toBe(201);
      expect(res.body.employee.employeeCode).toMatch(/^BI-\d{4}$/);
      const first = await login(email, res.body.temporaryPassword);
      expect(first.status).toBe(200);
      const me = await request(app.getHttpServer()).get('/api/v1/auth/me').set('Authorization', `Bearer ${first.body.accessToken}`);
      expect(me.body.mustChangePassword).toBe(true);
    });

    it('blocks HR from granting Director or System Admin roles', async () => {
      const res = await api('hr').post('/employees', {
        firstName: 'X', lastName: 'Y', workEmail: `x.${Date.now()}@buildint.local`, dateOfJoining: '2026-12-01', roles: ['DIRECTOR'],
      });
      expect(res.status).toBe(403);
    });

    it('blocks employees and team leaders from creating employees', async () => {
      const body = { firstName: 'A', lastName: 'B', workEmail: `a.${Date.now()}@buildint.local`, dateOfJoining: '2026-12-01' };
      expect((await api('emp').post('/employees', body)).status).toBe(403);
      expect((await api('tl').post('/employees', body)).status).toBe(403);
    });

    it('rejects duplicate emails and invalid input', async () => {
      expect(
        (await api('hr').post('/employees', { firstName: 'A', lastName: 'B', workEmail: 'employee@buildint.local', dateOfJoining: '2026-12-01' })).status,
      ).toBe(409);
      expect((await api('hr').post('/employees', { firstName: 'A' })).status).toBe(400);
    });

    it('prevents circular reporting lines', async () => {
      const tl = (await api('tl').get('/employees/me')).body;
      const emp = (await api('emp').get('/employees/me')).body;
      const res = await api('hr').patch(`/employees/${tl.id}`, { reportingManagerId: emp.id });
      expect(res.status).toBe(400);
    });

    it('writes an audit log entry for changes', async () => {
      const emp = (await api('emp').get('/employees/me')).body;
      await api('hr').patch(`/employees/${emp.id}`, { phone: '+919800000000' });
      const logs = await prisma.auditLog.findMany({ where: { entity: 'employee', entityId: emp.id, action: 'employee.update' } });
      expect(logs.length).toBeGreaterThan(0);
    });
  });

  it('rotates refresh tokens and rejects reuse', async () => {
    const first = await login('employee@buildint.local');
    const r1 = await request(app.getHttpServer()).post('/api/v1/auth/refresh').send({ refreshToken: first.body.refreshToken });
    expect(r1.status).toBe(200);
    const reuse = await request(app.getHttpServer()).post('/api/v1/auth/refresh').send({ refreshToken: first.body.refreshToken });
    expect(reuse.status).toBe(401);
  });
});
