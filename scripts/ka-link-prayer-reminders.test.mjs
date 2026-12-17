/**
 * Dec 2026 — Prayer reminders on the Prayer Gathering tab.
 * Run: node --test scripts/ka-link-prayer-reminders.test.mjs
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { daysLabel, dueReminder, formatTime } from '../lib/prayerReminderTimes.ts';
import { pushUpstreamQuery } from '../api/_utils/pushBridge.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(root, p), 'utf8');

const schedule = [
  { key: 'morning-glory', name: 'Morning Glory', weekdays: [0, 1, 2, 3, 4, 5, 6], time: '05:00', active: true },
  { key: 'midnight-watch', name: 'Midnight Watch', weekdays: [5], time: '00:00', active: true },
  { key: 'lunch-hour', name: 'Lunch Hour', weekdays: [1, 2, 3, 4, 5], time: '13:00', active: false },
];

describe('labels', () => {
  it('shows times the way members read them', () => {
    assert.equal(formatTime('05:00'), '5:00 AM');
    assert.equal(formatTime('13:30'), '1:30 PM');
    assert.equal(formatTime('00:00'), '12:00 midnight');
    assert.equal(formatTime('12:00'), '12:00 noon');
  });
  it('names common day patterns', () => {
    assert.equal(daysLabel([0, 1, 2, 3, 4, 5, 6]), 'Every day');
    assert.equal(daysLabel([5, 1, 2, 3, 4]), 'Mon–Fri');
    assert.equal(daysLabel([6, 0]), 'Weekends');
    assert.equal(daysLabel([0, 3]), 'Sun, Wed');
  });
});

describe('in-app reminder banner (Uganda time, UTC+3)', () => {
  const prefs = [
    { key: 'morning-glory', minutes: 10 },
    { key: 'midnight-watch', minutes: 15 },
    { key: 'lunch-hour', minutes: 15 },
  ];
  it('shows inside the chosen window only', () => {
    // 04:52 in Kampala = 01:52 UTC → Morning Glory in 8 minutes
    assert.deepEqual(dueReminder({ schedule, prefs }, new Date('2026-12-17T01:52:00Z')), {
      key: 'morning-glory',
      name: 'Morning Glory',
      minutesLeft: 8,
    });
    // 04:45 is 15 minutes early, outside a 10-minute window
    assert.equal(dueReminder({ schedule, prefs }, new Date('2026-12-17T01:45:00Z')), null);
  });
  it('handles a midnight prayer from the evening before', () => {
    // Thu 17 Dec 23:50 in Kampala → Friday 00:00 Midnight Watch in 10 minutes
    assert.equal(dueReminder({ schedule, prefs }, new Date('2026-12-17T20:50:00Z'))?.key, 'midnight-watch');
  });
  it('never reminds about a prayer that is switched off', () => {
    // Mon 12:50 in Kampala, Lunch Hour is off
    assert.equal(dueReminder({ schedule, prefs }, new Date('2026-12-14T09:50:00Z')), null);
  });
});

describe('wiring', () => {
  it('bridge forwards reminder actions to Canaan', () => {
    assert.deepEqual(pushUpstreamQuery('GET', { action: 'reminders' }), { ok: true, qs: 'resource=push&action=reminders' });
    assert.deepEqual(pushUpstreamQuery('POST', { action: 'schedule' }), { ok: true, qs: 'resource=push&action=schedule' });
    assert.equal(pushUpstreamQuery('POST', { action: 'broadcast' }).ok, false);
  });
  it('card sits at the top of the Prayer Gathering tab', () => {
    const page = read('pages/CommunityChat.tsx');
    const panel = page.indexOf('id="chat-panel-prayer"');
    assert.ok(panel > 0 && page.indexOf('<PrayerReminders', panel) > panel);
  });
  it('asks for phone permission before any network call when not yet asked', () => {
    const card = read('components/chat/PrayerReminders.tsx');
    const ask = card.indexOf("Notification.permission === 'default'");
    const save = card.indexOf('await saveReminderPrefs');
    assert.ok(ask > 0 && save > ask);
  });
});
