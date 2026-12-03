import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

/**
 * Ka Link mini window (Dec 3 2026) — like Spotify's floating player.
 *
 * During a live Ka Link on a computer (Chrome / Edge), switching to another tab or app
 * floats a small always-on-top window: room name, who is praying, and Mute / Raise hand /
 * Back to call / Leave. Chrome asks once: "plcc-chat wants to enter picture-in-picture
 * automatically". Members can also open it from More → Mini window.
 *
 * Uses the Document Picture-in-Picture API. Phones don't have it, so nothing changes there
 * (phones already keep the call going with the lock-screen controls).
 */

type DocPipWindowApi = {
  requestWindow: (opts?: { width?: number; height?: number; disallowReturnToOpener?: boolean }) => Promise<Window>;
  window: Window | null;
};

function docPip(): DocPipWindowApi | null {
  if (typeof window === 'undefined') return null;
  const api = (window as Window & { documentPictureInPicture?: DocPipWindowApi }).documentPictureInPicture;
  return api && typeof api.requestWindow === 'function' ? api : null;
}

export function miniWindowSupported(): boolean {
  return docPip() !== null;
}

/** Open / close the floating window and auto-open it when the member leaves the tab. */
export function useKaLinkMiniWindow(active: boolean) {
  const [pipWindow, setPipWindow] = useState<Window | null>(null);
  const openingRef = useRef(false);

  const open = useCallback(async () => {
    const api = docPip();
    if (!api || openingRef.current) return false;
    if (api.window) {
      setPipWindow(api.window);
      return true;
    }
    openingRef.current = true;
    try {
      const win = await api.requestWindow({ width: 340, height: 150 });
      win.document.title = 'Ka Link';
      win.document.body.style.margin = '0';
      win.addEventListener('pagehide', () => setPipWindow((cur) => (cur === win ? null : cur)));
      setPipWindow(win);
      return true;
    } catch {
      return false; // Chrome said no (no permission / no user gesture)
    } finally {
      openingRef.current = false;
    }
  }, []);

  const close = useCallback(() => {
    setPipWindow((cur) => {
      try {
        cur?.close();
      } catch {
        /* already closed */
      }
      return null;
    });
  }, []);

  // Close when the call ends.
  useEffect(() => {
    if (!active) close();
  }, [active, close]);
  useEffect(() => () => close(), [close]);

  // Spotify-style: Chrome opens it by itself when the member switches tab (Chrome 134+).
  useEffect(() => {
    const ms = typeof navigator !== 'undefined' ? navigator.mediaSession : undefined;
    if (!active || !ms || !docPip()) return undefined;
    const set = (handler: (() => void) | null) => {
      try {
        ms.setActionHandler('enterpictureinpicture' as MediaSessionAction, handler);
      } catch {
        /* this browser doesn't offer automatic picture-in-picture */
      }
    };
    set(() => void open());
    return () => set(null);
  }, [active, open]);

  return { pipWindow, open, close, supported: miniWindowSupported() };
}

const C = {
  bg: '#12231c',
  card: '#1d372c',
  gold: '#C9A35A',
  goldSoft: '#E8C979',
  text: '#f4efe6',
  dim: 'rgba(244,239,230,0.62)',
  red: '#b4232c',
};

function Btn({
  label,
  onClick,
  active,
  danger,
  disabled,
  children,
}: {
  label: string;
  onClick: () => void;
  active?: boolean;
  danger?: boolean;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      style={{
        flex: 1,
        minWidth: 0,
        height: 46,
        border: `1.5px solid ${danger ? C.red : active ? C.gold : 'rgba(201,163,90,0.35)'}`,
        borderRadius: 14,
        background: danger ? C.red : active ? C.gold : C.card,
        color: danger ? '#fff' : active ? C.bg : C.goldSoft,
        font: '700 11px system-ui, -apple-system, Segoe UI, sans-serif',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 2,
        cursor: disabled ? 'default' : 'pointer',
        opacity: disabled ? 0.5 : 1,
      }}
    >
      {children}
    </button>
  );
}

