/**
 * Dec 2026 — Data Saver switch and data-use estimate on the Ka Link join screen,
 * so members on mobile data can choose before they join.
 * Run: node --test scripts/ka-link-prejoin-data-saver.test.mjs
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { dataUseEstimate } from '../lib/kaLinkDataSaver.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const huddle = readFileSync(join(root, 'components/community/ConnectVoiceHuddle.tsx'), 'utf8');

describe('Data use estimate', () => {
  it('shows a small estimate with Data Saver on and a larger one with video', () => {
    assert.match(dataUseEstimate(true).label, /15–30 MB per hour/);
    assert.match(dataUseEstimate(false).label, /150–400 MB per hour/);
  });
  it('is always labelled as an estimate', () => {
    assert.match(dataUseEstimate(true).detail, /Estimate/);
    assert.match(dataUseEstimate(false).detail, /Estimate/);
  });
});

describe('Join screen', () => {
  it('has a Data Saver switch before the Join button', () => {
    const sw = huddle.indexOf('data-testid="ka-link-prejoin-data-saver"');
    const go = huddle.indexOf('className="pr-join-go"');
    assert.ok(sw > 0 && go > sw, 'switch sits above the join button');
    assert.match(huddle.slice(sw, go), /setDataSaver\(!dataSaver\)/);
    assert.match(huddle.slice(sw, go), /dataUseEstimate\(dataSaver\)/);
  });
});
