import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../ka-link-mobile.css', import.meta.url), 'utf8');
const room = readFileSync(new URL('../components/community/ConnectVoiceHuddle.tsx', import.meta.url), 'utf8');
const shared = readFileSync(new URL('../prayer-room.css', import.meta.url), 'utf8');

test('phone design is Ka Link only and lives in its own stylesheet', () => {
  assert.match(room, /pr-shell kl-room/);
  assert.doesNotMatch(shared, /kl-room/, 'shared prayer-room.css (Tribes / Sanctum copy) stays untouched');
  assert.match(readFileSync(new URL('../index.tsx', import.meta.url), 'utf8'), /import '\.\/ka-link-mobile\.css'/);
});

test('phone rules sit inside the phone media query and size with the screen', () => {
  const phone = css.slice(css.indexOf('@media (max-width: 767px)'));
  assert.ok(phone.length > 1000);
  assert.match(phone, /clamp\(/);
  assert.match(phone, /@media \(max-width: 429px\)/);
  assert.match(phone, /@media \(max-width: 359px\)/);
});

test('Leave Room moves into the tabs and new pieces stay hidden on computers', () => {
  assert.match(room, /className="pr-tab kl-tab-leave"/);
  assert.match(css, /\.kl-share-overlay,\s*\n\.kl-tab-leave,/);
  assert.match(room, /pr-ctl pr-ctl-mic/);
  assert.match(room, /onMore=\{\(\) => setMoreOpen\(true\)\}/);
});
