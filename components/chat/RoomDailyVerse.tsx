import React, { useEffect, useState } from 'react';
import { BookOpen } from 'lucide-react';
import { fetchVerse, type SharedVerse } from '../../lib/verseShare';

const passages = [
  { b: 'PRO', c: 3, from: 5 },
  { b: 'PSA', c: 46, from: 1 },
  { b: 'PHP', c: 4, from: 4 },
  { b: 'JHN', c: 14, from: 27 },
  { b: 'ROM', c: 12, from: 12 },
  { b: 'ISA', c: 40, from: 31 },
  { b: 'MAT', c: 5, from: 9 },
];

export function RoomDailyVerse() {
  const [verse, setVerse] = useState<SharedVerse | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const now = new Date();
    const day = Math.floor(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86400000);
    fetchVerse({ t: 'eng_kjv', ...passages[day % passages.length] }, controller.signal)
      .then((value) => { if (!controller.signal.aborted) setVerse(value); })
      .catch(() => {});
    return () => controller.abort();
  }, []);

  if (!verse) return null;

  return (
    <a href={verse.url} className="kl-room-daily-verse">
      <span className="flex items-center gap-2 text-sm font-bold"><BookOpen size={19} aria-hidden /> Verse of the Day</span>
      <blockquote className="my-2 font-display text-lg italic">“{verse.text}”</blockquote>
      <cite className="text-sm not-italic">{verse.ref} ({verse.translation})</cite>
    </a>
  );
}
