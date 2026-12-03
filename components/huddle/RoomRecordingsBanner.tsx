import React, { useCallback, useEffect, useState } from 'react';
import { ChevronDown, ChevronRight, ClipboardList, Loader2, Mic, Pause, Play } from 'lucide-react';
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
 * Dec 3 2026 restyle: lines up with the message column, slim rows, round Play buttons,
 * and the card can be folded to one line (remembered on this device).
 */

const FOLD_KEY = 'plcc_room_recordings_folded_v1';

function readFolded(channelId: string): boolean {
  try {
    const raw = localStorage.getItem(FOLD_KEY);
    return Boolean(raw && (JSON.parse(raw) as Record<string, boolean>)[channelId]);
  } catch {
    return false;
  }
}

function writeFolded(channelId: string, folded: boolean): void {
  try {
    const raw = localStorage.getItem(FOLD_KEY);
    const all = (raw ? JSON.parse(raw) : {}) as Record<string, boolean>;
    if (folded) all[channelId] = true;
    else delete all[channelId];
    localStorage.setItem(FOLD_KEY, JSON.stringify(all));
  } catch {
    /* private mode */
  }
}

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
  const [folded, setFolded] = useState<boolean>(() => readFolded(channelId));

  useEffect(() => {
    setFolded(readFolded(channelId));
  }, [channelId]);

  const toggleFolded = () => {
    setFolded((f) => {
      writeFolded(channelId, !f);
      return !f;
    });
  };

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

  // Empty room: one quiet chip, same entry point as before.
  if (!showExpanded) {
    return (
      <div className="mx-auto mb-3 -mt-1 w-full max-w-3xl" data-testid="room-recordings-banner">
        <button
          type="button"
          onClick={() => setSheetOpen(true)}
          className="inline-flex items-center gap-2 min-h-[36px] px-3.5 rounded-full bg-white border border-[#123527]/10 text-xs font-bold text-[#123527] shadow-sm hover:border-[#C9A35A]/60 transition-colors"
          data-testid="room-recordings-chip"
        >
          <Mic size={13} className="text-[#a8843f]" aria-hidden />
          Recordings
        </button>
        {sheet}
      </div>
    );
  }

  const preview = [...pending, ...ready].slice(0, 2);
  const latest = preview[0];
  const summary = pending.length
    ? 'A recording is getting ready…'
    : latest
      ? `Latest · ${when(latest.startedAt)}${latest.durationSeconds ? ` · ${length(latest.durationSeconds)}` : ''}`
      : hasDraft
        ? 'Minutes ready to post'
        : '';

  return (
    <div className="mx-auto mb-3 -mt-1 w-full max-w-3xl" data-testid="room-recordings-banner">
      <section
        aria-label="Recordings"
        className="overflow-hidden rounded-2xl border border-[#123527]/10 bg-white shadow-[0_1px_2px_rgba(18,53,39,0.06),0_8px_24px_-16px_rgba(18,53,39,0.25)]"
      >
        {/* Header */}
        <div className="flex items-center gap-3 px-3.5 py-2.5">
          <button
            type="button"
            onClick={toggleFolded}
            className="flex min-w-0 flex-1 items-center gap-3 text-left"
            aria-expanded={!folded}
            aria-label={folded ? 'Show recordings' : 'Fold recordings'}
          >
            <span className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#123527] text-[#E8C979]">
              <Mic size={15} aria-hidden />
              {pending.length ? (
                <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-amber-500 ring-2 ring-white animate-pulse" aria-hidden />
              ) : null}
            </span>
            <span className="min-w-0">
              <span className="flex items-center gap-2">
                <span className="text-[15px] font-extrabold leading-tight text-[#123527]">Recordings</span>
                {pending.length ? (
                  <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-800">processing</span>
                ) : ready.length ? (
                  <span className="rounded-full bg-[#123527]/[0.07] px-2 py-0.5 text-[11px] font-bold tabular-nums text-[#123527]/70">{ready.length}</span>
                ) : null}
              </span>
              {summary ? <span className="mt-0.5 block truncate text-xs text-[#123527]/55">{summary}</span> : null}
            </span>
            {folded ? (
              <ChevronRight size={16} className="ml-auto shrink-0 text-[#123527]/40" aria-hidden />
            ) : (
              <ChevronDown size={16} className="ml-auto shrink-0 text-[#123527]/40" aria-hidden />
            )}
          </button>
          <button
            type="button"
            onClick={() => setSheetOpen(true)}
            className="shrink-0 min-h-[34px] rounded-full border border-[#123527]/15 px-3 text-xs font-bold text-[#123527] hover:border-[#C9A35A] hover:bg-[#C9A35A]/10 transition-colors"
            data-testid="room-recordings-chip"
          >
            View all
          </button>
        </div>

        {error ? (
          <p className="border-t border-red-100 bg-red-50 px-3.5 py-2 text-xs font-medium text-red-700" role="alert">
            {error}
          </p>
        ) : null}

        {!folded && preview.length ? (
          <ul className="divide-y divide-[#123527]/[0.06] border-t border-[#123527]/[0.06]">
            {preview.map((rec) => {
              const isPlaying = playing?.id === rec.id;
              return (
                <li key={rec.id} className="px-3.5 py-2">
                  <div className="flex items-center gap-3">
                    <span
                      className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                        rec.status === 'recording' ? 'bg-red-500 animate-pulse' : rec.status === 'processing' ? 'bg-amber-500' : 'bg-[#C9A35A]'
                      }`}
                      aria-hidden
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13px] font-bold text-[#123527]">{when(rec.startedAt)}</p>
                      <p className="text-[11px] text-[#123527]/55">
                        {rec.status === 'recording'
                          ? 'Recording now'
                          : rec.status === 'processing'
                            ? 'Getting ready…'
                            : length(rec.durationSeconds) || 'Audio recording'}
                      </p>
                    </div>
                    {rec.status === 'ready' ? (
                      <button
                        type="button"
                        onClick={() => void play(rec)}
                        disabled={busyId === rec.id}
                        aria-label={isPlaying ? 'Hide player' : `Play recording from ${when(rec.startedAt)}`}
                        className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full pl-2.5 pr-3.5 text-xs font-bold transition-colors disabled:opacity-60 ${
                          isPlaying
                            ? 'bg-[#C9A35A] text-[#123527]'
                            : 'bg-[#123527] text-white hover:bg-[#1d4a37]'
                        }`}
                      >
                        {busyId === rec.id ? (
                          <Loader2 size={14} className="animate-spin" aria-hidden />
                        ) : isPlaying ? (
                          <Pause size={14} aria-hidden />
                        ) : (
                          <Play size={14} className="fill-current" aria-hidden />
                        )}
                        {isPlaying ? 'Hide' : 'Play'}
                      </button>
                    ) : null}
                  </div>
                  {isPlaying ? (
                    <audio src={playing.url} controls autoPlay preload="metadata" className="mt-2 h-10 w-full" />
                  ) : null}
                </li>
              );
            })}
          </ul>
        ) : null}

        {!folded && hasDraft && canModerate ? (
          <div className="flex items-center gap-3 border-t border-[#C9A35A]/25 bg-[#FBF6EA] px-3.5 py-2">
            <ClipboardList size={15} className="shrink-0 text-[#a8843f]" aria-hidden />
            <p className="min-w-0 flex-1 text-xs text-[#123527]/80">
              <span className="font-bold text-[#123527]">
                {draft!.lines.length ? `Minutes ready (${draft!.lines.length} ${draft!.lines.length === 1 ? 'line' : 'lines'})` : 'Minutes note ready'}
              </span>
              {minutesNotice ? <span className="ml-1.5 font-semibold text-[#a8843f]">{minutesNotice}</span> : null}
            </p>
            <button
              type="button"
              onClick={() => void postMinutes()}
              disabled={postingMinutes}
              className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-[#C9A35A] px-3.5 text-xs font-bold text-[#123527] hover:bg-[#d8b46b] disabled:opacity-60"
              data-testid="room-post-minutes"
            >
              {postingMinutes ? <Loader2 size={13} className="animate-spin" aria-hidden /> : null}
              Post
            </button>
          </div>
        ) : null}
      </section>

      {sheet}
    </div>
  );
}
