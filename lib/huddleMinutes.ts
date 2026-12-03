/**
 * Ka Link session minutes (Nov 2026).
 *
 * While a room is being recorded, final caption lines are kept as a transcript.
 * When recording stops, moderators can post those minutes into the same chat
 * room so they show under the Recordings banner for everyone.
 *
 * Transcripts are stored per channel in localStorage as a short buffer until
 * posted (or until the next recording overwrites them).
 */

export type MinuteLine = {
  at: number;
  name: string;
  text: string;
};

export type ChannelMinutesDraft = {
  channelId: string;
  roomName: string | null;
  startedAt: number;
  endedAt: number | null;
  lines: MinuteLine[];
  /** Set after the draft is posted to chat. */
  postedMessageId?: string | null;
};

const KEY = 'plcc_ka_link_minutes_v1';
const MAX_LINES = 400;
const MAX_CHANNELS = 12;

type Store = Record<string, ChannelMinutesDraft>;

function readStore(): Store {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Store;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeStore(store: Store): void {
  try {
    const ids = Object.keys(store);
    if (ids.length > MAX_CHANNELS) {
      const sorted = ids
        .map((id) => ({ id, at: store[id]?.endedAt || store[id]?.startedAt || 0 }))
        .sort((a, b) => a.at - b.at);
      for (const { id } of sorted.slice(0, ids.length - MAX_CHANNELS)) delete store[id];
    }
    localStorage.setItem(KEY, JSON.stringify(store));
  } catch {
    /* private mode / quota */
  }
}

/** Start (or reset) a minutes draft when recording begins. */
export function beginMinutesDraft(channelId: string, roomName?: string | null): void {
  const store = readStore();
  store[channelId] = {
    channelId,
    roomName: roomName || null,
    startedAt: Date.now(),
    endedAt: null,
    lines: [],
    postedMessageId: null,
  };
  writeStore(store);
}

/** Append a finished caption line while recording. */
export function appendMinuteLine(channelId: string, line: { name: string; text: string }): void {
  const text = String(line.text || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 280);
  if (!text) return;
  const store = readStore();
  const draft = store[channelId];
  if (!draft || draft.endedAt) return;
  const name = String(line.name || 'Someone').trim().slice(0, 80) || 'Someone';
  const last = draft.lines[draft.lines.length - 1];
  // Merge consecutive lines from the same speaker.
  if (last && last.name === name && Date.now() - last.at < 12_000) {
    last.text = `${last.text} ${text}`.slice(0, 500);
    last.at = Date.now();
  } else {
    draft.lines.push({ at: Date.now(), name, text });
    if (draft.lines.length > MAX_LINES) draft.lines = draft.lines.slice(-MAX_LINES);
  }
  writeStore(store);
}

/** Mark the draft finished when recording stops. */
export function endMinutesDraft(channelId: string): ChannelMinutesDraft | null {
  const store = readStore();
  const draft = store[channelId];
  if (!draft) return null;
  draft.endedAt = Date.now();
  writeStore(store);
  return draft;
}

export function getMinutesDraft(channelId: string): ChannelMinutesDraft | null {
  const store = readStore();
  return store[channelId] || null;
}

export function markMinutesPosted(channelId: string, messageId: string): void {
  const store = readStore();
  const draft = store[channelId];
  if (!draft) return;
  draft.postedMessageId = messageId;
  writeStore(store);
}

function clock(ms: number): string {
  return new Date(ms).toLocaleString(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });
}

/**
 * Build the chat message body for session minutes.
 * Prefix is stable so the room can recognize minutes messages.
 */
export const MINUTES_MESSAGE_PREFIX = '📝 Ka Link minutes';

export function formatMinutesMessage(draft: ChannelMinutesDraft): string {
  const room = draft.roomName ? ` · ${draft.roomName}` : '';
  const when = clock(draft.startedAt);
  const durationMin =
    draft.endedAt && draft.endedAt > draft.startedAt
      ? Math.max(1, Math.round((draft.endedAt - draft.startedAt) / 60_000))
      : null;
  const header = `${MINUTES_MESSAGE_PREFIX}${room}\n${when}${durationMin ? ` · about ${durationMin} min` : ''}`;
  if (!draft.lines.length) {
    return `${header}\n\n(No live captions were captured on this device during the recording. Open Recordings to play the audio.)`;
  }
  const body = draft.lines
    .map((l) => `• ${l.name}: ${l.text}`)
    .join('\n')
    .slice(0, 3500);
  return `${header}\n\n${body}`;
}

export function isMinutesMessage(content: string): boolean {
  return String(content || '').startsWith(MINUTES_MESSAGE_PREFIX);
}
