/**
 * "Members join Ka Link, go to WhatsApp, come back — and can't hear."
 * On return we rebuild the sound like a rejoin would, without hanging up.
 * Run: node --test scripts/ka-link-return-sound.test.mjs
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(root, p), 'utf8');

async function load() {
  const out = await build({
    entryPoints: [join(root, 'lib/returnRecovery.ts')],
    bundle: true, write: false, format: 'esm', platform: 'neutral',
  });
  return import(`data:text/javascript,${encodeURIComponent(out.outputFiles[0].text)}`);
}

describe('back from another app', () => {
  it('ignores a quick glance, rebuilds after a short trip, re-subscribes after a longer one', async () => {
    const { returnPlan } = await load();
    assert.deepEqual(returnPlan(800, false), { reconnect: false, rebuild: false, resubscribe: false, askTap: false });
    assert.deepEqual(returnPlan(4_000, false), { reconnect: false, rebuild: true, resubscribe: false, askTap: false });
    assert.deepEqual(returnPlan(60_000, false), { reconnect: false, rebuild: true, resubscribe: true, askTap: false });
    assert.equal(returnPlan(4_000, true).askTap, true);
    assert.equal(returnPlan(Number.NaN, true).rebuild, false);
  });

  it('knows iPhones and iPads (even iPads that say Macintosh)', async () => {
    const { isAppleMobile } = await load();
    assert.equal(isAppleMobile({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)' }), true);
    assert.equal(isAppleMobile({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', maxTouchPoints: 5 }), true);
    assert.equal(isAppleMobile({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', maxTouchPoints: 0 }), false);
    assert.equal(isAppleMobile({ userAgent: 'Mozilla/5.0 (Linux; Android 14; SM-A146)' }), false);
  });

  it('Ka Link rooms rebuild sound on return and any tap turns the speaker back on', () => {
    const src = read('components/community/ConnectVoiceHuddle.tsx');
    assert.match(src, /recoverAfterReturnRef\.current\(awayMs\)/);
    assert.match(src, /returnPlan\(awayMs, isAppleMobile\(\), \{ phone: isPhoneOrTablet\(\)/);
    assert.match(src, /addEventListener\('touchend', onTap, true\)/);
    // The tap re-hands the stream to the player (iPhone "playing but silent").
    const enable = src.slice(src.indexOf('const enableSound = useCallback'), src.indexOf('const enableSoundRef'));
    assert.match(enable, /el\.srcObject = null;\s*el\.srcObject = stream;/);
  });

  it('DM calls get the same return fix', () => {
    const src = read('context/DmCallContext.tsx');
    assert.match(src, /returnPlan\(awayMs, isAppleMobile\(\)\)/);
    assert.match(src, /DM_TAP_NOTICE/);
  });

  it('Nov 28: phones back from another app for 5 s+ reconnect cleanly (at most once a minute)', async () => {
    const { returnPlan, isPhoneOrTablet } = await load();
    const now = 1_000_000;
    assert.equal(returnPlan(3_000, true, { phone: true, now }).reconnect, false, 'a quick glance only rebuilds');
    assert.equal(returnPlan(6_000, false, { phone: true, now }).reconnect, true, 'Android phone after WhatsApp');
    assert.equal(returnPlan(800, false, { phone: true, now }).askTap, false, 'short Android absence skips recovery');
    assert.equal(returnPlan(4_000, false, { phone: true, now }).askTap, true, 'Android gets the tap without reconnecting');
    assert.equal(returnPlan(6_000, false, { phone: true, now }).askTap, true, 'Android gets the tap after reconnecting');
    assert.equal(returnPlan(6_000, true, { phone: true, now }).askTap, true, 'iPad still gets the tap');
    assert.equal(returnPlan(60_000, false, { phone: false, now }).reconnect, false, 'computers only rebuild');
    assert.equal(returnPlan(9_000, false, { phone: true, lastReconnectAt: now - 30_000, now }).reconnect, false, 'not twice in a minute');
    assert.equal(returnPlan(9_000, false, { phone: true, lastReconnectAt: now - 61_000, now }).reconnect, true);
    assert.ok(isPhoneOrTablet({ userAgent: 'Mozilla/5.0 (Linux; Android 10; K) Chrome/131 Mobile Safari/537.36' }));
    assert.ok(isPhoneOrTablet({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605', maxTouchPoints: 5 }), 'iPad');
    assert.ok(!isPhoneOrTablet({ userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131', maxTouchPoints: 0 }));
    const src = read('components/community/ConnectVoiceHuddle.tsx');
    assert.match(src, /plan\.reconnect[\s\S]{0,800}freshReconnectRef\.current\(\)/);
    assert.match(src, /reason: 'returned_reconnect'/);
  });

  it('Nov 28: "Keep screen awake" switch, on by default and saved', () => {
    const src = read('components/community/ConnectVoiceHuddle.tsx');
    assert.match(src, /data-testid="ka-link-keep-awake"/);
    assert.match(src, /useScreenWakeLock\(\s*keepAwake &&/);
    const pref = read('lib/keepAwakePref.ts');
    assert.match(pref, /!== '0'/);
  });
});
