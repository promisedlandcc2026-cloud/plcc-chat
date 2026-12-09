const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Pure: member ids from a Supabase presence state (keys are member ids). */
export function onlineIdsFromState(state: Record<string, unknown>): Set<string> {
  const out = new Set<string>();
  for (const key of Object.keys(state || {})) {
    const entries = (state as Record<string, unknown[]>)[key];
    if (UUID_RE.test(key) && Array.isArray(entries) && entries.length > 0) out.add(key.toLowerCase());
  }
  return out;
}

