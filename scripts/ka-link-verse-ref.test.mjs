import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

// Nov 28: moderators couldn't type a verse in the prayer room's Bible. Run: node --test scripts/ka-link-verse-ref.test.mjs
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = await build({ entryPoints: [join(root, 'lib/verseRef.ts')], bundle: true, write: false, format: 'esm', platform: 'neutral' });
const { parseVerseRef } = await import(`data:text/javascript;base64,${Buffer.from(out.outputFiles[0].text).toString('base64')}`);

const books = [
  { id: 'JHN', name: 'Yokaana', numberOfChapters: 21 },
  { id: '1CO', name: '1 Abakkolinso', numberOfChapters: 16 },
  { id: 'PSA', name: 'Zabbuli', numberOfChapters: 150 },
  { id: 'JUD', name: 'Yuda', numberOfChapters: 1 },
  { id: 'JDG', name: 'Abalamuzi', numberOfChapters: 21 },
  { id: 'PHP', name: 'Abafiripi', numberOfChapters: 4 },
  { id: 'PHM', name: 'Firemooni', numberOfChapters: 1 },
];

test('English names and short forms', () => {
  assert.deepEqual(parseVerseRef('John 3:16', books), { book: 'JHN', chapter: 3, from: 16, to: 16 });
  assert.deepEqual(parseVerseRef('jn 3 16-18', books), { book: 'JHN', chapter: 3, from: 16, to: 18 });
  assert.deepEqual(parseVerseRef('1 Cor 13:4–7', books), { book: '1CO', chapter: 13, from: 4, to: 7 });
  assert.deepEqual(parseVerseRef('Psalm 23', books), { book: 'PSA', chapter: 23, from: null, to: null });
  assert.deepEqual(parseVerseRef('Phil 4:13', books), { book: 'PHP', chapter: 4, from: 13, to: 13 });
  assert.equal(parseVerseRef('Jude 1:3', books).book, 'JUD');
  assert.equal(parseVerseRef('Judges 6:12', books).book, 'JDG');
});

test('the open Bible’s own (Luganda) names', () => {
  assert.deepEqual(parseVerseRef('Yokaana 3:16', books), { book: 'JHN', chapter: 3, from: 16, to: 16 });
  assert.equal(parseVerseRef('zabbuli 91:1', books).book, 'PSA');
});

test('nonsense and out of range', () => {
  assert.equal(parseVerseRef('hello', books), null);
  assert.equal(parseVerseRef('John 99:1', books), null);
  assert.equal(parseVerseRef('', books), null);
});
