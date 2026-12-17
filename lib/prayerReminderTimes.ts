/**
 * Prayer reminder times and labels (no imports, so tests can load it directly).
 * Times are East Africa Time; Uganda is UTC+3 all year.
 */
import type { PrayerGatheringKey } from './prayerGatherings';

export const REMINDER_MINUTES = [5, 10, 15] as const;
export type ReminderMinutes = (typeof REMINDER_MINUTES)[number];

export type GatheringSchedule = {
  key: PrayerGatheringKey;
  name: string;
  /** 0 = Sunday … 6 = Saturday */
  weekdays: number[];
  /** "HH:MM", East Africa Time */
  time: string;
  active: boolean;
};
export type ReminderPref = { key: PrayerGatheringKey; minutes: number };
export type RemindersState = { schedule: GatheringSchedule[]; prefs: ReminderPref[]; canEdit: boolean };

/** Uganda is UTC+3 all year (no daylight saving). */
const EAT_OFFSET_MS = 3 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** "05:00" → "5:00 AM", "00:00" → "12:00 midnight". */
export function formatTime(hhmm: string): string {
  const m = /^(\d{1,2}):(\d{2})/.exec(String(hhmm || ''));
  if (!m) return '';
  const h = Number(m[1]);
  if (h === 0 && m[2] === '00') return '12:00 midnight';
  if (h === 12 && m[2] === '00') return '12:00 noon';
  return `${h % 12 || 12}:${m[2]} ${h < 12 ? 'AM' : 'PM'}`;
}

/** [0..6] → "Every day", "Mon–Fri", "Weekends", or "Sun, Wed". */
export function daysLabel(weekdays: number[]): string {
  const set = [...new Set(weekdays)].filter((d) => d >= 0 && d <= 6).sort();
  if (set.length === 7) return 'Every day';
  if (set.join() === '1,2,3,4,5') return 'Mon–Fri';
  if (set.join() === '0,6') return 'Weekends';
  return set.map((d) => DAY_SHORT[d]).join(', ');
}

export function dayShort(d: number): string {
  return DAY_SHORT[d] || '';
}

/**
 * A gathering the member asked to be reminded about that starts within their reminder window,
 * for the in-app banner. Looks at today's and tomorrow's start (Kampala time).
 */
export function dueReminder(
  state: Pick<RemindersState, 'schedule' | 'prefs'>,
  now: Date = new Date()
): { key: PrayerGatheringKey; name: string; minutesLeft: number } | null {
  const local = new Date(now.getTime() + EAT_OFFSET_MS);
  const dayStartUtc = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) - EAT_OFFSET_MS;
  let best: { key: PrayerGatheringKey; name: string; minutesLeft: number } | null = null;
  for (const pref of state.prefs) {
    const g = state.schedule.find((s) => s.key === pref.key && s.active);
    const m = g ? /^(\d{1,2}):(\d{2})/.exec(g.time) : null;
    if (!g || !m) continue;
    for (const off of [0, 1]) {
      const weekday = (local.getUTCDay() + off) % 7;
      if (!g.weekdays.includes(weekday)) continue;
      const start = dayStartUtc + off * DAY_MS + (Number(m[1]) * 60 + Number(m[2])) * 60_000;
      const left = start - now.getTime();
      if (left > 0 && left <= pref.minutes * 60_000) {
        const minutesLeft = Math.max(1, Math.round(left / 60_000));
        if (!best || minutesLeft < best.minutesLeft) best = { key: g.key, name: g.name, minutesLeft };
      }
    }
  }
  return best;
}
