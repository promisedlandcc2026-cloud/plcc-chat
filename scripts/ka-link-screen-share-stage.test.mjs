/**
 * Dec 3: when someone shares their screen, the big mic circle makes way at once
 * (desktop and mobile) and a small mic stays under the screen.
 * Run: node --test scripts/ka-link-screen-share-stage.test.mjs
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const huddle = readFileSync(join(root, 'components/community/ConnectVoiceHuddle.tsx'), 'utf8');
const css = readFileSync(join(root, 'prayer-room.css'), 'utf8');

describe('screen share takes the stage', () => {
  it('a remote share counts as soon as it is published (not after the video downloads)', () => {
    const fn = huddle.slice(huddle.indexOf('const isSharing = (p: Participant)'));
    assert.match(fn.slice(0, 600), /if \(p\.isLocal\) return Boolean\(pub\.track\);[\s\S]*return true;/);
  });
  it('shows a loading note and re-attaches when the video arrives', () => {
    assert.match(huddle, /data-testid="huddle-screen-loading"/);
    assert.match(huddle, /\[participant, sharer\.identity, trackKey\]/);
  });
  it('the big circle is replaced by a small mic while sharing', () => {
    const share = huddle.slice(huddle.indexOf('{sharer && screenShareParticipant ? ('), huddle.indexOf('<div className="pr-orb-row">'));
    assert.match(share, /data-testid="huddle-share-mic"/);
    assert.doesNotMatch(share.split(') : (')[0], /pr-orb/);
    assert.match(css, /\.pr-share-mic \{/);
  });
});