const Icon = ({ d }: { d: string }) => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d={d} />
  </svg>
);
const MIC = 'M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3zM19 10v2a7 7 0 0 1-14 0v-2M12 19v3';
const MIC_OFF = 'M2 2l20 20M18.9 13A7 7 0 0 0 19 12v-2M5 10v2a7 7 0 0 0 12 5M15 9.3V5a3 3 0 0 0-5.7-1.3M9 9v3a3 3 0 0 0 5.1 2.1M12 19v3';
const HAND = 'M18 11V6a2 2 0 0 0-4 0M14 10V4a2 2 0 0 0-4 0v2M10 10.5V6a2 2 0 0 0-4 0v8M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.9-6-2.4l-3.6-3.6a2 2 0 0 1 2.8-2.8L7 15';
const BACK = 'M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6';
const LEAVE = 'M10.7 13.3a16 16 0 0 0 3.4 2.6l1.3-1.3a2 2 0 0 1 2.1-.5 13 13 0 0 0 2.8.7 2 2 0 0 1 1.7 2v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.9.7 2.8a2 2 0 0 1-.4 2.1L8 9.9M22 2 2 22';

/** What the floating window shows. Rendered into the PiP window with a portal. */
export function KaLinkMiniWindow({
  pipWindow,
  title,
  status,
  speakingNow,
  peopleCount,
  recording,
  micEnabled,
  micLocked,
  micBusy,
  handRaised,
  showHand,
  onToggleMic,
  onToggleHand,
  onBack,
  onLeave,
}: {
  pipWindow: Window;
  title: string;
  status: string;
  speakingNow: string[];
  peopleCount: number;
  recording: boolean;
  micEnabled: boolean;
  micLocked: boolean;
  micBusy: boolean;
  handRaised: boolean;
  showHand: boolean;
  onToggleMic: () => void;
  onToggleHand: () => void;
  onBack: () => void;
  onLeave: () => void;
}) {
  const praying = speakingNow.length ? `Now praying: ${speakingNow.slice(0, 2).join(', ')}${speakingNow.length > 2 ? '…' : ''}` : status;
  return createPortal(
    <div
      style={{
        boxSizing: 'border-box',
        height: '100vh',
        padding: 12,
        background: `radial-gradient(120% 90% at 50% 0%, #24493a 0%, ${C.bg} 60%)`,
        color: C.text,
        font: '14px system-ui, -apple-system, Segoe UI, sans-serif',
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
        <span
          style={{
            flex: 'none',
            width: 34,
            height: 34,
            borderRadius: 999,
            display: 'grid',
            placeItems: 'center',
            background: micEnabled && !micLocked ? C.gold : C.card,
            color: micEnabled && !micLocked ? C.bg : C.goldSoft,
            border: `2px solid ${C.gold}`,
          }}
        >
          <Icon d={micEnabled && !micLocked ? MIC : MIC_OFF} />
        </span>
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <strong style={{ fontSize: 15, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{title}</strong>
            {recording ? (
              <span style={{ flex: 'none', fontSize: 10, fontWeight: 800, color: '#fff', background: C.red, borderRadius: 6, padding: '1px 5px' }}>REC</span>
            ) : null}
          </div>
          <div style={{ fontSize: 12, color: C.dim, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {peopleCount ? `${peopleCount} in the Ka Link · ` : ''}
            {praying}
          </div>
        </div>
      </div>
      <div style={{ display: 'flex', gap: 8, marginTop: 'auto' }}>
        <Btn
          label={micLocked ? 'Listening only' : micEnabled ? 'Mute' : 'Unmute'}
          onClick={onToggleMic}
          active={micEnabled && !micLocked}
          disabled={micLocked || micBusy}
        >
          <Icon d={micEnabled && !micLocked ? MIC : MIC_OFF} />
          {micLocked ? 'Listening' : micEnabled ? 'Mute' : 'Unmute'}
        </Btn>
        {showHand ? (
          <Btn label={handRaised ? 'Lower hand' : 'Raise hand'} onClick={onToggleHand} active={handRaised}>
            <Icon d={HAND} />
            {handRaised ? 'Lower' : 'Raise hand'}
          </Btn>
        ) : null}
        <Btn label="Back to the call" onClick={onBack}>
          <Icon d={BACK} />
          Back
        </Btn>
        <Btn label="Leave the Ka Link" onClick={onLeave} danger>
          <Icon d={LEAVE} />
          Leave
        </Btn>
      </div>
    </div>,
    pipWindow.document.body
  );
}
