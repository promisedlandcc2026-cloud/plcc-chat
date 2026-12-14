import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  Church,
  HandHeart,
  Info,
  MessageCircle,
  MoonStar,
  Radio,
  Sparkles,
  Sun,
  Sunrise,
  Users,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useHuddleLive } from '../../context/HuddleLiveContext';
import { fetchChatChannels, fetchChatUnread } from '../../lib/communityChatClient';
import { isHuddleChannelLive, type CommunityChatChannel } from '../../lib/communityChatTypes';
import { matchPrayerGatherings, PRAYER_GATHERINGS, type PrayerGatheringKey } from '../../lib/prayerGatherings';
import { huddleRoomPath } from '../../lib/liveHuddles';
import { fetchIntercessorsAccess } from '../../lib/intercessorsClient';
import { RoomDailyVerse } from './RoomDailyVerse';
import { findSanctumOverflow, overflowMoveHref, type SanctumOverflow } from '../../lib/sanctumOverflow';

/**
 * PLCC Ka Link — Lobby (Dec 14, 2026). The main area on computers and landscape
 * tablets when no chat is open: welcome, quick actions, every prayer room with its
 * Overflow room, and Ka Link at a glance. Phones keep their own home screen.
 */

/** Seats in a Ka Link prayer room before members move to its Overflow room. */
export const LOBBY_ROOM_SEATS = 50;
/** "Filling up" from here. */
const FILLING_AT = 40;
const OVERFLOW_REFRESH_MS = 45_000;

const GATHERING_LOOK: Record<PrayerGatheringKey, { Icon: React.ComponentType<{ size?: number }>; tile: string }> = {
  'morning-glory': { Icon: Sunrise, tile: 'from-[#f4b860] via-[#d9822b] to-[#7a3b12]' },
  'lunch-hour': { Icon: Sun, tile: 'from-[#f8d46b] via-[#e3a92c] to-[#9a6312]' },
  'midnight-watch': { Icon: MoonStar, tile: 'from-[#2a3f73] via-[#172650] to-[#0a1230]' },
  'upper-room': { Icon: Church, tile: 'from-[#3e7a55] via-[#1f5a39] to-[#0e3423]' },
  intercessors: { Icon: HandHeart, tile: 'from-[#8a5a2b] via-[#5e3a1a] to-[#2e1c0c]' },
};


