import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  CalendarDays,
  ChevronRight,
  HandHeart,
  Info,
  Megaphone,
  MessageCircle,
  Radio,
  Users,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useHuddleLive } from '../../context/HuddleLiveContext';
import { fetchChatChannels, fetchChatMessages, fetchChatUnread } from '../../lib/communityChatClient';
import { isHuddleChannelLive, type CommunityChatChannel } from '../../lib/communityChatTypes';
import { matchPrayerGatherings, PRAYER_GATHERINGS, type PrayerGatheringKey } from '../../lib/prayerGatherings';
import { huddleRoomPath } from '../../lib/liveHuddles';
import { fetchIntercessorsAccess } from '../../lib/intercessorsClient';
import { RoomDailyVerse } from './RoomDailyVerse';
import { findSanctumOverflow, overflowMoveHref, type SanctumOverflow } from '../../lib/sanctumOverflow';
import { CONNECT_URL } from '../../lib/appLinks';
import { isCallActive } from '../../lib/staleBuild';

/**
 * PLCC Ka Link — Lobby (Dec 14, 2026, from the "Prayer Dashboard" mockup).
 * The main area on computers and landscape tablets when no chat is open.
 * Real data only: prayer rooms, who is praying, each room's Overflow room,
 * the latest posts from announcement channels. Phones keep their own home screen.
 */

/** Seats in a Ka Link prayer room before members move to its Overflow room. */
export const LOBBY_ROOM_SEATS = 10_000;
const FILLING_AT = 9_500;
const SEATS_TEXT = LOBBY_ROOM_SEATS.toLocaleString();
const OVERFLOW_REFRESH_MS = 45_000;
const TRIBES = CONNECT_URL.replace(/\/+$/, '');

const PHOTO: Record<PrayerGatheringKey, string> = {
  'morning-glory': '/lobby/morning-glory.webp',
  'lunch-hour': '/lobby/lunch-hour.webp',
  'midnight-watch': '/lobby/midnight-watch.webp',
  'upper-room': '/lobby/upper-room.webp',
  intercessors: '/lobby/intercessors.webp',
};

