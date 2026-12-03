/**
 * Dec 3: Mod / Bible Reader switches in Canaan show (title and rights) in a live Ka Link.
 * Run: node --test scripts/ka-link-live-badges.test.mjs
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const huddle = readFileSync(join(root, 'components/community/ConnectVoiceHuddle.tsx'), 'utf8');

describe('Ka Link live badges', () => {
  it('re-reads name tags when Canaan changes them mid-call', () => {
    assert.match(huddle, /RoomEvent\.ParticipantAttributesChanged/);
  });
  it('turns my own moderator tools on or off to match', () => {
    assert.match(huddle, /changed\['plcc\.role'\] === 'moderator'[\s\S]{0,120}setCanModerate\(nowMod\)/);
  });
  it('shows Reader alongside Mod or a title', () => {
    assert.match(huddle, /data-testid="ka-link-reader-badge"/);
    assert.doesNotMatch(huddle, /\) : tile\.reader \? \(/);
  });
});
