import type { DashboardPeriodDays, DashboardActivityDay } from '../types/admin-dashboard';

const DAY = 86_400_000;
// Moscow is UTC+03:00 throughout the current reporting period.
const MSK = 3 * 3_600_000;

export function dashboardPeriodDays(value: unknown): DashboardPeriodDays | null {
  return value === 7 || value === '7' ? 7 : value === 30 || value === '30' ? 30 : null;
}

function moscowDay(utc: number): string {
  const iso = new Date(utc + MSK).toISOString().slice(0, 10);
  return `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`;
}

/** Last 7/30 Moscow calendar dates, including the current (possibly incomplete) day. */
export function dashboardActivityWindow(days: DashboardPeriodDays, now = new Date()) {
  const today = Math.floor((now.getTime() + MSK) / DAY) * DAY - MSK;
  const since = new Date(today - (days - 1) * DAY);
  const dates = Array.from({ length: days }, (_, i) => moscowDay(since.getTime() + i * DAY));
  return { since, until: now, dates };
}

/** Zero means no stored events on that date; not evidence of complete monitoring. */
export function dashboardFillActivityDates(dates: readonly string[], rows: readonly DashboardActivityDay[]): DashboardActivityDay[] {
  const byDate = new Map(rows.map(row => [row.day, row]));
  return dates.map(day => byDate.get(day) || { day, events: 0, users: 0 });
}

export function dashboardChartPeak(rows: readonly DashboardActivityDay[]): number {
  const max = Math.max(1, ...rows.map(row => row.events));
  const step = Math.max(1, Math.ceil(max / 4));
  return step * 4;
}

export function dashboardChartPoints(rows: readonly DashboardActivityDay[], peak: number): string {
  return rows.map((row, i) => `${(i + 0.5) / rows.length * 1000},${160 - row.events / peak * 160}`).join(' ');
}
