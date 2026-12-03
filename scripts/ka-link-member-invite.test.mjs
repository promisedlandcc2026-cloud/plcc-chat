/**
 * Dec 3: prayer-room "Invite link" is a regular member link straight into the call;
 * the Lobby keeps the guest link. Run: node --test scripts/ka-link-member-invite.test.mjs
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(root, p), 'utf8');

describe('Ka Link member invite link', () => {
  it('builds a join link that auto-opens the call', () => {
    const lib = read('lib/liveHuddles.ts');
    assert.match(lib, /export function kaLinkJoinUrl/);
    assert.match(lib, /huddleRoomPath\(channelId, 'join'\)\}&openHuddle=1/);
    const room = read('pages/CommunityChatRoom.tsx');
    assert.match(room, /query\.get\('huddle'\) !== 'join' \|\| query\.get\('openHuddle'\) !== '1'/);
  });
  it('prayer rooms share the member link, not the lobby', () => {
    const huddle = read('components/community/ConnectVoiceHuddle.tsx');
    const share = huddle.slice(huddle.indexOf('const shareHuddle = useCallback'), huddle.indexOf('const roomRef = useRef<Room'));
    assert.match(share, /url = kaLinkJoinUrl\(channelId\)/);
    assert.doesNotMatch(share, /setLobbyOpen\(true\)/);
    assert.match(huddle, /'Invite link' : 'Share link'/);
    assert.match(huddle, /· guest link/);
  });
});
