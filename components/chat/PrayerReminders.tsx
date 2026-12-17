import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BellRing, ChevronDown, ChevronUp, Loader2 } from 'lucide-react';
import {
  REMINDER_MINUTES,
  dayShort,
  daysLabel,
  dueReminder,
  fetchReminders,
  formatTime,
  saveReminderPrefs,
  saveSchedule,
  type GatheringSchedule,
  type RemindersState,
} from '../../lib/prayerReminders';
import { getAlertsState, turnOnAlerts, updateAlertTopics, type AlertsState } from '../../lib/phoneAlerts';
import type { PrayerGatheringKey } from '../../lib/prayerGatherings';

/**
 * Prayer reminders card at the top of the Prayer Gathering tab (Dec 2026).
 * Members: "Remind me 5 / 10 / 15 minutes before" per gathering.
 * Ka Link Admins: set each gathering's days and start time (East Africa Time).
 * While Ka Link is open, a banner shows when a chosen gathering is about to start.
 */
export const PrayerReminders: React.FC<{ roomPath: (key: PrayerGatheringKey) => string | null }> = ({ roomPath }) => {
  const [state, setState] = useState<RemindersState | null>(null);
  const [open, setOpen] = useState(false);
  const [editTimes, setEditTimes] = useState(false);
  const [draft, setDraft] = useState<Record<string, number>>({});
  const [times, setTimes] = useState<GatheringSchedule[]>([]);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [now, setNow] = useState(() => new Date());

  const load = useCallback(async () => {
    try {
      const s = await fetchReminders();
      setState(s);
      setDraft(Object.fromEntries(s.prefs.map((p) => [p.key, p.minutes])));
      setTimes(s.schedule);
    } catch {
      setState(null); // not set up yet or offline: hide quietly
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(t);
  }, []);

  if (!state) return null;
  const active = state.schedule.filter((g) => g.active);
  if (!active.length && !state.canEdit) return null;

  const due = dueReminder(state, now);
  const dueLink = due ? roomPath(due.key) : null;
  const chosen = active.filter((g) => state.prefs.some((p) => p.key === g.key));
  const summary = chosen.length ? `On for ${chosen.map((g) => g.name).join(', ')}` : 'Off';

  const alertNote = (s: AlertsState): string | null => {
    if (s.kind === 'needs-install') return 'Saved. To get reminders on this iPhone, add Ka Link to your Home Screen first.';
    if (s.kind === 'blocked') return 'Saved, but alerts are blocked on this phone. Allow notifications for Ka Link in your browser settings.';
    if (s.kind === 'unsupported') return 'Saved. This browser cannot show alerts; you will see a reminder banner while Ka Link is open.';
    if (s.kind === 'not-set-up') return 'Saved. Phone alerts are not switched on for the church yet.';
    if (s.kind === 'off') return 'Saved. Alerts were not allowed — tap Save again and choose “Allow”.';
    return null;
  };

  const savePrefs = async () => {
    setBusy(true);
    setNote(null);
    const prefs = Object.entries(draft)
      .filter(([, m]) => Number(m) > 0)
      .map(([key, minutes]) => ({ key: key as PrayerGatheringKey, minutes: Number(minutes) }));
    try {
      // Ask for phone permission first, while this still counts as a tap.
      let alerts: AlertsState | null = null;
      if (prefs.length) {
        if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
          alerts = await turnOnAlerts(['chat', 'gathering']).catch(() => null);
        } else {
          const current = await getAlertsState().catch(() => null);
          alerts =
            current?.kind === 'on'
              ? current.topics.includes('gathering')
                ? current
                : await updateAlertTopics(['chat', 'gathering']).catch(() => current)
              : current?.kind === 'off'
                ? await turnOnAlerts(['chat', 'gathering']).catch(() => current)
                : current;
        }
      }
      const next = await saveReminderPrefs(prefs);
      setState(next);
      setNote(alerts ? alertNote(alerts) || 'Reminders saved.' : prefs.length ? 'Reminders saved.' : 'Reminders turned off.');
    } catch (err) {
      setNote(err instanceof Error ? err.message : 'Could not save your reminders.');
    } finally {
      setBusy(false);
    }
  };

  const saveTimes = async () => {
    setBusy(true);
    setNote(null);
    try {
      const next = await saveSchedule(times);
      setState(next);
      setTimes(next.schedule);
      setEditTimes(false);
      setNote('Prayer times saved.');
    } catch (err) {
      setNote(err instanceof Error ? err.message : 'Could not save the prayer times.');
    } finally {
      setBusy(false);
    }
  };

  const patchTime = (key: string, patch: Partial<GatheringSchedule>) =>
    setTimes((list) => list.map((g) => (g.key === key ? { ...g, ...patch } : g)));

  return (
    <div className="mb-4 space-y-3" data-testid="prayer-reminders">
      {due ? (
        <p className="kl-toast flex items-center justify-between gap-3" role="status" data-testid="prayer-reminder-banner">
          <span>
            <strong>{due.name}</strong> starts in {due.minutesLeft} minute{due.minutesLeft === 1 ? '' : 's'}.
          </span>
          {dueLink ? (
            <Link to={dueLink} className="shrink-0 rounded-full bg-[#f1d58a] px-3 py-1 text-sm font-extrabold text-[#14261c]">
              Join
            </Link>
          ) : null}
        </p>
      ) : null}

      <div className="kl-card !p-4">
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          className="flex w-full items-center gap-3 text-left"
          aria-expanded={open}
        >
          <BellRing size={20} className="shrink-0 text-[#C9A35A]" aria-hidden />
          <span className="min-w-0 flex-1">
            <span className="block font-extrabold">Prayer reminders</span>
            <span className="block truncate text-xs opacity-70">{summary}</span>
          </span>
          {open ? <ChevronUp size={18} aria-hidden /> : <ChevronDown size={18} aria-hidden />}
        </button>

        {open && !editTimes ? (
          <div className="mt-3 space-y-2">
            {active.length ? (
              <>
                <p className="text-xs opacity-70">Get a phone alert before the prayers you join. Times are Uganda time.</p>
                {active.map((g) => (
                  <label key={g.key} className="flex items-center justify-between gap-3 rounded-xl border border-black/10 px-3 py-2">
                    <span className="min-w-0">
                      <span className="block font-bold">{g.name}</span>
                      <span className="block text-xs opacity-70">
                        {formatTime(g.time)} · {daysLabel(g.weekdays)}
                      </span>
                    </span>
                    <select
                      value={draft[g.key] || 0}
                      onChange={(e) => setDraft((d) => ({ ...d, [g.key]: Number(e.target.value) }))}
                      className="min-h-[40px] rounded-lg border border-black/15 bg-white px-2 text-sm font-bold"
                      aria-label={`Reminder for ${g.name}`}
                    >
                      <option value={0}>Off</option>
                      {REMINDER_MINUTES.map((m) => (
                        <option key={m} value={m}>
                          {m} min before
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void savePrefs()}
                  className="mt-1 flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl bg-[#14492f] font-extrabold text-white disabled:opacity-60"
                >
                  {busy ? <Loader2 className="animate-spin" size={18} aria-hidden /> : null}
                  Save reminders
                </button>
              </>
            ) : (
              <p className="text-sm opacity-75">No prayer times are set yet.</p>
            )}
            {state.canEdit ? (
              <button type="button" onClick={() => setEditTimes(true)} className="text-sm font-bold underline">
                Edit prayer times (Ka Link Admin)
              </button>
            ) : null}
          </div>
        ) : null}

        {open && editTimes ? (
          <div className="mt-3 space-y-3" data-testid="prayer-times-editor">
            <p className="text-xs opacity-70">Set when each prayer starts (Uganda time). Only prayers that are On send reminders.</p>
            {times.map((g) => (
              <div key={g.key} className="space-y-2 rounded-xl border border-black/10 p-3">
                <div className="flex items-center justify-between gap-3">
                  <span className="font-bold">{g.name}</span>
                  <label className="flex items-center gap-2 text-sm font-bold">
                    <input type="checkbox" checked={g.active} onChange={(e) => patchTime(g.key, { active: e.target.checked })} />
                    On
                  </label>
                </div>
                <input
                  type="time"
                  value={g.time}
                  onChange={(e) => patchTime(g.key, { time: e.target.value })}
                  className="min-h-[40px] rounded-lg border border-black/15 bg-white px-2 text-sm font-bold"
                  aria-label={`${g.name} start time`}
                />
                <div className="flex flex-wrap gap-1.5" role="group" aria-label={`${g.name} days`}>
                  {[0, 1, 2, 3, 4, 5, 6].map((d) => {
                    const on = g.weekdays.includes(d);
                    return (
                      <button
                        key={d}
                        type="button"
                        aria-pressed={on}
                        onClick={() =>
                          patchTime(g.key, { weekdays: on ? g.weekdays.filter((x) => x !== d) : [...g.weekdays, d].sort() })
                        }
                        className={`min-h-[34px] rounded-full px-3 text-xs font-bold ${on ? 'bg-[#14492f] text-white' : 'border border-black/15 bg-white'}`}
                      >
                        {dayShort(d)}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
            <div className="flex gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => void saveTimes()}
                className="flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-2xl bg-[#14492f] font-extrabold text-white disabled:opacity-60"
              >
                {busy ? <Loader2 className="animate-spin" size={18} aria-hidden /> : null}
                Save prayer times
              </button>
              <button
                type="button"
                onClick={() => {
                  setTimes(state.schedule);
                  setEditTimes(false);
                }}
                className="min-h-[46px] rounded-2xl border border-black/15 px-4 font-bold"
              >
                Cancel
              </button>
            </div>
          </div>
        ) : null}

        {note ? (
          <p className="mt-2 text-sm" role="status">
            {note}
          </p>
        ) : null}
      </div>
    </div>
  );
};
