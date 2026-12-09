import React from 'react';
import { BellRing, BookOpen, Hand, Loader2, Mic, MicOff, MoreHorizontal, ShieldBan, Unlock, UserMinus, X } from 'lucide-react';
import type { HuddleModerateAction } from '../../lib/communityChatClient';

/**
 * Ka Link Phase 2 moderator tools (Nov 2026):
 *  #5 mute / unmute anyone   #7 lower all hands   #8 lock mics, allow to speak
 *  #11 Bible readers          #16 remove · warn, then block (lasting)
 */

export type ModeratorTarget = {
  identity: string;
  name: string;
  micOn: boolean;
  handRaised: boolean;
  moderator: boolean;
  reader: boolean;
  /** Visitor from the lobby (no account): no Bible reader, no warn/block. */
  guest?: boolean;
};

export function ModeratorRoomBar({
  micLock,
  handsCount,
  busy,
  onToggleLock,
  onLowerAll,
  onMuteAll,
  onUnmuteAll,
  onRemindMute,
}: {
  micLock: boolean;
  handsCount: number;
  busy: boolean;
  onToggleLock: () => void;
  onLowerAll: () => void;
  onMuteAll: () => void;
  onUnmuteAll: () => void;
  /** Only for the moderator who opened the Ka Link (host). */
  onRemindMute?: () => void;
}) {
  // Nov 28: one tidy row — Mute all · More (the rest). Raised hands get their own
  // button only while there are hands up, so the panel stays calm.
  const [moreOpen, setMoreOpen] = React.useState(false);
  const run = (fn: () => void) => () => {
    setMoreOpen(false);
    fn();
  };
  return (
    <div className="pr-mod-bar" role="group" aria-label="Moderator controls" data-testid="huddle-moderator-bar">
      <div className="pr-mod-row">
        {/* Nov 28: 'Lock mics' button removed (Mute all covers it); Unlock stays only if a room is still locked. */}
        {micLock ? (
          <button type="button" onClick={onToggleLock} disabled={busy} className="pr-tool is-locked is-on" aria-pressed>
            <Unlock size={15} aria-hidden /> Unlock mics
          </button>
        ) : null}
        <button type="button" onClick={onMuteAll} disabled={busy} className="pr-tool">
          <MicOff size={15} aria-hidden /> Mute all
        </button>
        <div className="pr-mod-more">
          <button
            type="button"
            onClick={() => setMoreOpen((o) => !o)}
            className={`pr-tool is-icon ${moreOpen ? 'is-on' : ''}`}
            aria-expanded={moreOpen}
            aria-haspopup="menu"
            aria-label="More host controls"
            data-testid="huddle-moderator-more"
          >
            <MoreHorizontal size={17} aria-hidden />
          </button>
          {moreOpen ? (
            <>
              <button type="button" className="pr-mod-scrim" aria-label="Close" onClick={() => setMoreOpen(false)} />
              <div className="pr-mod-menu" role="menu">
                <button type="button" role="menuitem" onClick={run(onLowerAll)} disabled={busy || handsCount === 0}>
                  <Hand size={16} aria-hidden /> Lower all hands{handsCount ? ` (${handsCount})` : ''}
                </button>
                {onRemindMute ? (
                  <button type="button" role="menuitem" onClick={run(onRemindMute)} disabled={busy} data-testid="remind-mute-all">
                    <BellRing size={16} aria-hidden /> Remind all to mute
                  </button>
                ) : null}
                <button type="button" role="menuitem" onClick={run(onUnmuteAll)} disabled={busy || micLock}>
                  <Mic size={16} aria-hidden /> Ask all to unmute
                </button>
              </div>
            </>
          ) : null}
        </div>
      </div>
      {handsCount > 0 ? (
        <button type="button" onClick={onLowerAll} disabled={busy} className="pr-tool pr-mod-hands">
          <Hand size={15} aria-hidden /> Lower all hands ({handsCount})
        </button>
      ) : null}
      {micLock ? (
        <p className="pr-mod-hint">Mics are locked. Members raise a hand; tap a name to let them speak.</p>
      ) : null}
    </div>
  );
}

/** 'conduct' opens the Warn / Block sheet instead of a call action. */
export type ModeratorSheetAction = HuddleModerateAction | 'conduct';

type SheetAction = { action: ModeratorSheetAction; label: string; Icon: React.ElementType; danger?: boolean; confirm?: string };

