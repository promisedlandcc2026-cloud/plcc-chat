import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const huddle = readFileSync(new URL('../components/community/ConnectVoiceHuddle.tsx', import.meta.url), 'utf8');

test('moderators see seats used out of 10,000 and an "open the overflow" warning from 9,500', () => {
  assert.match(huddle, /const ROOM_MEMBER_SEATS = 10_000;/);
  assert.match(huddle, /const ROOM_FULL_WARN_AT = 9_500;/);
  assert.match(huddle, /canModerate && !prayerWatch && peopleCount >= ROOM_FULL_WARN_AT[\s\S]*pr-fill-bar/);
  assert.match(huddle, /href=\{OVERFLOW_DASHBOARD_URL\}[\s\S]*Open overflow/);
});
