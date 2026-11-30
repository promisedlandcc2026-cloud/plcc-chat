/**
 * PLCC member feedback, Nov 19 2026: emojis on phones, fixed hand numbers, replies in
 * the Ka Link chat, video only for Pr. Grace / team / moderators, steadier voices,
 * Bible on the home screen.
 * Run: node --test --experimental-strip-types scripts/ka-link-member-feedback.test.mjs
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(root, p), 'utf8');
const huddle = read('components/community/ConnectVoiceHuddle.tsx');

async function load(entry) {
  const out = await build({ entryPoints: [join(root, entry)], bundle: true, write: false, format: 'esm', platform: 'neutral' });
  return import(`data:text/javascript;base64,${Buffer.from(out.outputFiles[0].text).toString('base64')}`);
}

describe('emojis show on phones', () => {
  it('opens a full-width emoji catalog above the scrolling call controls', () => {
    assert.match(huddle, /testId="huddle-reaction-picker"/);
    const picker = read('components/chat/EmojiCatalogDialog.tsx');
    assert.match(picker, /modal\.showModal\(\)/);
    assert.match(picker, /picker\.style\.width = '100%'/);
  });
});

describe('hand numbers stay', async () => {
  const p = await load('lib/huddlePresence.ts');
  const st = await load('lib/huddleStage.ts');
  it('first raise takes the next number; lowering and raising again keeps it', () => {
    const others = [JSON.stringify({ handNo: 3 }), JSON.stringify({ handNo: 4, handRaised: false })];
    const no = p.nextHandNo([undefined, ...others]);
    assert.equal(no, 5);
    const up = p.mergeHandMetadata(undefined, true, no);
    assert.equal(p.parseHandNo(up), 5);
    const down = p.mergeHandMetadata(up, false, null);
    assert.equal(p.parseHandNo(down), 5, 'kept after lowering');
    assert.equal(JSON.parse(down).handRaised, false);
    const again = p.mergeHandMetadata(down, true, p.parseHandNo(down));
    assert.equal(p.parseHandNo(again), 5);
  });
  it('a moderator lowering the hand (server merge) keeps the number', () => {
    // Canaan's buildLowerHandMetadata merges and keeps other keys; simulate the same merge.
    const base = JSON.parse(p.mergeHandMetadata(undefined, true, 7));
    const lowered = JSON.stringify({ ...base, v: 1, handRaised: false, raisedAt: null });
    assert.equal(p.parseHandNo(lowered), 7);
  });
  it('the line follows the fixed numbers, not who lowered', () => {
    const tiles = [
      { identity: 'a', handRaised: true, raisedAt: 3000, handNo: 6 },
      { identity: 'b', handRaised: true, raisedAt: 5000, handNo: 5 },
      { identity: 'c', handRaised: true, raisedAt: 1000, handNo: 7 },
    ];
    assert.deepEqual(st.orderRaisedHands(tiles, new Map()).map((t) => t.identity), ['b', 'a', 'c']);
  });
  it('the room shows each person their own number', () => {
    assert.match(huddle, /m\.set\(t\.identity, t\.handNo \?\? i \+ 1\)/);
    assert.match(huddle, /parseHandNo\(local\.metadata\) \?\?\s*nextHandNo\(/);
  });
});

describe('reply to a message in the Ka Link chat', async () => {
  const c = await load('lib/huddleChat.ts');
  it('a reply carries a short quote; older payloads still parse', () => {
    const w = c.buildHuddleChatWirePayload({ id: 'm2', text: 'Amen!', reply: { id: 'm1', name: 'Grace', text: 'x'.repeat(300) } });
    assert.equal(w.reply.id, 'm1');
    assert.ok(w.reply.text.length <= c.HUDDLE_CHAT_REPLY_QUOTE_MAX);
    const parsed = c.parseHuddleChatWirePayload(JSON.parse(JSON.stringify(w)));
    assert.equal(parsed.reply.name, 'Grace');
    const old = c.parseHuddleChatWirePayload({ type: 'huddle_chat', v: 1, id: 'm3', text: 'hi', sentAt: 1 });
    assert.equal(old.reply, undefined);
    const msg = c.hydrateHuddleChatMessage({ payload: parsed, senderIdentity: 'u', senderName: 'U', localIdentity: 'me', localCanModerate: false });
    assert.equal(msg.reply.id, 'm1');
  });
  it('every message has a Reply button and the composer shows who you reply to', () => {
    const panel = read('components/huddle/HuddleChatPanel.tsx');
    assert.match(panel, /data-testid="huddle-chat-reply"/);
    assert.match(panel, /data-testid="huddle-chat-replying"/);
    assert.match(huddle, /sendChat = useCallback\(async \(text: string, reply\?: HuddleChatReplyRef \| null\)/);
  });
});

describe('video only for effective room moderators', () => {
  it('members see no camera button and never turn it on at join', () => {
    assert.match(huddle, /const canUseCamera = canModerate;/);
    assert.match(huddle, /!audioOnly && \(canUseCamera \|\| camEnabled\)/);
    assert.match(huddle, /if \(camEnabled && mayUseCamera\)/);
  });
});

describe('steadier voices', () => {
  it('mic: speech preset, no silence skipping, packet redundancy, voice processing on', () => {
    assert.match(huddle, /audioPreset: AudioPresets\.speech,\s*dtx: false,\s*red: true,\s*\},/);
    assert.match(huddle, /audioCaptureDefaults: \{\s*echoCancellation: true,\s*noiseSuppression: true,\s*autoGainControl: true,\s*voiceIsolation: true/);
  });
});

describe('Bible on the home screen', () => {
  it('home card opens /bible; the page uses the church reader and shares to chats', () => {
    assert.match(read('pages/CommunityChat.tsx'), /to="\/bible"[\s\S]*data-testid="home-bible-card"/);
    assert.match(read('App.tsx'), /path="\/bible"[\s\S]*<BiblePage \/>/);
    const page = read('pages/BiblePage.tsx');
    assert.match(page, /<BibleReader actions=/);
    assert.match(page, /navigate\(`\/share\?\$\{q\.toString\(\)\}`\)/);
  });
});

describe('Android call crash (Nov 19): mediaSession.setMicrophoneActive returns nothing', () => {
  it('is never followed by .catch directly; wrapped in Promise.resolve + try', () => {
    assert.doesNotMatch(huddle, /setMicrophoneActive\([^)]*\)\.catch/);
    assert.match(huddle, /Promise\.resolve\(ms\.setMicrophoneActive\(micEnabled\)\)\.catch/);
  });
});

describe('standing Bible readers (Ka Link team "reader")', () => {
  it('show as readers, may unmute (server grants it), get no video', () => {
    assert.match(huddle, /reader: stageRef\.current\.readerIds\.includes\(p\.identity\) \|\| participantTeam\(p\) === 'reader'/);
    assert.match(huddle, /const mayUseCamera = Boolean\(tokenPayload\.canModerate\)/);
  });
});

describe('Nov 28 meeting fixes', async () => {
  const p = await load('lib/huddlePresence.ts');
  const r = await load('lib/huddleReaction.ts');
  it('a blocked phone mic is shared with moderators and keeps the hand number', () => {
    const hand = p.mergeHandMetadata(undefined, true, 7);
    const blocked = p.mergeMicBlocked(hand, true);
    assert.equal(p.parseMicBlocked(blocked), true);
    assert.equal(p.parseHandNo(blocked), 7);
    assert.equal(JSON.parse(blocked).handRaised, true);
    const fixed = p.mergeMicBlocked(blocked, false);
    assert.equal(p.parseMicBlocked(fixed), false);
    assert.equal(p.parseHandNo(fixed), 7);
    assert.equal(p.parseMicBlocked(p.mergeHandMetadata(blocked, false, null)), true, 'lowering the hand keeps the flag');
  });
  it('steps for the phone the member is on', () => {
    const galaxy = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36';
    const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 Version/18.7 Mobile/15E148 Safari/604.1';
    assert.match(p.micBlockedHelp(galaxy, false).steps.join(' '), /Chrome/);
    assert.match(p.micBlockedHelp(galaxy, true).steps.join(' '), /App info/);
    assert.match(p.micBlockedHelp(iphone, false).steps.join(' '), /Website Settings/);
    assert.ok(p.micBlockedHelp('', false).steps.length >= 2);
  });
  it('only unnamed or busy-device failures retry; a blocked mic does not', () => {
    assert.equal(p.huddleMicrophoneRetryable(p.huddleMicrophoneFailure(new Error('x')).reason), true);
    const denied = Object.assign(new Error('Permission denied'), { name: 'NotAllowedError' });
    assert.equal(p.huddleMicrophoneFailure(denied).reason, 'permission_denied');
    assert.equal(p.huddleMicrophoneRetryable('permission_denied'), false);
    assert.match(p.huddleMicrophoneFailure(denied).detail, /^NotAllowedError: Permission denied/);
  });
  it('the six new reactions', () => {
    for (const e of ['🤣', '💃🏼', '🔥', '🧎🏻‍♀️', '🫂', '🎉']) {
      const opt = r.HUDDLE_REACTION_OPTIONS.find((o) => o.emoji === e);
      assert.ok(opt, e);
      assert.ok(r.isHuddleReactionKey(opt.key));
    }
    assert.equal(r.HUDDLE_REACTION_OPTIONS.length, 11);
  });
  it('allows every native catalog emoji and rejects text or multiple emoji in one reaction', () => {
    const catalog = JSON.parse(read('node_modules/@emoji-mart/data/sets/15/native.json'));
    for (const entry of Object.values(catalog.emojis)) {
      for (const skin of entry.skins) {
        const key = `emoji:${skin.native}`;
        const payload = r.buildHuddleReactionWirePayload({ reaction: key, id: 'test' });
        assert.ok(payload, entry.id);
        assert.equal(r.parseHuddleReactionWirePayload(payload)?.reaction, key);
        assert.equal(r.huddleReactionEmoji(key), skin.native);
      }
    }
    for (const input of ['emoji:plain text', 'emoji:😀😀', 'emoji:😀\n']) {
      assert.equal(r.isHuddleReactionKey(input), false);
    }
  });
  it('moderators see “Mic blocked on phone” and the prayer box has no autoFocus', () => {
    assert.match(huddle, /Mic blocked on phone/);
    const sheets = read("components/community/PrayerRoomSheets.tsx");
    assert.doesNotMatch(sheets, /autoFocus\s*$|autoFocus=|autoFocus\n/m);
  });
});
