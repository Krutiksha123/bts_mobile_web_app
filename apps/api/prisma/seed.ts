/**
 * Seeds the first System Admin, a starter organisation structure and
 * (when SEED_DEMO=true) a small demo team covering every role.
 * Safe to run more than once: existing records are left as they are.
 */
import { PrismaClient, Role } from '@prisma/client';
import * as bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

const DEPARTMENTS = [
  { name: 'Management', code: 'MGMT' },
  { name: 'Human Resources', code: 'HR' },
  { name: 'Engineering', code: 'ENG' },
  { name: 'Operations', code: 'OPS' },
  { name: 'Sales', code: 'SALES' },
];

const DESIGNATIONS = [
  { title: 'Intern', level: 1 },
  { title: 'Associate', level: 2 },
  { title: 'Engineer', level: 3 },
  { title: 'Senior Engineer', level: 4 },
  { title: 'Team Leader', level: 5 },
  { title: 'HR Manager', level: 5 },
  { title: 'Head of Department', level: 6 },
  { title: 'Director', level: 8 },
];

const LEAVE_TYPES = [
  { code: 'CL', name: 'Casual Leave', annualQuota: 12, carryForward: 0 },
  { code: 'SL', name: 'Sick Leave', annualQuota: 6, carryForward: 0 },
  { code: 'EL', name: 'Earned Leave', annualQuota: 15, carryForward: 30 },
  { code: 'LOP', name: 'Loss of Pay', annualQuota: null, carryForward: 0, isPaid: false },
];

const NATIONAL_HOLIDAYS = [
  { md: '01-26', name: 'Republic Day' },
  { md: '08-15', name: 'Independence Day' },
  { md: '10-02', name: 'Gandhi Jayanti' },
  { md: '12-25', name: 'Christmas' },
];

async function upsertUser(email: string, password: string, roles: Role[], mustChange: boolean) {
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) return existing;
  return prisma.user.create({
    data: {
      email,
      passwordHash: await bcrypt.hash(password, 12),
      mustChangePassword: mustChange,
      roles: { create: roles.map((role) => ({ role })) },
    },
  });
}

async function main() {
  const adminEmail = (process.env.SEED_ADMIN_EMAIL ?? 'admin@buildint.local').toLowerCase();
  const adminPassword = process.env.SEED_ADMIN_PASSWORD ?? 'ChangeMe@123';
  await upsertUser(adminEmail, adminPassword, ['SYSTEM_ADMIN'], true);
  console.log(`System Admin: ${adminEmail}`);

  for (const d of DEPARTMENTS) await prisma.department.upsert({ where: { code: d.code }, update: {}, create: d });
  for (const d of DESIGNATIONS) await prisma.designation.upsert({ where: { title: d.title }, update: {}, create: d });

  // ASSUMPTION: typical Indian private-company leave policy. HR can change these in the portal.
  for (const t of LEAVE_TYPES) await prisma.leaveType.upsert({ where: { code: t.code }, update: {}, create: t });

  // Fixed-date national holidays only. HR adds the rest of the company calendar in the portal.
  const year = new Date().getUTCFullYear();
  for (const y of [year, year + 1]) {
    for (const h of NATIONAL_HOLIDAYS) {
      const date = new Date(`${y}-${h.md}T00:00:00.000Z`);
      await prisma.holiday.upsert({ where: { date }, update: {}, create: { date, name: h.name } });
    }
  }

  await seedPeopleDefaults();

  if (process.env.SEED_DEMO !== 'true') return;

  const dept = Object.fromEntries((await prisma.department.findMany()).map((d) => [d.code, d.id]));
  const desg = Object.fromEntries((await prisma.designation.findMany()).map((d) => [d.title, d.id]));
  const demoPassword = 'Demo@1234';

  const people: {
    code: string; first: string; last: string; email: string; roles: Role[];
    dept: string; desg: string; manager?: string; headOf?: string;
  }[] = [
    { code: 'BI-0001', first: 'Dev', last: 'Director', email: 'director@buildint.local', roles: ['DIRECTOR', 'EMPLOYEE'], dept: 'MGMT', desg: 'Director' },
    { code: 'BI-0002', first: 'Hema', last: 'HR', email: 'hr@buildint.local', roles: ['HR_ADMIN', 'EMPLOYEE'], dept: 'HR', desg: 'HR Manager', manager: 'BI-0001', headOf: 'HR' },
    { code: 'BI-0003', first: 'Harish', last: 'Head', email: 'hod@buildint.local', roles: ['HOD', 'EMPLOYEE'], dept: 'ENG', desg: 'Head of Department', manager: 'BI-0001', headOf: 'ENG' },
    { code: 'BI-0004', first: 'Tanvi', last: 'Lead', email: 'tl@buildint.local', roles: ['TEAM_LEADER', 'EMPLOYEE'], dept: 'ENG', desg: 'Team Leader', manager: 'BI-0003' },
    { code: 'BI-0005', first: 'Esha', last: 'Engineer', email: 'employee@buildint.local', roles: ['EMPLOYEE'], dept: 'ENG', desg: 'Engineer', manager: 'BI-0004' },
    { code: 'BI-0006', first: 'Arjun', last: 'Associate', email: 'arjun@buildint.local', roles: ['EMPLOYEE'], dept: 'ENG', desg: 'Associate', manager: 'BI-0004' },
    { code: 'BI-0007', first: 'Omkar', last: 'Ops', email: 'omkar@buildint.local', roles: ['EMPLOYEE'], dept: 'OPS', desg: 'Associate', manager: 'BI-0001' },
  ];

  const ids: Record<string, string> = {};
  for (const p of people) {
    const user = await upsertUser(p.email, demoPassword, p.roles, false);
    const emp = await prisma.employee.upsert({
      where: { employeeCode: p.code },
      update: {},
      create: {
        employeeCode: p.code,
        userId: user.id,
        firstName: p.first,
        lastName: p.last,
        workEmail: p.email,
        dateOfJoining: new Date('2026-01-05'),
        departmentId: dept[p.dept],
        designationId: desg[p.desg],
      },
    });
    ids[p.code] = emp.id;
  }
  for (const p of people) {
    if (p.manager) await prisma.employee.update({ where: { id: ids[p.code] }, data: { reportingManagerId: ids[p.manager] } });
    if (p.headOf) await prisma.department.update({ where: { code: p.headOf }, data: { headId: ids[p.code] } });
  }
  console.log(`Demo team seeded (${people.length} people, password ${demoPassword})`);
  await seedDemoWork(ids);
  await seedDemoPeople(ids);
}

