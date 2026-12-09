import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronRight, Loader2, MessageCircle, X } from 'lucide-react';
import { Portal } from '../chat/Portal';
import { CommunityChatError } from '../../lib/communityChatTypes';
import {
  cachedMemberCard,
  fetchMemberCard,
  openDirectMessage,
  type MemberCard,
} from '../../lib/communityChatClient';
import { OnlineDot, OnlineLabel } from './OnlineDot';

export type MemberCardSeed = { id: string; name?: string | null; avatarUrl?: string | null };

/** "Member since 2019" from yyyy-mm-dd. */
export function memberSinceLabel(joinedOn: string | null): string | null {
  if (!joinedOn) return null;
  const y = Number(joinedOn.slice(0, 4));
  return y > 1900 && y < 3000 ? `Member since ${y}` : null;
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] || '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase() || '•';
}

export const MemberAvatar: React.FC<{
  id: string;
  name: string;
  url: string | null | undefined;
  size: number;
  ring?: boolean;
}> = ({ id, name, url, size, ring }) => {
  const [broken, setBroken] = useState(false);
  return (
    <span
      className={`relative inline-flex shrink-0 ${ring ? 'rounded-full ring-4 ring-[#F7EFDD] shadow-md' : ''}`}
      style={{ width: size, height: size }}
    >
      {url && !broken ? (
        <img
          src={url}
          alt=""
          referrerPolicy="no-referrer"
          loading="lazy"
          onError={() => setBroken(true)}
          className="h-full w-full rounded-full object-cover bg-[#e9e2cf]"
        />
      ) : (
        <span
          className="grid h-full w-full place-items-center rounded-full bg-[#1d372c] font-bold text-[#f3d98b]"
          style={{ fontSize: Math.round(size * 0.36) }}
          aria-hidden
        >
          {initials(name)}
        </span>
      )}
      <OnlineDot userId={id} corner size={Math.max(10, Math.round(size * 0.2))} />
    </span>
  );
};

