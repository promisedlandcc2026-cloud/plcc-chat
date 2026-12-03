/**
 * Dec 3: Spotify-style mini window for a live Ka Link (Document Picture-in-Picture).
 * Run: node --test scripts/ka-link-mini-window.test.mjs
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const mini = readFileSync(join(root, 'components/huddle/KaLinkMiniWindow.tsx'), 'utf8');
const huddle = readFileSync(join(root, 'components/community/ConnectVoiceHuddle.tsx'), 'utf8');

describe('Ka Link mini window', () => {
  it('opens by itself when the member switches tab (Chrome automatic PiP)', () => {
    assert.match(mini, /setActionHandler\('enterpictureinpicture'/);
    assert.match(mini, /documentPictureInPicture/);
  });
  it('only while connected, and closes when the call ends', () => {
    assert.match(huddle, /useKaLinkMiniWindow\(conn === 'connected' && !embedded\)/);
    assert.match(mini, /if \(!active\) close\(\)/);
  });
  it('has Mute, Raise hand, Back and Leave', () => {
    for (const label of ["'Mute'", "'Raise hand'", '"Back to the call"', '"Leave the Ka Link"']) assert.ok(mini.includes(label), label);
  });
  it('can be opened from More', () => {
    assert.match(huddle, /data-testid="ka-link-mini-window"/);
  });
});

describe('Ka Link mini window with Minimize', () => {
  it('Minimize also floats the mini window', () => {
    assert.match(huddle, /setMinimized\(true\);[\s\S]{0,200}miniWindow\.open\(\)/);
  });
  it('while minimized, the floating window replaces the in-page bar (one set of controls)', () => {
    const min = huddle.slice(huddle.indexOf('    if (minimized) {'));
    assert.match(min.slice(0, 600), /if \(miniWindowPortal\) \{[\s\S]{0,120}\{miniWindowPortal\}/);
    assert.match(min, /className="pr-mini" role="region" aria-label="Live Ka Link \(minimized\)"/);
  });
  it('Back brings the full call back', () => {
    assert.match(huddle, /miniWindow\.close\(\);\s*setMinimized\(false\);/);
  });
});
