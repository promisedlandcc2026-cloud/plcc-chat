import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { ConnectionState, DisconnectReason, Room, RoomEvent, Track, type RemoteTrack, type RemoteVideoTrack } from 'livekit-client';
import { Hand, HandHeart, Headphones, Loader2, LogOut, Mic, MicOff, Radio, Users, Volume2 } from 'lucide-react';
import {
  askToJoin,
  leaveLobby,
  lobbyPollDelay,
  lobbyStatus,
  LobbyError,
  saveTicket,
  savedTicket,
  type LobbyAdmission,
  type LobbyTicket,
} from '../lib/lobbyGuestClient';
import {
  huddleMicrophoneFailure,
  huddleMicrophonePublishAllowed,
  mergeHandMetadata,
  micBlockedHelp,
  nextHandNo,
  parseHandNo,
  parseHandRaised,
} from '../lib/huddlePresence';
import { isRunningInstalled } from '../lib/installPrompt';
import { HUDDLE_CONDUCT_TOPIC, parseConductNotice } from '../lib/memberConduct';

/**
 * Ka Link lobby (Nov 28): someone outside PLCC opens a moderator's invite link, types
 * a name and phone number, and waits until a moderator lets them in. Inside they
 * listen and may raise a hand; a moderator's "Let them speak" turns their mic on.
 */
type Phase = 'form' | 'waiting' | 'room' | 'denied' | 'ended' | 'full';

export const kvShell = 'kv-shell min-h-[100dvh] w-full text-[#fbf7ee] flex flex-col items-center px-5 py-8';
export const kvCard = 'kl-light w-full max-w-md rounded-3xl bg-[#fffdf7] text-[#16251f] p-6 shadow-2xl';
export const kvField = 'mt-1.5 w-full min-h-[50px] rounded-2xl border border-[#eadfca] bg-[#f6f1e6] px-4 text-[16px] outline-none focus:border-[#d9b45e]';

