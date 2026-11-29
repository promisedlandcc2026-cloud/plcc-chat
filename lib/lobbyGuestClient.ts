/**
 * Visitor side of the Ka Link lobby — no sign-in. The request secret lives only on this
 * phone (sessionStorage), so a refresh keeps the visitor's place in the waiting room.
 */
export type LobbyAdmission = { token: string; url: string; identity: string; roomName: string };
export type LobbyState =
  | { status: 'waiting' }
  | { status: 'denied' | 'left' | 'full' }
  | ({ status: 'admitted' } & LobbyAdmission);
export type LobbyTicket = { channelId: string; requestId: string; secret: string; name: string; roomName: string };

export class LobbyError extends Error {
  constructor(message: string, public status: number, public code?: string) {
    super(message);
  }
}

async function post<T>(resource: string, body: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api/community-chat?resource=${resource}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch {
    throw new LobbyError('No connection. Check your internet and try again.', 0);
  }
  const data = (await res.json().catch(() => ({}))) as any;
  if (!res.ok || data?.ok !== true) {
    throw new LobbyError(typeof data?.message === 'string' ? data.message : 'The waiting room is busy. Please try again.', res.status, data?.code);
  }
  return data as T;
}

const KEY = (channelId: string) => `plcc_ka_link_lobby_${channelId}`;

export function savedTicket(channelId: string): LobbyTicket | null {
  try {
    const t = JSON.parse(sessionStorage.getItem(KEY(channelId)) || 'null');
    return t && t.requestId && t.secret ? (t as LobbyTicket) : null;
  } catch {
    return null;
  }
}
export function saveTicket(t: LobbyTicket | null, channelId: string) {
  try {
    if (t) sessionStorage.setItem(KEY(channelId), JSON.stringify(t));
    else sessionStorage.removeItem(KEY(channelId));
  } catch {
    /* private mode: fine */
  }
}

export type GuestRoomChoice = { id: string; name: string; key: string; live: boolean; count: number };

/** Guest Lobby: the prayer gatherings a guest may join, live ones first. */
export async function guestRooms(guestCode: string): Promise<GuestRoomChoice[]> {
  const d = await post<{ rooms?: GuestRoomChoice[] }>('ka-link-guest-rooms', { guestCode });
  return Array.isArray(d.rooms) ? d.rooms : [];
}

/** invite: a moderator's room link (wait to be let in). guestCode: the Guest Lobby (listen at once). */
export async function askToJoin(channelId: string, invite: string, name: string, phone: string, guestCode = ''): Promise<LobbyTicket> {
  const d = await post<{ requestId: string; secret: string; roomName?: string }>(
    'ka-link-lobby-join',
    guestCode && !invite ? { channelId, guestCode, name, phone } : { channelId, invite, name, phone }
  );
  return { channelId, requestId: d.requestId, secret: d.secret, name, roomName: d.roomName || 'PLCC prayer room' };
}

export async function lobbyStatus(t: LobbyTicket): Promise<LobbyState> {
  const d = await post<any>('ka-link-lobby-status', { requestId: t.requestId, secret: t.secret });
  if (d.status === 'admitted' && d.token && d.url) {
    return { status: 'admitted', token: d.token, url: d.url, identity: d.identity || '', roomName: d.roomName || t.roomName };
  }
  if (d.status === 'denied' || d.status === 'left' || d.status === 'full') return { status: d.status };
  return { status: 'waiting' };
}

export async function leaveLobby(t: LobbyTicket): Promise<void> {
  await post('ka-link-lobby-leave', { requestId: t.requestId, secret: t.secret }).catch(() => undefined);
}

/** Poll every ~5 s, spread so many visitors don't all ask at once. */
export function lobbyPollDelay(random: number): number {
  return 4000 + Math.round(Math.max(0, Math.min(1, random)) * 2000);
}
