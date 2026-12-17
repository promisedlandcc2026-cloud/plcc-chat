/**
 * Prayer reminders (Dec 2026).
 * Members pick which prayer gatherings to be reminded about (5, 10 or 15 minutes before).
 * Ka Link Admins set each gathering's days and start time (East Africa Time).
 * Stored in PLCC Canaan (resource=push&action=reminders|schedule, via /api/push);
 * Canaan's 5-minute cron sends the phone alert. While Ka Link is open, a banner shows too.
 */
import { getValidAccessToken } from './authAccessToken';
import type { GatheringSchedule, ReminderPref, RemindersState } from './prayerReminderTimes';

export * from './prayerReminderTimes';

async function api(action: string, init?: RequestInit): Promise<any> {
  const token = await getValidAccessToken();
  if (!token) throw Object.assign(new Error('Please sign in first.'), { code: 'signed_out' });
  const res = await fetch(`/api/push?action=${action}`, {
    ...init,
    headers: { Accept: 'application/json', 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data?.ok === false) {
    throw Object.assign(new Error(data?.error || 'Prayer reminders are not available right now.'), { status: res.status });
  }
  return data;
}

function toState(d: any): RemindersState {
  return {
    schedule: Array.isArray(d?.schedule) ? d.schedule : [],
    prefs: Array.isArray(d?.prefs) ? d.prefs : [],
    canEdit: Boolean(d?.canEdit),
  };
}

export async function fetchReminders(): Promise<RemindersState> {
  return toState(await api('reminders'));
}

export async function saveReminderPrefs(prefs: ReminderPref[]): Promise<RemindersState> {
  return toState(await api('reminders', { method: 'POST', body: JSON.stringify({ prefs }) }));
}

export async function saveSchedule(items: GatheringSchedule[]): Promise<RemindersState> {
  return toState(await api('schedule', { method: 'POST', body: JSON.stringify({ items }) }));
}