export const VisitPrayerRoom: React.FC = () => {
  const { channelId = '' } = useParams();
  const [params] = useSearchParams();
  const invite = params.get('k') || '';
  const [ticket, setTicket] = useState<LobbyTicket | null>(() => savedTicket(channelId));
  const [phase, setPhase] = useState<Phase>(() => (savedTicket(channelId) ? 'waiting' : 'form'));
  const [admission, setAdmission] = useState<LobbyAdmission | null>(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    document.title = 'PLCC Ka Link · Prayer room';
  }, []);

  // Waiting: ask every ~5 seconds until a moderator decides.
  useEffect(() => {
    if (phase !== 'waiting' || !ticket) return undefined;
    let stop = false;
    let timer = 0;
    const tick = async () => {
      try {
        const s = await lobbyStatus(ticket);
        if (stop) return;
        setError(null);
        if (s.status === 'admitted') {
          setAdmission(s);
          setPhase('room');
          return;
        }
        if (s.status === 'denied') {
          saveTicket(null, channelId);
          setPhase('denied');
          return;
        }
        if (s.status === 'left') {
          saveTicket(null, channelId);
          setTicket(null);
          setPhase('form');
          return;
        }
        if (s.status === 'full') setError('The prayer room is full right now. We’ll keep trying.');
      } catch (e) {
        if (stop) return;
        if (e instanceof LobbyError && e.status === 404) {
          saveTicket(null, channelId);
          setTicket(null);
          setPhase('form');
          setError(e.message);
          return;
        }
        setError(e instanceof Error ? e.message : 'Still trying to reach the waiting room…');
      }
      if (!stop) timer = window.setTimeout(tick, lobbyPollDelay(Math.random()));
    };
    void tick();
    return () => {
      stop = true;
      window.clearTimeout(timer);
    };
  }, [phase, ticket, channelId]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const t = await askToJoin(channelId, invite, name.trim(), phone.trim());
      saveTicket(t, channelId);
      setTicket(t);
      setPhase('waiting');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not ask to join.');
    } finally {
      setBusy(false);
    }
  };

  const cancel = async () => {
    if (ticket) await leaveLobby(ticket);
    saveTicket(null, channelId);
    setTicket(null);
    setAdmission(null);
    setPhase('ended');
  };

  const header = (
    <>
      <KvBrand />
      {admission?.roomName || ticket?.roomName ? (
        <p className="kv-room-name-plain">{admission?.roomName || ticket?.roomName}</p>
      ) : null}
    </>
  );

  if (phase === 'room' && admission && ticket) {
    return (
      <GuestRoom
        admission={admission}
        name={ticket.name}
        onLeave={() => void cancel()}
        onDropped={() => {
          setAdmission(null);
          setPhase('waiting'); // asks again; still admitted, so it reconnects with a fresh pass
        }}
      />
    );
  }

  return (
    <main className={kvShell}>
      {header}
      <div className={kvCard}>
        {phase === 'form' ? (
          invite ? (
            <form onSubmit={submit} className="space-y-4">
              <p className="text-[15px]">
                Welcome! Tell us who you are and a moderator will let you into the prayer room.
              </p>
              <label className="block">
                <span className="text-xs font-black uppercase tracking-widest text-[#4a5a52]">Your name</span>
                <input className={kvField} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" maxLength={60} required enterKeyHint="next" />
              </label>
              <label className="block">
                <span className="text-xs font-black uppercase tracking-widest text-[#4a5a52]">Phone number</span>
                <input
                  className={kvField}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  placeholder="+256 7…"
                  maxLength={24}
                  required
                  enterKeyHint="go"
                />
              </label>
              {error ? <p className="text-sm font-semibold text-[#9c2a23]" role="alert">{error}</p> : null}
              <button type="submit" disabled={busy || name.trim().length < 2 || phone.replace(/\D/g, '').length < 7} className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl bg-[#0f3d2c] text-base font-bold text-white disabled:opacity-50">
                {busy ? <Loader2 size={18} className="animate-spin" aria-hidden /> : <HandHeart size={18} aria-hidden />}
                {busy ? 'Asking…' : 'Ask to join'}
              </button>
              <p className="text-xs text-[#4a5a52]">Your name and number are shown only to the prayer room’s moderators.</p>
            </form>
          ) : (
            <p className="text-[15px]">This link is missing its invite code. Please ask the person who sent it for a new link.</p>
          )
        ) : phase === 'waiting' ? (
          <div className="text-center" role="status" aria-live="polite">
            <Loader2 size={34} className="mx-auto animate-spin text-[#0f3d2c]" aria-hidden />
            <p className="mt-4 text-lg font-extrabold">Waiting to be let in…</p>
            <p className="mt-1 text-sm text-[#3a4640]">A moderator will admit you shortly. Keep this page open.</p>
            {error ? <p className="mt-3 text-sm font-semibold text-[#7a5a1c]">{error}</p> : null}
            <button type="button" onClick={() => void cancel()} className="mt-5 min-h-[48px] w-full rounded-2xl border border-[#eadfca] font-bold">
              Cancel
            </button>
          </div>
        ) : phase === 'denied' ? (
          <div className="text-center">
            <p className="text-lg font-extrabold">The moderators couldn’t let you in this time.</p>
            <p className="mt-1 text-sm text-[#3a4640]">Please contact the person who invited you. God bless you 🙏</p>
          </div>
        ) : (
          <div className="text-center">
            <p className="text-lg font-extrabold">You have left the prayer room.</p>
            <p className="mt-1 text-sm text-[#3a4640]">Thank you for praying with PLCC. God bless you 🙏</p>
            {invite ? (
              <button type="button" onClick={() => setPhase('form')} className="mt-5 min-h-[48px] w-full rounded-2xl bg-[#0f3d2c] font-bold text-white">
                Ask to join again
              </button>
            ) : null}
          </div>
        )}
      </div>
    </main>
  );
};

/** Logo, PLCC KA LINK and GUEST ACCESS (Nov 28 mockup). */
export const KvBrand: React.FC = () => (
  <div className="kv-brand">
    <img src="/prayer-room/plcc-logo.png" alt="PLCC" className="kv-logo" />
    <p className="kv-title">PLCC KA LINK</p>
    <p className="kv-sub"><span aria-hidden />GUEST ACCESS<span aria-hidden /></p>
  </div>
);

