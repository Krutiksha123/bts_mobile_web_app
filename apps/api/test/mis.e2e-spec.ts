/**
 * End-to-end tests for Stage 7: MIS dashboard, exports, scheduled Director reports and push tokens.
 * Needs a database seeded with SEED_DEMO=true. Test records are named "[e2e] ...".
 */
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { WorkCalendarService } from '../src/attendance/work-calendar.service';
import { addDays, dateOnly, dayOfWeek } from '../src/common/time/tz';
import { ReportsService } from '../src/mis/reports.service';
import { MailService } from '../src/notifications/mail.service';
import { PrismaService } from '../src/prisma/prisma.service';

process.env.MAIL_TRANSPORT = 'json';

const PASS = 'Demo@1234';
const ACCOUNTS = {
  director: 'director@buildint.local',
  hr: 'hr@buildint.local',
  hod: 'hod@buildint.local',
  tl: 'tl@buildint.local',
  emp: 'employee@buildint.local',
  ops: 'omkar@buildint.local',
};
type Who = keyof typeof ACCOUNTS;

const binary = (res: request.Response, cb: (err: Error | null, body: Buffer) => void) => {
  const chunks: Buffer[] = [];
  res.on('data', (c: Buffer) => chunks.push(c));
  res.on('end', () => cb(null, Buffer.concat(chunks)));
};