/**
 * ASSUMPTION: a typical joining checklist and a few starter KPI templates. Seeded once;
 * HR edits the checklist under Onboarding and managers edit templates under KPI.
 */
async function seedPeopleDefaults() {
  if (!(await prisma.onboardingTemplateItem.count())) {
    const items: { title: string; owner: 'HR' | 'MANAGER' | 'EMPLOYEE'; isDocument?: boolean; dueOffsetDays: number; description?: string }[] = [
      { title: 'Offer and appointment letter signed', owner: 'HR', dueOffsetDays: -3 },
      { title: 'ID proof (Aadhaar / PAN)', owner: 'EMPLOYEE', isDocument: true, dueOffsetDays: 0, description: 'Upload a clear copy. HR verifies it.' },
      { title: 'Address proof', owner: 'EMPLOYEE', isDocument: true, dueOffsetDays: 0 },
      { title: 'Bank account details (cancelled cheque)', owner: 'EMPLOYEE', isDocument: true, dueOffsetDays: 3 },
      { title: 'Education and previous employment documents', owner: 'EMPLOYEE', isDocument: true, dueOffsetDays: 7 },
      { title: 'Employee record and app login created', owner: 'HR', dueOffsetDays: 0 },
      { title: 'Laptop, email and tool access set up', owner: 'MANAGER', dueOffsetDays: 0 },
      { title: 'Team introduction and buddy assigned', owner: 'MANAGER', dueOffsetDays: 1 },
      { title: 'Read company policies and code of conduct', owner: 'EMPLOYEE', dueOffsetDays: 3 },
      { title: 'First-month goals agreed with manager', owner: 'MANAGER', dueOffsetDays: 7 },
      { title: 'HR induction session', owner: 'HR', dueOffsetDays: 7 },
    ];
    await prisma.onboardingTemplateItem.createMany({ data: items.map((i, n) => ({ ...i, isDocument: i.isDocument ?? false, sortOrder: n })) });
  }
  if (!(await prisma.kpiTemplate.count())) {
    await prisma.kpiTemplate.createMany({
      data: [
        { title: 'On-time task completion', unit: '%', defaultTarget: 90, weightage: 30, period: 'QUARTERLY', measurement: 'Tasks completed by their due date, as a % of tasks completed' },
        { title: 'Daily update compliance', unit: '%', defaultTarget: 95, weightage: 20, period: 'MONTHLY', measurement: 'Working days with a daily update posted' },
        { title: 'Sites commissioned', unit: 'sites', defaultTarget: 5, weightage: 30, period: 'QUARTERLY', measurement: 'Sites handed over to the client' },
        { title: 'Customer issues closed within SLA', unit: '%', defaultTarget: 95, weightage: 20, period: 'MONTHLY' },
        { title: 'Average issue resolution time', unit: 'hours', direction: 'LOWER_IS_BETTER', defaultTarget: 24, weightage: 20, period: 'MONTHLY' },
      ],
    });
  }
}

