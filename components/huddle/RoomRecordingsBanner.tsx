import React, { useCallback, useEffect, useState } from 'react';
import { ClipboardList, Loader2, Mic } from 'lucide-react';
import {
  listHuddleRecordings,
  sendChatMessage,
  type KaLinkRecording,
} from '../../lib/communityChatClient';
import {
  formatMinutesMessage,
  getMinutesDraft,
  markMinutesPosted,
  type ChannelMinutesDraft,
} from '../../lib/huddleMinutes';
import { HuddleRecordingsSheet } from './HuddleRecordingsSheet';

/**
 * Compact room entry for Ka Link recordings + minutes.
 * Quiet when empty; expands only when there is something to play or post.
 * Dec 3 2026: a small button again (lines up with the message column); Play lives in the
 * full Recordings list it opens.
 */

export function RoomRecordingsBanner({
  channelId,
  roomName,
  canModerate,
  onMinutesPosted,
}: {
  channelId: string;
  roomName?: string;
  canModerate?: boolean;
  onMinutesPosted?: () => void;
}) {
  const [items, setItems] = useState<KaLinkRecording[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [draft, setDraft] = useState<ChannelMinutesDraft | null>(null);
  const [postingMinutes, setPostingMinutes] = useState(false);
  const [minutesNotice, setMinutesNotice] = useState<string | null>(null);
  const load = useCallback(async () => {
    setError(null);
    try {
      const r = await listHuddleRecordings(channelId);
      setItems(r.recordings);
    } catch (e) {
      // Keep prior list if a refresh fails; only clear on first load.
      setItems((prev) => prev ?? []);
      setError(e instanceof Error ? e.message : 'Could not load recordings.');
    }
    setDraft(getMinutesDraft(channelId));
  }, [channelId]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const processing = (items || []).some((r) => r.status === 'recording' || r.status === 'processing');
    if (!processing) return undefined;
    const t = window.setInterval(() => void load(), 15_000);
    return () => window.clearInterval(t);
  }, [items, load]);

  const postMinutes = async () => {
    if (!draft || draft.postedMessageId) return;
    setPostingMinutes(true);
    setMinutesNotice(null);
    try {
      const msg = await sendChatMessage(channelId, formatMinutesMessage(draft));
      markMinutesPosted(channelId, msg.id);
      setDraft(getMinutesDraft(channelId));
      setMinutesNotice('Posted.');
      onMinutesPosted?.();
    } catch (e) {
      setMinutesNotice(e instanceof Error ? e.message : 'Could not post minutes.');
    } finally {
      setPostingMinutes(false);
    }
  };

  const ready = (items || []).filter((r) => r.status === 'ready');
  const pending = (items || []).filter((r) => r.status === 'recording' || r.status === 'processing');
  const hasDraft =
    Boolean(draft) &&
    !draft?.postedMessageId &&
    Boolean(draft?.endedAt || (draft?.lines?.length ?? 0) > 0);

  const sheet = sheetOpen ? (
    <HuddleRecordingsSheet
      channelId={channelId}
      roomName={roomName}
      canDelete={Boolean(canModerate)}
      onClose={() => {
        setSheetOpen(false);
        void load();
      }}
    />
  ) : null;

  // Still loading — stay invisible (chip appears once we know).
  if (items === null) {
    return <div className="mb-2" data-testid="room-recordings-loading" aria-hidden />;
  }

  // Dec 3 2026: back to the small button (as before). Tap it for the full Recordings
  // list with Play; moderators get a second small button to post minutes.
  const count = ready.length;
  const chip =
    'inline-flex items-center gap-2 min-h-[36px] px-3.5 rounded-full bg-white border border-[#123527]/10 text-xs font-bold text-[#123527] shadow-sm hover:border-[#C9A35A]/60 transition-colors disabled:opacity-60';

  return (
    <div className="mx-auto mb-3 -mt-1 w-full max-w-3xl" data-testid="room-recordings-banner">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setSheetOpen(true)}
          className={chip}
          data-testid="room-recordings-chip"
          aria-label={`Recordings${count ? `, ${count}` : ''}${pending.length ? ', one getting ready' : ''}`}
        >
          <span className="relative flex">
            <Mic size={13} className="text-[#a8843f]" aria-hidden />
            {pending.length ? (
              <span className="absolute -right-1 -top-1 h-2 w-2 rounded-full bg-amber-500 ring-2 ring-white animate-pulse" aria-hidden />
            ) : null}
          </span>
          Recordings
          {pending.length ? (
            <span className="rounded-full bg-amber-100 px-1.5 py-px text-[10px] font-bold text-amber-800">getting ready</span>
          ) : count ? (
            <span className="rounded-full bg-[#123527]/[0.07] px-1.5 py-px text-[11px] font-bold tabular-nums text-[#123527]/70">{count}</span>
          ) : null}
        </button>

        {hasDraft && canModerate ? (
          <button
            type="button"
            onClick={() => void postMinutes()}
            disabled={postingMinutes}
            className={`${chip} border-[#C9A35A]/50 bg-[#FBF6EA]`}
            data-testid="room-post-minutes"
            title={draft!.lines.length ? `Minutes ready (${draft!.lines.length} ${draft!.lines.length === 1 ? 'line' : 'lines'})` : 'Minutes note ready'}
          >
            {postingMinutes ? (
              <Loader2 size={13} className="animate-spin text-[#a8843f]" aria-hidden />
            ) : (
              <ClipboardList size={13} className="text-[#a8843f]" aria-hidden />
            )}
            Post minutes
            {draft!.lines.length ? (
              <span className="text-[11px] font-semibold text-[#123527]/60 tabular-nums">{draft!.lines.length}</span>
            ) : null}
          </button>
        ) : null}

        {minutesNotice ? <span className="text-xs font-semibold text-[#a8843f]">{minutesNotice}</span> : null}
      </div>

      {error ? (
        <p className="mt-1.5 text-xs text-red-700" role="alert">
          {error}
        </p>
      ) : null}

      {sheet}
    </div>
  );
}
