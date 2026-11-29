import React, { useState } from 'react';
import { Check, Copy, DoorOpen, Loader2, Share2, X } from 'lucide-react';
import { createLobbyInvite, decideLobbyEntry, lobbyInviteUrl, type LobbyGuest, type LobbyWaiting } from '../../lib/communityChatClient';

/** "5 min" since the visitor asked to join. */
export function waitedLabel(since: string, now = Date.now()): string {
  const ms = now - Date.parse(since);
  if (!Number.isFinite(ms) || ms < 60_000) return 'just now';
  const min = Math.round(ms / 60_000);
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${min % 60} min`;
}

/**
 * Ka Link lobby for moderators (Nov 28): invite people outside PLCC with a link,
 * then let each one in (listening, hand raise) or turn them away.
 */
export const HuddleLobbySheet: React.FC<{
  channelId: string;
  roomName: string;
  waiting: LobbyWaiting[];
  /** Guests in the room right now (Guest Lobby or let in), for greeters. */
  guestsHere?: LobbyGuest[];
  needsSetup: boolean;
  onChanged: () => void;
  onClose: () => void;
}> = ({ channelId, roomName, waiting, guestsHere = [], needsSetup, onChanged, onClose }) => {
  const [link, setLink] = useState<string | null>(null);
  const [linkBusy, setLinkBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [done, setDone] = useState<Record<string, 'admit' | 'deny'>>({});
  const [error, setError] = useState<string | null>(null);

  const makeLink = async () => {
    setLinkBusy(true);
    setError(null);
    try {
      const { invite } = await createLobbyInvite(channelId);
      setLink(lobbyInviteUrl(channelId, invite));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not make an invite link.');
    } finally {
      setLinkBusy(false);
    }
  };
  const copy = async () => {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setError('Could not copy. Press and hold the link to copy it.');
    }
  };
  const share = async () => {
    if (!link) return;
    const text = `Join us in prayer — ${roomName} (PLCC Ka Link). Tap the link, type your name and phone number, and a moderator will let you in:`;
    try {
      if (navigator.share) await navigator.share({ title: 'PLCC prayer room', text, url: link });
      else await copy();
    } catch {
      /* closed the share sheet */
    }
  };
  const decide = async (id: string, decision: 'admit' | 'deny') => {
    setBusyId(id);
    setError(null);
    try {
      await decideLobbyEntry(channelId, id, decision);
      setDone((d) => ({ ...d, [id]: decision }));
      onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Please try again.');
      onChanged();
    } finally {
      setBusyId(null);
    }
  };

  const list = waiting.filter((w) => !done[w.id]);

  return (
    <div className="fixed inset-0 z-[620] flex items-end justify-center bg-black/55 sm:items-center sm:p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Lobby"
        className="kl-light max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-[#fffdf7] p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] text-[#16251f] shadow-2xl sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
        data-testid="ka-link-lobby-sheet"
      >
        <div className="flex items-center justify-between gap-3">
          <h2 className="flex items-center gap-2.5 text-lg font-extrabold">
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#0f3d2c] text-[#f1d58a]">
              <DoorOpen size={15} aria-hidden />
            </span>
            Lobby · visitors
          </h2>
          <button type="button" onClick={onClose} aria-label="Close" className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full hover:bg-black/5">
            <X size={18} aria-hidden />
          </button>
        </div>

        {needsSetup ? (
          <p className="mt-3 rounded-2xl bg-[#fbf3df] px-4 py-3 text-sm font-semibold">The lobby isn’t set up on the church server yet.</p>
        ) : null}

        <section className="mt-4">
          <p className="text-xs font-black uppercase tracking-widest text-[#4a5a52]">Waiting ({list.length})</p>
          {list.length === 0 ? (
            <p className="mt-2 text-sm text-[#3a4640]">Nobody is waiting. Visitors you invite show up here.</p>
          ) : (
            <ul className="mt-2 space-y-2">
              {list.map((w) => (
                <li key={w.id} className="rounded-2xl border border-[#eadfca] bg-white px-4 py-3" data-testid="ka-link-lobby-entry">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate font-extrabold">{w.name}</p>
                      <p className="text-sm text-[#3a4640]">
                        <a href={`tel:${w.phone}`} className="underline">{w.phone}</a> · waiting {waitedLabel(w.waitingSince)}
                      </p>
                    </div>
                  </div>
                  <div className="mt-2.5 flex gap-2">
                    <button type="button" disabled={busyId === w.id} onClick={() => void decide(w.id, 'deny')} className="min-h-[44px] flex-1 rounded-xl border border-[#eadfca] text-sm font-bold disabled:opacity-50">
                      Not now
                    </button>
                    <button type="button" disabled={busyId === w.id} onClick={() => void decide(w.id, 'admit')} className="flex min-h-[44px] flex-[2] items-center justify-center gap-1.5 rounded-xl bg-[#0f3d2c] text-sm font-bold text-white disabled:opacity-50">
                      {busyId === w.id ? <Loader2 size={16} className="animate-spin" aria-hidden /> : <Check size={16} aria-hidden />} Let in
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        {guestsHere.length ? (
          <section className="mt-5">
            <p className="text-xs font-black uppercase tracking-widest text-[#4a5a52]">Guests here now ({guestsHere.length})</p>
            <ul className="mt-2 divide-y divide-[#eadfca] rounded-2xl border border-[#eadfca] bg-white">
              {guestsHere.map((g) => (
                <li key={g.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
                  <span className="min-w-0 truncate font-bold">{g.name}</span>
                  <a href={`tel:${g.phone}`} className="shrink-0 text-sm underline">{g.phone}</a>
                </li>
              ))}
            </ul>
            <p className="mt-1.5 text-xs text-[#4a5a52]">To let a guest pray aloud, tap their name in People, then “Let them speak”.</p>
          </section>
        ) : null}

        <section className="mt-5 rounded-2xl bg-[#f6f1e6] p-4">
          <p className="font-extrabold">Invite someone outside PLCC</p>
          <p className="mt-1 text-sm text-[#3a4640]">
            Send this link. They type their name and phone number and wait here until you let them in. They can listen and raise a hand; use “Let them speak” to give them the mic. The link works for 24 hours.
          </p>
          {link ? (
            <>
              <p className="mt-3 break-all rounded-xl bg-white px-3 py-2 text-xs font-semibold">{link}</p>
              <div className="mt-2 flex gap-2">
                <button type="button" onClick={() => void copy()} className="flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-[#d9b86a] bg-white text-sm font-bold">
                  {copied ? <Check size={16} aria-hidden /> : <Copy size={16} aria-hidden />} {copied ? 'Copied' : 'Copy'}
                </button>
                <button type="button" onClick={() => void share()} className="flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#0f3d2c] text-sm font-bold text-white">
                  <Share2 size={16} aria-hidden /> Share
                </button>
              </div>
            </>
          ) : (
            <button type="button" onClick={() => void makeLink()} disabled={linkBusy} className="mt-3 flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#0f3d2c] font-bold text-white disabled:opacity-50">
              {linkBusy ? <Loader2 size={16} className="animate-spin" aria-hidden /> : <Share2 size={16} aria-hidden />} Get invite link
            </button>
          )}
        </section>
        {error ? <p className="mt-3 text-sm font-semibold text-[#9c2a23]" role="alert">{error}</p> : null}
      </div>
    </div>
  );
};