/** Demo KPIs, an achievement and an onboarding checklist, created once. */
async function seedDemoPeople(ids: Record<string, string>) {
  if (await prisma.employeeKpi.count({ where: { employeeId: ids['BI-0005'] } })) return;
  const now = new Date();
  const q = Math.floor(now.getUTCMonth() / 3);
  const start = new Date(Date.UTC(now.getUTCFullYear(), q * 3, 1));
  const end = new Date(Date.UTC(now.getUTCFullYear(), q * 3 + 3, 0));
  const tl = ids['BI-0004'];
  const tpl = await prisma.kpiTemplate.findMany();
  const t = (title: string) => tpl.find((x) => x.title === title);
  for (const emp of ['BI-0005', 'BI-0006']) {
    const sites = await prisma.employeeKpi.create({
      data: { templateId: t('Sites commissioned')?.id, employeeId: ids[emp], assignedById: tl, title: 'Sites commissioned', unit: 'sites', target: 5, weightage: 60, periodStart: start, periodEnd: end, measurement: 'Sites handed over to the client' },
    });
    const onTime = await prisma.employeeKpi.create({
      data: { templateId: t('On-time task completion')?.id, employeeId: ids[emp], assignedById: tl, title: 'On-time task completion', unit: '%', target: 90, weightage: 40, periodStart: start, periodEnd: end },
    });
    if (emp === 'BI-0005') {
      await prisma.kpiUpdate.createMany({
        data: [
          { kpiId: sites.id, value: 3, note: 'Pune and Nashik handed over', recordedById: ids[emp], date: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), Math.max(1, now.getUTCDate() - 1))) },
          { kpiId: onTime.id, value: 85, recordedById: tl, byManager: true, date: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), Math.max(1, now.getUTCDate() - 1))) },
        ],
      });
    }
  }
  await prisma.achievement.create({
    data: {
      employeeId: ids['BI-0005'], createdById: tl, title: 'Client appreciation for Pune BMS handover', category: 'CLIENT_APPRECIATION',
      date: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)), status: 'APPROVED', reviewedById: tl, reviewedAt: now,
      description: 'The client facilities head thanked the team for finishing a week early.',
    },
  });
  if (!(await prisma.onboardingChecklist.findUnique({ where: { employeeId: ids['BI-0006'] } }))) {
    const items = await prisma.onboardingTemplateItem.findMany({ where: { isActive: true }, orderBy: { sortOrder: 'asc' } });
    const joined = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 2));
    await prisma.onboardingChecklist.create({
      data: {
        employeeId: ids['BI-0006'],
        startedById: ids['BI-0002'],
        items: {
          create: items.map((i, n) => ({
            title: i.title, description: i.description, owner: i.owner, isDocument: i.isDocument, sortOrder: n,
            dueDate: new Date(joined.getTime() + i.dueOffsetDays * 86_400_000),
            ...(n < 2 ? { status: 'DONE' as const, doneAt: now, doneById: ids['BI-0002'] } : {}),
          })),
        },
      },
    });
  }
  console.log('Demo KPIs, achievement and onboarding seeded');
}

/** A sample project with milestones and tasks, created once. */
async function seedDemoWork(ids: Record<string, string>) {
  if (await prisma.project.findUnique({ where: { code: 'DEMO-BMS' } })) return;
  const day = (n: number) => {
    const d = new Date();
    d.setUTCHours(0, 0, 0, 0);
    d.setUTCDate(d.getUTCDate() + n);
    return d;
  };
  const project = await prisma.project.create({
    data: {
      code: 'DEMO-BMS',
      name: 'Smart BMS rollout, Pune office',
      client: 'Demo Client',
      description: 'Sample project created by the demo seed.',
      ownerId: ids['BI-0003'],
      status: 'ACTIVE',
      startDate: day(-14),
      endDate: day(30),
      members: {
        create: [
          { employeeId: ids['BI-0003'], role: 'Owner' },
          { employeeId: ids['BI-0004'], role: 'Lead' },
          { employeeId: ids['BI-0005'] },
          { employeeId: ids['BI-0006'] },
        ],
      },
    },
  });
  const survey = await prisma.milestone.create({ data: { projectId: project.id, title: 'Site survey', dueDate: day(-7), completedAt: day(-8), sortOrder: 1 } });
  const install = await prisma.milestone.create({ data: { projectId: project.id, title: 'Installation', dueDate: day(14), sortOrder: 2 } });
  const tl = ids['BI-0004'];
  await prisma.task.createMany({
    data: [
      { title: 'Site survey report', projectId: project.id, milestoneId: survey.id, ownerId: ids['BI-0005'], createdById: tl, priority: 'MEDIUM', status: 'COMPLETED', progress: 100, startDate: day(-14), dueDate: day(-8), completedAt: day(-8) },
      { title: 'Install IoT gateways', projectId: project.id, milestoneId: install.id, ownerId: ids['BI-0005'], createdById: tl, priority: 'HIGH', status: 'IN_PROGRESS', progress: 40, startDate: day(-3), dueDate: day(5) },
      { title: 'Prepare wiring diagram', projectId: project.id, milestoneId: install.id, ownerId: ids['BI-0006'], createdById: tl, priority: 'MEDIUM', startDate: day(0), dueDate: day(3) },
      { title: 'Vendor follow-up for sensor stock', ownerId: ids['BI-0007'], createdById: ids['BI-0001'], priority: 'LOW', dueDate: day(7) },
    ],
  });
  console.log('Demo project and tasks seeded');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
