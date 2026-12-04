/**
 * End-to-end tests for Stage 5: projects, tasks and daily updates.
 * Needs a database seeded with SEED_DEMO=true. Test projects use codes that
 * start with E2E- and test tasks have titles that start with [e2e].
 */
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { WorkCalendarService } from '../src/attendance/work-calendar.service';
import { addDays, zonedToUtc } from '../src/common/time/tz';
import { JobsService } from '../src/jobs/jobs.service';
import { PrismaService } from '../src/prisma/prisma.service';

const PASS = 'Demo@1234';
const ACCOUNTS = {
  director: 'director@buildint.local',
  hod: 'hod@buildint.local',
  tl: 'tl@buildint.local',
  emp: 'employee@buildint.local',
  arjun: 'arjun@buildint.local',
  ops: 'omkar@buildint.local',
};
type Who = keyof typeof ACCOUNTS;

describe('Projects, tasks and daily updates (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const tokens = {} as Record<Who, string>;
  const ids = {} as Record<Who, string>;
  const users = {} as Record<Who, string>;
  let today: string;
  let projectId: string;
  let milestoneId: string;
  let taskId: string;

  const call = (who: Who) => {
    const auth = (r: request.Test) => r.set('Authorization', `Bearer ${tokens[who]}`);
    const s = () => request(app.getHttpServer());
    return {
      get: (u: string) => auth(s().get(`/api/v1${u}`)),
      post: (u: string, b: object = {}) => auth(s().post(`/api/v1${u}`)).send(b),
      patch: (u: string, b: object) => auth(s().patch(`/api/v1${u}`)).send(b),
      put: (u: string, b: object) => auth(s().put(`/api/v1${u}`)).send(b),
      del: (u: string) => auth(s().delete(`/api/v1${u}`)),
      upload: (u: string, name: string, data: Buffer) => auth(s().post(`/api/v1${u}`)).attach('file', data, name),
    };
  };
  const notes = (who: Who, type: string, about?: string) =>
    prisma.notification.findMany({ where: { userId: users[who], type, ...(about ? { body: { contains: about } } : {}) } });

  async function cleanup() {
    await prisma.task.deleteMany({ where: { title: { startsWith: '[e2e]' } } });
    await prisma.project.deleteMany({ where: { code: { startsWith: 'E2E-' } } });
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

  describe('projects', () => {
    it('lets an HOD create a project but not a Team Leader or employee', async () => {
      const body = { code: 'E2E-P1', name: '[e2e] BMS rollout', client: 'Acme', startDate: addDays(today, -30) };
      expect((await call('tl').post('/projects', body)).status).toBe(403);
      expect((await call('emp').post('/projects', body)).status).toBe(403);
      const res = await call('hod').post('/projects', body);
      expect(res.status).toBe(201);
      expect(res.body.owner.id).toBe(ids.hod);
      expect(res.body.canManage).toBe(true);
      projectId = res.body.id;
      expect((await call('hod').post('/projects', body)).status).toBe(409);
    });

    it('rejects an end date before the start date', async () => {
      const res = await call('hod').post('/projects', { code: 'E2E-BAD', name: 'Bad dates', startDate: '2031-05-10', endDate: '2031-05-01' });
      expect(res.status).toBe(400);
    });

    it('sets members and notifies people who were added', async () => {
      const res = await call('hod').put(`/projects/${projectId}/members`, {
        members: [{ employeeId: ids.hod, role: 'Owner' }, { employeeId: ids.tl, role: 'Lead' }, { employeeId: ids.emp }],
      });
      expect(res.status).toBe(200);
      expect(res.body.members).toHaveLength(3);
      expect(await notes('emp', 'project.added')).toHaveLength(1);
      expect((await call('tl').put(`/projects/${projectId}/members`, { members: [] })).status).toBe(403);
    });

    it('flags a milestone past its due date as delayed', async () => {
      const res = await call('hod').post(`/projects/${projectId}/milestones`, { title: 'Site survey', dueDate: addDays(today, -1) });
      expect(res.status).toBe(201);
      expect(res.body.milestones[0].delayed).toBe(true);
      expect(res.body.progress.delayedMilestones).toBe(1);
      milestoneId = res.body.milestones[0].id;
    });

    it('shows the project to members and hides it from others', async () => {
      expect((await call('emp').get(`/projects/${projectId}`)).status).toBe(200);
      expect((await call('ops').get(`/projects/${projectId}`)).status).toBe(404);
      const list = await call('emp').get('/projects?mine=true');
      expect(list.body.map((p: { id: string }) => p.id)).toContain(projectId);
    });
  });

  describe('assigning tasks', () => {
    it('lets a Team Leader assign to their team and notifies the owner', async () => {
      const res = await call('tl').post('/tasks', {
        title: '[e2e] Install sensors', projectId, milestoneId, ownerId: ids.emp, priority: 'HIGH', dueDate: addDays(today, 5),
      });
      expect(res.status).toBe(201);
      expect(res.body.owner.id).toBe(ids.emp);
      expect(res.body.createdBy.id).toBe(ids.tl);
      expect(res.body.canEdit).toBe(true);
      expect(res.body.canUpdate).toBe(false);
      taskId = res.body.id;
      expect(await notes('emp', 'task.assigned')).toHaveLength(1);
    });

    it('refuses assignments outside the team, and by employees', async () => {
      expect((await call('tl').post('/tasks', { title: '[e2e] Nope', ownerId: ids.ops })).status).toBe(400);
      expect((await call('emp').post('/tasks', { title: '[e2e] Nope', ownerId: ids.arjun })).status).toBe(403);
      expect((await call('tl').post('/tasks', { title: '[e2e] Dates', startDate: '2031-05-10', dueDate: '2031-05-01' })).status).toBe(400);
    });

    it('lets anyone create a task for themselves', async () => {
      const res = await call('arjun').post('/tasks', { title: '[e2e] Self task' });
      expect(res.status).toBe(201);
      expect(res.body.canUpdate).toBe(true);
      expect(res.body.canEdit).toBe(true);
    });

    it('applies visibility: owner, team and managers see it; others get 404', async () => {
      expect((await call('emp').get(`/tasks/${taskId}`)).status).toBe(200);
      expect((await call('hod').get(`/tasks/${taskId}`)).status).toBe(200);
      expect((await call('director').get(`/tasks/${taskId}`)).status).toBe(200);
      expect((await call('arjun').get(`/tasks/${taskId}`)).status).toBe(404);
      expect((await call('ops').get(`/tasks/${taskId}`)).status).toBe(404);
      const mine = await call('emp').get('/tasks?view=mine');
      expect(mine.body.map((t: { id: string }) => t.id)).toContain(taskId);
      const assigned = await call('tl').get('/tasks?view=assigned');
      expect(assigned.body.map((t: { id: string }) => t.id)).toContain(taskId);
      const team = await call('hod').get('/tasks?view=team&status=open');
      expect(team.body.map((t: { id: string }) => t.id)).toContain(taskId);
    });

    it('lets only the assigner or a manager edit the task', async () => {
      expect((await call('emp').patch(`/tasks/${taskId}`, { title: '[e2e] Renamed' })).status).toBe(403);
      const res = await call('hod').patch(`/tasks/${taskId}`, { dueDate: addDays(today, 7) });
      expect(res.status).toBe(200);
      expect(res.body.dueDate).toBe(addDays(today, 7));
    });
  });

  describe('status and daily updates', () => {
    it('lets the owner move status but not cancel', async () => {
      expect((await call('emp').patch(`/tasks/${taskId}/status`, { status: 'CANCELLED' })).status).toBe(403);
      const res = await call('emp').patch(`/tasks/${taskId}/status`, { status: 'IN_PROGRESS' });
      expect(res.status).toBe(200);
      expect(res.body.status).toBe('IN_PROGRESS');
      expect(await notes('tl', 'task.status')).toHaveLength(1);
    });

    it('takes one daily update per day from the owner only', async () => {
      const first = await call('emp').post(`/tasks/${taskId}/updates`, {
        workDone: 'Mounted 4 of 10 sensors', nextSteps: 'Finish mounting', status: 'IN_PROGRESS', progress: 40, hoursSpent: 6.5,
      });
      expect(first.status).toBe(201);
      expect(first.body.progress).toBe(40);
      expect(first.body.updatedToday).toBe(true);
      expect(first.body.updates).toHaveLength(1);
      expect(first.body.updates[0].hoursSpent).toBe(6.5);
      expect(await notes('tl', 'task.update')).toHaveLength(1);

      const again = await call('emp').post(`/tasks/${taskId}/updates`, { workDone: 'Mounted 5 of 10 sensors', status: 'BLOCKED', progress: 50, blockers: 'Waiting for cables' });
      expect(again.status).toBe(201);
      expect(again.body.updates).toHaveLength(1);
      expect(again.body.updates[0].workDone).toBe('Mounted 5 of 10 sensors');
      expect(again.body.status).toBe('BLOCKED');

      expect((await call('tl').post(`/tasks/${taskId}/updates`, { workDone: 'Not mine', status: 'IN_PROGRESS' })).status).toBe(403);
      expect((await call('emp').post(`/tasks/${taskId}/updates`, { workDone: 'x', status: 'CANCELLED' })).status).toBe(400);
    });

    it('lets the assigner review updates and asks for a note when clarifying', async () => {
      const queue = await call('tl').get('/daily-updates?view=review&review=PENDING');
      expect(queue.status).toBe(200);
      const upd = queue.body.find((u: { task: { id: string } }) => u.task.id === taskId);
      expect(upd).toBeDefined();
      expect((await call('emp').patch(`/daily-updates/${upd.id}/review`, { decision: 'ACCEPT' })).status).toBe(403);
      expect((await call('tl').patch(`/daily-updates/${upd.id}/review`, { decision: 'CLARIFY' })).status).toBe(400);
      const res = await call('tl').patch(`/daily-updates/${upd.id}/review`, { decision: 'CLARIFY', note: 'Which cables?' });
      expect(res.status).toBe(200);
      expect(res.body.review).toBe('CLARIFICATION');
      expect(await notes('emp', 'task.review')).toHaveLength(1);
      const mine = await call('emp').get('/daily-updates?view=mine');
      expect(mine.body.find((u: { id: string }) => u.id === upd.id).reviewNote).toBe('Which cables?');
    });

    it('reports summary counts', async () => {
      const mine = await call('emp').get('/tasks/summary');
      expect(mine.status).toBe(200);
      expect(mine.body.blocked).toBeGreaterThanOrEqual(1);
      const team = await call('tl').get('/tasks/summary?view=team');
      expect(team.body.total).toBeGreaterThanOrEqual(1);
    });
  });

  describe('comments and attachments', () => {
    it('adds comments and notifies the other side', async () => {
      const res = await call('emp').post(`/tasks/${taskId}/comments`, { body: 'Cables arrive tomorrow' });
      expect(res.status).toBe(201);
      expect(res.body.comments.at(-1).body).toBe('Cables arrive tomorrow');
      expect(await notes('tl', 'task.comment')).toHaveLength(1);
    });

    it('uploads, downloads and removes a file, and stores links', async () => {
      const up = await call('emp').upload(`/tasks/${taskId}/attachments`, 'report.txt', Buffer.from('site report'));
      expect(up.status).toBe(201);
      const file = up.body.attachments.find((a: { name: string }) => a.name === 'report.txt');
      expect(file.isFile).toBe(true);
      const dl = await call('tl').get(`/attachments/${file.id}/download`);
      expect(dl.status).toBe(200);
      expect(dl.text).toBe('site report');
      expect((await call('arjun').get(`/attachments/${file.id}/download`)).status).toBe(404);

      const link = await call('emp').post(`/tasks/${taskId}/links`, { name: 'Drawing', url: 'https://example.com/drawing.pdf' });
      expect(link.status).toBe(201);
      expect((await call('emp').post(`/tasks/${taskId}/links`, { name: 'Bad', url: 'javascript:alert(1)' })).status).toBe(400);

      const del = await call('emp').del(`/attachments/${file.id}`);
      expect(del.status).toBe(200);
      expect(del.body.attachments.some((a: { id: string }) => a.id === file.id)).toBe(false);
    });
  });

  describe('completion and project progress', () => {
    it('completes the task and the project shows 100%', async () => {
      const res = await call('emp').patch(`/tasks/${taskId}/status`, { status: 'COMPLETED' });
      expect(res.body.status).toBe('COMPLETED');
      expect(res.body.progress).toBe(100);
      expect(res.body.completedAt).toBeTruthy();
      const p = await call('hod').get(`/projects/${projectId}`);
      expect(p.body.progress.percent).toBe(100);
      expect(p.body.milestones[0].completedTaskCount).toBe(1);
    });

    it('lets the assigner cancel a task', async () => {
      const t = await call('tl').post('/tasks', { title: '[e2e] To cancel', ownerId: ids.arjun });
      const res = await call('tl').patch(`/tasks/${t.body.id}/status`, { status: 'CANCELLED', note: 'No longer needed' });
      expect(res.status).toBe(200);
      expect(res.body.status).toBe('CANCELLED');
      expect(res.body.comments[0].body).toBe('No longer needed');
    });
  });

  describe('automation', () => {
    it('sends overdue alerts once per task per day', async () => {
      const working = (await app.get(WorkCalendarService).workingDates(today, today)).length > 0;
      const t = await call('tl').post('/tasks', { title: '[e2e] Overdue', ownerId: ids.arjun, dueDate: addDays(today, -2) });
      expect(t.body.overdue).toBe(true);
      const jobs = app.get(JobsService);
      await jobs.overdueTaskAlerts();
      await jobs.overdueTaskAlerts();
      expect(await notes('arjun', 'task.overdue', '[e2e] Overdue')).toHaveLength(working ? 1 : 0);
      expect(await notes('tl', 'task.overdue', '[e2e] Overdue')).toHaveLength(working ? 1 : 0);
    });

    it('reminds owners with in-progress tasks and no update today, once', async () => {
      const cal = app.get(WorkCalendarService);
      const working = (await cal.workingDates(today, today)).length > 0;
      const t = await call('arjun').post('/tasks', { title: '[e2e] Ongoing' });
      await call('arjun').patch(`/tasks/${t.body.id}/status`, { status: 'IN_PROGRESS' });
      const late = zonedToUtc(today, '23:30', await cal.timezone());
      const jobs = app.get(JobsService);
      await jobs.dailyUpdateReminders(late);
      await jobs.dailyUpdateReminders(late);
      const onLeave = await cal.approvedLeave([ids.arjun], today, today);
      const expected = working && !onLeave.get(ids.arjun)?.get(today) ? 1 : 0;
      expect(await notes('arjun', 'task.updateReminder')).toHaveLength(expected);
      expect(await notes('emp', 'task.updateReminder')).toHaveLength(0); // emp posted today
    });
  });
});
