import React, { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { HandHeart, Headphones, Loader2, RefreshCw, Users } from 'lucide-react';
import {
  askToJoin,
  guestRooms,
  leaveLobby,
  lobbyStatus,
  LobbyError,
  saveTicket,
  savedTicket,
  type GuestRoomChoice,
  type LobbyAdmission,
  type LobbyTicket,
} from '../lib/lobbyGuestClient';
import { findSanctumOverflow, overflowMoveHref } from '../lib/sanctumOverflow';
import { GuestRoom, KvBrand, kvCard, kvField, kvShell } from './VisitPrayerRoom';

/**
 * Guest Lobby (Nov 28 evening): one permanent link for people outside PLCC.
 * Guests type a name and phone number, choose a prayer gathering and wait for a moderator to admit them.
 * They raise a hand; a greeter or moderator lets them speak. If the room is full,
 * they listen in the overflow room instead.
 */
const DETAILS_KEY = 'plcc_ka_link_guest_details';
const LAST_ROOM_KEY = 'plcc_ka_link_guest_room';

function readDetails(): { name: string; phone: string } {
  try {
    const d = JSON.parse(localStorage.getItem(DETAILS_KEY) || 'null');
    return { name: String(d?.name || ''), phone: String(d?.phone || '') };
  } catch {
    return { name: '', phone: '' };
  }
}

type Phase = 'pick' | 'joining' | 'room' | 'full' | 'ended';

export const GuestLobbyPage: React.FC = () => {
  const [params] = useSearchParams();
  const code = params.get('k') || '';
  const saved = readDetails();
  const [name, setName] = useState(saved.name);
  const [phone, setPhone] = useState(saved.phone);
  const [rooms, setRooms] = useState<GuestRoomChoice[] | null>(null);
  const [roomId, setRoomId] = useState<string>('');
  const [phase, setPhase] = useState<Phase>('pick');
  const [ticket, setTicket] = useState<LobbyTicket | null>(null);
  const [admission, setAdmission] = useState<LobbyAdmission | null>(null);
  const [overflowHref, setOverflowHref] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loadingRooms, setLoadingRooms] = useState(false);

  useEffect(() => {
    document.title = 'PLCC Ka Link · Guest Lobby';
  }, []);

  const loadRooms = useCallback(async () => {
    if (!code) return;
    setLoadingRooms(true);
    try {
      const list = await guestRooms(code);
      setRooms(list);
      setError(null);
      setRoomId((cur) => {
        if (cur && list.some((r) => r.id === cur && r.live)) return cur;
        const live = list.filter((r) => r.live);
        if (live.length === 1) return live[0].id;
        let last = '';
        try {
          last = localStorage.getItem(LAST_ROOM_KEY) || '';
        } catch {
          /* fine */
        }
        return live.find((r) => r.id === last)?.id || live[0]?.id || '';
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load the prayer gatherings.');
    } finally {
      setLoadingRooms(false);
    }
  }, [code]);

  // Gatherings: check now and every 30 s while choosing (so "Live" appears when prayer starts).
  useEffect(() => {
    if (phase !== 'pick') return undefined;
    void loadRooms();
    const t = window.setInterval(() => void loadRooms(), 30_000);
    return () => window.clearInterval(t);
  }, [phase, loadRooms]);

  // Came back after a refresh while in a room: carry on.
  useEffect(() => {
    if (!rooms) return;
    const back = rooms.map((r) => savedTicket(r.id)).find(Boolean);
    if (back && phase === 'pick' && !ticket) {
      setTicket(back);
      setPhase('joining');
    }
  }, [rooms, phase, ticket]);

  // Ask for a pass once a moderator admits the guest.
  useEffect(() => {
    if (phase !== 'joining' || !ticket) return undefined;
    let stop = false;
    let tries = 0;
    let timer = 0;
    const tick = async () => {
      try {
        const st = await lobbyStatus(ticket);
        if (stop) return;
        if (st.status === 'admitted') {
          setAdmission(st);
          setPhase('room');
          return;
        }
        if (st.status === 'full') {
          const of = await findSanctumOverflow(ticket.channelId);
          if (stop) return;
          setOverflowHref(of.available ? overflowMoveHref(of.joinUrl, ticket.name) : null);
          setPhase('full');
          return;
        }
        if (st.status === 'left' || st.status === 'denied') {
          saveTicket(null, ticket.channelId);
          setTicket(null);
          setPhase('ended');
          return;
        }
      } catch (e) {
        if (stop) return;
        if (e instanceof LobbyError && e.status === 404) {
          saveTicket(null, ticket.channelId);
          setTicket(null);
          setPhase('pick');
          setError(e.message);
          return;
        }
        setError(e instanceof Error ? e.message : 'Still connecting…');
      }
      tries += 1;
      if (!stop) timer = window.setTimeout(tick, Math.min(8000, 2000 + tries * 1000));
    };
    void tick();
    return () => {
      stop = true;
      window.clearTimeout(timer);
    };
  }, [phase, ticket]);

  const join = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!roomId) return;
    setError(null);
    setPhase('joining');
    try {
      try {
        localStorage.setItem(DETAILS_KEY, JSON.stringify({ name: name.trim(), phone: phone.trim() }));
        localStorage.setItem(LAST_ROOM_KEY, roomId);
      } catch {
        /* fine */
      }
      const t = await askToJoin(roomId, '', name.trim(), phone.trim(), code);
      saveTicket(t, roomId);
      setTicket(t);
    } catch (err) {
      setPhase('pick');
      setError(err instanceof Error ? err.message : 'Could not join. Please try again.');
    }
  };

  const leave = async () => {
    if (ticket) {
      await leaveLobby(ticket);
      saveTicket(null, ticket.channelId);
    }
    setTicket(null);
    setAdmission(null);
    setPhase('ended');
  };

  if (phase === 'room' && admission && ticket) {
    return (
      <GuestRoom
        admission={admission}
        name={ticket.name}
        onLeave={() => void leave()}
        onDropped={() => {
          setAdmission(null);
          setPhase('joining');
        }}
      />
    );
  }

  const live = (rooms || []).filter((r) => r.live);
  const ready = name.trim().length >= 2 && phone.replace(/\D/g, '').length >= 7 && Boolean(roomId);

  return (
    <main className={kvShell}>
      <KvBrand />
      <div className={kvCard}>
        {!code ? (
          <p className="text-[15px]">This guest link is missing its code. Please ask the person who shared it for the link again.</p>
        ) : phase === 'joining' ? (
          <div className="text-center" role="status" aria-live="polite">
            <Loader2 size={34} className="mx-auto animate-spin text-[#0f3d2c]" aria-hidden />
            <p className="mt-4 text-lg font-extrabold">{ticket ? 'Waiting for a moderator…' : 'Sending your request…'}</p>
            {ticket ? (
              <button type="button" onClick={() => void leave().then(() => setPhase('pick'))} className="mt-3 min-h-[48px] w-full rounded-2xl border border-[#eadfca] font-bold">
                Cancel request
              </button>
            ) : null}
            {error ? <p className="mt-2 text-sm font-semibold text-[#7a5a1c]">{error}</p> : null}
          </div>
        ) : phase === 'full' ? (
          <div className="text-center">
            <p className="text-lg font-extrabold">This prayer room is full right now</p>
            {overflowHref ? (
              <>
                <p className="mt-1 text-sm text-[#3a4640]">You can still hear the prayer in the overflow room.</p>
                <a href={overflowHref} className="mt-5 flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl bg-[#0f3d2c] font-bold text-white">
                  <Headphones size={18} aria-hidden /> Listen in the overflow room
                </a>
              </>
            ) : (
              <p className="mt-1 text-sm text-[#3a4640]">Please try again in a few minutes.</p>
            )}
            <button type="button" onClick={() => void leave().then(() => setPhase('pick'))} className="mt-3 min-h-[48px] w-full rounded-2xl border border-[#eadfca] font-bold">
              Back
            </button>
          </div>
        ) : phase === 'ended' ? (
          <div className="text-center">
            <p className="text-lg font-extrabold">You have left the prayer.</p>
            <p className="mt-1 text-sm text-[#3a4640]">Thank you for praying with PLCC. God bless you 🙏</p>
            <button type="button" onClick={() => setPhase('pick')} className="mt-5 min-h-[48px] w-full rounded-2xl bg-[#0f3d2c] font-bold text-white">
              Join again
            </button>
          </div>
        ) : (
          <form onSubmit={join} className="space-y-4">
            <p className="text-[15px]">
              Use your invitation link to request entry to a prayer gathering. Once a moderator lets you in, you can listen and watch live video when a host turns on their camera.
            </p>
            <label className="block">
              <span className="text-xs font-black uppercase tracking-widest text-[#4a5a52]">Your name</span>
              <input className={kvField} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" maxLength={60} required enterKeyHint="next" />
            </label>
            <label className="block">
              <span className="text-xs font-black uppercase tracking-widest text-[#4a5a52]">Phone number</span>
              <input className={kvField} value={phone} onChange={(e) => setPhone(e.target.value)} type="tel" inputMode="tel" autoComplete="tel" placeholder="+256 7…" maxLength={24} required />
            </label>

            <fieldset>
              <legend className="flex w-full items-center justify-between text-xs font-black uppercase tracking-widest text-[#4a5a52]">
                Prayer gathering
                <button type="button" onClick={() => void loadRooms()} className="flex min-h-[32px] items-center gap-1 normal-case tracking-normal text-[#0f3d2c]" aria-label="Refresh">
                  <RefreshCw size={14} className={loadingRooms ? 'animate-spin' : ''} aria-hidden /> Refresh
                </button>
              </legend>
              {rooms === null ? (
                <p className="mt-2 text-sm text-[#3a4640]">Loading…</p>
              ) : rooms.length === 0 ? (
                <p className="mt-2 text-sm text-[#3a4640]">Ask the host for an invitation link to the specific prayer call.</p>
              ) : (
                <ul className="mt-2 space-y-2">
                  {rooms.map((r) => (
                    <li key={r.id}>
                      <label
                        className={`flex min-h-[56px] cursor-pointer items-center gap-3 rounded-2xl border px-4 ${
                          roomId === r.id ? 'border-[#d9b45e] bg-[#fbf3df]' : 'border-[#eadfca] bg-white'
                        } ${r.live ? '' : 'cursor-not-allowed opacity-60'}`}
                      >
                        <input type="radio" name="room" value={r.id} checked={roomId === r.id} disabled={!r.live} onChange={() => setRoomId(r.id)} className="h-5 w-5 accent-[#0f3d2c]" />
                        <span className="min-w-0 flex-1">
                          <span className="block font-extrabold">{r.name}</span>
                          <span className="block text-sm text-[#3a4640]">
                            {r.live ? (
                              <span className="inline-flex items-center gap-1.5">
                                <span className="h-2 w-2 rounded-full bg-[#1f8a4c]" aria-hidden /> Live
                                {r.count ? (
                                  <>
                                    {' · '}
                                    <Users size={13} aria-hidden /> {r.count} praying
                                  </>
                                ) : null}
                              </span>
                            ) : (
                              'Not praying right now'
                            )}
                          </span>
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
              )}
              {rooms && rooms.length > 0 && live.length === 0 ? (
                <p className="mt-2 text-sm font-semibold text-[#7a5a1c]">No gathering is live right now. This page checks again every 30 seconds.</p>
              ) : null}
            </fieldset>

            {error ? <p className="text-sm font-semibold text-[#9c2a23]" role="alert">{error}</p> : null}
            <button type="submit" disabled={!ready} className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl bg-[#0f3d2c] text-base font-bold text-white disabled:opacity-50">
              <HandHeart size={18} aria-hidden /> Request to join
            </button>
            <p className="text-xs text-[#4a5a52]">Your name and number are shown only to the prayer gathering’s moderators.</p>
          </form>
        )}
      </div>
    </main>
  );
};
