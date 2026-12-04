import { PrismaClient } from '@prisma/client';

/** Removes what the browser tests created (marked "[ui-test]" or with @ui-test.local emails). */
export default async function teardown() {
  const prisma = new PrismaClient();
  try {
    await prisma.task.deleteMany({ where: { title: { startsWith: '[ui-test]' } } });
    await prisma.leaveRequest.deleteMany({ where: { reason: { startsWith: '[ui-test]' } } });
    await prisma.achievement.deleteMany({ where: { title: { startsWith: '[ui-test]' } } });
    const emails = (await prisma.employee.findMany({ where: { workEmail: { endsWith: '@ui-test.local' } }, select: { workEmail: true } })).map((e) => e.workEmail);
    await prisma.employee.deleteMany({ where: { workEmail: { in: emails } } });
    await prisma.user.deleteMany({ where: { email: { in: emails } } });
  } finally {
    await prisma.$disconnect();
  }
}