export function moderatorActionsFor(target: ModeratorTarget, micLock: boolean, isHost = false): SheetAction[] {
  const out: SheetAction[] = [];
  // Nov 25 2026: the host can ask (not force) someone with an open mic to mute.
  if (isHost && target.micOn && !target.moderator) {
    out.push({ action: 'ask-mute', label: 'Ask them to mute', Icon: BellRing });
  }
  // Nov 28: visitors get one clear choice — give them the mic (they tap Unmute themselves).
  if (target.guest) {
    if (!target.micOn) out.push({ action: 'allow-mic', label: 'Let them speak', Icon: Mic });
    else out.push({ action: 'mute', label: 'Mute their mic', Icon: MicOff });
    if (target.handRaised) out.push({ action: 'lower-hand', label: 'Lower their hand', Icon: Hand });
    out.push({ action: 'remove', label: 'Remove from Ka Link', Icon: UserMinus, danger: true, confirm: `Remove ${target.name}? They will need a new invite to come back.` });
    return out;
  }
  if (micLock && !target.moderator && !target.reader) {
    out.push({ action: 'allow-mic', label: 'Let them speak', Icon: Mic });
    out.push({ action: 'revoke-mic', label: 'Done speaking (take mic back)', Icon: MicOff });
  } else if (target.handRaised && !target.micOn) {
    // Mics unlocked (or the lock state didn't load): asks them to unmute and lowers their hand.
    out.push({ action: 'allow-mic', label: 'Let them speak', Icon: Mic });
  }
  out.push(
    target.micOn
      ? { action: 'mute', label: 'Mute their mic', Icon: MicOff }
      : { action: 'unmute', label: 'Ask them to unmute', Icon: Mic }
  );
  if (target.handRaised) out.push({ action: 'lower-hand', label: 'Lower their hand', Icon: Hand });
  if (!target.moderator) {
    out.push(
      target.reader
        ? { action: 'reader-remove', label: 'Stop being a Bible reader', Icon: BookOpen }
        : { action: 'reader-add', label: 'Make Bible reader (can unmute anytime)', Icon: BookOpen }
    );
    out.push({
      action: 'remove',
      label: 'Remove from Ka Link',
      Icon: UserMinus,
      danger: true,
      confirm: `Remove ${target.name} from this Ka Link? They can join again.`,
    });
    // Lasting block (calls, chat, Tribes posts) — warn first, then block (Nov 19).
    out.push({
      action: 'conduct',
      label: 'Warn or block…',
      Icon: ShieldBan,
      danger: true,
    });
  }
  return out;
}

export function PersonActionsSheet({
  target,
  micLock,
  isHost = false,
  busy,
  error,
  onAction,
  onClose,
  onViewProfile,
}: {
  target: ModeratorTarget;
  /** Dec 9: open the person's profile snapshot (members only, not guests). */
  onViewProfile?: () => void;
  micLock: boolean;
  isHost?: boolean;
  busy: boolean;
  error: string | null;
  onAction: (action: ModeratorSheetAction) => void;
  onClose: () => void;
}) {
  const actions = moderatorActionsFor(target, micLock, isHost);
  return (
    <div className="pr-sheet-backdrop" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Moderate ${target.name}`}
        className="pr-sheet"
        onClick={(e) => e.stopPropagation()}
        data-testid="huddle-person-actions"
      >
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg font-extrabold truncate">{target.name}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="min-h-[44px] min-w-[44px] rounded-full hover:bg-black/5 flex items-center justify-center"
          >
            <X size={18} aria-hidden />
          </button>
        </div>
        <p className="text-xs text-gray-500 mt-1">
          {[target.moderator ? 'Moderator' : null, target.reader ? 'Bible reader' : null, target.handRaised ? 'Hand raised' : null, target.micOn ? 'Mic on' : 'Muted']
            .filter(Boolean)
            .join(' · ')}
        </p>
        {onViewProfile && !target.guest ? (
          <button
            type="button"
            onClick={onViewProfile}
            className="mt-2 text-sm font-bold text-[#1d372c] underline underline-offset-2 min-h-[36px]"
          >
            View profile
          </button>
        ) : null}
        {error ? (
          <p className="mt-3 rounded-xl bg-red-50 text-red-700 text-sm px-3 py-2" role="alert">
            {error}
          </p>
        ) : null}
        <ul className="mt-3 space-y-2">
          {actions.map(({ action, label, Icon, danger, confirm }) => (
            <li key={action}>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  if (confirm && !window.confirm(confirm)) return;
                  onAction(action);
                }}
                className={`w-full min-h-[48px] rounded-2xl px-4 flex items-center gap-3 text-sm font-bold text-left border ${
                  danger ? 'border-red-200 text-red-700 bg-red-50' : 'border-black/10 bg-white'
                } disabled:opacity-60`}
              >
                {busy ? <Loader2 size={18} className="animate-spin" aria-hidden /> : <Icon size={18} aria-hidden />}
                {label}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
