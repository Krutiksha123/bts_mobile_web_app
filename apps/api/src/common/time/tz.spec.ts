import { addDays, dayOfWeek, eachDate, localDate, localTime, monthRange, zonedToUtc } from './tz';

describe('time-zone helpers', () => {
  const tz = 'Asia/Kolkata';
  it('converts instants to local date and time', () => {
    const d = new Date('2026-12-02T20:00:00Z'); // 01:30 on 3 Dec in India
    expect(localDate(d, tz)).toBe('2026-12-03');
    expect(localTime(d, tz)).toBe('01:30');
  });
  it('converts local time back to UTC', () => {
    expect(zonedToUtc('2026-12-03', '09:30', tz).toISOString()).toBe('2026-12-03T04:00:00.000Z');
    expect(zonedToUtc('2026-07-01', '09:00', 'Europe/London').toISOString()).toBe('2026-07-01T08:00:00.000Z');
  });
  it('walks dates and months', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(eachDate('2026-02-27', '2026-03-01')).toEqual(['2026-02-27', '2026-02-28', '2026-03-01']);
    expect(monthRange('2028-02')).toEqual({ start: '2028-02-01', end: '2028-02-29' });
    expect(dayOfWeek('2026-12-05')).toBe('SAT');
  });
});