describe('MIS dashboard and scheduled reports (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let reports: ReportsService;
  let mail: MailService;
  const tokens = {} as Record<Who, string>;
  const ids = {} as Record<Who, string>;
  const users = {} as Record<Who, string>;
  let today: string;

  const call = (who: Who) => {
    const auth = (r: request.Test) => r.set('Authorization', `Bearer ${tokens[who]}`);
    const s = () => request(app.getHttpServer());
    return {
      get: (u: string) => auth(s().get(`/api/v1${u}`)),
      file: (u: string) => auth(s().get(`/api/v1${u}`)).buffer(true).parse(binary),
      post: (u: string, b: object = {}) => auth(s().post(`/api/v1${u}`)).send(b),
      patch: (u: string, b: object) => auth(s().patch(`/api/v1${u}`)).send(b),
      del: (u: string) => auth(s().delete(`/api/v1${u}`)),
    };
  };
  const period = () => `from=${addDays(today, -30)}&to=${today}`;

  async function cleanup() {
    await prisma.task.deleteMany({ where: { title: { startsWith: '[e2e]' } } });
    await prisma.reportRun.deleteMany({ where: { name: { startsWith: '[e2e]' } } });
    await prisma.reportSchedule.deleteMany({ where: { name: { startsWith: '[e2e]' } } });
    await prisma.deviceToken.deleteMany({ where: { token: { startsWith: 'e2e-' } } });
    await prisma.notification.deleteMany({ where: { user: { email: { in: Object.values(ACCOUNTS) } } } });
  }

  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.init();
    prisma = app.get(PrismaService);
    reports = app.get(ReportsService);
    mail = app.get(MailService);
    today = await app.get(WorkCalendarService).today();
    for (const [who, email] of Object.entries(ACCOUNTS) as [Who, string][]) {
      const res = await request(app.getHttpServer()).post('/api/v1/auth/login').send({ email, password: PASS });
      expect(res.status).toBe(200);
      tokens[who] = res.body.accessToken;
      ids[who] = res.body.user.employeeId;
      users[who] = res.body.user.id;
    }
    await cleanup();
  });

  afterAll(async () => {
    await cleanup();
    await app.close();
  });

  // ---------------------------------------------------------------- dashboard

  describe('dashboard', () => {
    it('is for people with report access, with sections by role', async () => {
      expect((await call('emp').get(`/mis?${period()}`)).status).toBe(403);
      const d = await call('director').get(`/mis?${period()}`);
      expect(d.status).toBe(200);
      expect(d.body.scopeLabel).toBe('Company');
      expect(d.body.sections).toContain('performance');
      expect(d.body.workforce.active).toBeGreaterThanOrEqual(7);
      const hr = await call('hr').get(`/mis?${period()}`);
      expect(hr.body.sections).not.toContain('performance');
      expect(hr.body.performance).toBeUndefined();
    });

    it('limits a Team Leader to their own team', async () => {
      const res = await call('tl').get(`/mis?${period()}`);
      expect(res.body.scopeLabel).toBe('Your team');
      const team = await prisma.employee.count({ where: { status: 'ACTIVE', OR: [{ id: ids.tl }, { reportingManagerId: ids.tl }] } });
      expect(res.body.workforce.active).toBe(team);
    });

    it('counts live records: an overdue critical task shows for the managers who can see it', async () => {
      const t = await prisma.task.create({
        data: { title: '[e2e] MIS overdue', ownerId: ids.emp, priority: 'CRITICAL', status: 'IN_PROGRESS', dueDate: dateOnly(addDays(today, -2)) },
      });
      const has = (body: { tasks: { criticalOverdue: { id: string }[] } }) => body.tasks.criticalOverdue.some((x) => x.id === t.id);
      expect(has((await call('director').get(`/mis?${period()}`)).body)).toBe(true);
      expect(has((await call('tl').get(`/mis?${period()}`)).body)).toBe(true);
      expect(has((await call('hod').get(`/mis?${period()}`)).body)).toBe(true);
      const ops = await prisma.department.findFirstOrThrow({ where: { employees: { some: { id: ids.ops } } } });
      const filtered = await call('director').get(`/mis?${period()}&departmentId=${ops.id}`);
      expect(filtered.body.scopeLabel).toBe(ops.name);
      expect(has(filtered.body)).toBe(false);
      expect(filtered.body.workforce.byDepartment.every((d: { id: string }) => d.id === ops.id)).toBe(true);
    });

    it('rejects a reversed period', async () => {
      expect((await call('director').get(`/mis?from=${today}&to=${addDays(today, -1)}`)).status).toBe(400);
    });

    it('exports Excel and PDF for people allowed to export', async () => {
      const x = await call('director').file(`/mis/export?${period()}&format=xlsx`);
      expect(x.status).toBe(200);
      expect(x.headers['content-type']).toContain('spreadsheetml');
      expect((x.body as Buffer).subarray(0, 2).toString()).toBe('PK');
      const p = await call('director').file(`/mis/export?${period()}&format=pdf`);
      expect((p.body as Buffer).subarray(0, 4).toString()).toBe('%PDF');
      expect((await call('tl').get(`/mis/export?${period()}`)).status).toBe(403);
    });
  });

  // ---------------------------------------------------------------- schedules

  describe('scheduled reports', () => {
    let scheduleId: string;
    const base = { name: '[e2e] Weekly pack', frequency: 'WEEKLY', weekday: 'MON', time: '09:00', sections: ['tasks', 'performance', 'kpi'] };

    it('lets Directors configure schedules with recipients who can view reports', async () => {
      expect((await call('tl').get('/reports/schedules')).status).toBe(403);
      expect((await call('director').post('/reports/schedules', { ...base, recipientUserIds: [users.emp] })).status).toBe(400);
      const res = await call('director').post('/reports/schedules', { ...base, recipientUserIds: [users.director, users.hr, users.tl] });
      expect(res.status).toBe(201);
      expect(res.body.recipients).toHaveLength(3);
      expect(res.body.nextRunAt).toBeTruthy();
      scheduleId = res.body.id;
      const recipients = (await call('director').get('/reports/recipients')).body.map((r: { id: string }) => r.id);
      expect(recipients).toEqual(expect.arrayContaining([users.director, users.hr, users.tl, users.hod]));
      expect(recipients).not.toContain(users.emp);
    });

    it('covers the last full week, or the last month', async () => {
      expect(await reports.periodFor('WEEKLY', '2026-12-09')).toEqual({ start: '2026-11-30', end: '2026-12-06' });
      expect(await reports.periodFor('WEEKLY', '2026-12-07')).toEqual({ start: '2026-11-30', end: '2026-12-06' });
      expect(await reports.periodFor('MONTHLY', '2027-01-01')).toEqual({ start: '2026-12-01', end: '2026-12-31' });
    });

    it('sends each recipient their own copy, by email and in the app', async () => {
      mail.outbox.length = 0;
      const res = await call('director').post(`/reports/schedules/${scheduleId}/run`);
      expect(res.status).toBe(201);
      expect(res.body.generated).toBe(3);
      const runs = await prisma.reportRun.findMany({ where: { scheduleId } });
      const runOf = (who: Who) => runs.find((r) => r.userId === users[who])!;
      expect((runOf('hr').data as { sections: string[] }).sections).toEqual(['tasks', 'kpi']);
      expect((runOf('director').data as { sections: string[] }).sections).toEqual(['tasks', 'kpi', 'performance']);
      expect((runOf('tl').data as { scopeLabel: string }).scopeLabel).toBe('Your team');
      expect(mail.outbox.map((m) => m.to).sort()).toEqual([ACCOUNTS.director, ACCOUNTS.hr, ACCOUNTS.tl].sort());
      expect(mail.outbox[0].attachments.some((a) => a.endsWith('.xlsx'))).toBe(true);
      expect(mail.outbox[0].attachments.some((a) => a.endsWith('.pdf'))).toBe(true);
      expect(await prisma.notification.count({ where: { userId: users.tl, type: 'report.ready' } })).toBe(1);
    });

    it('shows a stored report only to its recipient', async () => {
      const tlRun = await prisma.reportRun.findFirstOrThrow({ where: { scheduleId, userId: users.tl } });
      const own = await call('tl').get(`/reports/runs/${tlRun.id}`);
      expect(own.status).toBe(200);
      expect(own.body.report.tasks).toBeDefined();
      expect((await call('director').get(`/reports/runs/${tlRun.id}`)).status).toBe(404);
      expect((await call('tl').get('/reports/runs')).body.some((r: { id: string }) => r.id === tlRun.id)).toBe(true);
      expect((await call('tl').get(`/reports/runs/${tlRun.id}/file`)).status).toBe(403);
      const dRun = await prisma.reportRun.findFirstOrThrow({ where: { scheduleId, userId: users.director } });
      expect((await call('director').file(`/reports/runs/${dRun.id}/file?format=pdf`)).status).toBe(200);
    });

    it('runs on schedule once per period', async () => {
      await prisma.reportRun.deleteMany({ where: { scheduleId } });
      await call('director').patch(`/reports/schedules/${scheduleId}`, { weekday: dayOfWeek(today), time: '00:00', recipientUserIds: [users.director] });
      await prisma.reportSchedule.update({ where: { id: scheduleId }, data: { lastPeriod: null } });
      // Only this test's schedule is due: pause the others for the call.
      const others = await prisma.reportSchedule.findMany({ where: { isActive: true, NOT: { id: scheduleId } }, select: { id: true } });
      await prisma.reportSchedule.updateMany({ where: { id: { in: others.map((o) => o.id) } }, data: { isActive: false } });
      try {
        expect(await reports.runDue()).toBe(1);
        expect(await reports.runDue()).toBe(0);
      } finally {
        await prisma.reportSchedule.updateMany({ where: { id: { in: others.map((o) => o.id) } }, data: { isActive: true } });
      }
      expect(await prisma.reportRun.count({ where: { scheduleId } })).toBe(1);
    });

    it('can be paused and deleted', async () => {
      const paused = await call('director').patch(`/reports/schedules/${scheduleId}`, { isActive: false });
      expect(paused.body.isActive).toBe(false);
      expect(paused.body.nextRunAt).toBeNull();
      expect((await call('director').del(`/reports/schedules/${scheduleId}`)).status).toBe(204);
    });
  });

  // ---------------------------------------------------------------- push

  it('registers and removes a phone for push notifications', async () => {
    expect((await call('emp').post('/notifications/devices', { token: 'e2e-token-1234567890', platform: 'android' })).status).toBe(204);
    expect(await prisma.deviceToken.count({ where: { token: 'e2e-token-1234567890', userId: users.emp } })).toBe(1);
    expect((await call('emp').del('/notifications/devices/e2e-token-1234567890')).status).toBe(204);
    expect(await prisma.deviceToken.count({ where: { token: 'e2e-token-1234567890' } })).toBe(0);
  });
});
