/** Pure "typing…" helpers shared by chat rooms and the call chat (no imports, testable). */
export type TypingPerson = { id: string; name: string };

/** Pure: who is still typing (newest first), never yourself. */
export function activeTypers(
  map: Map<string, { name: string; until: number }>,
  selfId: string | null | undefined,
  now = Date.now()
): TypingPerson[] {
  const out: Array<TypingPerson & { until: number }> = [];
  for (const [id, v] of map) if (id !== selfId && v.until > now) out.push({ id, name: v.name, until: v.until });
  return out.sort((a, b) => b.until - a.until).map(({ id, name }) => ({ id, name }));
}

/** Pure: "Ann is typing…", "Ann and Paul are typing…", "3 people are typing…". */
export function typingLabel(people: TypingPerson[]): string {
  if (!people.length) return '';
  const first = (n: string) => n.split(/\s+/)[0] || n;
  if (people.length === 1) return `${first(people[0].name)} is typing…`;
  if (people.length === 2) return `${first(people[0].name)} and ${first(people[1].name)} are typing…`;
  return `${people.length} people are typing…`;
}

