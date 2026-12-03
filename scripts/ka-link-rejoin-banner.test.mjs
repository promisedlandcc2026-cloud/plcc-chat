/**
 * Dec 3: the "Rejoin" banner only shows while that Ka Link is still live, and never
 * on the guest invite page. Run: node --test scripts/ka-link-rejoin-banner.test.mjs
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const ctx = readFileSync(join(root, 'context/ActiveKaLinkContext.tsx'), 'utf8');

describe('Rejoin banner', () => {
  it('goes away when the Ka Link has ended', () => {
    assert.match(ctx, /fetchHuddleStatuses\(\[rejoinOffer\.channelId\]\)/);
    assert.match(ctx, /!isHuddleChannelLive\(byChannel\[rejoinOffer\.channelId\]\)[\s\S]{0,80}setRejoinOffer\(null\)/);
  });
  it('is hidden on the guest invite page', () => {
    assert.match(ctx, /!location\.pathname\.startsWith\('\/visit'\)/);
  });
  it('still offers one-tap rejoin', () => {
    assert.match(ctx, /You were disconnected\. Tap to go back in\./);
  });
});
