import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type { RequestUser } from '../common/request-user';

/**
 * Works out which employee records a user may see (scope doc section 13):
 * employees see themselves, Team Leaders see their reporting tree,
 * HODs see their departments plus their reporting tree, and
 * HR / Directors / System Admins see everyone.
 */
@Injectable()
export class AccessService {
  constructor(private readonly prisma: PrismaService) {}

  /** null means "no restriction" (company scope). */
  async visibleEmployeeIds(user: RequestUser): Promise<string[] | null> {
    if (user.scope === 'COMPANY') return null;
    if (!user.employeeId) return [];
    if (user.scope === 'SELF') return [user.employeeId];

    const ids = new Set<string>(await this.reportingTree(user.employeeId));
    if (user.scope === 'DEPARTMENT') {
      const inDepts = await this.prisma.employee.findMany({
        where: { department: { headId: user.employeeId } },
        select: { id: true },
      });
      inDepts.forEach((e) => ids.add(e.id));
    }
    return [...ids];
  }

  /** The employee plus everyone below them in the reporting line. */
  async reportingTree(rootId: string): Promise<string[]> {
    const rows = await this.prisma.$queryRaw<{ id: string }[]>(Prisma.sql`
      WITH RECURSIVE tree AS (
        SELECT id FROM employees WHERE id = ${rootId}
        UNION
        SELECT e.id FROM employees e JOIN tree t ON e.reporting_manager_id = t.id
      )
      SELECT id FROM tree`);
    return rows.map((r) => r.id);
  }

  async canSeeEmployee(user: RequestUser, employeeId: string): Promise<boolean> {
    const ids = await this.visibleEmployeeIds(user);
    return ids === null || ids.includes(employeeId);
  }
}
