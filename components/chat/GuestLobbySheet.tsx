import React, { useState } from 'react';
import { Check, Copy, DoorOpen, Hand, Headphones, Loader2, Share2, X } from 'lucide-react';
import { fetchGuestLobbyUrl } from '../../lib/communityChatClient';

/**
 * Guest Lobby (Nov 28 evening): share one link with people outside PLCC. A moderator admits them
 * to the prayer gathering and can let them speak when they raise a hand.
 */
export const GuestLobbySheet: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const [link, setLink] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const get = async () => {
    setBusy(true);
    setError(null);
    try {
      setLink(await fetchGuestLobbyUrl());
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not get the guest link.');
    } finally {
      setBusy(false);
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
    const text = 'Pray with us at Promised Land Christian Center (PLCC Ka Link). Tap the link, type your name and phone number, and request to join a prayer gathering:';
    try {
      if (navigator.share) await navigator.share({ title: 'PLCC Guest Lobby', text, url: link });
      else await copy();
    } catch {
      /* closed the share sheet */
    }
  };

  return (
    <div className="fixed inset-0 z-[620] flex items-end justify-center bg-black/55 sm:items-center sm:p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Guest Lobby"
        className="kl-light max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-[#fffdf7] p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] text-[#16251f] shadow-2xl sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
        data-testid="guest-lobby-sheet"
      >
        <div className="flex items-center justify-between gap-3">
          <h2 className="flex items-center gap-2.5 text-lg font-extrabold">
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#0f3d2c] text-[#f1d58a]">
              <DoorOpen size={16} aria-hidden />
            </span>
            Guest Lobby
          </h2>
          <button type="button" onClick={onClose} aria-label="Close" className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full hover:bg-black/5">
            <X size={18} aria-hidden />
          </button>
        </div>
        <p className="mt-2 text-[15px] text-[#3a4640]">For friends and family outside PLCC. Share one link; it works for every prayer gathering.</p>

        <ol className="mt-4 space-y-3">
          <li className="flex gap-3">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#f1d58a] text-xs font-black">1</span>
            <span className="text-[15px]">They open the link, type their name and phone number and pick the live gathering.</span>
          </li>
          <li className="flex gap-3">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#f1d58a] text-xs font-black">2</span>
            <span className="flex flex-1 items-start gap-1.5 text-[15px]"><Headphones size={16} className="mt-0.5 shrink-0 text-[#0f3d2c]" aria-hidden /> A moderator admits them. They can then listen and watch live video.</span>
          </li>
          <li className="flex gap-3">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#f1d58a] text-xs font-black">3</span>
            <span className="flex flex-1 items-start gap-1.5 text-[15px]"><Hand size={16} className="mt-0.5 shrink-0 text-[#0f3d2c]" aria-hidden /> To pray aloud they raise a hand, and a moderator taps “Let them speak”.</span>
          </li>
        </ol>

        <div className="mt-5 rounded-2xl bg-[#f6f1e6] p-4">
          {link ? (
            <>
              <p className="break-all rounded-xl bg-white px-3 py-2 text-xs font-semibold">{link}</p>
              <div className="mt-2 flex gap-2">
                <button type="button" onClick={() => void copy()} className="flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-[#d9b86a] bg-white text-sm font-bold">
                  {copied ? <Check size={16} aria-hidden /> : <Copy size={16} aria-hidden />} {copied ? 'Copied' : 'Copy'}
                </button>
                <button type="button" onClick={() => void share()} className="flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#0f3d2c] text-sm font-bold text-white">
                  <Share2 size={16} aria-hidden /> Share
                </button>
              </div>
              <p className="mt-2 text-xs text-[#4a5a52]">The link doesn’t expire, so it’s fine to post on WhatsApp or Facebook.</p>
            </>
          ) : (
            <button type="button" onClick={() => void get()} disabled={busy} className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#0f3d2c] font-bold text-white disabled:opacity-50">
              {busy ? <Loader2 size={16} className="animate-spin" aria-hidden /> : <Share2 size={16} aria-hidden />} Get the guest link
            </button>
          )}
        </div>
        {error ? <p className="mt-3 text-sm font-semibold text-[#9c2a23]" role="alert">{error}</p> : null}
      </div>
    </div>
  );
};
