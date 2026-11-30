import React, { useEffect, useRef, useState } from 'react';
import { Smile, X } from 'lucide-react';

type Props = {
  inputRef: React.RefObject<HTMLTextAreaElement | null>;
  value: string;
  onChange: (value: string) => void;
  maxLength: number;
  disabled: boolean;
  tone?: 'light' | 'dark';
};

export function ComposerEmojiPicker({ inputRef, value, onChange, maxLength, disabled, tone = 'light' }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const caret = useRef({ start: 0, end: 0 });
  const [open, setOpen] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const insert = useRef<(emoji: string) => void>(() => undefined);

  insert.current = (emoji) => {
    const { start, end } = caret.current;
    const next = value.slice(0, start) + emoji + value.slice(end);
    if (next.length > maxLength) return;
    onChange(next);
    dialog.current?.close();
    requestAnimationFrame(() => {
      inputRef.current?.focus();
      const nextCaret = start + emoji.length;
      inputRef.current?.setSelectionRange(nextCaret, nextCaret);
    });
  };

  useEffect(() => {
    if (!open) return;
    let active = true;
    const container = host.current;
    setLoaded(false);
    setLoadFailed(false);
    void Promise.all([import('emoji-mart'), import('@emoji-mart/data')]).then(([{ Picker }, data]) => {
      if (!active || !container) return;
      const picker = new Picker({
        data: data.default,
        theme: tone,
        dynamicWidth: true,
        previewPosition: 'none',
        onEmojiSelect: ({ native }: { native?: string }) => { if (native) insert.current(native); },
      });
      container.appendChild(picker as unknown as HTMLElement);
      setLoaded(true);
    }).catch(() => { if (active) setLoadFailed(true); });
    return () => {
      active = false;
      container?.replaceChildren();
    };
  }, [open, tone]);

  return (
    <>
      <button type="button" disabled={disabled} aria-label="Add emoji" aria-haspopup="dialog"
        className={`grid h-11 w-11 shrink-0 place-items-center rounded-full disabled:opacity-50 ${tone === 'dark' ? 'text-gold' : 'text-burgundy'}`}
        onClick={() => {
          const input = inputRef.current;
          caret.current = { start: input?.selectionStart ?? value.length, end: input?.selectionEnd ?? value.length };
          dialog.current?.showModal();
          setOpen(true);
        }}>
        <Smile size={21} aria-hidden />
      </button>
      <dialog ref={dialog} aria-label="Choose an emoji" onClose={() => setOpen(false)}
        className="m-auto w-[min(24rem,calc(100%-1.5rem))] max-h-[85dvh] overflow-auto rounded-2xl border border-gray-200 bg-white p-0 text-[#162c21] backdrop:bg-black/60"
        onClick={(event) => {
          if (event.target === event.currentTarget) event.currentTarget.close();
        }}>
        <header className="flex items-center justify-between px-4 py-1">
          <p className="text-sm font-bold">Choose an emoji</p>
          <button type="button" aria-label="Close emoji picker" className="grid h-11 w-11 place-items-center"
            onClick={() => dialog.current?.close()}><X size={20} aria-hidden /></button>
        </header>
        {!loaded ? <p role="status" className="px-4 pb-3 text-sm">{loadFailed ? 'Could not load emoji. Close and try again.' : 'Loading emoji…'}</p> : null}
        <div ref={host} className="w-full" />
      </dialog>
    </>
  );
}