function greeting(now = new Date()): string {
  const h = now.getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

function firstName(name?: string | null): string {
  return String(name || '').trim().split(/\s+/)[0] || '';
}

type RoomView = {
  key: PrayerGatheringKey;
  name: string;
  blurb: string;
  room: CommunityChatChannel | null;
  live: boolean;
  count: number;
  locked: boolean;
};

export const KaLinkLobby: React.FC = () => {
  const { identity, memberAccessState } = useAuth();
  const { byChannel } = useHuddleLive();
  const [channels, setChannels] = useState<CommunityChatChannel[]>([]);
  const [unread, setUnread] = useState(0);
  const [intercessors, setIntercessors] = useState<{ allowed: boolean; roomId: string | null } | null>(null);
  const [loading, setLoading] = useState(true);
  const [overflow, setOverflow] = useState<Record<string, SanctumOverflow>>({});

  useEffect(() => {
    if (memberAccessState !== 'approved_member') return;
    let alive = true;
    Promise.all([fetchChatChannels(), fetchChatUnread().catch(() => ({ count: 0, byChannel: {} }))])
      .then(([list, u]) => {
        if (!alive) return;
        setChannels(list);
        setUnread(Number(u.count) || 0);
      })
      .catch(() => alive && setChannels([]))
      .finally(() => alive && setLoading(false));
    fetchIntercessorsAccess()
      .then((a) => alive && setIntercessors({ allowed: a.allowed, roomId: a.allowed ? a.roomId : null }))
      .catch(() => alive && setIntercessors({ allowed: false, roomId: null }));
    return () => {
      alive = false;
    };
  }, [memberAccessState]);

  const rooms: RoomView[] = useMemo(() => {
    const groups = channels.filter((c) => !c.locked && !String(c.name || '').startsWith('DM_'));
    const matched = matchPrayerGatherings(groups, intercessors?.roomId ?? null);
    return PRAYER_GATHERINGS.map((g) => {
      const room = matched[g.key] ?? null;
      const status = room ? byChannel[room.id] : undefined;
      const live = room ? isHuddleChannelLive(status) : false;
      return {
        key: g.key,
        name: g.name,
        blurb: g.blurb,
        room,
        live,
        count: live ? Number(status?.participantCount) || 0 : 0,
        locked: g.key === 'intercessors' && !room && Boolean(intercessors && !intercessors.allowed),
      };
    });
  }, [channels, intercessors, byChannel]);

  const liveIds = useMemo(() => rooms.filter((r) => r.live && r.room).map((r) => r.room!.id).join(','), [rooms]);

  // Is each live room's Overflow open yet? (Moderators open it as a room fills.)
  const checkOverflow = useCallback(async (ids: string[]) => {
    const results = await Promise.all(ids.map(async (id) => [id, await findSanctumOverflow(id)] as const));
    setOverflow(Object.fromEntries(results));
  }, []);
  useEffect(() => {
    const ids = liveIds ? liveIds.split(',') : [];
    if (!ids.length) {
      setOverflow({});
      return;
    }
    void checkOverflow(ids);
    const t = window.setInterval(() => void checkOverflow(ids), OVERFLOW_REFRESH_MS);
    return () => window.clearInterval(t);
  }, [liveIds, checkOverflow]);

  const prayingNow = rooms.reduce((sum, r) => sum + r.count, 0);
  const liveCount = rooms.filter((r) => r.live).length;
  const openOverflows = Object.values(overflow).filter((o: SanctumOverflow) => o.available).length;
  const firstLive = rooms.find((r) => r.live && r.room);
  const name = firstName(identity?.name);

  const actions = [
    {
      label: 'Join a Room',
      sub: firstLive ? `${firstLive.name} is live` : 'Live prayer & fellowship',
      to: firstLive?.room ? huddleRoomPath(firstLive.room.id, 'join') : '#ka-lobby-rooms',
      Icon: Radio,
      primary: true,
    },
    { label: 'Read the Bible', sub: 'English & Luganda', to: '/bible', Icon: BookOpen },
    { label: 'My Ministries', sub: 'Channels & groups', to: '/community/chat?tab=ministries', Icon: Users },
    { label: 'Messages', sub: unread ? `${unread} new` : 'Direct chats', to: '/community/chat?tab=messages', Icon: MessageCircle, badge: unread },
    { label: 'Live Ka Links', sub: liveCount ? `${liveCount} live now` : 'Calls & huddles', to: '/live', Icon: Sparkles },
  ];

  return (
    <div className="kl-lobby h-full overflow-y-auto bg-[#f6f1e7]" data-testid="ka-link-lobby">
      <div className="mx-auto w-full max-w-[1320px] space-y-5 p-5 xl:p-7">
        {/* Hero */}
        <section className="relative overflow-hidden rounded-[28px] bg-[#0b3322] text-white shadow-[0_24px_50px_-30px_rgba(0,0,0,.7)]">
          <img src="/lobby-hero-cross.webp" alt="" className="absolute inset-0 h-full w-full object-cover object-[62%_38%]" draggable={false} />
          <span className="absolute inset-0 bg-gradient-to-r from-[#062417]/95 via-[#0b3322]/70 to-transparent" aria-hidden />
          <span className="absolute inset-x-0 bottom-0 h-1.5 bg-gradient-to-r from-[#C9A35A] via-[#f1d58a] to-transparent" aria-hidden />
          <div className="relative flex min-h-[220px] flex-col justify-center gap-2 px-7 py-8 xl:min-h-[250px] xl:px-10">
            <p className="text-xs font-extrabold uppercase tracking-[0.28em] text-[#f1d58a]">
              {greeting()}
              {name ? `, ${name}` : ''}
            </p>
            <h1 className="font-serif text-4xl font-bold leading-tight xl:text-5xl">
              Welcome to the <span className="text-[#f1d58a]">Lobby</span>
            </h1>
            <p className="text-base font-semibold text-white/90 xl:text-lg">Pray · Connect · Fellowship · Grow Together</p>
            <p className="mt-2 max-w-xl text-sm italic text-white/80">
              “For where two or three are gathered together in my name, there am I in the midst of them.”
              <span className="not-italic text-white/60"> — Matthew 18:20 (KJV)</span>
            </p>
          </div>
        </section>

        {/* Quick actions */}
        <nav aria-label="Quick actions" className="grid grid-cols-[repeat(auto-fit,minmax(118px,1fr))] gap-3">
          {actions.map(({ label, sub, to, Icon, primary, badge }) => {
            const cls = `group relative flex min-h-[96px] flex-col justify-center gap-1.5 rounded-2xl border p-4 transition ${
              primary
                ? 'border-transparent bg-[#0f3a28] text-white shadow-md hover:bg-[#0b2e20]'
                : 'border-[#e6dcc7] bg-white text-[#14261c] hover:border-[#C9A35A]'
            }`;
            const inner = (
              <>
                <span className="flex items-center justify-between">
                  <Icon size={24} />
                  {badge ? (
                    <span className="grid h-6 min-w-6 place-items-center rounded-full bg-[#c4352d] px-1.5 text-xs font-black text-white">{badge > 99 ? '99+' : badge}</span>
                  ) : primary ? (
                    <ArrowRight size={18} className="text-[#f1d58a]" />
                  ) : null}
                </span>
                <span className="text-[15px] font-extrabold leading-tight">{label}</span>
                <span className={`text-xs ${primary ? 'text-white/75' : 'text-[#5f6f64]'}`}>{sub}</span>
              </>
            );
            return to.startsWith('#') ? (
              <a key={label} href={to} className={cls}>
                {inner}
              </a>
            ) : (
              <Link key={label} to={to} className={cls}>
                {inner}
              </Link>
            );
          })}
        </nav>

        <div className="grid grid-cols-[minmax(0,1fr)] gap-5 2xl:grid-cols-[minmax(0,1fr)_340px]">
          {/* Prayer rooms + overflow */}
          <section id="ka-lobby-rooms" className="min-w-0 rounded-[24px] border border-[#e6dcc7] bg-white p-5 shadow-sm" aria-labelledby="ka-lobby-rooms-h">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 id="ka-lobby-rooms-h" className="flex items-center gap-2 text-xl font-extrabold text-[#14261c]">
                  <Radio size={22} className="text-[#1f8a4c]" /> Prayer Rooms
                </h2>
                <p className="mt-0.5 text-sm text-[#5f6f64]">Join a room. When one fills up, its Overflow room keeps the prayer going.</p>
              </div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#eef3ef] px-3 py-1.5 text-xs font-bold text-[#1d372c]">
                <Info size={14} /> {LOBBY_ROOM_SEATS} seats per room · Overflow opens when full
              </span>
            </div>

            <ul className="mt-4 space-y-3">
              {loading && !channels.length
                ? Array.from({ length: 4 }).map((_, i) => <li key={i} className="h-[84px] animate-pulse rounded-2xl bg-[#f3eee3]" aria-hidden />)
                : rooms.map((r) => <RoomRow key={r.key} r={r} overflow={r.room ? overflow[r.room.id] : undefined} memberName={identity?.name} />)}
            </ul>
          </section>

          <aside className="grid grid-cols-[repeat(auto-fit,minmax(260px,1fr))] content-start gap-5 2xl:grid-cols-1">
            {/* Overflow explainer */}
            <section className="overflow-hidden rounded-[24px] bg-gradient-to-br from-[#0f3a28] via-[#0b2e20] to-[#062417] p-5 text-white shadow-md">
              <p className="text-xs font-extrabold uppercase tracking-[0.22em] text-[#f1d58a]">Overflow rooms</p>
              <h2 className="mt-1 font-serif text-2xl font-bold leading-snug">Never miss a prayer</h2>
              <p className="mt-2 text-sm leading-relaxed text-white/80">
                Each prayer room holds {LOBBY_ROOM_SEATS} people. When it’s full, you’re taken to its Overflow room automatically — same prayer, same Ka Link, nothing to set up.
              </p>
              <ol className="mt-4 space-y-2.5 text-sm">
                {['Tap Join on any live room', 'Room full? You’re moved to Overflow', 'Keep praying with the family'].map((s, i) => (
                  <li key={s} className="flex items-center gap-3">
                    <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-[#C9A35A] text-xs font-black text-[#1a1a1a]">{i + 1}</span>
                    <span className="font-semibold text-white/90">{s}</span>
                  </li>
                ))}
              </ol>
              {openOverflows ? (
                <p className="mt-4 inline-flex items-center gap-2 rounded-full bg-[#1f8a4c]/30 px-3 py-1.5 text-xs font-bold text-[#c9f2d8]">
                  <span className="kl-lobby-dot" aria-hidden /> {openOverflows} Overflow room{openOverflows === 1 ? '' : 's'} open now
                </p>
              ) : null}
            </section>

            {/* At a glance */}
            <section className="rounded-[24px] border border-[#e6dcc7] bg-white p-5 shadow-sm">
              <h2 className="flex items-center gap-2 text-lg font-extrabold text-[#14261c]">
                <Users size={20} className="text-[#0f3a28]" /> Ka Link at a Glance
              </h2>
              <dl className="mt-3 grid grid-cols-3 divide-x divide-[#eee6d4] rounded-2xl border border-[#eee6d4] text-center">
                {[
                  [prayingNow, 'Praying now'],
                  [liveCount, liveCount === 1 ? 'Live room' : 'Live rooms'],
                  [LOBBY_ROOM_SEATS, 'Seats per room'],
                ].map(([n, label]) => (
                  <div key={String(label)} className="px-2 py-3">
                    <dt className="sr-only">{label}</dt>
                    <dd className="text-2xl font-extrabold text-[#14261c]">{n}</dd>
                    <dd className="text-[11px] font-semibold text-[#5f6f64]">{label}</dd>
                  </div>
                ))}
              </dl>
            </section>

            {/* Verse of the day (the Lobby's daily verse) */}
            <section className="kl-lobby-verse min-w-0" aria-label="Verse of the Day">
              <RoomDailyVerse />
            </section>
          </aside>
        </div>
      </div>
    </div>
  );
};

const RoomRow: React.FC<{ r: RoomView; overflow?: SanctumOverflow; memberName?: string | null }> = ({ r, overflow, memberName }) => {
  const look = GATHERING_LOOK[r.key];
  const pct = Math.min(100, Math.round((r.count / LOBBY_ROOM_SEATS) * 100));
  const full = r.count >= LOBBY_ROOM_SEATS;
  const filling = !full && r.count >= FILLING_AT;
  const overflowOpen = overflow?.available === true;

  return (
    <li className={`overflow-hidden rounded-2xl border ${r.live ? 'border-[#bfe3cc] bg-[#f5fbf7]' : 'border-[#eee6d4] bg-[#fcfaf5]'}`}>
      <div className="flex items-center gap-4 p-3.5">
        <span className={`grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-gradient-to-br ${look.tile} text-white shadow-inner`} aria-hidden>
          <look.Icon size={26} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="truncate text-base font-extrabold text-[#14261c]">{r.name}</p>
            {r.live ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#1f8a4c] px-2 py-0.5 text-[11px] font-black tracking-wide text-white">
                <span className="kl-lobby-dot is-white" aria-hidden /> LIVE
              </span>
            ) : null}
            {full ? <span className="rounded-full bg-[#c4352d] px-2 py-0.5 text-[11px] font-black text-white">FULL</span> : null}
            {filling ? <span className="rounded-full bg-[#f1d58a] px-2 py-0.5 text-[11px] font-black text-[#5a4210]">FILLING UP</span> : null}
          </div>
          <p className="truncate text-sm text-[#5f6f64]">{r.locked ? 'For the Intercessors team' : r.blurb}</p>
          {r.live ? <p className="mt-0.5 text-xs font-bold text-[#1d372c] xl:hidden">{r.count} / {LOBBY_ROOM_SEATS} praying</p> : null}
        </div>
        {r.live ? (
          <div className="hidden w-36 shrink-0 xl:block 2xl:w-44" aria-label={`${r.count} of ${LOBBY_ROOM_SEATS} seats`}>
            <p className="flex items-center justify-between text-xs font-bold text-[#14261c]">
              <span className="inline-flex items-center gap-1"><Users size={13} /> {r.count} praying</span>
              <span className="text-[#5f6f64]">/ {LOBBY_ROOM_SEATS}</span>
            </p>
            <span className="mt-1.5 block h-2 overflow-hidden rounded-full bg-[#e3eadf]">
              <span className={`block h-full rounded-full ${full ? 'bg-[#c4352d]' : filling ? 'bg-[#d9a72b]' : 'bg-[#1f8a4c]'}`} style={{ width: `${Math.max(4, pct)}%` }} />
            </span>
          </div>
        ) : null}
        {r.room ? (
          <Link
            to={r.live ? huddleRoomPath(r.room.id, 'join') : `/community/chat/${r.room.id}`}
            state={{ channelName: r.room.name }}
            className={`inline-flex h-11 shrink-0 items-center justify-center rounded-xl px-5 text-sm font-extrabold ${
              r.live ? 'bg-[#0f3a28] text-white hover:bg-[#0b2e20]' : 'border border-[#d9ceb5] bg-white text-[#14261c] hover:border-[#C9A35A]'
            }`}
          >
            {r.live ? 'Join' : 'Open'}
          </Link>
        ) : (
          <span className="inline-flex h-11 shrink-0 items-center rounded-xl px-4 text-sm font-bold text-[#9aa39c]">{r.locked ? 'Team only' : 'Not set up'}</span>
        )}
      </div>

      {/* Overflow room for this gathering */}
      {r.live && r.room ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-dashed border-[#cfe0d4] bg-white/70 px-3.5 py-2.5 sm:pl-[5.25rem]">
          <span className="rounded-full border border-[#C9A35A] bg-[#fbf5e6] px-2 py-0.5 text-[11px] font-black tracking-wide text-[#8a6a1f]">OVERFLOW</span>
          <p className="min-w-[12rem] flex-1 text-sm text-[#3d4a42]">
            {overflowOpen ? (
              <>
                <strong className="text-[#14261c]">{r.name} · Overflow</strong> is open — prayer continues here.
              </>
            ) : (
              <>On standby — opens automatically when the main room reaches {LOBBY_ROOM_SEATS}.</>
            )}
          </p>
          {overflowOpen ? (
            <a
              href={overflowMoveHref(overflow.joinUrl, memberName)}
              className="inline-flex h-9 shrink-0 items-center rounded-lg bg-[#C9A35A] px-4 text-sm font-extrabold text-[#1a1a1a] hover:brightness-105"
            >
              Join Overflow
            </a>
          ) : (
            <span className="inline-flex h-9 shrink-0 items-center rounded-lg bg-[#eef0ec] px-3 text-xs font-bold text-[#6b766e]">Standby</span>
          )}
        </div>
      ) : null}
    </li>
  );
};
