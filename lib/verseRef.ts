/**
 * "John 3:16", "jn 3 16-18", "1 Cor 13:4", "Yokaana 3:16" → book id + chapter + verses.
 * Books are matched against the open Bible's own names (Luganda too) and the English names.
 */

export type VerseRefBook = { id: string; name: string; numberOfChapters?: number };
export type VerseRef = { book: string; chapter: number; from: number | null; to: number | null };

const ENGLISH: Array<[string, string]> = [
  ['GEN', 'Genesis'], ['EXO', 'Exodus'], ['LEV', 'Leviticus'], ['NUM', 'Numbers'], ['DEU', 'Deuteronomy'],
  ['JOS', 'Joshua'], ['JDG', 'Judges'], ['RUT', 'Ruth'], ['1SA', '1 Samuel'], ['2SA', '2 Samuel'],
  ['1KI', '1 Kings'], ['2KI', '2 Kings'], ['1CH', '1 Chronicles'], ['2CH', '2 Chronicles'], ['EZR', 'Ezra'],
  ['NEH', 'Nehemiah'], ['EST', 'Esther'], ['JOB', 'Job'], ['PSA', 'Psalms'], ['PRO', 'Proverbs'],
  ['ECC', 'Ecclesiastes'], ['SNG', 'Song of Songs'], ['ISA', 'Isaiah'], ['JER', 'Jeremiah'], ['LAM', 'Lamentations'],
  ['EZK', 'Ezekiel'], ['DAN', 'Daniel'], ['HOS', 'Hosea'], ['JOL', 'Joel'], ['AMO', 'Amos'],
  ['OBA', 'Obadiah'], ['JON', 'Jonah'], ['MIC', 'Micah'], ['NAM', 'Nahum'], ['HAB', 'Habakkuk'],
  ['ZEP', 'Zephaniah'], ['HAG', 'Haggai'], ['ZEC', 'Zechariah'], ['MAL', 'Malachi'],
  ['MAT', 'Matthew'], ['MRK', 'Mark'], ['LUK', 'Luke'], ['JHN', 'John'], ['ACT', 'Acts'],
  ['ROM', 'Romans'], ['1CO', '1 Corinthians'], ['2CO', '2 Corinthians'], ['GAL', 'Galatians'], ['EPH', 'Ephesians'],
  ['PHP', 'Philippians'], ['COL', 'Colossians'], ['1TH', '1 Thessalonians'], ['2TH', '2 Thessalonians'],
  ['1TI', '1 Timothy'], ['2TI', '2 Timothy'], ['TIT', 'Titus'], ['PHM', 'Philemon'], ['HEB', 'Hebrews'],
  ['JAS', 'James'], ['1PE', '1 Peter'], ['2PE', '2 Peter'], ['1JN', '1 John'], ['2JN', '2 John'], ['3JN', '3 John'],
  ['JUD', 'Jude'], ['REV', 'Revelation'],
];

/** Short forms people type that a plain prefix would get wrong or miss. */
const ALIASES: Record<string, string> = {
  jn: 'JHN', jhn: 'JHN', jo: 'JHN', mk: 'MRK', mr: 'MRK', lk: 'LUK', mt: 'MAT', ps: 'PSA', psalm: 'PSA', pss: 'PSA',
  pr: 'PRO', prov: 'PRO', song: 'SNG', songofsolomon: 'SNG', sos: 'SNG', ezek: 'EZK', eze: 'EZK', jud: 'JDG', judg: 'JDG',
  jude: 'JUD', phil: 'PHP', php: 'PHP', philem: 'PHM', phm: 'PHM', jas: 'JAS', jm: 'JAS', rev: 'REV', revelations: 'REV',
  '1jn': '1JN', '2jn': '2JN', '3jn': '3JN', '1jo': '1JN', '2jo': '2JN', '3jo': '3JN',
};

function norm(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\bfirst\b|\bi\b(?=\s*[a-z])/g, '1')
    .replace(/\bsecond\b|\bii\b(?=\s*[a-z])/g, '2')
    .replace(/\bthird\b|\biii\b(?=\s*[a-z])/g, '3')
    .replace(/[^a-z0-9]/g, '');
}

function findBook(raw: string, books: VerseRefBook[]): string | null {
  const key = norm(raw);
  if (!key) return null;
  const ids = new Set(books.map((b) => b.id.toUpperCase()));
  const has = (id: string) => !books.length || ids.has(id);
  const upper = key.toUpperCase();
  if (ids.has(upper)) return upper;
  if (ALIASES[key] && has(ALIASES[key])) return ALIASES[key];
  const candidates: Array<[string, string]> = [
    ...books.map((b) => [b.id.toUpperCase(), norm(b.name)] as [string, string]),
    ...ENGLISH.map(([id, name]) => [id, norm(name)] as [string, string]),
  ];
  const exact = candidates.find(([id, name]) => name === key && has(id));
  if (exact) return exact[0];
  if (key.length < 2) return null;
  const prefix = candidates.find(([id, name]) => name.startsWith(key) && has(id));
  return prefix ? prefix[0] : null;
}

export function parseVerseRef(input: string, books: VerseRefBook[] = []): VerseRef | null {
  const text = String(input || '').trim().replace(/[–—]/g, '-');
  // Book (may start with 1/2/3), then chapter, then optional verse and range.
  const m = text.match(/^(\d?\s*[^\d:]+?)\s*(\d+)(?:\s*[:.,\s]\s*(\d+)(?:\s*-\s*(\d+))?)?\s*$/);
  if (!m) return null;
  const book = findBook(m[1], books);
  if (!book) return null;
  const chapter = Number(m[2]);
  if (!Number.isInteger(chapter) || chapter < 1) return null;
  const max = books.find((b) => b.id.toUpperCase() === book)?.numberOfChapters;
  if (max && chapter > max) return null;
  const from = m[3] ? Number(m[3]) : null;
  let to = m[4] ? Number(m[4]) : from;
  if (from !== null && to !== null && to < from) to = from;
  if (from !== null && from < 1) return null;
  return { book, chapter, from, to };
}
