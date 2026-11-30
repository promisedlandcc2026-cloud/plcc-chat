import React, { useEffect, useRef, useState } from 'react';
import { ChevronLeft } from 'lucide-react';
import { VAULT_URL } from '../../lib/appLinks';
import { fetchCanaanWorkspaceToken } from '../../lib/communityChatClient';

export function CanaanCallWorkspace({ visible, onClose, onExpandCall }: {
  visible: boolean;
  onClose: () => void;
  onExpandCall: () => void;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    const load = async () => {
      const token = await fetchCanaanWorkspaceToken(controller.signal).catch(() => null);
      if (controller.signal.aborted) return;
      const url = new URL('/ka-link-workspace', VAULT_URL);
      url.hash = token ? `/ka-link-workspace-auth?${new URLSearchParams({ token })}` : '/launcher';
      setSrc(url.href);
    };
    void load();
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!visible) return;
    const onMessage = (event: MessageEvent) => {
      if (event.origin === new URL(VAULT_URL).origin && event.source === frame.current?.contentWindow &&
          event.data?.type === 'plcc-expand-ka-link') onExpandCall();
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [onExpandCall, visible]);

  return (
    <section
      aria-label="PLCC ONE with Ka Link"
      className={`fixed inset-0 z-[390] flex-col bg-[#f6f1e6] pb-[calc(9rem+env(safe-area-inset-bottom))] md:pb-20 ${visible ? 'flex' : 'hidden'}`}
    >
      <header className="shrink-0 border-b border-white/15 bg-[#152d23] pt-[env(safe-area-inset-top)] text-white">
        <button type="button" onClick={onClose} className="flex min-h-12 items-center gap-2 px-4 text-sm font-bold">
          <ChevronLeft size={19} aria-hidden /> Back to Ka Link
        </button>
      </header>
      {src ? (
        <iframe
          ref={frame}
          title="PLCC ONE and Canaan"
          src={src}
          className="min-h-0 w-full flex-1 border-0"
          referrerPolicy="no-referrer"
          sandbox="allow-scripts allow-same-origin allow-forms allow-downloads allow-popups"
          allow="camera 'none'; microphone 'none'"
        />
      ) : <p role="status" className="p-4 text-sm">Opening PLCC ONE…</p>}
    </section>
  );
}
