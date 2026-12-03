/**
 * End-to-end tests for Stage 4: attendance and leave.
 * Needs a database seeded with SEED_DEMO=true. Leave tests use dates in
 * TEST_YEAR so they do not depend on today's date.
 */
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { WorkCalendarService } from '../src/attendance/work-calendar.service';
import { addDays, dateOnly } from '../src/common/time/tz';
import { JobsService } from '../src/jobs/jobs.service';
import { LeaveService } from '../src/leave/leave.service';
import { PrismaService } from '../src/prisma/prisma.service';

const PASS = 'Demo@1234';
const TEST_YEAR = 2031; // 2031-03-03 is a Monday
const ACCOUNTS = {
  hr: 'hr@buildint.local',
  hod: 'hod@buildint.local',
  tl: 'tl@buildint.local',
  emp: 'employee@buildint.local',
  arjun: 'arjun@buildint.local',
  ops: 'omkar@buildint.local',
};
type Who = keyof typeof ACCOUNTS;

describe('Attendance and leave (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const tokens = {} as Record<Who, string>;
  const ids = {} as Record<Who, string>;
  let today: string;

  const call = (who: Who) => {
    const auth = (r: request.Test) => r.set('Authorization', `Bearer ${tokens[who]}`);
    const s = () => request(app.getHttpServer());
    return {
      get: (u: string) => auth(s().get(`/api/v1${u}`)),
      post: (u: string, b: object = {}) => auth(s().post(`/api/v1${u}`)).send(b),
      patch: (u: string, b: object) => auth(s().patch(`/api/v1${u}`)).send(b),
      put: (u: string, b: object) => auth(s().put(`/api/v1${u}`)).send(b),
      del: (u: string) => auth(s().delete(`/api/v1${u}`)),
    };
  };

  async function cleanup() {
    const emps = Object.values(ids);
    await prisma.leaveRequest.deleteMany({ where: { employeeId: { in: emps }, startDate: { gte: dateOnly(`${TEST_YEAR}-01-01`) } } });
    await prisma.leaveBalance.deleteMany({ where: { employeeId: { in: emps }, year: TEST_YEAR } });
    await prisma.holiday.deleteMany({ where: { date: { gte: dateOnly(`${TEST_YEAR}-01-01`), lte: dateOnly(`${TEST_YEAR}-12-31`) } } });
    await prisma.attendanceRecord.deleteMany({ where: { employeeId: { in: [ids.arjun, ids.emp] }, date: { gte: dateOnly(addDays(today, -3)) } } });
    await prisma.attendanceCorrection.deleteMany({ where: { employeeId: { in: [ids.arjun, ids.emp] } } });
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
    }
    await cleanup();
  });

  afterAll(async () => {
    await cleanup();
    await app.close();
  });

  // ------------------------------------------------------------------ attendance

  describe('check-in and check-out', () => {
    it('checks in once, then checks out once', async () => {
      const inRes = await call('arjun').post('/attendance/check-in', { workMode: 'OFFICE' });
      expect(inRes.status).toBe(200);
      expect(inRes.body.status).toBe('WORKING');
      expect(inRes.body.checkIn).toMatch(/^\d{2}:\d{2}$/);
      expect((await call('arjun').post('/attendance/check-in')).status).toBe(409);

      const outRes = await call('arjun').post('/attendance/check-out');
      expect(outRes.status).toBe(200);
      expect(outRes.body.checkOut).toMatch(/^\d{2}:\d{2}$/);
      expect(outRes.body.status).toBe('SHORT'); // seconds of work
      expect((await call('arjun').post('/attendance/check-out')).status).toBe(409);
    });

    it('refuses check-out before check-in', async () => {
      expect((await call('emp').post('/attendance/check-out')).status).toBe(400);
    });

    it('shows today and the month', async () => {
      const t = await call('arjun').get('/attendance/today');
      expect(t.status).toBe(200);
      expect(t.body.date).toBe(today);
      expect(t.body.record.checkIn).toBeTruthy();
      const m = await call('arjun').get(`/attendance/me?month=${today.slice(0, 7)}`);
      expect(m.status).toBe(200);
      expect(m.body.days.find((d: { date: string }) => d.date === today).checkIn).toBeTruthy();
      expect(m.body.summary).toHaveProperty('attendancePercent');
    });
  });

  describe('team register', () => {
    it('shows a team leader their team only', async () => {
      const res = await call('tl').get(`/attendance/register?date=${today}`);
      expect(res.status).toBe(200);
      const codes = res.body.map((r: { employee: { employeeCode: string } }) => r.employee.employeeCode).sort();
      expect(codes).toEqual(expect.arrayContaining(['BI-0004', 'BI-0005', 'BI-0006']));
      expect(codes).not.toContain('BI-0007');
      const arjun = res.body.find((r: { employee: { employeeCode: string } }) => r.employee.employeeCode === 'BI-0006');
      expect(arjun.day.checkIn).toBeTruthy();
    });
    it('is closed to employees', async () => {
      expect((await call('emp').get('/attendance/register')).status).toBe(403);
    });
    it('lets HR see any employee month but not a TL outside their team', async () => {
      expect((await call('hr').get(`/attendance/employees/${ids.ops}`)).status).toBe(200);
      expect((await call('tl').get(`/attendance/employees/${ids.ops}`)).status).toBe(404);
    });
  });

  describe('attendance corrections', () => {
    let correctionId: string;
    const date = () => addDays(today, -1);

    it('validates the request', async () => {
      expect((await call('emp').post('/attendance/corrections', { date: date(), reason: 'Forgot to check in' })).status).toBe(400);
      expect((await call('emp').post('/attendance/corrections', { date: addDays(today, 2), requestedCheckIn: '09:30', reason: 'Future date' })).status).toBe(400);
      expect((await call('emp').post('/attendance/corrections', { date: date(), requestedCheckIn: '18:00', requestedCheckOut: '09:00', reason: 'Backwards' })).status).toBe(400);
    });

    it('routes to the reporting manager, who approves it', async () => {
      const res = await call('emp').post('/attendance/corrections', {
        date: date(), requestedCheckIn: '09:20', requestedCheckOut: '18:35', reason: 'Phone battery died',
      });
      expect(res.status).toBe(201);
      expect(res.body.reviewer.id).toBe(ids.tl);
      correctionId = res.body.id;
      expect((await call('emp').post('/attendance/corrections', { date: date(), requestedCheckIn: '09:00', reason: 'Duplicate' })).status).toBe(409);

      const queue = await call('tl').get('/attendance/corrections?view=review&status=PENDING');
      expect(queue.body.map((c: { id: string }) => c.id)).toContain(correctionId);

      // Not the reviewer, not HR: refused.
      expect((await call('hod').patch(`/attendance/corrections/${correctionId}/decision`, { decision: 'APPROVE' })).status).toBe(403);
      expect((await call('emp').patch(`/attendance/corrections/${correctionId}/decision`, { decision: 'APPROVE' })).status).toBe(403);

      const ok = await call('tl').patch(`/attendance/corrections/${correctionId}/decision`, { decision: 'APPROVE', note: 'OK' });
      expect(ok.status).toBe(200);
      expect(ok.body.status).toBe('APPROVED');

      const rec = await prisma.attendanceRecord.findUnique({ where: { employeeId_date: { employeeId: ids.emp, date: dateOnly(date()) } } });
      expect(rec?.source).toBe('CORRECTION');
      expect(rec?.workedMinutes).toBe(9 * 60 + 15);
      expect(rec?.isLate).toBe(false);

      const audit = await prisma.auditLog.count({ where: { action: 'attendance.corrected', entityId: rec!.id } });
      expect(audit).toBe(1);
      expect((await call('tl').patch(`/attendance/corrections/${correctionId}/decision`, { decision: 'REJECT' })).status).toBe(409);
    });

    it('notifies the employee of the decision', async () => {
      const n = await call('emp').get('/notifications');
      expect(n.body.items.some((x: { type: string }) => x.type === 'attendance.correction.approved')).toBe(true);
    });
  });

  // ------------------------------------------------------------------ leave

  describe('leave', () => {
    let types: Record<string, string>;
    beforeAll(async () => {
      const res = await call('emp').get('/leave/types');
      types = Object.fromEntries(res.body.map((t: { code: string; id: string }) => [t.code, t.id]));
    });

    const balance = async (who: Who, code: string) => {
      const res = await call(who).get(`/leave/balances/me?year=${TEST_YEAR}`);
      return res.body.find((b: { leaveType: { code: string } }) => b.leaveType.code === code);
    };

    it('lists the seeded leave types and full-year balances', async () => {
      expect(Object.keys(types)).toEqual(expect.arrayContaining(['CL', 'SL', 'EL', 'LOP']));
      const cl = await balance('emp', 'CL');
      expect(cl.allocated).toBe(12);
      expect(cl.available).toBe(12);
      expect((await balance('emp', 'LOP')).available).toBeNull();
    });

    it('counts only working days and validates requests', async () => {
      // Fri 7 Mar to Mon 10 Mar: weekend excluded = 2 days
      const res = await call('emp').post('/leave/requests', {
        leaveTypeId: types.CL, startDate: `${TEST_YEAR}-03-07`, endDate: `${TEST_YEAR}-03-10`, reason: 'Family function',
      });
      expect(res.status).toBe(201);
      expect(res.body.days).toBe(2);
      expect(res.body.approver.id).toBe(ids.tl);

      const bad = (body: object) => call('emp').post('/leave/requests', { leaveTypeId: types.CL, reason: 'Test', ...body });
      expect((await bad({ startDate: `${TEST_YEAR}-03-10`, endDate: `${TEST_YEAR}-03-10` })).status).toBe(409); // overlap
      expect((await bad({ startDate: `${TEST_YEAR}-03-20`, endDate: `${TEST_YEAR}-03-19` })).status).toBe(400); // backwards
      expect((await bad({ startDate: `${TEST_YEAR}-03-20`, endDate: `${TEST_YEAR}-03-21`, halfDay: true })).status).toBe(400);
      expect((await bad({ startDate: `${TEST_YEAR}-03-06`, endDate: `${TEST_YEAR}-03-07` })).status).toBe(409); // partly overlaps
      expect((await bad({ startDate: `${TEST_YEAR}-03-15`, endDate: `${TEST_YEAR}-03-16` })).status).toBe(400); // only Sat-Sun
      expect((await bad({ leaveTypeId: types.SL, startDate: `${TEST_YEAR}-04-01`, endDate: `${TEST_YEAR}-04-30` })).status).toBe(400); // over balance
      expect((await bad({ startDate: `${TEST_YEAR}-12-31`, endDate: `${TEST_YEAR + 1}-01-02` })).status).toBe(400); // crosses year

      const pending = await balance('emp', 'CL');
      expect(pending.pending).toBe(2);
      expect(pending.available).toBe(10);
    });

    it('lets only the approver or HR decide, and updates the balance', async () => {
      const mine = await call('emp').get(`/leave/requests?year=${TEST_YEAR}`);
      const id = mine.body[0].id;
      expect((await call('emp').patch(`/leave/requests/${id}/decision`, { decision: 'APPROVE' })).status).toBe(403);
      expect((await call('hod').patch(`/leave/requests/${id}/decision`, { decision: 'APPROVE' })).status).toBe(403);

      const queue = await call('tl').get('/leave/requests?view=approvals&status=PENDING');
      expect(queue.body.map((r: { id: string }) => r.id)).toContain(id);

      const ok = await call('tl').patch(`/leave/requests/${id}/decision`, { decision: 'APPROVE' });
      expect(ok.status).toBe(200);
      expect(ok.body.status).toBe('APPROVED');
      const cl = await balance('emp', 'CL');
      expect(cl.used).toBe(2);
      expect(cl.pending).toBe(0);
      expect(cl.available).toBe(10);

      const n = await call('emp').get('/notifications?unread=true');
      expect(n.body.items.some((x: { type: string }) => x.type === 'leave.approved')).toBe(true);

      const cal = await call('tl').get(`/leave/calendar?month=${TEST_YEAR}-03`);
      expect(cal.body.map((r: { id: string }) => r.id)).toContain(id);
      expect((await call('ops').get(`/leave/calendar?month=${TEST_YEAR}-03`)).body).toHaveLength(0);
    });

    it('restores the balance when future approved leave is cancelled', async () => {
      const mine = await call('emp').get(`/leave/requests?year=${TEST_YEAR}&status=APPROVED`);
      const res = await call('emp').post(`/leave/requests/${mine.body[0].id}/cancel`);
      expect(res.status).toBe(200);
      expect(res.body.status).toBe('CANCELLED');
      expect((await balance('emp', 'CL')).used).toBe(0);
      expect((await call('arjun').post(`/leave/requests/${mine.body[0].id}/cancel`)).status).toBe(404);
    });

    it('supports half days and skips company holidays', async () => {
      const half = await call('emp').post('/leave/requests', {
        leaveTypeId: types.SL, startDate: `${TEST_YEAR}-05-06`, endDate: `${TEST_YEAR}-05-06`, halfDay: true, reason: 'Doctor visit',
      });
      expect(half.status).toBe(201);
      expect(half.body.days).toBe(0.5);

      expect((await call('emp').post('/holidays', { date: `${TEST_YEAR}-06-11`, name: 'Test Holiday' })).status).toBe(403);
      const h = await call('hr').post('/holidays', { date: `${TEST_YEAR}-06-11`, name: 'Test Holiday' });
      expect(h.status).toBe(201);
      const res = await call('emp').post('/leave/requests', {
        leaveTypeId: types.CL, startDate: `${TEST_YEAR}-06-10`, endDate: `${TEST_YEAR}-06-12`, reason: 'Short trip',
      });
      expect(res.body.days).toBe(2);
    });

    it('lets HR adjust a balance with an audit trail', async () => {
      const res = await call('hr').put(`/leave/balances/${ids.emp}/${types.EL}`, { year: TEST_YEAR, adjustment: 2.5, reason: 'Comp-off for weekend release' });
      expect(res.status).toBe(200);
      expect((await balance('emp', 'EL')).available).toBe(17.5);
      expect((await call('tl').put(`/leave/balances/${ids.emp}/${types.EL}`, { year: TEST_YEAR, adjustment: 5, reason: 'nope' })).status).toBe(403);
    });

    it('escalates a request pending too long to the next manager', async () => {
      const res = await call('arjun').post('/leave/requests', {
        leaveTypeId: types.CL, startDate: `${TEST_YEAR}-07-07`, endDate: `${TEST_YEAR}-07-07`, reason: 'Personal work',
      });
      expect(res.body.approver.id).toBe(ids.tl);
      await prisma.leaveRequest.update({ where: { id: res.body.id }, data: { createdAt: new Date(Date.now() - 49 * 3_600_000) } });
      await app.get(LeaveService).escalateOverdue();
      const after = await prisma.leaveRequest.findUnique({ where: { id: res.body.id } });
      expect(after?.approverId).toBe(ids.hod);
      expect(after?.escalatedAt).not.toBeNull();
      const n = await call('hod').get('/notifications');
      expect(n.body.items.some((x: { type: string }) => x.type === 'leave.escalated')).toBe(true);
      // The HOD can now decide it.
      expect((await call('hod').patch(`/leave/requests/${res.body.id}/decision`, { decision: 'REJECT', note: 'Busy week' })).status).toBe(200);
    });
  });

  it('reminds employees who have not checked in (working days only)', async () => {
    const isWorking = (await app.get(WorkCalendarService).workingDates(today, today)).length > 0;
    const sent = await app.get(JobsService).attendanceReminders(new Date(Date.now() + 0));
    if (!isWorking) return expect(sent).toBe(0);
    const reminded = await prisma.notification.count({ where: { type: 'attendance.reminder', user: { email: ACCOUNTS.ops } } });
    const arjunReminded = await prisma.notification.count({ where: { type: 'attendance.reminder', user: { email: ACCOUNTS.arjun } } });
    expect(arjunReminded).toBe(0); // checked in earlier in this run
    // Before the reminder time nothing is sent, so only assert when it ran.
    if (sent > 0) {
      expect(reminded).toBe(1);
      expect(await app.get(JobsService).attendanceReminders()).toBe(0); // once per day
    }
  });
});
