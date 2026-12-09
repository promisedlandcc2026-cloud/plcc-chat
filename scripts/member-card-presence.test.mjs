/** Dec 9: member snapshot sanitizer, online presence and typing labels. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sanitizeMemberCard } from '../api/_utils/memberCard.js';
import { onlineIdsFromState } from '../lib/presenceCore.ts';
import { activeTypers, typingLabel } from '../lib/typingCore.ts';

const id = '11111111-2222-3333-4444-555555555555';

test('member card: keeps public fields, drops anything else', () => {
  const card = sanitizeMemberCard({
    id, name: ' Grace  Rukundo ', badge: 'Pastor', email: 'x@y.com', phone: '+256700000000',
    avatarUrl: 'http://insecure/img.png', coverUrl: 'https://ok/c.jpg',
    departments: [{ name: 'Intercessors', role: 'Head' }, { name: '' }], ministries: ['Choir', 5], joinedOn: '2019-03-01', isSelf: 'yes',
  });
  assert.equal(card.name, 'Grace Rukundo');
  assert.equal(card.avatarUrl, null);
  assert.equal(card.coverUrl, 'https://ok/c.jpg');
  assert.deepEqual(card.departments, [{ name: 'Intercessors', role: 'Head' }]);
  assert.deepEqual(card.ministries, ['Choir']);
  assert.equal(card.isSelf, false);
  assert.ok(!('email' in card) && !('phone' in card));
  assert.equal(sanitizeMemberCard({ id: 'bad' }), null);
});

test('presence: only real member ids with an entry count as online', () => {
  const ids = onlineIdsFromState({ [id]: [{ at: 1 }], 'guest-1': [{}], '22222222-2222-3333-4444-555555555555': [] });
  assert.deepEqual([...ids], [id]);
});

test('typing labels', () => {
  const now = 1000;
  const map = new Map([['a', { name: 'Ann Okello', until: 2000 }], ['me', { name: 'Me', until: 3000 }], ['old', { name: 'Old', until: 10 }]]);
  const people = activeTypers(map, 'me', now);
  assert.deepEqual(people, [{ id: 'a', name: 'Ann Okello' }]);
  assert.equal(typingLabel(people), 'Ann is typing…');
  assert.equal(typingLabel([...people, { id: 'b', name: 'Paul' }, { id: 'c', name: 'Joy' }]), '3 people are typing…');
});
