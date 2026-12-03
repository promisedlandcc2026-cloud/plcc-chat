import React, { useCallback, useEffect, useState } from 'react';
import { ClipboardList, Loader2, Mic, Play } from 'lucide-react';
import {
  getHuddleRecordingUrl,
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
 */

function when(iso: string | null): string {
  if (!iso) return '';
  return new Date(iso).toLocaleString(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function length(sec: number | null): string {
  if (!sec) return '';
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  return h ? `${h}h ${m}m` : m ? `${m} min` : `${sec}s`;
}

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
  const [playing, setPlaying] = useState<{ id: string; url: string } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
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

  const play = async (rec: KaLinkRecording) => {
    if (playing?.id === rec.id) {
      setPlaying(null);
      return;
    }
    setBusyId(rec.id);
    setError(null);
    try {
      setPlaying({ id: rec.id, url: await getHuddleRecordingUrl(channelId, rec.id) });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not open that recording.');
    } finally {
      setBusyId(null);
    }
  };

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
  const showExpanded = ready.length > 0 || pending.length > 0 || hasDraft;

  // Still loading — stay invisible (chip appears once we know).
  if (items === null) {
    return <div className="mb-2" data-testid="room-recordings-loading" aria-hidden />;
  }

  // Empty room: one quiet chip, same entry point as before.
  if (!showExpanded) {
    return (
      <div className="mb-3 -mt-1" data-testid="room-recordings-banner">
        <button
          type="button"
          onClick={() => setSheetOpen(true)}
          className="inline-flex items-center gap-2 min-h-[36px] px-3 rounded-full bg-white border border-black/10 text-xs font-bold text-burgundy shadow-sm"
          data-testid="room-recordings-chip"
        >
          <span className="w-2 h-2 rounded-full bg-burgundy/40" aria-hidden />
          Recordings
        </button>
        {sheetOpen ? (
          <HuddleRecordingsSheet
            channelId={channelId}
            roomName={roomName}
            canDelete={Boolean(canModerate)}
            onClose={() => {
              setSheetOpen(false);
              void load();
            }}
          />
        ) : null}
      </div>
    );
  }

  const preview = [...pending, ...ready].slice(0, 2);

  return (
    <div className="mb-3 -mt-1" data-testid="room-recordings-banner">
      <div className="rounded-2xl border border-black/10 bg-white shadow-sm overflow-hidden">
        <div className="flex items-center justify-between gap-2 px-3 py-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-burgundy/10 text-burgundy shrink-0">
              <Mic size={14} aria-hidden />
            </span>
            <div className="min-w-0">
              <p className="text-sm font-extrabold text-[#123527] leading-tight">
                Recordings
                {pending.length ? (
                  <span className="ml-1.5 text-[11px] font-bold text-amber-700">processing</span>
                ) : ready.length ? (
                  <span className="ml-1.5 text-[11px] font-semibold text-gray-500">{ready.length}</span>
                ) : null}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSheetOpen(true)}
            className="shrink-0 min-h-[32px] px-2.5 rounded-full text-xs font-bold text-burgundy hover:bg-burgundy/5"
            data-testid="room-recordings-chip"
          >
            All
          </button>
        </div>

        {error ? (
          <p className="px-3 pb-2 text-xs text-red-700" role="alert">
            {error}
          </p>
        ) : null}

        {preview.length ? (
          <ul className="border-t border-black/5">
            {preview.map((rec) => (
              <li key={rec.id} className="px-3 py-2">
                <div className="flex items-center gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold text-[#123527] truncate">{when(rec.startedAt)}</p>
                    <p className="text-[11px] text-gray-500">
                      {rec.status === 'recording'
                        ? '● Recording now'
                        : rec.status === 'processing'
                          ? 'Getting ready…'
                          : length(rec.durationSeconds)}
                    </p>
                  </div>
                  {rec.status === 'ready' ? (
                    <button
                      type="button"
                      onClick={() => void play(rec)}
                      disabled={busyId === rec.id}
                      className="min-h-[32px] px-2.5 rounded-lg bg-burgundy text-white text-xs font-bold inline-flex items-center gap-1 disabled:opacity-60"
                    >
                      {busyId === rec.id ? (
                        <Loader2 size={13} className="animate-spin" aria-hidden />
                      ) : (
                        <Play size={13} aria-hidden />
                      )}
                      {playing?.id === rec.id ? 'Hide' : 'Play'}
                    </button>
                  ) : null}
                </div>
                {playing?.id === rec.id ? (
                  <audio src={playing.url} controls autoPlay preload="metadata" className="mt-2 w-full" />
                ) : null}
              </li>
            ))}
          </ul>
        ) : null}

        {hasDraft && canModerate ? (
          <div className="border-t border-black/5 px-3 py-2 bg-[#f7f4ef] flex items-center gap-2">
            <ClipboardList size={14} className="text-burgundy shrink-0" aria-hidden />
            <p className="min-w-0 flex-1 text-[11px] text-gray-700">
              {draft!.lines.length
                ? `Minutes ready (${draft!.lines.length} lines)`
                : 'Minutes note ready'}
              {minutesNotice ? <span className="ml-1 font-semibold text-burgundy">{minutesNotice}</span> : null}
            </p>
            <button
              type="button"
              onClick={() => void postMinutes()}
              disabled={postingMinutes}
              className="shrink-0 min-h-[32px] px-2.5 rounded-lg bg-burgundy text-white text-xs font-bold inline-flex items-center gap-1 disabled:opacity-60"
              data-testid="room-post-minutes"
            >
              {postingMinutes ? <Loader2 size={13} className="animate-spin" aria-hidden /> : null}
              Post
            </button>
          </div>
        ) : null}
      </div>

      {sheetOpen ? (
        <HuddleRecordingsSheet
          channelId={channelId}
          roomName={roomName}
          canDelete={Boolean(canModerate)}
          onClose={() => {
            setSheetOpen(false);
            void load();
          }}
        />
      ) : null}
    </div>
  );
}
