import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { dateOnly, dayOfWeek, eachDate, isoDate, localDate } from '../common/time/tz';

export interface LeaveOnDay {
  requestId: string;
  typeCode: string;
  typeName: string;
  halfDay: boolean;
}

/** Working days, holidays and approved leave: shared by attendance and leave. */
@Injectable()
export class WorkCalendarService {
  constructor(private readonly prisma: PrismaService, private readonly settings: SettingsService) {}

  async timezone(): Promise<string> {
    return this.settings.get('org.timezone');
  }

  async today(): Promise<string> {
    return localDate(new Date(), await this.timezone());
  }

  async holidays(start: string, end: string): Promise<Map<string, string>> {
    const rows = await this.prisma.holiday.findMany({
      where: { date: { gte: dateOnly(start), lte: dateOnly(end) }, optional: false },
    });
    return new Map(rows.map((h) => [isoDate(h.date), h.name]));
  }

  async weekOff(): Promise<Set<string>> {
    return new Set(await this.settings.get('org.weekOff'));
  }

  /** Working dates between start and end inclusive (excludes week-offs and holidays). */
  async workingDates(start: string, end: string): Promise<string[]> {
    const [off, hols] = await Promise.all([this.weekOff(), this.holidays(start, end)]);
    return eachDate(start, end).filter((d) => !off.has(dayOfWeek(d)) && !hols.has(d));
  }

  /** Approved leave per employee per date. */
  async approvedLeave(employeeIds: string[] | null, start: string, end: string): Promise<Map<string, Map<string, LeaveOnDay>>> {
    const rows = await this.prisma.leaveRequest.findMany({
      where: {
        status: 'APPROVED',
        ...(employeeIds ? { employeeId: { in: employeeIds } } : {}),
        startDate: { lte: dateOnly(end) },
        endDate: { gte: dateOnly(start) },
      },
      include: { leaveType: { select: { code: true, name: true } } },
    });
    const out = new Map<string, Map<string, LeaveOnDay>>();
    for (const r of rows) {
      let m = out.get(r.employeeId);
      if (!m) out.set(r.employeeId, (m = new Map()));
      for (const d of eachDate(isoDate(r.startDate), isoDate(r.endDate))) {
        if (d < start || d > end) continue;
        m.set(d, { requestId: r.id, typeCode: r.leaveType.code, typeName: r.leaveType.name, halfDay: r.halfDay });
      }
    }
    return out;
  }
}
