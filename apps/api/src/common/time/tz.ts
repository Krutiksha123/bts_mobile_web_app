/**
 * Time-zone helpers. Attendance days are calendar days in the company time
 * zone (setting org.timezone, default Asia/Kolkata), not UTC days.
 */

const partsCache = new Map<string, Intl.DateTimeFormat>();
function fmt(tz: string) {
  let f = partsCache.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
    });
    partsCache.set(tz, f);
  }
  return f;
}

function parts(d: Date, tz: string) {
  const o: Record<string, string> = {};
  for (const p of fmt(tz).formatToParts(d)) o[p.type] = p.value;
  return o;
}

/** YYYY-MM-DD of the instant in the zone. */
export function localDate(d: Date, tz: string): string {
  const p = parts(d, tz);
  return `${p.year}-${p.month}-${p.day}`;
}

/** HH:MM of the instant in the zone. */
export function localTime(d: Date, tz: string): string {
  const p = parts(d, tz);
  return `${p.hour}:${p.minute}`;
}

export function hhmmToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

/** Offset of the zone from UTC at the instant, in minutes. */
function offsetMinutes(d: Date, tz: string): number {
  const p = parts(d, tz);
  const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
  return Math.round((asUtc - d.getTime()) / 60_000);
}

/** The UTC instant for a local date and HH:MM in the zone. */
export function zonedToUtc(date: string, hhmm: string, tz: string): Date {
  const [y, mo, d] = date.split('-').map(Number);
  const [h, mi] = hhmm.split(':').map(Number);
  const guess = new Date(Date.UTC(y, mo - 1, d, h, mi));
  const first = new Date(guess.getTime() - offsetMinutes(guess, tz) * 60_000);
  // Second pass handles days where the offset changes (DST zones).
  return new Date(guess.getTime() - offsetMinutes(first, tz) * 60_000);
}

/** A YYYY-MM-DD string as a Date at UTC midnight (how Prisma stores @db.Date). */
export function dateOnly(date: string): Date {
  return new Date(`${date}T00:00:00.000Z`);
}

export function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function addDays(date: string, n: number): string {
  const d = dateOnly(date);
  d.setUTCDate(d.getUTCDate() + n);
  return isoDate(d);
}

/** Every date from start to end inclusive. */
export function eachDate(start: string, end: string): string[] {
  const out: string[] = [];
  for (let d = start; d <= end; d = addDays(d, 1)) out.push(d);
  return out;
}

const DOW = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
export function dayOfWeek(date: string): string {
  return DOW[dateOnly(date).getUTCDay()];
}

export function monthRange(month: string): { start: string; end: string } {
  const [y, m] = month.split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { start: `${month}-01`, end: `${month}-${String(last).padStart(2, '0')}` };
}
