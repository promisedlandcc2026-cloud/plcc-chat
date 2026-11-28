/** Nov 20 2026: "Unmute their mic" asks the person (LiveKit won't switch on someone's mic). */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(root, p), 'utf8');
describe('Ask to unmute', () => {
  it('the person sees "A moderator asked you to unmute" with an Unmute button', () => {
    const h = read('components/community/ConnectVoiceHuddle.tsx');
    assert.match(h, /if \(notice\.t === 'ask-unmute'\) setUnmuteAsked\(true\);/);
    assert.match(h, /<AskUnmuteCard/);
    assert.match(h, /if \(!micEnabledRef\.current\) void toggleMic\(\);/);
    assert.match(read('components/conduct/ConductSheet.tsx'), /export const AskUnmuteCard/);
    assert.match(read('lib/memberConduct.ts'), /v\.t !== 'ask-unmute'/);
  });
  it('the moderator is told they were asked', () => {
    assert.match(read('components/community/ConnectVoiceHuddle.tsx'), /\(action === 'unmute' \|\| action === 'allow-mic'\) && targetIdentity\)[\s\S]{0,400}can speak now\. They'll see a button to unmute/);
    assert.match(read('api/community-chat.js'), /asked: body\?\.unmuteRequested === true,/);
    assert.match(read('lib/communityChatClient.ts'), /asked: b\.asked === true,/);
  });
});

import { test as t2 } from 'node:test';
import assert2 from 'node:assert/strict';
import { readFileSync as rf } from 'node:fs';
t2('Nov 28: honest wording, a waiting badge, and a big Unmute button for visitors', () => {
  const tools = rf(new URL('../components/huddle/HuddleModeratorTools.tsx', import.meta.url), 'utf8');
  assert2.match(tools, /label: 'Ask them to unmute'/);
  assert2.match(tools, /if \(target\.guest\)/);
  const huddle = rf(new URL('../components/community/ConnectVoiceHuddle.tsx', import.meta.url), 'utf8');
  assert2.match(huddle, /Can speak · waiting/);
  const visit = rf(new URL('../pages/VisitPrayerRoom.tsx', import.meta.url), 'utf8');
  assert2.match(visit, /You can speak — tap to unmute/);
  assert2.match(visit, /n\?\.t === 'ask-unmute'/);
});
