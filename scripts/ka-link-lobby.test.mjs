/**
 * Nov 28: Ka Link lobby for visitors outside PLCC. Run: node --test scripts/ka-link-lobby.test.mjs
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { lobbyUpstreamBody, lobbyDownstreamBody, allowLobbyCall, LOBBY_GUEST, LOBBY_MODERATOR } from '../api/_utils/lobbyBridge.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(root, p), 'utf8');
const ID = '3f2a1c4e-0000-4000-8000-00000000abcd';

describe('lobby bridge', () => {
  it('sends only the fields each route needs', () => {
    assert.deepEqual(Object.keys(lobbyUpstreamBody('ka-link-lobby-join', { channelId: ID, invite: 'x', name: 'Mary', phone: '+256', role: 'ADMIN' })).sort(), ['channelId', 'guestCode', 'invite', 'name', 'phone']);
    assert.deepEqual(lobbyUpstreamBody('ka-link-lobby-decide', { channelId: ID, requestId: ID, decision: 'hack' }).decision, 'deny');
    assert.deepEqual(lobbyUpstreamBody('ka-link-department-invite', { action: 'create', channelId: ID, scope: 'room', departmentId: ID }),
      { action: 'create', scope: 'call', channelId: ID });
    assert.deepEqual(lobbyUpstreamBody('ka-link-department-invite', { invite: 'signed.link' }), { action: 'redeem', invite: 'signed.link' });
    assert.deepEqual(lobbyDownstreamBody('ka-link-department-invite', { ok: true, invite: 'signed.link' }), { ok: true, invite: 'signed.link' });
    assert.equal(lobbyUpstreamBody('nope', {}), null);
  });
  it('gives visitors a room pass only once admitted, and moderators only the waiting list', () => {
    const waiting = lobbyDownstreamBody('ka-link-lobby-status', { ok: true, status: 'waiting', token: 'leak' });
    assert.equal(waiting.token, undefined);
    const inside = lobbyDownstreamBody('ka-link-lobby-status', { ok: true, status: 'admitted', token: 't', url: 'wss://lk', identity: 'guest-1' });
    assert.equal(inside.token, 't');
    const list = lobbyDownstreamBody('ka-link-lobby-list', { ok: true, waiting: [{ id: ID, name: 'Mary', phone: '+256', waitingSince: 'x', secret_hash: 'h' }] });
    assert.deepEqual(Object.keys(list.waiting[0]).sort(), ['id', 'name', 'phone', 'waitingSince']);
  });
  it('limits how often one visitor can ask', () => {
    let allowed = 0;
    for (let i = 0; i < 12; i += 1) if (allowLobbyCall('join:1.2.3.4', 1000, 8)) allowed += 1;
    assert.equal(allowed, 8);
    assert.ok(allowLobbyCall('join:1.2.3.4', 1000 + 61_000, 8), 'resets after a minute');
  });
  it('visitor routes skip sign-in; moderator routes keep it', () => {
    assert.ok(LOBBY_GUEST.has('ka-link-lobby-status') && !LOBBY_GUEST.has('ka-link-lobby-decide'));
    assert.ok(LOBBY_MODERATOR.has('ka-link-lobby-decide'));
    const bridge = read('api/community-chat.js');
    const handle = bridge.slice(bridge.indexOf('async function handleBridge'));
    assert.ok(handle.indexOf('handleLobbyBridge(req, res') > 0);
    assert.ok(handle.indexOf('handleLobbyBridge(req, res') < handle.indexOf('const auth = parseBearerAuthorization'));
    const vo = read('api/_utils/vaultOrigin.js');
    for (const r of [...LOBBY_GUEST, ...LOBBY_MODERATOR]) assert.ok(vo.includes(`'${r}'`), r);
  });
});

describe('lobby screens', () => {
  const huddle = read('components/community/ConnectVoiceHuddle.tsx');
  it('moderators see who is waiting and can invite', () => {
    assert.match(huddle, /data-testid="ka-link-lobby-pill"/);
    assert.match(huddle, /<HuddleLobbySheet/);
    assert.match(huddle, /fetchLobbyWaiting\(channelId\)/);
  });
  it('the prayer call Invite shares the member link; the Lobby keeps the guest link (Dec 3)', () => {
    assert.match(huddle, /if \(useRoomInvitation\) \{[\s\S]{0,300}url = kaLinkJoinUrl\(channelId\);/);
    assert.match(huddle, /data-testid="ka-link-lobby-open"/);
    assert.match(huddle, /canShareHuddle = .*canModerate/);
  });
  it('Let them speak gives a visitor the mic directly', () => {
    assert.match(huddle, /identity\.startsWith\('guest-'\)[\s\S]{0,200}moderate\('allow-mic', identity\)/);
  });
  it('the visit page has no sign-in and leaves for good when removed', () => {
    const app = read('App.tsx');
    assert.match(app, /path="\/visit\/:channelId"/);
    assert.doesNotMatch(app.split('path="/visit/:channelId"')[1].split('/>')[0], /MemberGate/);
    const page = read('pages/VisitPrayerRoom.tsx');
    assert.match(page, /DisconnectReason\.PARTICIPANT_REMOVED/);
    assert.match(page, /type="tel"/);
  });
});

describe('Nov 28 evening fixes', () => {
  const huddle = read('components/community/ConnectVoiceHuddle.tsx');
  it('my hand button follows the room when a moderator lowers it', () => {
    assert.match(huddle, /push\(room\.localParticipant, true\);\s*\/\/[^\n]*\n\s*setHandRaised\(parseHandRaised\(room\.localParticipant\.metadata\)\)/);
    assert.match(huddle, /const next = !parseHandRaised\(local\.metadata\);/);
  });
  it('visitor page uses the PLCC logo and stays readable in the forest theme', () => {
    const page = read('pages/VisitPrayerRoom.tsx');
    assert.match(page, /\/prayer-room\/plcc-logo\.png/);
    assert.match(page, /'kl-light /);
    assert.match(read('index.css'), /html\.tribes-forest \.kl-light :is\(input, textarea, select\)/);
  });
});

describe('Guest Lobby (Nov 28 evening)', () => {
  it('bridge passes the guest link and gathering list, nothing more', () => {
    assert.ok(LOBBY_GUEST.has('ka-link-guest-rooms'), 'guests see gatherings without signing in');
    assert.ok(LOBBY_MODERATOR.has('ka-link-guest-link'), 'the link itself needs a signed-in member');
    assert.deepEqual(Object.keys(lobbyUpstreamBody('ka-link-guest-rooms', { guestCode: 'abc', role: 'x' })), ['guestCode']);
    const rooms = lobbyDownstreamBody('ka-link-guest-rooms', { ok: true, rooms: [{ id: ID, name: 'Morning Glory', key: 'morning-glory', live: true, count: 7, secret: 'no' }] });
    assert.deepEqual(Object.keys(rooms.rooms[0]).sort(), ['count', 'id', 'key', 'live', 'name']);
    assert.equal(lobbyUpstreamBody('ka-link-lobby-join', { channelId: ID, guestCode: 'abc', name: 'P', phone: '1' }).guestCode, 'abc');
  });
  it('prayer calls share room-specific invitations on WhatsApp and retain the public /guest page', () => {
    const chat = read('pages/CommunityChat.tsx');
    assert.doesNotMatch(chat, /<GuestLobbySheet/);
    const sheet = read('components/huddle/HuddleLobbySheet.tsx');
    assert.match(sheet, /createLobbyInvite\(channelId\)/);
    assert.match(sheet, /lobbyInviteUrl\(channelId, invite\)/);
    assert.match(sheet, /https:\/\/wa\.me\/\?text=/);
    assert.match(sheet, /Share on WhatsApp/);
    const app = read('App.tsx');
    assert.match(app, /path="\/guest"/);
    const page = read('pages/GuestLobbyPage.tsx');
    assert.match(page, /askToJoin\(roomId, '', name\.trim\(\), phone\.trim\(\), code\)/);
    assert.match(page, /findSanctumOverflow/);
    assert.match(page, /disabled=\{!r\.live\}/);
  });
});
