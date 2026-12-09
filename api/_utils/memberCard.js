/**
 * Ka Link member snapshot (Dec 9, 2026): sanitize Canaan's public member card
 * before it reaches the phone. Only church-public fields pass through.
 */
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const clip = (v, n) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, n) : '');
const https = (v) => (typeof v === 'string' && /^https:\/\/[^\s"'<>]+$/i.test(v) && v.length <= 1000 ? v : null);

export function sanitizeMemberCard(raw) {
  const m = raw && typeof raw === 'object' ? raw : null;
  if (!m || !UUID_RE.test(String(m.id || ''))) return null;
  const departments = (Array.isArray(m.departments) ? m.departments : [])
    .map((d) => ({ name: clip(d?.name, 60), role: clip(d?.role, 40) || null }))
    .filter((d) => d.name)
    .slice(0, 8);
  const ministries = (Array.isArray(m.ministries) ? m.ministries : []).map((x) => clip(x, 60)).filter(Boolean).slice(0, 8);
  const joined = typeof m.joinedOn === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(m.joinedOn) ? m.joinedOn : null;
  return {
    id: String(m.id),
    name: clip(m.name, 80) || 'PLCC member',
    avatarUrl: https(m.avatarUrl),
    coverUrl: https(m.coverUrl),
    badge: clip(m.badge, 30) || null,
    title: clip(m.title, 60) || null,
    bio: clip(m.bio, 500) || null,
    departments,
    ministries,
    joinedOn: joined,
    isSelf: m.isSelf === true,
  };
}
