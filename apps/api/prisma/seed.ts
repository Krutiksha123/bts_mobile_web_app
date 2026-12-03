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
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
