/**
 * Ka Link lobby bridge (Nov 28 2026) → Canaan ka-link-lobby-* routes.
 * Visitors (no sign-in): join, status, leave. Moderators (signed in): invite, list, decide.
 * Only the listed fields go up and come back down.
 */
import { createHash } from 'node:crypto';
import { buildVaultCommunityChatSubUrl, parseVaultApiOrigin } from './vaultOrigin.js';
import { parseBearerAuthorization } from './memberIdentity.js';

export const LOBBY_GUEST = new Set(['ka-link-lobby-join', 'ka-link-lobby-status', 'ka-link-lobby-leave', 'ka-link-guest-rooms']);
/** Signed in (members and moderators; Canaan checks who may do what). */
export const LOBBY_MODERATOR = new Set(['ka-link-lobby-invite', 'ka-link-lobby-list', 'ka-link-lobby-decide', 'ka-link-guest-link', 'ka-link-department-invite']);

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const str = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');

/** Only what each route needs goes to Canaan. */
export function lobbyUpstreamBody(resource, body) {
  const b = body && typeof body === 'object' ? body : {};
  switch (resource) {
    case 'ka-link-department-invite':
      return b.action === 'create'
        ? { action: 'create', scope: 'call', channelId: str(b.channelId, 40) }
        : { action: 'redeem', invite: str(b.invite, 1200) };
    case 'ka-link-lobby-join':
      return { channelId: str(b.channelId, 40), invite: str(b.invite, 80), guestCode: str(b.guestCode, 64), name: str(b.name, 80), phone: str(b.phone, 30) };
    case 'ka-link-guest-rooms':
      return { guestCode: str(b.guestCode, 64) };
    case 'ka-link-guest-link':
      return {};
    case 'ka-link-lobby-status':
    case 'ka-link-lobby-leave':
      return { requestId: str(b.requestId, 40), secret: str(b.secret, 64) };
    case 'ka-link-lobby-invite':
    case 'ka-link-lobby-list':
      return { channelId: str(b.channelId, 40) };
    case 'ka-link-lobby-decide':
      return { channelId: str(b.channelId, 40), requestId: str(b.requestId, 40), decision: b.decision === 'admit' ? 'admit' : 'deny' };
    default:
      return null;
  }
}

