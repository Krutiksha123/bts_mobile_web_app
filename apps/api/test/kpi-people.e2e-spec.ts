/**
 * End-to-end tests for Stage 6: KPI, performance reviews, achievements and onboarding.
 * Needs a database seeded with SEED_DEMO=true. Test records use titles that start
 * with [e2e] and review periods labelled "E2E ...".
 */
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { WorkCalendarService } from '../src/attendance/work-calendar.service';
import { addDays } from '../src/common/time/tz';
import { OnboardingService } from '../src/onboarding/onboarding.service';
import { PerformanceService } from '../src/performance/performance.service';
import { PrismaService } from '../src/prisma/prisma.service';

const PASS = 'Demo@1234';
const ACCOUNTS = {
  director: 'director@buildint.local',
  hr: 'hr@buildint.local',
  hod: 'hod@buildint.local',
  tl: 'tl@buildint.local',
  emp: 'employee@buildint.local',
  arjun: 'arjun@buildint.local',
  ops: 'omkar@buildint.local',
};
type Who = keyof typeof ACCOUNTS;

describe('KPI, performance, achievements and onboarding (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const tokens = {} as Record<Who, string>;
  const ids = {} as Record<Who, string>;
  const users = {} as Record<Who, string>;
  let today: string;
  const createdEmails: string[] = [];

  const call = (who: Who) => {
    const auth = (r: request.Test) => r.set('Authorization', `Bearer ${tokens[who]}`);
    const s = () => request(app.getHttpServer());
    return {
      get: (u: string) => auth(s().get(`/api/v1${u}`)),
      post: (u: string, b: object = {}) => auth(s().post(`/api/v1${u}`)).send(b),
      patch: (u: string, b: object) => auth(s().patch(`/api/v1${u}`)).send(b),
      del: (u: string) => auth(s().delete(`/api/v1${u}`)),
      upload: (u: string, name: string, data: Buffer) => auth(s().post(`/api/v1${u}`)).attach('file', data, name),
    };
  };
  const notes = (who: Who, type: string) => prisma.notification.findMany({ where: { userId: users[who], type } });

  async function cleanup() {
    await prisma.employeeKpi.deleteMany({ where: { title: { startsWith: '[e2e]' } } });
    await prisma.kpiTemplate.deleteMany({ where: { title: { startsWith: '[e2e]' } } });
    await prisma.performanceReview.deleteMany({ where: { periodLabel: { startsWith: 'E2E' } } });
    await prisma.achievement.deleteMany({ where: { title: { startsWith: '[e2e]' } } });
    if (createdEmails.length) {
      await prisma.employee.deleteMany({ where: { workEmail: { in: createdEmails } } });
      await prisma.user.deleteMany({ where: { email: { in: createdEmails } } });
    }
    await prisma.notification.deleteMany({ where: { user: { email: { in: Object.values(ACCOUNTS) } } } });
  }

  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.init();
    prisma = app.get(PrismaService);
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

  // ---------------------------------------------------------------- KPI

  describe('KPI', () => {
    let templateId: string;
    let empKpi: string;

    it('lets managers keep KPI templates, not employees', async () => {
      const body = { title: '[e2e] Sensors installed', unit: 'units', defaultTarget: 10, weightage: 50, period: 'QUARTERLY' };
      expect((await call('emp').post('/kpi-templates', body)).status).toBe(403);
      const res = await call('tl').post('/kpi-templates', body);
      expect(res.status).toBe(201);
      expect(res.body.defaultTarget).toBe(10);
      templateId = res.body.id;
    });

    it('assigns a KPI from a template to each team member and notifies them', async () => {
      const period = { periodStart: addDays(today, -30), periodEnd: addDays(today, 60) };
      expect((await call('tl').post('/kpis', { templateId, employeeIds: [ids.ops], ...period })).status).toBe(400);
      expect((await call('tl').post('/kpis', { templateId, employeeIds: [ids.tl], ...period })).status).toBe(400);
      expect((await call('emp').post('/kpis', { templateId, employeeIds: [ids.arjun], ...period })).status).toBe(403);
      const res = await call('tl').post('/kpis', { templateId, title: '[e2e] Sensors installed', employeeIds: [ids.emp, ids.arjun], ...period });
      expect(res.status).toBe(201);
      expect(res.body).toHaveLength(2);
      expect(res.body[0].target).toBe(10);
      expect(res.body[0].weightage).toBe(50);
      empKpi = res.body.find((k: { employee: { id: string } }) => k.employee.id === ids.emp).id;
      expect(await notes('emp', 'kpi.assigned')).toHaveLength(1);
    });

    it('records progress from the owner and the manager, and shows which', async () => {
      const own = await call('emp').post(`/kpis/${empKpi}/progress`, { value: 4, note: 'Floor 1' });
      expect(own.status).toBe(201);
      expect(own.body.actual).toBe(4);
      expect(own.body.percent).toBe(40);
      expect(own.body.updates[0].byManager).toBe(false);
      expect(await notes('tl', 'kpi.progress')).toHaveLength(1);

      const mgr = await call('tl').post(`/kpis/${empKpi}/progress`, { value: 6 });
      expect(mgr.body.actual).toBe(6);
      expect(mgr.body.updates[0].byManager).toBe(true);
      expect((await call('emp').post(`/kpis/${empKpi}/progress`, { value: 1, date: addDays(today, 1) })).status).toBe(400);
    });

    it('hides KPIs outside your scope', async () => {
      expect((await call('arjun').get(`/kpis/${empKpi}`)).status).toBe(404);
      expect((await call('ops').get(`/kpis/${empKpi}`)).status).toBe(404);
      expect((await call('hod').get(`/kpis/${empKpi}`)).status).toBe(200);
      const mine = await call('emp').get('/kpis');
      expect(mine.body.map((k: { id: string }) => k.id)).toContain(empKpi);
      expect(mine.body.every((k: { employee: { id: string } }) => k.employee.id === ids.emp)).toBe(true);
    });

    it('scores lower-is-better KPIs the other way round', async () => {
      const res = await call('tl').post('/kpis', {
        title: '[e2e] Resolution time', direction: 'LOWER_IS_BETTER', target: 24, unit: 'hours', employeeIds: [ids.emp],
        periodStart: addDays(today, -10), periodEnd: addDays(today, 20),
      });
      const k = await call('emp').post(`/kpis/${res.body[0].id}/progress`, { value: 30 });
      expect(k.body.percent).toBe(80);
    });

    it('gives a weighted team summary', async () => {
      const res = await call('tl').get(`/kpis/summary?from=${today}&to=${today}`);
      expect(res.status).toBe(200);
      const esha = res.body.find((r: { employee: { id: string } }) => r.employee.id === ids.emp);
      expect(esha.score).not.toBeNull();
      expect((await call('tl').get('/kpis/summary?from=bad&to=x')).status).toBe(400);
    });

    it('lets the manager change the target and close the KPI', async () => {
      expect((await call('emp').patch(`/kpis/${empKpi}`, { target: 1 })).status).toBe(403);
      const res = await call('hod').patch(`/kpis/${empKpi}`, { target: 12 });
      expect(res.status).toBe(200);
      expect(res.body.percent).toBe(50);
      expect(await notes('emp', 'kpi.changed')).toHaveLength(1);
      await call('tl').patch(`/kpis/${empKpi}`, { status: 'CLOSED' });
      expect((await call('emp').post(`/kpis/${empKpi}/progress`, { value: 7 })).status).toBe(400);
    });
  });

  // ---------------------------------------------------------------- performance

  describe('performance reviews', () => {
    let reviewId: string;
    const period = () => ({ periodStart: addDays(today, -30), periodEnd: addDays(today, 60) });

    it('lets the manager start a review and tells the employee', async () => {
      expect((await call('emp').post('/reviews', { employeeId: ids.arjun, periodLabel: 'E2E Q1', ...period() })).status).toBe(403);
      expect((await call('tl').post('/reviews', { employeeId: ids.ops, periodLabel: 'E2E Q1', ...period() })).status).toBe(400);
      const res = await call('tl').post('/reviews', { employeeId: ids.emp, periodLabel: 'E2E Q1', ...period(), dueDate: addDays(today, 10) });
      expect(res.status).toBe(201);
      expect(res.body.status).toBe('DRAFT');
      expect(res.body.measured.kpis.length).toBeGreaterThan(0);
      reviewId = res.body.id;
      expect(await notes('emp', 'review.started')).toHaveLength(1);
      expect((await call('tl').post('/reviews', { employeeId: ids.emp, periodLabel: 'E2E Q1', ...period() })).status).toBe(409);
    });

    it('keeps the draft assessment and private notes from the employee', async () => {
      const upd = await call('tl').patch(`/reviews/${reviewId}`, { rating: 4, feedback: 'Strong delivery', strengths: 'Ownership', privateNotes: 'Promotion candidate' });
      expect(upd.status).toBe(200);
      expect(upd.body.privateNotes).toBe('Promotion candidate');
      const mine = await call('emp').get(`/reviews/${reviewId}`);
      expect(mine.status).toBe(200);
      expect(mine.body.rating).toBeNull();
      expect(mine.body.feedback).toBeNull();
      expect(mine.body.privateNotes).toBeNull();
      expect((await call('ops').get(`/reviews/${reviewId}`)).status).toBe(404);
      expect((await call('arjun').get(`/reviews/${reviewId}`)).status).toBe(404);
    });

    it('takes a self-assessment from the employee only', async () => {
      expect((await call('tl').post(`/reviews/${reviewId}/self-assessment`, { selfAssessment: 'Not mine' })).status).toBe(403);
      const res = await call('emp').post(`/reviews/${reviewId}/self-assessment`, { selfAssessment: 'Delivered Pune on time' });
      expect(res.status).toBe(201);
      expect(res.body.selfAssessment).toBe('Delivered Pune on time');
      expect(await notes('tl', 'review.self')).toHaveLength(1);
    });

    it('needs a rating and feedback before sharing', async () => {
      const r = await call('tl').post('/reviews', { employeeId: ids.arjun, periodLabel: 'E2E Q1', ...period() });
      expect((await call('tl').post(`/reviews/${r.body.id}/share`)).status).toBe(400);
    });

    it('shares, freezes the measured data, then the employee acknowledges', async () => {
      const shared = await call('tl').post(`/reviews/${reviewId}/share`);
      expect(shared.status).toBe(201);
      expect(shared.body.status).toBe('SHARED');
      expect(shared.body.measured.tasks).toBeDefined();
      expect(await notes('emp', 'review.shared')).toHaveLength(1);
      expect((await call('tl').patch(`/reviews/${reviewId}`, { rating: 5 })).status).toBe(400);

      const seen = await call('emp').get(`/reviews/${reviewId}`);
      expect(seen.body.rating).toBe(4);
      expect(seen.body.feedback).toBe('Strong delivery');
      expect(seen.body.privateNotes).toBeNull();

      const ack = await call('emp').post(`/reviews/${reviewId}/acknowledge`, { note: 'Thanks' });
      expect(ack.body.status).toBe('ACKNOWLEDGED');
      expect(await notes('tl', 'review.acknowledged')).toHaveLength(1);
      expect((await call('emp').post(`/reviews/${reviewId}/acknowledge`, {})).status).toBe(400);
    });

    it('reminds the reviewer once when a draft is nearly due', async () => {
      const r = await call('hod').post('/reviews', { employeeId: ids.tl, periodLabel: 'E2E Q2', ...period(), dueDate: addDays(today, 1) });
      expect(r.status).toBe(201);
      const svc = app.get(PerformanceService);
      await svc.dueReminders();
      await svc.dueReminders();
      expect(await notes('hod', 'review.due')).toHaveLength(1);
    });
  });

  // ---------------------------------------------------------------- achievements

  describe('achievements', () => {
    let pendingId: string;

    it('sends an employee\'s own achievement to their manager for review', async () => {
      const res = await call('emp').post('/achievements', { title: '[e2e] IoT certification', category: 'CERTIFICATION', date: today });
      expect(res.status).toBe(201);
      expect(res.body.status).toBe('PENDING');
      pendingId = res.body.id;
      expect(await notes('tl', 'achievement.submitted')).toHaveLength(1);
      expect((await call('emp').post('/achievements', { title: '[e2e] Future', date: addDays(today, 3) })).status).toBe(400);
    });

    it('keeps pending items off the recognition wall', async () => {
      const wall = await call('arjun').get('/achievements?view=wall');
      expect(wall.body.some((a: { id: string }) => a.id === pendingId)).toBe(false);
    });

    it('lets the manager approve, with a reason needed to reject', async () => {
      expect((await call('emp').post(`/achievements/${pendingId}/decision`, { decision: 'APPROVE' })).status).toBe(403);
      expect((await call('tl').post(`/achievements/${pendingId}/decision`, { decision: 'REJECT' })).status).toBe(400);
      const queue = await call('tl').get('/achievements?view=review');
      expect(queue.body.map((a: { id: string }) => a.id)).toContain(pendingId);
      const res = await call('tl').post(`/achievements/${pendingId}/decision`, { decision: 'APPROVE', note: 'Well done' });
      expect(res.body.status).toBe('APPROVED');
      expect(await notes('emp', 'achievement.reviewed')).toHaveLength(1);
      const wall = await call('ops').get('/achievements?view=wall');
      expect(wall.body.some((a: { id: string }) => a.id === pendingId)).toBe(true);
    });

    it('approves straight away when a manager records it for their team', async () => {
      const res = await call('tl').post('/achievements', { employeeId: ids.arjun, title: '[e2e] Wiring done early', category: 'MILESTONE', date: today });
      expect(res.body.status).toBe('APPROVED');
      expect((await call('ops').post('/achievements', { employeeId: ids.arjun, title: '[e2e] Nope', date: today })).status).toBe(403);
    });
  });

  // ---------------------------------------------------------------- onboarding

  describe('onboarding', () => {
    const items = async (who: Who) => (await call(who).get('/onboarding/me')).body.items as { id: string; title: string; owner: string; isDocument: boolean; status: string }[];

    beforeAll(async () => {
      await prisma.onboardingChecklist.deleteMany({ where: { employeeId: ids.arjun } });
      const res = await call('hr').post('/onboarding', { employeeId: ids.arjun });
      expect(res.status).toBe(201);
    });

    it('starts a checklist automatically for a new employee', async () => {
      const email = `e2e.joiner.${Date.now()}@buildint.local`;
      createdEmails.push(email);
      const res = await call('hr').post('/employees', { firstName: 'E2E', lastName: 'Joiner', workEmail: email, dateOfJoining: today, reportingManagerId: ids.tl });
      expect(res.status).toBe(201);
      const c = await call('hr').get(`/onboarding/employees/${res.body.employee.id}`);
      expect(c.status).toBe(200);
      expect(c.body.total).toBe(await prisma.onboardingTemplateItem.count({ where: { isActive: true } }));
      expect((await call('hr').post('/onboarding', { employeeId: res.body.employee.id })).status).toBe(409);
      expect((await call('tl').post('/onboarding', { employeeId: res.body.employee.id })).status).toBe(403);
    });

    it('lets each owner complete only their own items', async () => {
      const list = await items('arjun');
      const hrItem = list.find((i) => i.owner === 'HR')!;
      const ownItem = list.find((i) => i.owner === 'EMPLOYEE' && !i.isDocument)!;
      const doc = list.find((i) => i.owner === 'EMPLOYEE' && i.isDocument)!;
      const mgrItem = list.find((i) => i.owner === 'MANAGER')!;
      expect((await call('arjun').patch(`/onboarding/items/${hrItem.id}`, { status: 'DONE' })).status).toBe(403);
      expect((await call('arjun').patch(`/onboarding/items/${ownItem.id}`, { status: 'DONE' })).status).toBe(200);
      expect((await call('arjun').patch(`/onboarding/items/${doc.id}`, { status: 'DONE' })).status).toBe(403);
      expect((await call('emp').patch(`/onboarding/items/${mgrItem.id}`, { status: 'DONE' })).status).toBe(404);
      expect((await call('tl').patch(`/onboarding/items/${mgrItem.id}`, { status: 'DONE' })).status).toBe(200);
    });

    it('takes a document upload, which only the employee and HR can open', async () => {
      const doc = (await items('arjun')).find((i) => i.isDocument)!;
      const up = await call('arjun').upload(`/onboarding/items/${doc.id}/file`, 'pan.txt', Buffer.from('PAN copy'));
      expect(up.status).toBe(201);
      expect(up.body.items.find((i: { id: string }) => i.id === doc.id).status).toBe('SUBMITTED');
      expect((await notes('hr', 'onboarding.submitted')).length).toBeGreaterThan(0);
      expect((await call('tl').get(`/onboarding/items/${doc.id}/file`)).status).toBe(404);
      const dl = await call('hr').get(`/onboarding/items/${doc.id}/file`);
      expect(dl.status).toBe(200);
      expect(dl.text).toBe('PAN copy');
      const v = await call('hr').patch(`/onboarding/items/${doc.id}`, { status: 'DONE' });
      expect(v.body.items.find((i: { id: string }) => i.id === doc.id).status).toBe('DONE');
    });

    it('shows checklists to HR and the manager, not to other employees', async () => {
      expect((await call('hr').get('/onboarding')).body.some((c: { employee: { id: string } }) => c.employee.id === ids.arjun)).toBe(true);
      expect((await call('tl').get('/onboarding')).body.some((c: { employee: { id: string } }) => c.employee.id === ids.arjun)).toBe(true);
      expect((await call('emp').get('/onboarding')).body).toHaveLength(0);
      expect((await call('emp').get(`/onboarding/employees/${ids.arjun}`)).status).toBe(404);
    });

    it('alerts HR once a day about overdue items', async () => {
      await prisma.onboardingItem.updateMany({ where: { checklist: { employeeId: ids.arjun }, status: { not: 'DONE' } }, data: { dueDate: new Date(`${addDays(today, -2)}T00:00:00Z`) } });
      const svc = app.get(OnboardingService);
      await svc.overdueAlerts();
      await svc.overdueAlerts();
      const alerts = (await notes('hr', 'onboarding.overdue')).filter((n) => n.link === `/onboarding/${ids.arjun}`);
      expect(alerts).toHaveLength(1);
    });

    it('marks the checklist complete when every item is done', async () => {
      for (const i of await items('arjun')) {
        if (i.status !== 'DONE') expect((await call('hr').patch(`/onboarding/items/${i.id}`, { status: 'DONE' })).status).toBe(200);
      }
      const c = await call('arjun').get('/onboarding/me');
      expect(c.body.percent).toBe(100);
      expect(c.body.completedAt).toBeTruthy();
      expect((await notes('hr', 'onboarding.completed')).length).toBeGreaterThan(0);
    });
  });
});