function greeting(now = new Date()): string {
  const h = now.getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

function shortDate(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

/** Tribes opens in a new tab during a call, so the call keeps going. */
function openTribes(e: React.MouseEvent, url: string) {
  if (isCallActive()) {
    e.preventDefault();
    window.open(url, '_blank', 'noopener');
  }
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

type Announcement = { id: string; channelId: string; channelName: string; text: string; at: string };

export const KaLinkLobby: React.FC = () => {
  const { identity, memberAccessState } = useAuth();
  const { byChannel } = useHuddleLive();
  const [channels, setChannels] = useState<CommunityChatChannel[]>([]);
  const [unread, setUnread] = useState(0);
  const [intercessors, setIntercessors] = useState<{ allowed: boolean; roomId: string | null } | null>(null);
  const [loading, setLoading] = useState(true);
  const [overflow, setOverflow] = useState<Record<string, SanctumOverflow>>({});
  const [news, setNews] = useState<Announcement[] | null>(null);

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

  // Announcements: the latest posts from announcement channels (only leaders post there).
  useEffect(() => {
    if (loading) return;
    const rooms = channels.filter((c) => c.announceOnly && !c.locked).slice(0, 4);
    if (!rooms.length) {
      setNews([]);
      return;
    }
    let alive = true;
    Promise.all(
      rooms.map((c) =>
        fetchChatMessages(c.id, { limit: 3 })
          .then((msgs) =>
            msgs
              .filter((m) => !m.isDeleted && m.content.trim())
              .map((m) => ({ id: m.id, channelId: c.id, channelName: c.name, text: m.content.trim(), at: m.createdAt }))
          )
          .catch(() => [] as Announcement[])
      )
    ).then((lists) => {
      if (alive) setNews(lists.flat().sort((a, b) => b.at.localeCompare(a.at)).slice(0, 3));
    });
    return () => {
      alive = false;
    };
  }, [channels, loading]);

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

  const liveRooms = rooms.filter((r) => r.live && r.room);
  const otherRooms = rooms.filter((r) => !r.live);
  const liveIds = liveRooms.map((r) => r.room!.id).join(',');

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
  const openOverflows = Object.values(overflow).filter((o: SanctumOverflow) => o.available).length;
  const firstLive = liveRooms[0];
  const firstName = String(identity?.name || '').trim().split(/\s+/)[0];

  const actions: Array<{ label: string; to: string; Icon: React.ComponentType<{ size?: number }>; primary?: boolean; badge?: number; tribes?: boolean }> = [
    { label: 'Join a Room', to: firstLive?.room ? huddleRoomPath(firstLive.room.id, 'join') : '#ka-lobby-rooms', Icon: Radio, primary: true },
    { label: 'Prayer Request', to: `${TRIBES}/prayer`, Icon: HandHeart, tribes: true },
    { label: 'Read the Bible', to: '/bible', Icon: BookOpen },
    { label: 'My Ministries', to: '/community/chat?tab=ministries', Icon: Users },
    { label: 'Upcoming Events', to: `${TRIBES}/events`, Icon: CalendarDays, tribes: true },
    { label: 'Messages', to: '/community/chat?tab=messages', Icon: MessageCircle, badge: unread },
  ];

  return (
    <div className="kl-lobby h-full overflow-y-auto bg-[#f6f1e7]" data-testid="ka-link-lobby">
      {/* Hero */}
      <section className="relative overflow-hidden bg-[#0b3322] text-white">
        <img src="/lobby-hero-cross.webp" alt="" className="absolute inset-0 h-full w-full object-cover object-[62%_40%]" draggable={false} />
        <span className="absolute inset-0 bg-gradient-to-r from-[#05200f]/90 via-[#0b3322]/55 to-transparent" aria-hidden />
        <div className="relative mx-auto flex min-h-[230px] max-w-[1400px] flex-col justify-center px-7 pb-12 pt-8 xl:min-h-[260px] xl:px-10">
          <p className="text-xs font-extrabold uppercase tracking-[0.26em] text-[#f1d58a]/90">
            {greeting()}
            {firstName ? `, ${firstName}` : ''}
          </p>
          <p className="mt-2 font-display text-3xl italic leading-none text-[#f1d58a] xl:text-4xl">Welcome to</p>
          <h1 className="font-display text-5xl font-bold leading-tight drop-shadow-[0_2px_10px_rgba(0,0,0,.45)] xl:text-6xl">PLCC Ka Link</h1>
          <p className="mt-1 font-display text-lg italic text-white/95 xl:text-xl">Pray · Connect · Fellowship · Grow Together</p>
        </div>
        {/* gold wave */}
        <svg className="absolute inset-x-0 bottom-0 h-10 w-full" viewBox="0 0 1440 60" preserveAspectRatio="none" aria-hidden>
          <path d="M0 38 C 320 8, 640 64, 980 30 S 1320 10, 1440 26 L1440 60 L0 60 Z" fill="#f6f1e7" />
          <path d="M0 38 C 320 8, 640 64, 980 30 S 1320 10, 1440 26" fill="none" stroke="url(#klGold)" strokeWidth="4" />
          <defs>
            <linearGradient id="klGold" x1="0" x2="1">
              <stop offset="0" stopColor="#f1d58a" />
              <stop offset="0.55" stopColor="#C9A35A" />
              <stop offset="1" stopColor="#f1d58a" stopOpacity="0.4" />
            </linearGradient>
          </defs>
        </svg>
      </section>

      <div className="relative mx-auto w-full max-w-[1400px] px-5 pb-8 xl:px-8">
        {/* Quick actions */}
        <nav aria-label="Quick actions" className="-mt-2 grid grid-cols-3 gap-3 xl:grid-cols-6">
          {actions.map(({ label, to, Icon, primary, badge, tribes }) => {
            const cls = `relative flex min-h-[92px] flex-col items-center justify-center gap-2 rounded-2xl border px-2 text-center text-sm font-bold shadow-sm transition ${
              primary
                ? 'border-transparent bg-gradient-to-b from-[#14492f] to-[#0b3322] text-white hover:brightness-110'
                : 'border-[#e6dcc7] bg-white text-[#14261c] hover:border-[#C9A35A]'
            }`;
            const inner = (
              <>
                <span className={primary ? 'text-[#f1d58a]' : 'text-[#14492f]'}>
                  <Icon size={30} />
                </span>
                {label}
                {badge ? (
                  <span className="absolute right-3 top-2.5 grid h-6 min-w-6 place-items-center rounded-full bg-[#c4352d] px-1.5 text-xs font-black text-white">
                    {badge > 99 ? '99+' : badge}
                  </span>
                ) : null}
              </>
            );
            if (tribes) {
              return (
                <a key={label} href={to} onClick={(e) => openTribes(e, to)} className={cls}>
                  {inner}
                </a>
              );
            }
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

        <div className="mt-5 grid grid-cols-[minmax(0,1fr)] gap-5 xl:grid-cols-[minmax(0,1fr)_300px] 2xl:grid-cols-[minmax(0,1fr)_330px]">
          <div className="min-w-0 space-y-5">
            {/* Live prayer rooms + overflow */}
            <section id="ka-lobby-rooms" className="rounded-[22px] border border-[#e6dcc7] bg-white p-4 shadow-sm xl:p-5" aria-labelledby="ka-lobby-rooms-h">
              <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                <h2 id="ka-lobby-rooms-h" className="flex items-center gap-2 text-xl font-extrabold text-[#14261c]">
                  <Radio size={22} className="text-[#1f8a4c]" /> Live Prayer Rooms
                </h2>
                <span
                  className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#3d4a42]"
                  title={`When a room reaches ${SEATS_TEXT}, members are moved to its Overflow room automatically.`}
                >
                  Auto Overflow ({SEATS_TEXT} per room) <Info size={16} className="text-[#7a867e]" aria-hidden />
                </span>
              </div>

              <ul className="mt-3 divide-y divide-[#efe8d8]">
                {loading && !channels.length ? (
                  Array.from({ length: 3 }).map((_, i) => <li key={i} className="my-2 h-[76px] animate-pulse rounded-xl bg-[#f3eee3]" aria-hidden />)
                ) : liveRooms.length ? (
                  liveRooms.map((r) => (
                    <React.Fragment key={r.key}>
                      <MainRoomRow r={r} />
                      <OverflowRow r={r} overflow={overflow[r.room!.id]} memberName={identity?.name} />
                    </React.Fragment>
                  ))
                ) : (
                  <li className="flex items-center gap-4 rounded-xl bg-[#fbf8f1] px-4 py-5">
                    <Radio size={26} className="shrink-0 text-[#9aa39c]" />
                    <p className="text-sm text-[#3d4a42]">
                      <strong className="text-[#14261c]">No prayer room is live right now.</strong> When a gathering starts it appears here, with its Overflow room ready.
                    </p>
                  </li>
                )}
              </ul>
            </section>

            {/* Other gatherings */}
            {otherRooms.length ? (
              <section aria-labelledby="ka-lobby-gather-h">
                <div className="mb-3 flex items-center justify-between px-1">
                  <h2 id="ka-lobby-gather-h" className="flex items-center gap-2 text-xl font-extrabold text-[#14261c]">
                    <CalendarDays size={22} className="text-[#14492f]" /> Prayer Gatherings
                  </h2>
                  <a href={`${TRIBES}/events`} onClick={(e) => openTribes(e, `${TRIBES}/events`)} className="inline-flex items-center gap-1 text-sm font-bold text-[#14492f] hover:underline">
                    Events <ArrowRight size={16} />
                  </a>
                </div>
                <ul className="grid grid-cols-[repeat(auto-fill,minmax(190px,1fr))] gap-4">
                  {otherRooms.map((r) => (
                    <li key={r.key} className="overflow-hidden rounded-2xl border border-[#e6dcc7] bg-white shadow-sm">
                      <img src={PHOTO[r.key]} alt="" className="h-28 w-full object-cover" loading="lazy" />
                      <div className="p-3.5">
                        <p className="font-extrabold text-[#14261c]">{r.name}</p>
                        <p className="mt-0.5 line-clamp-2 min-h-[2.5rem] text-sm text-[#5f6f64]">{r.locked ? 'For the Intercessors team' : r.blurb}</p>
                        {r.room ? (
                          <Link
                            to={`/community/chat/${r.room.id}`}
                            state={{ channelName: r.room.name }}
                            className="mt-3 flex h-10 items-center justify-center gap-1.5 rounded-xl border-2 border-[#14492f] text-sm font-extrabold text-[#14492f] hover:bg-[#14492f] hover:text-white"
                          >
                            Open room <ChevronRight size={16} />
                          </Link>
                        ) : (
                          <span className="mt-3 flex h-10 items-center justify-center rounded-xl bg-[#f1ede4] text-sm font-bold text-[#8b948d]">
                            {r.locked ? 'Team only' : 'Not set up yet'}
                          </span>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
          </div>

          <aside className="grid content-start gap-5 md:grid-cols-2 xl:grid-cols-1">
            {/* Announcements */}
            <section className="overflow-hidden rounded-[22px] border border-[#e6dcc7] bg-white shadow-sm" aria-labelledby="ka-lobby-news-h">
              <div className="flex items-center justify-between bg-[#0f3a28] px-4 py-3 text-white">
                <h2 id="ka-lobby-news-h" className="flex items-center gap-2 text-lg font-extrabold">
                  <Megaphone size={20} className="text-[#f1d58a]" /> Announcements
                </h2>
              </div>
              {news === null ? (
                <div className="space-y-3 p-4" aria-hidden>
                  {[0, 1].map((i) => (
                    <div key={i} className="h-14 animate-pulse rounded-xl bg-[#f3eee3]" />
                  ))}
                </div>
              ) : news.length ? (
                <ul className="divide-y divide-[#efe8d8]">
                  {news.map((n) => (
                    <li key={n.id}>
                      <Link to={`/community/chat/${n.channelId}`} state={{ channelName: n.channelName }} className="flex gap-3 px-4 py-3 hover:bg-[#fbf8f1]">
                        <span className="mt-0.5 grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#fbf5e6] text-[#8a6a1f]">
                          <Megaphone size={18} />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="line-clamp-2 text-sm font-semibold leading-snug text-[#14261c]">{n.text}</span>
                          <span className="mt-0.5 block truncate text-xs text-[#7a867e]">
                            {n.channelName} · {shortDate(n.at)}
                          </span>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="px-4 py-5 text-sm text-[#5f6f64]">No announcements yet. Church news posted by leaders will show here.</p>
              )}
            </section>

            {/* At a glance */}
            <section className="rounded-[22px] border border-[#ecd9a8] bg-[#fdf6e3] p-4 shadow-sm">
              <h2 className="flex items-center gap-2 text-lg font-extrabold text-[#14261c]">
                <Users size={20} className="text-[#14492f]" /> Ka Link at a Glance
              </h2>
              <dl className="mt-3 grid grid-cols-3 divide-x divide-[#eadfc4] rounded-xl bg-white text-center">
                {[
                  [prayingNow.toLocaleString(), 'Praying now'],
                  [liveRooms.length + openOverflows, 'Active rooms'],
                  [SEATS_TEXT, 'Seats per room'],
                ].map(([n, label]) => (
                  <div key={String(label)} className="px-1 py-3">
                    <dt className="sr-only">{label}</dt>
                    <dd className="text-2xl font-extrabold text-[#14261c]">{n}</dd>
                    <dd className="text-[11px] font-semibold text-[#5f6f64]">{label}</dd>
                  </div>
                ))}
              </dl>
            </section>

            {/* Verse of the day */}
            <section className="kl-lobby-verse min-w-0" aria-label="Verse of the Day">
              <RoomDailyVerse />
            </section>

            {/* Need prayer */}
            <a
              href={`${TRIBES}/prayer`}
              onClick={(e) => openTribes(e, `${TRIBES}/prayer`)}
              className="flex items-center gap-4 rounded-[22px] bg-gradient-to-br from-[#14492f] to-[#0b3322] p-4 text-white shadow-sm hover:brightness-110"
            >
              <HandHeart size={34} className="shrink-0 text-[#f1d58a]" />
              <span className="min-w-0 flex-1">
                <span className="block font-display text-lg font-bold">Need prayer?</span>
                <span className="block text-sm text-white/80">Send a prayer request to the church.</span>
              </span>
              <ArrowRight size={20} className="shrink-0 text-[#f1d58a]" />
            </a>
          </aside>
        </div>
      </div>
    </div>
  );
};

const Thumb: React.FC<{ k: PrayerGatheringKey; dim?: boolean }> = ({ k, dim }) => (
  <span className="relative h-16 w-24 shrink-0 overflow-hidden rounded-xl shadow-sm xl:h-[68px] xl:w-28">
    <img src={PHOTO[k]} alt="" className="h-full w-full object-cover" loading="lazy" />
    {dim ? <span className="absolute inset-0 bg-[#2a1f55]/35" aria-hidden /> : null}
  </span>
);

const SeatBar: React.FC<{ count: number | null; tone: 'green' | 'gold' | 'red' | 'muted' }> = ({ count, tone }) => {
  const pct = count == null ? 0 : Math.min(100, Math.round((count / LOBBY_ROOM_SEATS) * 100));
  const fill = { green: 'bg-[#1f8a4c]', gold: 'bg-[#d9a72b]', red: 'bg-[#c4352d]', muted: 'bg-[#cfd5cf]' }[tone];
  return (
    <div className="hidden w-36 shrink-0 lg:block 2xl:w-44">
      <p className="flex items-center gap-1.5 text-[15px] font-extrabold text-[#14261c]">
        <Users size={16} className={count == null ? 'text-[#a7afa9]' : 'text-[#14492f]'} />
        {count == null ? '—' : count.toLocaleString()} <span className="font-semibold text-[#5f6f64]">/ {SEATS_TEXT}</span>
      </p>
      <span className="mt-1.5 block h-2 overflow-hidden rounded-full bg-[#e6ebe3]">
        <span className={`block h-full rounded-full ${fill}`} style={{ width: count == null ? '0%' : `${Math.max(4, pct)}%` }} />
      </span>
    </div>
  );
};

const MainRoomRow: React.FC<{ r: RoomView }> = ({ r }) => {
  const full = r.count >= LOBBY_ROOM_SEATS;
  const filling = !full && r.count >= FILLING_AT;
  return (
    <li className="flex items-center gap-4 py-3">
      <Thumb k={r.key} />
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-2">
          <span className="truncate text-[17px] font-extrabold text-[#14261c]">{r.name} – Main Room</span>
          <span className="inline-flex items-center gap-1.5 rounded-md bg-[#1f8a4c] px-2 py-0.5 text-[11px] font-black tracking-wide text-white">
            <span className="kl-lobby-dot is-white" aria-hidden /> LIVE
          </span>
          {full ? <span className="rounded-md bg-[#c4352d] px-2 py-0.5 text-[11px] font-black text-white">FULL</span> : null}
          {filling ? <span className="rounded-md bg-[#f1d58a] px-2 py-0.5 text-[11px] font-black text-[#5a4210]">FILLING UP</span> : null}
        </p>
        <p className="truncate text-sm text-[#5f6f64]">
          Live Prayer &amp; Fellowship <span className="lg:hidden">· {r.count.toLocaleString()} / {SEATS_TEXT}</span>
        </p>
      </div>
      <SeatBar count={r.count} tone={full ? 'red' : filling ? 'gold' : 'green'} />
      <Link
        to={huddleRoomPath(r.room!.id, 'join')}
        state={{ channelName: r.room!.name }}
        className="inline-flex h-11 w-24 shrink-0 items-center justify-center rounded-xl bg-[#14492f] text-[15px] font-extrabold text-white shadow-sm hover:bg-[#0b3322]"
      >
        Join
      </Link>
    </li>
  );
};

const OverflowRow: React.FC<{ r: RoomView; overflow?: SanctumOverflow; memberName?: string | null }> = ({ r, overflow, memberName }) => {
  const open = overflow?.available === true;
  return (
    <li className="flex items-center gap-4 py-3">
      <Thumb k={r.key} dim={!open} />
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-2">
          <span className="truncate text-[17px] font-extrabold text-[#14261c]">{r.name} – Overflow</span>
          <span className="rounded-md bg-[#6d4bd1] px-2 py-0.5 text-[11px] font-black tracking-wide text-white">OVERFLOW</span>
        </p>
        <p className="truncate text-sm text-[#5f6f64]">{open ? 'Prayer continues here' : `On standby (opens at ${SEATS_TEXT})`}</p>
      </div>
      <div className="hidden w-36 shrink-0 lg:block 2xl:w-44">
        {open ? (
          <span className="inline-flex items-center gap-1.5 text-sm font-bold text-[#1f8a4c]">
            <span className="kl-lobby-dot" aria-hidden /> Open now
          </span>
        ) : (
          <span className="text-sm font-semibold text-[#7a867e]">Opens automatically</span>
        )}
      </div>
      {open ? (
        <a
          href={overflowMoveHref(overflow.joinUrl, memberName)}
          className="inline-flex h-11 w-24 shrink-0 items-center justify-center rounded-xl bg-[#14492f] text-[15px] font-extrabold text-white shadow-sm hover:bg-[#0b3322]"
        >
          Join
        </a>
      ) : (
        <span className="inline-flex h-11 w-24 shrink-0 items-center justify-center rounded-xl bg-[#e9ebe7] text-[15px] font-bold text-[#5f6a62]">Standby</span>
      )}
    </li>
  );
};
