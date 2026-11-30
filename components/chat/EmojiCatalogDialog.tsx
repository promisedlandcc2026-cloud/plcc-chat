import React, { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';

export function EmojiCatalogDialog({ open, onClose, onSelect, title, tone = 'light', testId }: {
  open: boolean;
  onClose: () => void;
  onSelect: (emoji: string) => void;
  title: string;
  tone?: 'light' | 'dark';
  testId?: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const select = useRef(onSelect);
  select.current = onSelect;

  useEffect(() => {
    if (!open) return;
    const modal = dialog.current;
    const container = host.current;
    if (!modal || !container) return;
    modal.showModal();
    let active = true;
    setStatus('loading');
    void Promise.all([import('emoji-mart'), import('@emoji-mart/data')]).then(([{ Picker }, data]) => {
      if (!active) return;
      const picker = new Picker({
        data: data.default,
        theme: tone,
        dynamicWidth: true,
        previewPosition: 'none',
        onEmojiSelect: ({ native }: { native?: string }) => { if (native) select.current(native); },
      }) as unknown as HTMLElement;
      // Constrain Emoji Mart's shadow tree to the host so its emoji list can
      // scroll independently. Category buttons scroll that list.
      picker.style.display = 'grid';
      picker.style.gridTemplate = 'minmax(0, 1fr) / minmax(0, 1fr)';
      picker.style.width = '100%';
      picker.style.height = 'min(435px, calc(85dvh - 54px))';
      picker.style.minHeight = '0';
      container.appendChild(picker);
      setStatus('ready');
    }).catch(() => { if (active) setStatus('error'); });
    return () => {
      active = false;
      container.replaceChildren();
      if (modal.open) modal.close();
    };
  }, [open, tone]);

  return (
    <dialog ref={dialog} aria-label={title} data-testid={testId} onClose={onClose}
      className="m-auto w-[calc(100%-1rem)] max-w-[28rem] max-h-[85dvh] overflow-auto rounded-2xl border border-gray-200 bg-white p-0 text-[#162c21] backdrop:bg-black/60"
      onClick={(event) => {
        if (event.target === event.currentTarget) event.currentTarget.close();
      }}>
      <header className="flex items-center justify-between px-4 py-1">
        <p className="text-sm font-bold">{title}</p>
        <button type="button" aria-label="Close emoji picker" className="grid h-11 w-11 place-items-center"
          onClick={() => dialog.current?.close()}><X size={20} aria-hidden /></button>
      </header>
      {status !== 'ready' ? <p role="status" className="px-4 pb-3 text-sm">{status === 'error' ? 'Could not load emoji. Close and try again.' : 'Loading emoji…'}</p> : null}
      <div ref={host} className="w-full" />
    </dialog>
  );
}
