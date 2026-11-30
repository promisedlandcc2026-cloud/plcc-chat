import React, { useRef, useState } from 'react';
import { Smile } from 'lucide-react';
import { EmojiCatalogDialog } from './EmojiCatalogDialog';

type Props = {
  inputRef: React.RefObject<HTMLTextAreaElement | null>;
  value: string;
  onChange: (value: string) => void;
  maxLength: number;
  disabled: boolean;
  tone?: 'light' | 'dark';
};

export function ComposerEmojiPicker({ inputRef, value, onChange, maxLength, disabled, tone = 'light' }: Props) {
  const caret = useRef({ start: 0, end: 0 });
  const [open, setOpen] = useState(false);

  const insert = (emoji: string) => {
    const { start, end } = caret.current;
    const next = value.slice(0, start) + emoji + value.slice(end);
    if (next.length > maxLength) return;
    onChange(next);
    setOpen(false);
    requestAnimationFrame(() => {
      inputRef.current?.focus();
      const nextCaret = start + emoji.length;
      inputRef.current?.setSelectionRange(nextCaret, nextCaret);
    });
  };

  return (
    <>
      <button type="button" disabled={disabled} aria-label="Add emoji" aria-haspopup="dialog"
        className={`grid h-11 w-11 shrink-0 place-items-center rounded-full disabled:opacity-50 ${tone === 'dark' ? 'text-gold' : 'text-burgundy'}`}
        onClick={() => {
          const input = inputRef.current;
          caret.current = { start: input?.selectionStart ?? value.length, end: input?.selectionEnd ?? value.length };
          setOpen(true);
        }}>
        <Smile size={21} aria-hidden />
      </button>
      <EmojiCatalogDialog open={open} onClose={() => setOpen(false)} onSelect={insert} title="Choose an emoji" tone={tone} />
    </>
  );
}