/** Hook: load a member card with an instant first paint from what we already know. */
export function useMemberCard(seed: MemberCardSeed | null) {
  const [card, setCard] = useState<MemberCard | null>(() => (seed ? cachedMemberCard(seed.id) : null));
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const id = seed?.id || '';
  useEffect(() => {
    if (!id) return;
    let alive = true;
    setError(null);
    setCard(cachedMemberCard(id));
    setLoading(true);
    fetchMemberCard(id)
      .then((c) => alive && setCard(c))
      .catch((err) => alive && setError(err instanceof Error ? err.message : 'Could not load this profile.'))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [id]);
  return { card, error, loading };
}

export function useStartDm() {
  const navigate = useNavigate();
  const [opening, setOpening] = useState(false);
  const [dmError, setDmError] = useState<string | null>(null);
  const start = async (id: string, name: string, before?: () => void) => {
    if (opening) return;
    setOpening(true);
    setDmError(null);
    try {
      const { channel } = await openDirectMessage(id);
      before?.();
      navigate(`/community/chat/${channel.id}?tab=messages`, { state: { partnerName: name, isDm: true } });
    } catch (err) {
      setDmError(err instanceof CommunityChatError ? err.message : 'Could not open that conversation. Please try again.');
    } finally {
      setOpening(false);
    }
  };
  return { start, opening, dmError };
}

/**
 * Tap a name in a Ka Link room or call → this snapshot (Dec 9, 2026).
 * "View full profile" opens the longer page; it never shows phone, email or birthday.
 */
export const MemberCardSheet: React.FC<{ seed: MemberCardSeed; onClose: () => void }> = ({ seed, onClose }) => {
  const navigate = useNavigate();
  const { card, error, loading } = useMemberCard(seed);
  const { start, opening, dmError } = useStartDm();
  const name = card?.name || seed.name || 'PLCC member';
  const avatar = card?.avatarUrl ?? seed.avatarUrl ?? null;
  const since = memberSinceLabel(card?.joinedOn ?? null);
  const groups = card ? [...card.departments.map((d) => d.name), ...card.ministries] : [];

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const openFull = () => {
    onClose();
    navigate(`/member/${seed.id}`, { state: { seed: { id: seed.id, name, avatarUrl: avatar } } });
  };

  return (
    <Portal>
      <div
        className="fixed inset-0 z-[640] flex items-end justify-center bg-black/45 sm:items-center sm:p-4"
        onClick={onClose}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`About ${name}`}
          onClick={(e) => e.stopPropagation()}
          className="ka-card-in ka-profile-card w-full max-w-[440px] max-h-[92dvh] overflow-y-auto overflow-x-hidden rounded-t-3xl bg-white text-[#1A1A1A] shadow-2xl sm:rounded-3xl pb-[max(1rem,env(safe-area-inset-bottom))]"
        >
          <div className="relative h-32 overflow-hidden bg-gradient-to-br from-[#022716] via-[#1d372c] to-[#3d5a2a]">
            {card?.coverUrl ? (
              <img src={card.coverUrl} alt="" referrerPolicy="no-referrer" className="absolute inset-0 h-full w-full object-cover object-center" />
            ) : null}
            {/* Soft shade so the close button and photo always stand out, whatever the cover. */}
            <span className="absolute inset-0 bg-gradient-to-b from-black/35 via-transparent to-black/25" aria-hidden />
            <span className="absolute left-1/2 top-2 h-1 w-10 -translate-x-1/2 rounded-full bg-white/70 sm:hidden" aria-hidden />
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="absolute right-3 top-3 grid h-10 w-10 place-items-center rounded-full bg-black/45 text-white"
            >
              <X size={20} />
            </button>
          </div>

          <div className="px-5">
            <div className="relative -mt-10 flex items-end gap-3">
              <MemberAvatar id={seed.id} name={name} url={avatar} size={72} ring />
              {loading && !card ? <Loader2 size={18} className="mb-2 animate-spin text-gray-400" aria-label="Loading" /> : null}
            </div>

            <div className="mt-2 flex flex-wrap items-center gap-2">
              <h2 className="text-xl font-bold leading-tight">{name}</h2>
              {card?.badge ? (
                <span className="rounded-full bg-[#C9A35A]/20 px-2 py-0.5 text-xs font-bold text-[#7a5a17]">{card.badge}</span>
              ) : null}
            </div>
            {card?.title && card.title !== card.badge ? <p className="text-sm text-gray-600">{card.title}</p> : null}
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
              <OnlineLabel userId={seed.id} />
              {since ? <span className="text-xs text-gray-500">{since}</span> : null}
            </div>

            {card?.bio ? <p className="mt-3 line-clamp-3 text-sm text-gray-700">{card.bio}</p> : null}

            {groups.length ? (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {groups.slice(0, 4).map((g) => (
                  <span key={g} className="rounded-full border border-[#1d372c]/15 bg-white px-2.5 py-1 text-xs font-medium text-[#1d372c]">
                    {g}
                  </span>
                ))}
                {groups.length > 4 ? <span className="px-1 py-1 text-xs text-gray-500">+{groups.length - 4} more</span> : null}
              </div>
            ) : null}

            {error && !card ? <p className="mt-3 text-sm text-red-700">{error}</p> : null}
            {dmError ? <p className="mt-3 text-sm text-red-700">{dmError}</p> : null}

            <div className="mt-4 flex gap-2">
              {!card?.isSelf ? (
                <button
                  type="button"
                  onClick={() => void start(seed.id, name, onClose)}
                  disabled={opening}
                  className="flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl border border-[#1d372c]/20 bg-white font-bold text-[#1d372c] disabled:opacity-60"
                >
                  {opening ? <Loader2 size={18} className="animate-spin" /> : <MessageCircle size={18} />} Message
                </button>
              ) : null}
              <button
                type="button"
                onClick={openFull}
                className="flex min-h-[48px] flex-1 items-center justify-center gap-1 rounded-xl bg-[#C9A35A] font-bold text-[#1A1A1A]"
              >
                View full profile <ChevronRight size={18} />
              </button>
            </div>
          </div>
        </div>
      </div>
    </Portal>
  );
};