const WAVE = [3, 5, 8, 12, 18, 24, 30, 24, 18, 14, 9, 6, 4];
const KvWave: React.FC<{ live: boolean; flip?: boolean }> = ({ live, flip }) => (
  <div className={`kv-wave ${live ? 'is-live' : ''} ${flip ? 'is-flip' : ''}`} aria-hidden>
    {WAVE.map((h, n) => (
      <i key={n} style={{ height: `${h * 2}px`, animationDelay: `${(n % 7) * 0.12}s` }} />
    ))}
  </div>
);

/** Listening room for a visitor: hear the prayer, raise a hand, speak when allowed. */
export const GuestRoom: React.FC<{ admission: LobbyAdmission; name: string; onLeave: () => void; onDropped: () => void }> = ({
  admission,
  name,
  onLeave,
  onDropped,
}) => {
  const roomRef = useRef<Room | null>(null);
  const audioBox = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [camera, setCamera] = useState<{ track: RemoteVideoTrack; name: string } | null>(null);
  const leavingRef = useRef(false);
  const [state, setState] = useState<'connecting' | 'connected' | 'reconnecting'>('connecting');
  const [needTap, setNeedTap] = useState(false);
  const [hand, setHand] = useState(false);
  const [canSpeak, setCanSpeak] = useState(false);
  const [micOn, setMicOn] = useState(false);
  const [people, setPeople] = useState(0);
  const [speaking, setSpeaking] = useState<string[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [help, setHelp] = useState<ReturnType<typeof micBlockedHelp> | null>(null);
  /** A moderator let me speak: show the big "Tap to unmute" button until I do. */
  const [askedToSpeak, setAskedToSpeak] = useState(false);
  const droppedRef = useRef(onDropped);
  droppedRef.current = onDropped;
  const leaveRef = useRef(onLeave);
  leaveRef.current = onLeave;

  useEffect(() => {
    const element = videoRef.current;
    if (!camera || !element) return;
    camera.track.attach(element);
    return () => { camera.track.detach(element); };
  }, [camera]);

  useEffect(() => {
    const room = new Room({ adaptiveStream: true, dynacast: true });
    roomRef.current = room;
    leavingRef.current = false;
    setCamera(null);
    const syncCamera = () => {
      const candidates = Array.from(room.remoteParticipants.values()).flatMap((participant) => {
        if (participant.attributes['plcc.role'] !== 'moderator') return [];
        const publication = participant.getTrackPublication(Track.Source.Camera);
        if (!publication || publication.isMuted || publication.videoTrack == null) return [];
        return [{ track: publication.videoTrack, name: participant.name || 'Moderator' }];
      });
      setCamera((current) => {
        const active = candidates.find(({ track }) => track === current?.track) ?? candidates[0];
        return current?.track === active?.track && current?.name === active?.name ? current : active ?? null;
      });
    };
    const sync = () => {
      syncCamera();
      setPeople(room.remoteParticipants.size + 1);
      const local = room.localParticipant;
      setHand(parseHandRaised(local.metadata));
      const allowed = huddleMicrophonePublishAllowed(local.permissions) && local.permissions?.canPublish !== false;
      setCanSpeak(allowed);
      setMicOn(local.isMicrophoneEnabled);
      setNeedTap(!room.canPlaybackAudio);
    };
    room
      .on(RoomEvent.TrackSubscribed, (track: RemoteTrack) => {
        if (track.kind !== Track.Kind.Audio) {
          syncCamera();
          return;
        }
        const el = track.attach();
        audioBox.current?.appendChild(el);
      })
      .on(RoomEvent.TrackUnsubscribed, (track: RemoteTrack) => {
        if (track.kind === Track.Kind.Audio) track.detach().forEach((el) => el.remove());
        else syncCamera();
      })
      .on(RoomEvent.TrackUnpublished, syncCamera)
      .on(RoomEvent.ParticipantAttributesChanged, syncCamera)
      .on(RoomEvent.ParticipantConnected, sync)
      .on(RoomEvent.ParticipantDisconnected, sync)
      .on(RoomEvent.ParticipantMetadataChanged, sync)
      .on(RoomEvent.AudioPlaybackStatusChanged, sync)
      .on(RoomEvent.ParticipantPermissionsChanged, () => {
        const before = canSpeakRef.current;
        sync();
        const now = huddleMicrophonePublishAllowed(room.localParticipant.permissions) && room.localParticipant.permissions?.canPublish !== false;
        if (now && !before) {
          setAskedToSpeak(true);
          try {
            navigator.vibrate?.(200);
          } catch {
            /* fine */
          }
        }
        if (!now && room.localParticipant.isMicrophoneEnabled) void room.localParticipant.setMicrophoneEnabled(false).catch(() => undefined);
      })
      .on(RoomEvent.DataReceived, (payload: Uint8Array, _p: unknown, _k: unknown, topic?: string) => {
        if (topic !== HUDDLE_CONDUCT_TOPIC) return;
        const n = parseConductNotice(payload);
        if (n?.t === 'ask-unmute') {
          sync();
          setAskedToSpeak(true);
        }
        if (n?.t === 'ask-mute' && room.localParticipant.isMicrophoneEnabled) setNotice('A moderator asks you to mute your mic, please.');
      })
      .on(RoomEvent.ActiveSpeakersChanged, (list) => setSpeaking(list.map((p) => p.name || 'Someone').slice(0, 3)))
      .on(RoomEvent.Reconnecting, () => setState('reconnecting'))
      .on(RoomEvent.Reconnected, () => {
        setState('connected');
        sync();
      })
      .on(RoomEvent.Disconnected, (reason?: DisconnectReason) => {
        if (leavingRef.current) return;
        // Removed by a moderator, or the prayer ended: don't sneak back in.
        if (reason === DisconnectReason.PARTICIPANT_REMOVED || reason === DisconnectReason.ROOM_DELETED) {
          leavingRef.current = true;
          leaveRef.current();
          return;
        }
        droppedRef.current();
      })
      .on(RoomEvent.LocalTrackPublished, sync)
      .on(RoomEvent.LocalTrackUnpublished, sync)
      .on(RoomEvent.TrackMuted, sync)
      .on(RoomEvent.TrackUnmuted, sync);
    room
      .connect(admission.url, admission.token, { autoSubscribe: true })
      .then(() => {
        setState('connected');
        sync();
        void room.startAudio().catch(() => undefined);
      })
      .catch(() => {
        if (!leavingRef.current) droppedRef.current();
      });
    return () => {
      leavingRef.current = true;
      void room.disconnect(true);
      roomRef.current = null;
    };
  }, [admission]);

  const canSpeakRef = useRef(canSpeak);
  canSpeakRef.current = canSpeak;

  const tapToHear = async () => {
    const room = roomRef.current;
    await room?.startAudio().catch(() => undefined);
    audioBox.current?.querySelectorAll('audio').forEach((a) => void a.play().catch(() => undefined));
    setNeedTap(Boolean(room && !room.canPlaybackAudio));
  };

  const toggleHand = async () => {
    const room = roomRef.current;
    if (!room || room.state !== ConnectionState.Connected) return;
    const local = room.localParticipant;
    const next = !hand;
    const no = next
      ? parseHandNo(local.metadata) ?? nextHandNo([local.metadata, ...Array.from(room.remoteParticipants.values(), (p: { metadata?: string }) => p.metadata)])
      : null;
    try {
      await local.setMetadata(mergeHandMetadata(local.metadata, next, no));
      setHand(next);
      setNotice(null);
    } catch {
      setNotice('Could not raise your hand. Please try again.');
    }
  };

  const toggleMic = async () => {
    const room = roomRef.current;
    if (!room || !canSpeak) return;
    const next = !room.localParticipant.isMicrophoneEnabled;
    try {
      await room.localParticipant.setMicrophoneEnabled(next);
      setMicOn(room.localParticipant.isMicrophoneEnabled);
      if (room.localParticipant.isMicrophoneEnabled) setAskedToSpeak(false);
      setNotice(null);
      setHelp(null);
    } catch (err) {
      const f = huddleMicrophoneFailure(err);
      setNotice(f.message);
      if (f.reason === 'permission_denied') setHelp(micBlockedHelp(navigator.userAgent, isRunningInstalled()));
    }
  };

  const leave = () => {
    leavingRef.current = true;
    void roomRef.current?.disconnect(true);
    onLeave();
  };

  const live = state === 'connected' && speaking.length > 0;
  return (
    <main className={`${kvShell} kv-room`}>
      <div ref={audioBox} className="hidden" aria-hidden />
      <div className="flex w-full max-w-xl flex-1 flex-col items-center text-center">
        <KvBrand />

        <section className="kv-room-card">
          <span className="kv-room-icon" aria-hidden><Radio size={20} /></span>
          <h1 className="kv-room-title">{admission.roomName}</h1>
          <p className="kv-room-welcome">Welcome, {name}</p>
        </section>

        {camera ? (
          <figure className="mt-4 w-full overflow-hidden rounded-2xl bg-[#0e1512] text-white">
            <video ref={videoRef} autoPlay playsInline muted className="aspect-video w-full object-contain" aria-label={`Live video from ${camera.name}`} />
            <figcaption className="px-3 py-2 text-sm font-semibold">{camera.name}</figcaption>
          </figure>
        ) : (
          <div className="kv-stage" role="status" aria-live="polite">
            <KvWave live={live} />
            <div className={`kv-orb ${live ? 'is-live' : ''}`}>
              {state === 'connected' ? (
                <>
                  <Headphones size={46} strokeWidth={1.8} className="kv-orb-icon" aria-hidden />
                  <span className="kv-orb-label">{speaking.length ? `${speaking[0]} is praying` : 'Listening'}</span>
                </>
              ) : (
                <>
                  <Loader2 size={34} className="animate-spin text-[#f1d58a]" aria-hidden />
                  <span className="kv-orb-label">{state === 'reconnecting' ? 'Reconnecting…' : 'Joining…'}</span>
                </>
              )}
            </div>
            <KvWave live={live} flip />
          </div>
        )}
        <p className="kv-count"><Users size={18} aria-hidden /> {people} in the Prayer Room</p>

        {needTap ? (
          <button type="button" onClick={() => void tapToHear()} className="kv-cta">
            <Volume2 size={20} aria-hidden /> Tap to hear the prayer
          </button>
        ) : null}
        {askedToSpeak && canSpeak && !micOn ? (
          <button type="button" onClick={() => void toggleMic()} className="kv-cta animate-pulse" data-testid="visitor-tap-to-unmute">
            <Mic size={22} aria-hidden /> You can speak — tap to unmute
          </button>
        ) : null}
        {notice ? (
          <p className="kv-banner"><Hand size={18} aria-hidden /> <span>{notice}</span></p>
        ) : hand ? (
          <p className="kv-banner"><Hand size={18} aria-hidden /> <span>Your hand is up. A moderator will invite you to speak.</span></p>
        ) : null}
        {help ? (
          <div className="kl-light mt-4 w-full rounded-2xl bg-[#fffdf7] p-4 text-left text-[#16251f]">
            <p className="font-extrabold">{help.title}</p>
            <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm">
              {help.steps.map((st) => (
                <li key={st}>{st}</li>
              ))}
            </ol>
          </div>
        ) : null}

        <div className="kv-controls">
          <button type="button" onClick={() => void toggleHand()} aria-pressed={hand} className={`kv-btn is-green ${hand ? 'is-on' : ''}`}>
            <Hand size={24} aria-hidden /> <span>{hand ? 'Lower Hand' : 'Raise Hand'}</span>
          </button>
          <button
            type="button"
            onClick={() => void toggleMic()}
            disabled={!canSpeak}
            className={`kv-btn is-dark ${micOn ? 'is-live' : ''}`}
            aria-label={canSpeak ? (micOn ? 'Mute' : 'Unmute') : 'Microphone (a moderator must let you speak)'}
          >
            {micOn ? <Mic size={24} aria-hidden /> : <MicOff size={24} aria-hidden />} <span>{micOn ? 'Mute' : 'Unmute'}</span>
          </button>
          <button type="button" onClick={leave} className="kv-btn is-red">
            <LogOut size={24} aria-hidden /> <span>Leave</span>
          </button>
        </div>
        {!canSpeak && !hand ? <p className="kv-hint">Raise your hand to ask to pray aloud.</p> : null}
      </div>
    </main>
  );
};