/** Only what each route should show comes back. */
export function lobbyDownstreamBody(resource, body) {
  if (!body || typeof body !== 'object') return null;
  const out = { ok: body.ok === true };
  if (typeof body.error === 'string') out.message = body.error.slice(0, 200);
  if (typeof body.code === 'string') out.code = body.code.slice(0, 40);
  switch (resource) {
    case 'ka-link-department-invite':
      if (body.ok === true && typeof body.invite === 'string' && body.invite.length <= 1200) {
        out.invite = body.invite;
      } else if (body.scope === 'room' && UUID_RE.test(String(body.channelId || ''))) {
        out.scope = 'room';
        out.channelId = body.channelId;
      } else if (body.scope === 'call' && typeof body.url === 'string' && /^wss?:\/\//.test(body.url)) {
        out.scope = 'call';
        out.url = str(body.url, 200);
        out.token = str(body.token, 4000);
        out.identity = str(body.identity, 40);
        out.roomName = str(body.roomName, 80);
      }
      break;
    case 'ka-link-lobby-join':
      if (UUID_RE.test(String(body.requestId || ''))) out.requestId = body.requestId;
      if (typeof body.secret === 'string' && body.secret.length <= 64) out.secret = body.secret;
      if (typeof body.roomName === 'string') out.roomName = body.roomName.slice(0, 80);
      break;
    case 'ka-link-lobby-status':
    case 'ka-link-lobby-leave':
      if (['waiting', 'admitted', 'denied', 'left', 'full'].includes(body.status)) out.status = body.status;
      if (body.status === 'admitted') {
        if (typeof body.token === 'string' && body.token.length < 4000) out.token = body.token;
        if (typeof body.url === 'string' && /^wss?:\/\//.test(body.url)) out.url = body.url.slice(0, 200);
        if (typeof body.identity === 'string') out.identity = body.identity.slice(0, 40);
        if (typeof body.roomName === 'string') out.roomName = body.roomName.slice(0, 80);
      }
      break;
    case 'ka-link-guest-rooms':
      out.rooms = Array.isArray(body.rooms)
        ? body.rooms
            .filter((r) => r && UUID_RE.test(String(r.id || '')))
            .slice(0, 20)
            .map((r) => ({ id: r.id, name: str(r.name, 80), key: str(r.key, 30), live: r.live === true, count: Math.max(0, Math.min(999, Number(r.count) || 0)) }))
        : [];
      break;
    case 'ka-link-guest-link':
      if (typeof body.guestCode === 'string') out.guestCode = body.guestCode.slice(0, 64);
      break;
    case 'ka-link-lobby-invite':
      if (typeof body.invite === 'string') out.invite = body.invite.slice(0, 80);
      if (typeof body.expiresAt === 'string') out.expiresAt = body.expiresAt.slice(0, 40);
      break;
    case 'ka-link-lobby-list':
      out.waiting = Array.isArray(body.waiting)
        ? body.waiting
            .filter((w) => w && UUID_RE.test(String(w.id || '')))
            .slice(0, 100)
            .map((w) => ({ id: w.id, name: str(w.name, 60), phone: str(w.phone, 20), waitingSince: str(w.waitingSince, 40) }))
        : [];
      out.guests = Array.isArray(body.guests)
        ? body.guests
            .filter((w) => w && UUID_RE.test(String(w.id || '')))
            .slice(0, 100)
            .map((w) => ({ id: w.id, name: str(w.name, 60), phone: str(w.phone, 20), identity: str(w.identity, 40), waitingSince: str(w.waitingSince, 40) }))
        : [];
      if (body.needsSetup === true) out.needsSetup = true;
      break;
    case 'ka-link-lobby-decide':
      if (body.entry && UUID_RE.test(String(body.entry.id || ''))) {
        out.entry = { id: body.entry.id, name: str(body.entry.name, 60), status: str(body.entry.status, 12) };
      }
      break;
  }
  return out;
}

const buckets = new Map();
/** Per-visitor (by network address) limit on how often the waiting room is asked. */
export function allowLobbyCall(key, now = Date.now(), max = 40, windowMs = 60_000) {
  const k = createHash('sha256').update(String(key || '')).digest('hex').slice(0, 24);
  const stamps = (buckets.get(k) || []).filter((t) => now - t < windowMs);
  if (stamps.length >= max) {
    buckets.set(k, stamps);
    return false;
  }
  stamps.push(now);
  buckets.set(k, stamps);
  if (buckets.size > 5000) buckets.clear();
  return true;
}

function clientAddress(req) {
  const fwd = String(req.headers?.['x-forwarded-for'] || '').split(',')[0].trim();
  return fwd || String(req.headers?.['x-real-ip'] || req.socket?.remoteAddress || 'unknown');
}

/**
 * @returns {Promise<boolean>} true when this was a lobby route (response already sent)
 */
export async function handleLobbyBridge(req, res, { json, parseJsonBody, timeoutMs = 15000 }) {
  const resource = String(req.query?.resource || '');
  const guest = LOBBY_GUEST.has(resource);
  if (!guest && !LOBBY_MODERATOR.has(resource)) return false;

  const method = resource === 'ka-link-lobby-list' ? 'GET_OR_POST' : 'POST';
  if (req.method !== 'POST' && !(method === 'GET_OR_POST' && req.method === 'GET')) {
    res.setHeader('Allow', 'POST');
    json(res, 405, { ok: false, code: 'method_not_allowed', message: 'Only POST is supported.' });
    return true;
  }
  let auth = null;
  if (!guest) {
    auth = parseBearerAuthorization(req.headers?.authorization);
    if (!auth.ok) {
      json(res, 401, { ok: false, code: 'unauthorized', message: 'Please sign in again to continue.' });
      return true;
    }
  } else if (!allowLobbyCall(`${resource === 'ka-link-lobby-join' ? 'join' : 'poll'}:${clientAddress(req)}`, Date.now(), resource === 'ka-link-lobby-join' ? 8 : 60)) {
    json(res, 429, { ok: false, code: 'rate_limited', message: 'Please wait a moment and try again.' });
    return true;
  }

  let raw = {};
  if (req.method === 'POST') {
    const parsed = parseJsonBody(req);
    if (!parsed.ok) {
      json(res, parsed.status, { ok: false, code: parsed.code, message: 'Please try again.' });
      return true;
    }
    raw = parsed.body;
  } else {
    raw = { channelId: req.query?.channelId };
  }
  const upBody = lobbyUpstreamBody(resource, raw);

  const originResult = parseVaultApiOrigin(process.env.VAULT_API_ORIGIN, { allowHttpLocal: process.env.NODE_ENV !== 'production' });
  if (!originResult.ok) {
    json(res, 503, { ok: false, code: 'bridge_unconfigured', message: 'The waiting room is not available right now.' });
    return true;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const headers = { Accept: 'application/json', 'Content-Type': 'application/json' };
    if (auth) headers.Authorization = `Bearer ${auth.token}`;
    const upstream = await fetch(buildVaultCommunityChatSubUrl(originResult.origin, resource), {
      method: 'POST',
      headers,
      body: JSON.stringify(upBody),
      signal: controller.signal,
      redirect: 'error',
    });
    const body = await upstream.json().catch(() => null);
    const down = lobbyDownstreamBody(resource, body) || { ok: false, message: 'The waiting room is busy. Please try again.' };
    const status = upstream.ok ? upstream.status : [400, 401, 403, 404, 409, 429].includes(upstream.status) ? upstream.status : 502;
    json(res, status, down);
  } catch (err) {
    console.error('[community-chat] lobby', resource, err && err.name);
    json(res, 502, { ok: false, code: 'vault_unavailable', message: 'The waiting room is busy. Please try again in a moment.' });
  } finally {
    clearTimeout(timer);
  }
  return true;
}
