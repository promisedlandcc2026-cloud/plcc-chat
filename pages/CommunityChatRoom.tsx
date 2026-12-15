import { ComposerEmojiPicker } from '../components/chat/ComposerEmojiPicker';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ConductSheet } from '../components/conduct/ConductSheet';
import { isConductTargetId, type ConductTarget } from '../lib/memberConduct';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { Archive, ArrowLeft, Ban, Bell, BellOff, BookOpen, CalendarDays, ClipboardList, FolderOpen, CornerUpLeft, Flag, Info, Loader2, Megaphone, MessageCircle, MoreHorizontal, Pencil, Phone, Pin, Radio, Search, Send, Users, Video, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  CommunityChatError,
  isHuddleChannelLive,
  type CommunityChatMessage,
} from '../lib/communityChatTypes';
import {
  fetchChatMessages,
  fetchHuddleStatuses,
  fetchHuddleCanStart,
  fetchRoomInfo,
  type MinistryRoomAccess,
  editChatMessage,
  removeChatMessage,
  reportChatMessage,
  searchRoomMentions,
  setReaction,
  setPinned,
  searchChatMessages,
  setChatArchived,
  setRoomMuted,
  markChatChannelRead,
  sendChatMessage,
  fetchPolls,
  createPoll,
  votePoll,
  closePoll,
  fetchCards,
  shareCard,
  setEventGoing,
  serveSignup,
  fetchRequests,
  createRequest,
  updateRequest,
} from '../lib/communityChatClient';
import { RequestComposerSheet } from '../components/chat/RequestComposerSheet';
import { RequestCard } from '../components/chat/RequestCard';
import { Portal } from '../components/chat/Portal';
import { CardPickerSheet } from '../components/chat/CardPickerSheet';
import { PollComposerSheet } from '../components/chat/PollComposerSheet';
import { dmDisplayName } from '../lib/dmRecents';
import { useActiveKaLink } from '../context/ActiveKaLinkContext';
import { useDmCall } from '../context/DmCallContext';
import { wantsAnswerFromUrl } from '../lib/dmCall';
import { RoomRecordingsBanner } from '../components/huddle/RoomRecordingsBanner';
import { fetchDmList, setDmBlocked } from '../lib/communityChatClient';
import { DmBlockSheet, DmReportSheet } from '../components/chat/DmSafetySheets';
import { Button } from '../components/ui/Button';
import { parseHuddleIntent } from '../lib/liveHuddles';
import { fetchIntercessorsAccess } from '../lib/intercessorsClient';
import {
  ChatAttachButton,
  MicButton,
  VoiceRecordingBar,
  useVoiceRecorder,
} from '../components/chat/ChatMediaComposer';
import { useRoomLive } from '../lib/useRoomLive';
import { useIsOnline } from '../lib/onlinePresence';
import { OnlineDot } from '../components/people/OnlineDot';
import { useMemberCardOpener } from '../context/MemberCardContext';
import { ChatMessageBubble } from '../components/chat/ChatMessageBubble';
import { TypingBubble } from '../components/chat/TypingBubble';
import { MessageActions } from '../components/chat/MessageActions';
import {
  initialsOf,
  rankByRecentActivity,
  recentAuthorIds,
  activeMentionQuery,
  canEdit as canEditMessage,
  mentionHandle,
  mentionIdsInText,
  toggleReaction,
} from '../lib/chatMessageUtils';
import { POLL_MESSAGE_PREFIX, REQUEST_PREFIX, type ChatRequest, type ChatRequestAction, isCardMessageText, type ChatCard, type ChatEventCard, type ChatServeCard, type ChatMentionPerson, type ChatPinned, type ChatPoll, type ChatSearchHit } from '../lib/communityChatTypes';
import { GroupInfoSheet } from '../components/chat/GroupInfoSheet';
import { CHAT_LEADER_ROLES } from '../lib/chatRoles';
import { FALLBACK_POLL_MS, markReadDue, reloadDelayMs } from '../lib/chatPace';
import { CHAT_WINDOW, fullRefreshDue, mergeMessages, newestCreatedAt, planReload } from '../lib/chatSync';

/** Backup refresh when the live connection is up (it normally delivers instantly). */
const LIVE_POLL_MS = 30_000;

/** The Intercessors Prayer Watch lives in Tribes. */
const PRAYER_WATCH_URL = 'https://tribes.plccone.org/intercessors';
const HUDDLE_NOT_STARTED_TEXT =
  "This Ka Link hasn't started yet. A leader or room moderator will start it — you can join as soon as it's live.";

const POLL_MS = FALLBACK_POLL_MS;
const HUDDLE_POLL_MS = 10_000;
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

type LocationState = {
  partnerName?: string;
  channelName?: string;
  isDm?: boolean;
};

export const CommunityChatRoomPage: React.FC = () => {
  const { channelId = '' } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const [archiving, setArchiving] = useState(false);
  /** Direct messages: the ⋯ menu (Block / Report) and whether you blocked this person. */
  const [dmMenuOpen, setDmMenuOpen] = useState(false);
  const [dmBlockOpen, setDmBlockOpen] = useState(false);
  const [dmReportOpen, setDmReportOpen] = useState(false);
  const [youBlocked, setYouBlocked] = useState(false);
  const [unblocking, setUnblocking] = useState(false);
  const [safetyNotice, setSafetyNotice] = useState<string | null>(null);
  const locState = (location.state || {}) as LocationState;
  const { user, identity, memberAccessState } = useAuth();
  const [messages, setMessages] = useState<CommunityChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [liveHuddleChannel, setLiveHuddleChannel] = useState<string | null>(null);
  const huddleLive = liveHuddleChannel === channelId;
  const openedInvite = useRef<string | null>(null);
  const [huddleCount, setHuddleCount] = useState(0);
  /** The call itself lives in the app-level Ka Link provider so Back/navigation never hangs up. */
  const { active: activeKaLink, minimized: kaLinkMinimized, openKaLink } = useActiveKaLink();
  const huddleOpen = activeKaLink?.channelId === channelId;
  const bottomRef = useRef<HTMLDivElement>(null);
  const validChannel = UUID_RE.test(channelId);
  /** Arrived from Home "Live Huddles": show a one-tap card (the tap is what lets the mic start). */
  const [huddleIntent, setHuddleIntent] = useState(() => parseHuddleIntent(location.search));
  /** True when this room is the Intercessor Channel and the member can open the Prayer Watch. */
  const [isPrayerWatchRoom, setIsPrayerWatchRoom] = useState(false);
  /** null = unknown → show Start (Vault still enforces). false = member: join only. */
  const [canStart, setCanStart] = useState<boolean | null>(null);
  /** Private live-update channel for this room (from the Vault). */
  const [roomTopic, setRoomTopic] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);
  const [muteBusy, setMuteBusy] = useState(false);
  const [vaultRoomName, setVaultRoomName] = useState<string | null>(null);
  const [replyTo, setReplyTo] = useState<CommunityChatMessage | null>(null);
  const [editing, setEditing] = useState<CommunityChatMessage | null>(null);
  const [actionsFor, setActionsFor] = useState<CommunityChatMessage | null>(null);
  const [highlightId, setHighlightId] = useState<string | null>(null);
  const [mentionQuery, setMentionQuery] = useState<{ start: number; query: string } | null>(null);
  const [mentionPeople, setMentionPeople] = useState<ChatMentionPerson[]>([]);
  /** "@Ann" → Ann's id, for people picked from the list while writing. */
  const mentionPicked = useRef(new Map<string, string>());
  /** People who spoke most recently in this room come first in the @ list. */
  const recentAuthorsRef = useRef<string[]>([]);
  const draftRef = useRef<HTMLTextAreaElement>(null);
  // Set 4: announcements, pins, search, group info
  const [announceOnly, setAnnounceOnly] = useState(false);
  const [canPost, setCanPost] = useState(true);
  const [canPin, setCanPin] = useState(false);
  /** Moderators: warn, then block, an unruly member (Nov 19). */
  const [conductTarget, setConductTarget] = useState<ConductTarget | null>(null);
  const [canDeleteOthers, setCanDeleteOthers] = useState(false);
  const [canManage, setCanManage] = useState(false);
  const [ministryAccess, setMinistryAccess] = useState<MinistryRoomAccess | null | 'setup_required'>();
  const [roomVisibility, setRoomVisibility] = useState<string | null>(null);
  const [roomDescription, setRoomDescription] = useState<string | null>(null);
  const [pins, setPins] = useState<ChatPinned[]>([]);
  const [pinIndex, setPinIndex] = useState(0);
  const [library, setLibrary] = useState<'files' | 'events' | null>(null);
  const [infoOpen, setInfoOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQ, setSearchQ] = useState('');
  const [searchHits, setSearchHits] = useState<ChatSearchHit[] | null>(null);
  /** ?m=<messageId> from a search result elsewhere: scroll there once loaded. */
  const [pendingJump, setPendingJump] = useState<string | null>(() => new URLSearchParams(location.search).get('m'));

  /** The other person in a DM (for their online dot and profile card). */
  const [dmPartnerId, setDmPartnerId] = useState<string | null>(null);
  useEffect(() => setDmPartnerId(null), [channelId]);
  const isDm =
    Boolean(locState.isDm) ||
    Boolean(locState.partnerName) ||
    Boolean(dmDisplayName(channelId, '', identity?.id || user?.id || '')) ||
    roomVisibility === 'dm';

  const roomTitle =
    locState.partnerName ||
    vaultRoomName ||
    locState.channelName ||
    dmDisplayName(channelId, '', identity?.id || user?.id || '') ||
    (isDm ? 'Direct message' : 'Channel');

  useEffect(() => {
    if (!isDm || !validChannel || memberAccessState !== 'approved_member') return;
    let alive = true;
    void fetchDmList().then((list) => {
      const row = list?.find((d) => d.channelId === channelId);
      if (alive && list) setYouBlocked(Boolean(row?.blocked));
      if (alive && row?.partnerId) setDmPartnerId(row.partnerId);
    });
    return () => {
      alive = false;
    };
  }, [channelId, isDm, memberAccessState, validChannel]);

  /** Private voice / video calls (DMs only, every member). */
  const dmCall = useDmCall();
  const callBusy = Boolean(dmCall && dmCall.call.phase !== 'idle' && dmCall.call.phase !== 'ended');
  const placeCall = (video: boolean) => {
    if (!dmCall || !validChannel) return;
    if (youBlocked) {
      notify(`You blocked ${roomTitle}. Unblock them to call.`);
      return;
    }
    void dmCall.startCall({ channelId, partnerName: roomTitle, video });
  };
  // Opened from a "… is calling you" phone alert: show the ringing screen if it still rings.
  const checkIncomingRef = useRef(dmCall?.checkIncoming);
  checkIncomingRef.current = dmCall?.checkIncoming;
  useEffect(() => {
    if (!isDm || !validChannel || memberAccessState !== 'approved_member') return;
    if (!wantsAnswerFromUrl(location.search)) return;
    void checkIncomingRef.current?.(channelId, roomTitle);
    navigate(location.pathname, { replace: true, state: location.state });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [channelId, isDm, memberAccessState, validChannel, location.search]);

  const notify = (msg: string) => {
    setSafetyNotice(msg);
    window.setTimeout(() => setSafetyNotice(null), 5000);
  };

  const unblock = async () => {
    if (unblocking) return;
    setUnblocking(true);
    try {
      await setDmBlocked(channelId, false);
      setYouBlocked(false);
      setDmMenuOpen(false);
      notify(`${roomTitle} is unblocked.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not unblock. Please try again.');
    } finally {
      setUnblocking(false);
    }
  };

  const lastMarkReadRef = useRef(0);
  const lastFullRef = useRef(0);
  const messagesRef = useRef(messages);
  messagesRef.current = messages;
  const loadedChannelRef = useRef('');
  /**
   * Full: the latest 200 messages (first open, the odd refresh).
   * Light (Nov 28): only the messages live pings named (ids) and/or anything
   * newer than what's on screen (after) — merged in, not a whole-room reload.
   */
  const load = useCallback(
    async (opts?: { quiet?: boolean; ids?: string[]; after?: string | null }) => {
      if (!validChannel || memberAccessState !== 'approved_member') return;
      if (!opts?.quiet) setLoading(true);
      const light =
        loadedChannelRef.current === channelId && ((opts?.ids?.length ?? 0) > 0 || Boolean(opts?.after));
      try {
        if (light) {
          const [named, newer] = await Promise.all([
            opts?.ids?.length ? fetchChatMessages(channelId, { ids: opts.ids }) : Promise.resolve([]),
            opts?.after ? fetchChatMessages(channelId, { after: opts.after, limit: CHAT_WINDOW }) : Promise.resolve([]),
          ]);
          if (loadedChannelRef.current !== channelId) return;
          setMessages((prev) => mergeMessages(prev, [...named, ...newer]));
        } else {
          const list = await fetchChatMessages(channelId, { limit: CHAT_WINDOW });
          loadedChannelRef.current = channelId;
          lastFullRef.current = Date.now();
          setMessages(list);
        }
        setError(null);
        // Unread counts: at most every 15s per room (not once per message per phone).
        const now = Date.now();
        if (!opts?.quiet || markReadDue(lastMarkReadRef.current, now)) {
          lastMarkReadRef.current = now;
          void markChatChannelRead(channelId).catch(() => {
            /* non-blocking */
          });
        }
      } catch (err) {
        if (!opts?.quiet) {
          const message =
            err instanceof CommunityChatError
              ? err.message
              : 'Chat is temporarily unavailable. Please try again.';
          setError(message);
        }
      } finally {
        if (!opts?.quiet) setLoading(false);
      }
    },
    [channelId, memberAccessState, validChannel]
  );

  const selfId = identity?.id || user?.id || '';
  const selfName = identity?.name || 'Someone';
  const liveSelf = React.useMemo(() => (selfId ? { id: selfId, name: selfName } : null), [selfId, selfName]);
  // A new message: every phone in the room hears it. Wait a random moment and reload
  // once, so a burst of messages (or 50 phones) doesn't hit the server in the same instant.
  // Each ping names the message that changed, so the wait collects those ids and
  // then fetches just them (Nov 28) instead of the whole conversation.
  const reloadTimerRef = useRef<number | null>(null);
  const pendingIdsRef = useRef(new Set<string>());
  const pendingCatchUpRef = useRef(false);
  const loadRef = useRef(load);
  loadRef.current = load;
  const scheduleReload = useCallback((change?: { id?: string; catchUp?: boolean }) => {
    if (change?.id) pendingIdsRef.current.add(change.id);
    else pendingCatchUpRef.current = true;
    if (reloadTimerRef.current !== null) return;
    reloadTimerRef.current = window.setTimeout(() => {
      reloadTimerRef.current = null;
      const plan = planReload({
        pendingIds: pendingIdsRef.current,
        catchUp: pendingCatchUpRef.current,
        messages: messagesRef.current,
      });
      pendingIdsRef.current = new Set();
      pendingCatchUpRef.current = false;
      void loadRef.current(plan.kind === 'full' ? { quiet: true } : { quiet: true, ids: plan.ids, after: plan.after });
    }, reloadDelayMs(Math.random()));
  }, []);
  useEffect(
    () => () => {
      if (reloadTimerRef.current !== null) window.clearTimeout(reloadTimerRef.current);
    },
    []
  );
  const live = useRoomLive({
    topic: roomTopic,
    self: liveSelf,
    onChange: scheduleReload,
  });
  useEffect(() => {
    recentAuthorsRef.current = recentAuthorIds(messages);
  }, [messages]);
  const openMemberCard = useMemberCardOpener();
  const partnerId = isDm ? dmPartnerId || messages.find((m) => m.author.id && m.author.id !== selfId)?.author.id || null : null;
  const partnerOnline = useIsOnline(partnerId);

  const loadHuddle = useCallback(
    async (signal?: AbortSignal) => {
      if (!validChannel || memberAccessState !== 'approved_member' || isDm) {
        setLiveHuddleChannel(null);
        setHuddleCount(0);
        return;
      }
      try {
        const byChannel = await fetchHuddleStatuses([channelId], { signal });
        const status = byChannel[channelId];
        const live = isHuddleChannelLive(status);
        setLiveHuddleChannel(live ? channelId : null);
        setHuddleCount(status?.participantCount || 0);
      } catch {
        /* omit Join bar rather than fail the room */
      }
    },
    [channelId, isDm, memberAccessState, validChannel]
  );

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    setCanDeleteOthers(false);
    setMinistryAccess(undefined);
    if (isDm || !validChannel || memberAccessState !== 'approved_member') return;
    let alive = true;
    setCanStart(null);
    setRoomTopic(null);
    fetchRoomInfo(channelId)
      .then(async (info) => {
        if (!alive) return;
        if (info) {
          setCanStart(info.canStart);
          setRoomTopic(info.topic);
          setMuted(info.muted);
          setVaultRoomName(info.name);
          setAnnounceOnly(info.announceOnly);
          setCanPost(info.canPost);
          setCanPin(info.canPin);
          setCanManage(info.canManage);
          setMinistryAccess(info.ministryAccess);
          setCanDeleteOthers(info.canDeleteOthers);
          setRoomVisibility(info.visibility);
          setRoomDescription(info.description);
          setPins(info.pinned);
          setPinIndex(0);
        } else {
          // Older Vault without room-info: still hide Start for members.
          const v = await fetchHuddleCanStart(channelId);
          if (alive) setCanStart(v);
        }
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [channelId, isDm, memberAccessState, validChannel]);

  const mayStart = canStart !== false;
  // Only when they came here to join a huddle (link / Live Huddles), not in every room.
  const showNotStarted = !isDm && !huddleLive && !huddleOpen && !mayStart && Boolean(huddleIntent);

  useEffect(() => {
    if (isDm || !validChannel || memberAccessState !== 'approved_member') return;
    let alive = true;
    fetchIntercessorsAccess()
      .then((a) => alive && setIsPrayerWatchRoom(a.allowed && a.roomId === channelId))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [channelId, isDm, memberAccessState, validChannel]);

  useEffect(() => {
    if (!validChannel || memberAccessState !== 'approved_member') return;

    let timer: number | null = null;
    // Background check: "anything newer?" only, with a full refresh every 5 minutes
    // to pick up edits/reactions a ping may have missed.
    const check = () => {
      const after = newestCreatedAt(messagesRef.current);
      if (!after || fullRefreshDue(lastFullRef.current, Date.now())) void load({ quiet: true });
      else void load({ quiet: true, after });
    };
    const tick = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      check();
    };
    const start = () => {
      if (timer != null) return;
      timer = window.setInterval(tick, live.connected ? LIVE_POLL_MS : POLL_MS);
    };
    const stop = () => {
      if (timer != null) {
        window.clearInterval(timer);
        timer = null;
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        check();
        start();
      } else {
        stop();
      }
    };

    if (document.visibilityState === 'visible') start();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      stop();
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [load, memberAccessState, validChannel, live.connected]);

  useEffect(() => {
    if (!validChannel || memberAccessState !== 'approved_member' || isDm) return;
    const controller = new AbortController();
    let timer: number | null = null;

    const tick = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      void loadHuddle(controller.signal);
    };
    const start = () => {
      if (timer != null) return;
      timer = window.setInterval(tick, HUDDLE_POLL_MS);
    };
    const stop = () => {
      if (timer != null) {
        window.clearInterval(timer);
        timer = null;
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void loadHuddle(controller.signal);
        start();
      } else {
        stop();
      }
    };

    if (document.visibilityState === 'visible') {
      void loadHuddle(controller.signal);
      start();
    }
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      controller.abort();
      stop();
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [isDm, loadHuddle, memberAccessState, validChannel]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  // Keep the typing bubble in view when it appears — only if you're already near the bottom.
  const someoneTyping = live.typers.length > 0;
  useEffect(() => {
    if (!someoneTyping) return;
    const el = bottomRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.top - window.innerHeight < 220) el.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [someoneTyping]);

  const onSend = async () => {
    const content = draft.trim();
    if (!content || sending || !validChannel) return;
    setSending(true);
    setError(null);
    try {
      if (editing) {
        const updated = await editChatMessage(editing.id, content);
        setMessages((prev) => prev.map((m) => (m.id === updated.id ? { ...m, ...updated } : m)));
        setEditing(null);
        setDraft('');
        live.notifySent(updated.id);
        return;
      }
      const created = await sendChatMessage(channelId, content, {
        parentId: replyTo?.id || null,
        mentionedUserIds: mentionIdsInText(content, mentionPicked.current),
      });
      setDraft('');
      setReplyTo(null);
      setMentionQuery(null);
      mentionPicked.current.clear();
      setMessages((prev) => [...prev, created]);
      live.notifySent(created.id);
    } catch (err) {
      const message =
        err instanceof CommunityChatError
          ? err.message
          : 'Could not send. Please try again.';
      setError(message);
    } finally {
      setSending(false);
    }
  };

  // ── Polls ───────────────────────────────────────────────────────────
  const [polls, setPolls] = useState<Record<string, ChatPoll>>({});
  const [pollComposerOpen, setPollComposerOpen] = useState(false);
  const pollMessageIds = React.useMemo(
    () =>
      messages
        .filter((m) => !m.isDeleted && String(m.content || '').startsWith(POLL_MESSAGE_PREFIX))
        .map((m) => m.id)
        .slice(-100),
    [messages]
  );
  useEffect(() => {
    // Messages reload on every live update (new votes included), so refresh polls with them.
    if (!pollMessageIds.length) return;
    let alive = true;
    fetchPolls(pollMessageIds)
      .then((list) => {
        if (!alive) return;
        setPolls((prev) => {
          const next = { ...prev };
          for (const p of list) next[p.messageId] = p;
          return next;
        });
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [messages, pollMessageIds]);

  // ── Help requests ───────────────────────────────────────────────────
  const [requests, setRequests] = useState<Record<string, ChatRequest>>({});
  const [requestComposerOpen, setRequestComposerOpen] = useState(false);
  const [openRequests, setOpenRequests] = useState<ChatRequest[]>([]);
  const [requestsOpen, setRequestsOpen] = useState(false);
  const requestMessageIds = React.useMemo(
    () => messages.filter((m) => !m.isDeleted && String(m.content || '').startsWith(REQUEST_PREFIX)).map((m) => m.id).slice(-100),
    [messages]
  );
  useEffect(() => {
    if (!requestMessageIds.length) return;
    let alive = true;
    fetchRequests({ messageIds: requestMessageIds })
      .then((list) => {
        if (!alive) return;
        setRequests((prev) => {
          const next = { ...prev };
          for (const r of list) next[r.messageId] = r;
          return next;
        });
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [messages, requestMessageIds]);
  const loadOpenRequests = useCallback(() => {
    if (!validChannel) return;
    fetchRequests({ channelId, scope: 'open' })
      .then(setOpenRequests)
      .catch(() => undefined);
  }, [channelId, validChannel]);
  useEffect(() => {
    loadOpenRequests();
  }, [loadOpenRequests, messages]);

  const onRequestAction = useCallback(
    async (r: ChatRequest, action: ChatRequestAction, extra?: { assigneeId?: string; note?: string }) => {
      try {
        const updated = await updateRequest(r.id, action, extra);
        setRequests((prev) => ({ ...prev, [updated.messageId]: updated }));
        setOpenRequests((prev) =>
          updated.status === 'new' || updated.status === 'assigned'
            ? prev.some((x) => x.id === updated.id)
              ? prev.map((x) => (x.id === updated.id ? updated : x))
              : [updated, ...prev]
            : prev.filter((x) => x.id !== updated.id)
        );
        setError(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not update that request.');
        // Someone else may have changed it — show the latest.
        const fresh = await fetchRequests({ messageIds: [r.messageId] }).catch(() => []);
        if (fresh[0]) setRequests((prev) => ({ ...prev, [r.messageId]: fresh[0] }));
      }
    },
    []
  );

  // ── Event & Serve cards ─────────────────────────────────────────────
  const [cards, setCards] = useState<Record<string, ChatCard>>({});
  const [cardPickerOpen, setCardPickerOpen] = useState(false);
  const cardMessageIds = React.useMemo(
    () => messages.filter((m) => !m.isDeleted && isCardMessageText(m.content)).map((m) => m.id).slice(-100),
    [messages]
  );
  useEffect(() => {
    if (!cardMessageIds.length) return;
    let alive = true;
    fetchCards(cardMessageIds)
      .then((list) => {
        if (!alive) return;
        setCards((prev) => {
          const next = { ...prev };
          for (const c of list) next[c.messageId] = c;
          return next;
        });
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [messages, cardMessageIds]);

  const patchCard = (messageId: string, patch: (c: ChatCard) => ChatCard) =>
    setCards((prev) => (prev[messageId] ? { ...prev, [messageId]: patch(prev[messageId]) } : prev));

  const onCardGoing = useCallback(async (messageId: string, ev: ChatEventCard, going: boolean) => {
    try {
      const r = await setEventGoing(ev.id, going, messageId);
      // The same event may be shared in several messages.
      setCards((prev) => {
        const next = { ...prev };
        for (const [k, c] of Object.entries(prev) as Array<[string, ChatCard]>) {
          if (c.kind === 'event' && c.event && c.event.id === ev.id) {
            next[k] = { ...c, event: { ...c.event, going: r.going, goingCount: r.goingCount } };
          }
        }
        return next;
      });
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save that.');
    }
  }, []);

  const onCardServe = useCallback(async (messageId: string, opp: ChatServeCard, action: 'signup' | 'cancel') => {
    try {
      await serveSignup(opp.id, action);
      patchCard(messageId, (c) =>
        c.kind === 'serve' && c.serve
          ? {
              ...c,
              serve: {
                ...c.serve,
                mySignup: action === 'signup' ? (c.serve.requiresApproval ? 'pending' : 'confirmed') : null,
                spotsLeft: c.serve.spotsLeft == null ? null : Math.max(0, c.serve.spotsLeft + (action === 'signup' ? -1 : 1)),
              },
            }
          : c
      );
      // Fresh counts from the Vault.
      const fresh = await fetchCards([messageId]).catch(() => []);
      if (fresh[0]) setCards((prev) => ({ ...prev, [messageId]: fresh[0] }));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save that.');
    }
  }, []);

  const onPollVote = useCallback(async (poll: ChatPoll, optionIds: string[]) => {
    // Show the vote right away; the live update brings the true counts.
    const apply = (p: ChatPoll, mine: string[]): ChatPoll => {
      const before = new Set(p.myVotes);
      const after = new Set(mine);
      const hadVoted = before.size > 0;
      const nowVoted = after.size > 0;
      return {
        ...p,
        myVotes: mine,
        totalVoters: Math.max(0, p.totalVoters + (nowVoted && !hadVoted ? 1 : !nowVoted && hadVoted ? -1 : 0)),
        options: p.options.map((o) => ({
          ...o,
          count: Math.max(0, o.count + (after.has(o.id) ? 1 : 0) - (before.has(o.id) ? 1 : 0)),
        })),
      };
    };
    setPolls((prev) => ({ ...prev, [poll.messageId]: apply(poll, optionIds) }));
    try {
      await votePoll(poll.id, optionIds);
      setError(null);
    } catch (err) {
      setPolls((prev) => ({ ...prev, [poll.messageId]: poll }));
      setError(err instanceof Error ? err.message : 'Could not save your vote.');
    }
  }, []);

  const onPollClose = useCallback(async (poll: ChatPoll) => {
    try {
      await closePoll(poll.id);
      setPolls((prev) => ({ ...prev, [poll.messageId]: { ...poll, closed: true } }));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not close that poll.');
    }
  }, []);

  const { notifySent } = live;
  const appendSent = useCallback(
    (created: CommunityChatMessage) => {
      setMessages((prev) =>
        prev.some((m) => m.id === created.id)
          ? prev.map((m) => (m.id === created.id ? created : m))
          : [...prev, created]
      );
      notifySent(created.id);
    },
    [notifySent]
  );

  const toggleMute = async () => {
    if (muteBusy) return;
    setMuteBusy(true);
    try {
      setMuted(await setRoomMuted(channelId, !muted));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not change alerts for this chat.');
    } finally {
      setMuteBusy(false);
    }
  };
  const voice = useVoiceRecorder({ channelId, onSent: appendSent, onError: setError });

  const focusComposer = () => window.setTimeout(() => draftRef.current?.focus(), 50);

  const startReply = (m: CommunityChatMessage) => {
    setEditing(null);
    setReplyTo(m);
    focusComposer();
  };

  const startEdit = (m: CommunityChatMessage) => {
    setReplyTo(null);
    setEditing(m);
    setDraft(m.content);
    focusComposer();
  };

  const cancelCompose = () => {
    if (editing) setDraft('');
    setEditing(null);
    setReplyTo(null);
  };

  const onToggleReaction = async (m: CommunityChatMessage, emoji: string) => {
    if (!selfId || m.isDeleted) return;
    const before = m.reactions;
    const { next, on } = toggleReaction(m.reactions, emoji, selfId);
    setMessages((prev) => prev.map((x) => (x.id === m.id ? { ...x, reactions: next } : x)));
    try {
      await setReaction(m.id, emoji, on);
    } catch (err) {
      setMessages((prev) => prev.map((x) => (x.id === m.id ? { ...x, reactions: before } : x)));
      setError(err instanceof Error ? err.message : 'Could not react. Please try again.');
    }
  };

  const onDelete = async (m: CommunityChatMessage) => {
    try {
      await removeChatMessage(m.id);
      setMessages((prev) =>
        prev.map((x) => (x.id === m.id ? { ...x, isDeleted: true, content: '', attachments: [], reactions: [] } : x))
      );
      if (editing?.id === m.id) cancelCompose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not remove that message.');
    }
  };

  const jumpTo = (messageId: string) => {
    const el = document.getElementById(`msg-${messageId}`);
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setHighlightId(messageId);
    window.setTimeout(() => setHighlightId((h) => (h === messageId ? null : h)), 1600);
  };

  // @mention suggestions while typing "@an…"
  useEffect(() => {
    if (!mentionQuery || isDm) {
      setMentionPeople([]);
      return;
    }
    let alive = true;
    const q = mentionQuery.query.toLowerCase();
    // Room leaders can notify everyone (even people who muted the group).
    const everyoneEntry: ChatMentionPerson[] =
      canPin && ('everyone'.startsWith(q) || 'all'.startsWith(q))
        ? [{ id: 'everyone', name: 'everyone', everyone: true, label: 'Notify everyone in this group' }]
        : [];
    const t = window.setTimeout(() => {
      searchRoomMentions(channelId, mentionQuery.query)
        .then((people) => {
          if (!alive) return;
          setMentionPeople([...everyoneEntry, ...rankByRecentActivity(people, recentAuthorsRef.current).slice(0, 8)]);
        })
        .catch(() => alive && setMentionPeople(everyoneEntry));
    }, 200);
    return () => {
      alive = false;
      window.clearTimeout(t);
    };
  }, [canPin, channelId, isDm, mentionQuery]);

  const pickMention = (person: ChatMentionPerson) => {
    if (!mentionQuery) return;
    const handle = person.everyone ? 'everyone' : mentionHandle(person.name);
    const caret = draftRef.current?.selectionStart ?? draft.length;
    const next = `${draft.slice(0, mentionQuery.start)}@${handle} ${draft.slice(caret)}`;
    if (!person.everyone) mentionPicked.current.set(handle, person.id);
    setDraft(next);
    setMentionQuery(null);
    setMentionPeople([]);
    const pos = mentionQuery.start + handle.length + 2;
    window.setTimeout(() => {
      draftRef.current?.focus();
      draftRef.current?.setSelectionRange(pos, pos);
    }, 0);
  };

  const isLeader = CHAT_LEADER_ROLES.has(String(identity?.role || '').toUpperCase());

  useEffect(() => {
    if (!pendingJump || !messages.length) return;
    if (messages.some((m) => m.id === pendingJump)) {
      const id = pendingJump;
      setPendingJump(null);
      window.setTimeout(() => jumpTo(id), 150);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messages, pendingJump]);

  // Search inside this room
  useEffect(() => {
    if (!searchOpen) return;
    const q = searchQ.trim();
    if (q.length < 2) {
      setSearchHits(null);
      return;
    }
    let alive = true;
    const t = window.setTimeout(() => {
      searchChatMessages(q, channelId)
        .then((hits) => alive && setSearchHits(hits))
        .catch(() => alive && setSearchHits([]));
    }, 300);
    return () => {
      alive = false;
      window.clearTimeout(t);
    };
  }, [channelId, searchOpen, searchQ]);

  const togglePin = async (m: CommunityChatMessage) => {
    const isPinned = pins.some((p) => p.id === m.id);
    try {
      setPins(await setPinned(m.id, !isPinned));
      setPinIndex(0);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not pin that message.');
    }
  };

  const currentPin = pins.length ? pins[Math.min(pinIndex, pins.length - 1)] : null;

  // Call ended (left, or ended for everyone): refresh this room's LIVE status.
  const wasHuddleOpenRef = useRef(huddleOpen);
  useEffect(() => {
    if (wasHuddleOpenRef.current && !huddleOpen) void loadHuddle();
    wasHuddleOpenRef.current = huddleOpen;
  }, [huddleOpen, loadHuddle]);

  const openHuddle = (mode: 'join' | 'start') => {
    openKaLink({ channelId, channelName: roomTitle, audioOnly: isPrayerWatchRoom, mode });
    setHuddleIntent(null);
  };

  useEffect(() => {
    const query = new URLSearchParams(location.search);
    if (query.get('huddle') !== 'join' || query.get('openHuddle') !== '1') return;
    if (!validChannel || isDm || memberAccessState !== 'approved_member' || liveHuddleChannel !== channelId || (activeKaLink && activeKaLink.channelId !== channelId)) return;
    const inviteKey = `${location.key}:${channelId}`;
    if (openedInvite.current === inviteKey) return;
    openedInvite.current = inviteKey;
    if (huddleOpen) return;
    openKaLink({ channelId, channelName: roomTitle, audioOnly: isPrayerWatchRoom, mode: 'join' });
    setHuddleIntent(null);
  }, [location.key, location.search, validChannel, isDm, memberAccessState, liveHuddleChannel, channelId, huddleOpen, activeKaLink, openKaLink, roomTitle, isPrayerWatchRoom]);

  const returningToCall = new URLSearchParams(location.search).get('returnToCall') === '1';
  const restoreOnReturn = useRef(false);
  useEffect(() => {
    if (returningToCall && huddleOpen) {
      restoreOnReturn.current = kaLinkMinimized;
      const query = new URLSearchParams(location.search);
      query.delete('returnToCall');
      query.delete('huddle');
      const search = query.toString();
      navigate({ pathname: location.pathname, search: search ? `?${search}` : '', hash: location.hash }, { replace: true, state: location.state });
      return;
    }
    if (restoreOnReturn.current) {
      restoreOnReturn.current = false;
      if (huddleOpen && activeKaLink) openKaLink(activeKaLink);
    }
  }, [returningToCall, huddleOpen, kaLinkMinimized, activeKaLink, openKaLink, location, navigate]);

  const files = messages.flatMap((m) => m.isDeleted ? [] :
    (m.attachments || []).map((attachment) => ({ messageId: m.id, attachment }))).reverse();
  const media = files.filter(({ attachment }) => attachment.kind === 'image' && attachment.url).slice(0, 4);
  const seenEvents = new Set<string>();
  const events = messages.flatMap((message) => {
    const card = cards[message.id];
    if (message.isDeleted || card?.kind !== 'event') return [];
    const event = card.event;
    if (!event?.startsAt || !(Date.parse(event.startsAt) >= Date.now()) || seenEvents.has(event.id)) return [];
    seenEvents.add(event.id);
    return [{ messageId: message.id, title: event.title, startsAt: event.startsAt }];
  }).sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
  const libraryItems = library === 'files'
    ? files.map(({ messageId, attachment }) => ({ messageId, key: `${messageId}-${attachment.id}`, label: attachment.name }))
    : events.map(({ messageId, title }) => ({ messageId, key: messageId, label: title }));

  if (!validChannel) {
    return (
      <main className="ka-link-chat-surface flex-1 bg-white px-5 pt-10 pb-28">
        <Link
          to="/community/chat"
          className="inline-flex items-center gap-2 text-burgundy text-sm font-bold min-h-[44px]"
        >
          <ArrowLeft size={18} aria-hidden />
          Channels
        </Link>
        <p className="mt-6 text-sm text-burgundy">That channel link is not valid.</p>
      </main>
    );
  }

  return (
    <main className={`ka-link-chat-surface chat-conversation min-w-0 flex-1 bg-white flex flex-col min-h-[70vh] lg:h-full lg:min-h-0 lg:overflow-hidden ${isDm ? 'px-4 lg:px-8 pt-4 lg:pt-5 pb-2' : 'kl-room-redesign'}`}>
      <nav className="kl-room-mobile-nav sticky top-0 z-30 shrink-0 lg:hidden" aria-label="Chat navigation">
        <Link
          to={isDm ? '/community/chat?tab=messages' : '/community/chat'}
          className="inline-flex min-h-[44px] items-center gap-2 px-3 text-sm font-bold"
        >
          <ArrowLeft size={18} aria-hidden />
          Back to lobby
        </Link>
      </nav>
      <div className={`flex min-w-0 flex-wrap items-center justify-between gap-x-2 ${isDm ? 'mb-4 border-b border-[#ded8cb] pb-3' : 'kl-room-hero'}`}>
        {!isDm && <span className="kl-room-emblem" aria-hidden />}
        <div className="min-w-0 flex-1">
          {isDm && partnerId ? (
            <button
              type="button"
              onClick={() => openMemberCard({ id: partnerId, name: roomTitle })}
              className="flex max-w-full items-center gap-1.5 text-left"
              aria-label={`About ${roomTitle}`}
            >
              <OnlineDot userId={partnerId} size={9} />
              <h1 className="min-w-0 truncate text-base font-bold text-[#123527] lg:text-lg" title={roomTitle}>{roomTitle}</h1>
            </button>
          ) : (
            <h1 className="min-w-0 truncate font-display text-xl font-bold sm:text-3xl" title={roomTitle}>{announceOnly && <Megaphone size={16} className="mr-1 inline text-gold-ink" aria-label="Announcements"/>}{roomTitle}{huddleLive && !isDm && <span className="ml-2 inline-block h-2 w-2 rounded-full bg-emerald-500" role="status" aria-label="Live Ka Link"/>}</h1>
          )}
          {!isDm && roomVisibility && <p className="text-xs text-white/85">{roomVisibility === 'private' ? 'Private room' : roomVisibility === 'ministry' ? 'Ministry room' : 'Ka Link room'}</p>}
          {/* Dec 9: "Ann is typing…" right under the name (WhatsApp style); otherwise "Online now" in a DM. */}
          {live.typingText ? (
            <p className="ka-typing-line flex items-center gap-1 truncate text-xs font-semibold" aria-hidden>
              <span className="inline-flex items-center gap-0.5">
                <span className="awc-typing-dot" />
                <span className="awc-typing-dot" style={{ animationDelay: '0.18s' }} />
                <span className="awc-typing-dot" style={{ animationDelay: '0.36s' }} />
              </span>
              <span className="truncate">{isDm ? 'typing…' : live.typingText}</span>
            </p>
          ) : isDm && partnerId && partnerOnline ? (
            <p className="text-xs font-semibold text-green-700">Online now</p>
          ) : null}
        </div>
        <div className="flex max-w-full flex-wrap items-center justify-end gap-1">
          <button
            type="button"
            onClick={() => {
              setSearchOpen((v) => !v);
              setSearchQ('');
              setSearchHits(null);
            }}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center text-burgundy rounded-xl"
            aria-label="Search this chat"
            aria-expanded={searchOpen}
          >
            <Search size={18} />
          </button>
          {openRequests.length ? (
            <button
              type="button"
              onClick={() => setRequestsOpen(true)}
              className="relative min-h-[44px] min-w-[44px] flex items-center justify-center text-burgundy rounded-xl"
              aria-label={`Open requests: ${openRequests.length}`}
            >
              <ClipboardList size={19} />
              <span className="absolute top-1 right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-burgundy text-white text-[11px] font-black leading-[18px] text-center">
                {openRequests.length}
              </span>
            </button>
          ) : null}
          {!isDm ? (
            <button
              type="button"
              onClick={() => setInfoOpen(true)}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center text-burgundy rounded-xl"
              aria-label="Group info"
            >
              <Info size={18} />
            </button>
          ) : null}
          {!isDm && !huddleLive && !huddleOpen && mayStart ? (
            <button
              type="button"
              onClick={() => openHuddle('start')}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#d9ae50] text-[#123527] text-sm font-bold min-h-[44px] px-3"
            >
              <Radio size={16} aria-hidden />
              Start Ka Link
            </button>
          ) : null}
          <button
            type="button"
            onClick={async () => {
              if (archiving) return;
              setArchiving(true);
              try {
                await setChatArchived(channelId, true);
                navigate('/community/chat', { replace: true, state: { archived: roomTitle } });
              } catch (err) {
                setError(err instanceof Error ? err.message : 'Could not archive this chat.');
                setArchiving(false);
              }
            }}
            disabled={archiving}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center text-burgundy rounded-xl disabled:opacity-50"
            aria-label="Archive this chat"
            title="Archive this chat (it comes back when someone posts)"
          >
            <Archive size={18} />
          </button>
          {isDm && dmCall ? (
            <>
              <button
                type="button"
                onClick={() => placeCall(false)}
                disabled={callBusy}
                className="min-h-[44px] min-w-[40px] flex items-center justify-center text-burgundy rounded-xl active:bg-burgundy/10 disabled:opacity-40"
                aria-label={`Audio call ${roomTitle}`}
                title="Audio call"
                data-dm-call="voice"
              >
                <Phone size={19} aria-hidden />
              </button>
              <button
                type="button"
                onClick={() => placeCall(true)}
                disabled={callBusy}
                className="min-h-[44px] min-w-[40px] flex items-center justify-center text-burgundy rounded-xl active:bg-burgundy/10 disabled:opacity-40"
                aria-label={`Video call ${roomTitle}`}
                title="Video call"
                data-dm-call="video"
              >
                <Video size={20} aria-hidden />
              </button>
            </>
          ) : null}
          <button
            type="button"
            onClick={() => void toggleMute()}
            disabled={muteBusy}
            className={`inline-flex items-center gap-1.5 text-sm font-bold min-h-[44px] px-2 rounded-xl ${
              muted ? 'text-gray-500' : 'text-burgundy'
            }`}
            aria-pressed={muted}
            aria-label={muted ? 'Alerts muted for this chat. Tap to unmute.' : 'Mute alerts for this chat'}
            title={muted ? 'Unmute alerts' : 'Mute alerts'}
          >
            {muted ? <BellOff size={18} aria-hidden /> : <Bell size={18} aria-hidden />}
            <span className="hidden sm:inline">{muted ? 'Muted' : 'Mute'}</span>
          </button>
          {isDm ? (
            <button
              type="button"
              onClick={() => setDmMenuOpen(true)}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center text-burgundy rounded-xl active:bg-burgundy/10"
              aria-label={`More options for ${roomTitle}`}
              aria-haspopup="dialog"
              title="More"
            >
              <MoreHorizontal size={20} aria-hidden />
            </button>
          ) : null}
        </div>
      </div>

      <div className={isDm ? 'contents' : 'kl-room-layout'}>
      <div className={isDm ? 'contents' : 'kl-room-thread'}>
      {!isDm && (
        <nav className="kl-room-tools" aria-label="Room tools">
          <button type="button" className="kl-room-tool-current" onClick={() => bottomRef.current?.scrollIntoView({ block: 'end' })}><MessageCircle size={17} aria-hidden /> Chat</button>
          {isPrayerWatchRoom && <a href={PRAYER_WATCH_URL}><ClipboardList size={17} aria-hidden /> Prayer Requests</a>}
          <Link to="/bible"><BookOpen size={17} aria-hidden /> Verses</Link>
          <button type="button" onClick={() => setLibrary('files')}><FolderOpen size={17} aria-hidden /> Files</button>
          <button type="button" onClick={() => setLibrary('events')}><CalendarDays size={17} aria-hidden /> Events</button>
        </nav>
      )}

      {isDm && youBlocked ? (
        <div className="mb-3 flex items-center gap-3 rounded-2xl bg-gray-50 border border-gray-200 pl-4 pr-1 py-1">
          <Ban size={16} className="text-gray-500 shrink-0" aria-hidden />
          <p className="flex-1 text-sm text-gray-600">You blocked {roomTitle}. They can’t message you.</p>
          <button
            type="button"
            onClick={() => void unblock()}
            disabled={unblocking}
            className="shrink-0 min-h-[40px] px-3 rounded-xl text-sm font-bold text-burgundy active:bg-burgundy/10 disabled:opacity-50"
          >
            {unblocking ? 'Unblocking…' : 'Unblock'}
          </button>
        </div>
      ) : null}
      {safetyNotice ? (
        <p className="mb-3 rounded-2xl bg-wine text-cream text-sm px-4 py-3" role="status">
          {safetyNotice}
        </p>
      ) : null}

      {searchOpen ? (
        <div className="mb-3 rounded-2xl bg-white border border-gray-200 shadow-sm p-3">
          <label className="relative block">
            <span className="sr-only">Search this chat</span>
            <Search size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" aria-hidden />
            <input
              autoFocus
              value={searchQ}
              onChange={(e) => setSearchQ(e.target.value)}
              placeholder="Search messages in this chat…"
              className="w-full min-h-[48px] rounded-xl border border-gray-200 pl-10 pr-4 text-base focus:outline-none focus:ring-2 focus:ring-burgundy/30"
            />
          </label>
          {searchHits !== null ? (
            searchHits.length ? (
              <ul className="mt-2 max-h-72 overflow-y-auto divide-y divide-gray-100">
                {searchHits.map((h) => {
                  const loaded = messages.some((m) => m.id === h.id);
                  return (
                    <li key={h.id}>
                      <button
                        type="button"
                        onClick={() => {
                          if (loaded) {
                            setSearchOpen(false);
                            jumpTo(h.id);
                          }
                        }}
                        className="w-full text-left px-2 py-3 hover:bg-gray-50 active:bg-gray-50"
                      >
                        <span className="block text-xs font-bold text-burgundy">
                          {h.authorName}
                          {h.createdAt ? ` · ${new Date(h.createdAt).toLocaleDateString()}` : ''}
                          {!loaded ? ' · older message' : ''}
                        </span>
                        <span className="block text-sm text-[#1A1A1A] line-clamp-2">{h.content}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="text-sm text-gray-500 mt-2 px-1">No messages found.</p>
            )
          ) : null}
        </div>
      ) : null}

      {currentPin ? (
        <div className="sticky top-0 z-[5] mb-3 flex items-stretch gap-2 rounded-2xl bg-white border border-gold/50 shadow-sm overflow-hidden">
          <button
            type="button"
            onClick={() => {
              if (messages.some((m) => m.id === currentPin.id)) jumpTo(currentPin.id);
              if (pins.length > 1) setPinIndex((i) => (i + 1) % pins.length);
            }}
            className="flex-1 min-w-0 flex items-center gap-3 px-3 py-2 text-left"
            aria-label={`Pinned message from ${currentPin.authorName}. Tap to see it.`}
          >
            <Pin size={18} className="text-gold-ink shrink-0" aria-hidden />
            <span className="min-w-0">
              <span className="block text-xs font-bold text-gold-ink">
                Pinned{pins.length > 1 ? ` · ${Math.min(pinIndex, pins.length - 1) + 1} of ${pins.length}` : ''}
              </span>
              <span className="block text-sm text-[#1A1A1A] truncate">{currentPin.content || '📎 Attachment'}</span>
            </span>
          </button>
        </div>
      ) : null}

      {showNotStarted ? (
        <div
          className="mb-4 rounded-2xl border border-gold/40 bg-gold/10 px-4 py-3 text-sm font-semibold text-[#1A1A1A]"
          role="status"
        >
          {HUDDLE_NOT_STARTED_TEXT}
        </div>
      ) : null}

      {huddleIntent && !huddleOpen && !isDm && (huddleLive || huddleIntent === 'join' || mayStart) ? (
        <div className="mb-4 rounded-2xl bg-wine p-4 text-cream shadow-lg">
          <p className="text-sm font-semibold text-cream/85">
            {huddleLive || huddleIntent === 'join'
              ? returningToCall ? 'Return to the Ka Link call in this room.' : 'A Live Ka Link is running in this channel.'
              : 'Start a Live Ka Link here. Others in this channel can join from Home.'}
          </p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => openHuddle(huddleLive || huddleIntent === 'join' ? 'join' : 'start')}
              className="min-h-[48px] rounded-xl bg-leaf text-wine text-sm font-extrabold inline-flex items-center justify-center gap-1.5"
            >
              <Radio size={16} aria-hidden />
              {huddleLive || huddleIntent === 'join' ? returningToCall ? 'Rejoin Ka Link' : 'Join Ka Link' : 'Start Ka Link'}
            </button>
            <button
              type="button"
              onClick={() => setHuddleIntent(null)}
              className="min-h-[48px] rounded-xl border border-cream/40 text-sm font-bold"
            >
              Not now
            </button>
          </div>
        </div>
      ) : null}

      {huddleLive && !huddleOpen && !isDm ? (
        <div className="sticky top-0 z-20 mb-4 -mx-1 px-1">
          <button
            type="button"
            onClick={() => openHuddle('join')}
            className="w-full flex items-center justify-between gap-3 rounded-2xl bg-burgundy text-white px-4 py-3 shadow-lg min-h-[52px]"
          >
            <span className="flex items-center gap-2 min-w-0">
              <Radio size={18} className="text-gold shrink-0" aria-hidden />
              <span className="text-left min-w-0">
                <span className="block text-xs font-black uppercase tracking-widest text-gold-ink">
                  Live now
                </span>
                <span className="block text-sm font-bold truncate">
                  Join Ka Link
                  {huddleCount > 0 ? ` · ${huddleCount} in room` : ''}
                </span>
              </span>
            </span>
            <span className="shrink-0 inline-flex items-center gap-1 rounded-md bg-emerald-500 text-white text-xs font-black uppercase tracking-wider px-2 py-1">
              <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" aria-hidden />
              Live
            </span>
          </button>
        </div>
      ) : null}

      {validChannel && !isDm ? (
        <RoomRecordingsBanner
          channelId={channelId}
          roomName={roomTitle}
          canModerate={canManage || canDeleteOthers}
          onMinutesPosted={() => void load()}
        />
      ) : null}

      <div className="min-h-0 min-w-0 flex-1 overflow-y-auto no-scrollbar pb-5"><div className="mx-auto w-full max-w-3xl space-y-2.5 pt-2">
        {loading ? (
          <div className="flex items-center justify-center py-16 text-gray-500 gap-2">
            <Loader2 className="animate-spin" size={18} aria-hidden />
            Loading messages…
          </div>
        ) : error && messages.length === 0 ? (
          <div className="bg-white rounded-3xl border border-gray-100 shadow-sm p-6 space-y-4">
            <p className="text-sm text-burgundy font-medium">{error}</p>
            <Button type="button" onClick={() => void load()}>
              Try again
            </Button>
          </div>
        ) : messages.length === 0 ? (
          <p className="text-sm text-gray-500 text-center py-12">
            No messages yet. Say hello to get started.
          </p>
        ) : (
          messages.map((msg, index) => (
            <React.Fragment key={msg.id}>
            {!isDm && Number.isFinite(Date.parse(msg.createdAt)) &&
              new Date(msg.createdAt).toDateString() !== new Date(messages[index - 1]?.createdAt ?? '').toDateString() && (
                <div className="kl-room-date"><span>{new Date(msg.createdAt).toDateString() === new Date().toDateString()
                  ? 'Today' : new Date(msg.createdAt).toLocaleDateString(undefined, { dateStyle: 'medium' })}</span></div>
              )}
            <ChatMessageBubble
              message={msg}
              selfId={selfId}
              isDm={isDm}
              highlighted={highlightId === msg.id}
              onReply={startReply}
              onOpenActions={setActionsFor}
              onToggleReaction={(m, e) => void onToggleReaction(m, e)}
              onJumpTo={jumpTo}
              poll={polls[msg.id] || null}
              onPollVote={onPollVote}
              onPollClose={onPollClose}
              canCloseAnyPoll={isLeader}
              card={cards[msg.id] || null}
              onCardGoing={onCardGoing}
              onCardServe={onCardServe}
              request={requests[msg.id] || null}
              onRequestAction={onRequestAction}
            />
            </React.Fragment>
          ))
        )}
        <TypingBubble typers={live.typers} label={live.typingText} isDm={isDm} />
        <div ref={bottomRef} />
      </div></div>

      {/* Screen readers still hear "Ann is typing…" */}
      <p className="sr-only" aria-live="polite">
        {live.typingText}
      </p>

      {error && messages.length > 0 ? (
        <p className="text-xs text-burgundy mb-2">{error}</p>
      ) : null}

      {!canPost ? (
        <div className="sticky bottom-0 z-10 bg-eggshell/95 backdrop-blur-sm py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <p className="rounded-2xl bg-white border border-gray-200 px-4 py-3 text-sm text-gray-600 text-center flex items-center justify-center gap-2">
            <Megaphone size={16} className="text-gold-ink" aria-hidden />
            Only leaders can send messages here. You can still react 🙏
          </p>
        </div>
      ) : (
      <div className="chat-composer-area sticky bottom-0 z-10 mx-auto w-full max-w-3xl pt-2">
      {mentionQuery && mentionPeople.length ? (
        <ul
          className="mb-2 rounded-2xl bg-white border border-gray-200 shadow-lg overflow-hidden"
          role="listbox"
          aria-label="Mention someone"
          style={{ maxHeight: '19rem', overflowY: 'auto' }}
        >
          {mentionPeople.map((p) => (
            <li key={p.id}>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => pickMention(p)}
                className="w-full min-h-[52px] px-3 flex items-center gap-3 text-left active:bg-gold/20 hover:bg-gray-50"
              >
                <span
                  className={`h-9 w-9 shrink-0 rounded-full text-xs font-bold flex items-center justify-center ${
                    p.everyone ? 'bg-gold/30 text-gold-ink' : 'bg-burgundy/10 text-burgundy'
                  }`}
                  aria-hidden
                >
                  {p.everyone ? <Megaphone size={16} /> : initialsOf(p.name)}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-[#1A1A1A] truncate">
                    {p.everyone ? '@everyone' : p.name}
                  </span>
                  {p.label ? <span className="block text-xs text-gray-500 truncate">{p.label}</span> : null}
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      {replyTo || editing ? (
        <div className="mb-1 flex items-center gap-3 rounded-2xl bg-white border-l-4 border-burgundy border-y border-r border-gray-100 px-3 py-2">
          {editing ? (
            <Pencil size={18} className="text-burgundy shrink-0" aria-hidden />
          ) : (
            <CornerUpLeft size={18} className="text-burgundy shrink-0" aria-hidden />
          )}
          <div className="min-w-0 flex-1">
            <p className="text-xs font-bold text-burgundy">
              {editing ? 'Editing your message' : `Replying to ${replyTo?.author.id === selfId ? 'yourself' : replyTo?.author.name}`}
            </p>
            {!editing && replyTo ? (
              <p className="text-sm text-gray-600 truncate">
                {replyTo.content || (replyTo.attachments?.length ? '📎 Attachment' : '')}
              </p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={cancelCompose}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center text-gray-500"
            aria-label={editing ? 'Cancel editing' : 'Cancel reply'}
          >
            <X size={18} />
          </button>
        </div>
      ) : null}

      <form
        className="chat-composer mb-[max(0.5rem,env(safe-area-inset-bottom))] flex flex-col gap-2 lg:flex-row lg:items-end rounded-2xl p-2"
        onSubmit={(e) => {
          e.preventDefault();
          void onSend();
        }}
      >
        {!voice.recording ? (
          <>
            <label className="sr-only" htmlFor="chat-draft">
              Message
            </label>
            <textarea
              ref={draftRef}
              id="chat-draft"
              value={draft}
              onChange={(e) => {
                setDraft(e.target.value);
                if (e.target.value.trim()) live.notifyTyping();
                setMentionQuery(isDm ? null : activeMentionQuery(e.target.value, e.target.selectionStart ?? e.target.value.length));
              }}
              onKeyDown={(e) => {
                if (e.key === 'Escape' && mentionQuery) {
                  setMentionQuery(null);
                  return;
                }
                if (e.key === 'Escape' && (replyTo || editing)) cancelCompose();
                // Desktop: Enter sends, Shift+Enter adds a line. Phones keep Enter for new lines.
                if (e.key === 'Enter' && !e.shiftKey && window.matchMedia?.('(min-width: 1024px)').matches) {
                  e.preventDefault();
                  if (mentionPeople.length && mentionQuery) pickMention(mentionPeople[0]);
                  else void onSend();
                }
              }}
              rows={2}
              placeholder={editing ? 'Edit your message…' : 'Write a message…'}
              className="chat-composer-input w-full min-w-0 resize-none rounded-xl border px-3 py-2 text-base lg:flex-1 lg:py-3 lg:text-sm focus:outline-none focus:ring-2 focus:ring-burgundy/30"
              maxLength={4000}
              disabled={sending}
            />
          </>
        ) : null}
        <div className={`flex min-w-0 flex-wrap items-center gap-2 ${voice.recording ? 'lg:flex-1' : ''}`}>
          {!isDm && !huddleOpen && (huddleLive || mayStart) ? (
            <button
              type="button"
              onClick={() => openHuddle(huddleLive ? 'join' : 'start')}
              className={`relative min-h-[48px] min-w-[48px] rounded-2xl flex items-center justify-center ${
                huddleLive ? 'bg-emerald-600 text-white' : 'bg-gold/25 text-burgundy'
              }`}
              aria-label={huddleLive ? 'Join live Ka Link' : 'Start a live Ka Link'}
              data-chat-huddle-button="true"
            >
              <Radio size={20} aria-hidden />
              {huddleLive ? (
                <span
                  className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-white animate-pulse"
                  aria-hidden
                />
              ) : null}
            </button>
          ) : null}
          {voice.recording ? (
            <VoiceRecordingBar seconds={voice.seconds} onCancel={voice.cancel} onSend={voice.send} />
          ) : (
            <>
              <ChatAttachButton
                channelId={channelId}
                disabled={sending || voice.sending}
                onSent={appendSent}
                onError={setError}
                onPoll={() => setPollComposerOpen(true)}
                onShareCard={() => setCardPickerOpen(true)}
                onRequest={() => setRequestComposerOpen(true)}
              />
              <div className="ml-auto flex items-center gap-2">
                <ComposerEmojiPicker inputRef={draftRef} value={draft} maxLength={4000} disabled={sending || voice.sending}
                  onChange={(next) => {
                    setDraft(next);
                    setMentionQuery(null);
                    if (next.trim()) live.notifyTyping();
                  }} />
                {!draft.trim() && !sending && voice.supported ? (
                  <MicButton onClick={() => void voice.start()} busy={voice.sending} />
                ) : null}
                <button
                  type="submit"
                  disabled={sending || !draft.trim()}
                  className="min-h-[48px] min-w-[48px] shrink-0 rounded-2xl bg-burgundy text-white flex items-center justify-center disabled:opacity-40"
                  aria-label="Send message"
                >
                  {sending ? <Loader2 className="animate-spin" size={18} /> : <Send size={18} />}
                </button>
              </div>
            </>
          )}
        </div>
      </form>
      </div>
      )}

      </div>
      {!isDm && (
        <aside className="kl-room-details" aria-label="Room details">
          <div className="flex items-center gap-3">
            <span className="kl-room-emblem" aria-hidden />
            <h2 className="min-w-0 break-words text-lg font-extrabold">{roomTitle}</h2>
          </div>
          {roomDescription && <p className="mt-3 text-sm leading-relaxed">{roomDescription}</p>}
          <div className="kl-room-shortcuts">
            <button type="button" onClick={() => setInfoOpen(true)}><Users size={19} aria-hidden /> {canManage ? 'Manage group' : 'Group info'}</button>
            <button type="button" onClick={() => void toggleMute()} disabled={muteBusy} aria-pressed={muted}>
              {muted ? <BellOff size={19} aria-hidden /> : <Bell size={19} aria-hidden />}{muted ? 'Unmute' : 'Mute'}
            </button>
            {huddleLive && !huddleOpen && <button type="button" onClick={() => openHuddle('join')}><Radio size={19} aria-hidden /> Join live</button>}
          </div>
          <section>
            <h3><Pin size={17} aria-hidden /> Pinned</h3>
            {currentPin ? <p className="kl-room-detail-item line-clamp-3">{currentPin.content || 'Attachment'}</p> : <p className="text-sm text-gray-600">No pinned messages</p>}
          </section>
          <section>
            <h3><CalendarDays size={17} aria-hidden /> Upcoming</h3>
            {events[0] ? (
              <button type="button" className="kl-room-detail-item w-full text-left" onClick={() => setLibrary('events')}>
                <strong className="block">{events[0].title}</strong>
                <span>{new Date(events[0].startsAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}</span>
              </button>
            ) : <p className="text-sm text-gray-600">No upcoming events shared</p>}
          </section>
          <section>
            <h3><FolderOpen size={17} aria-hidden /> Shared media <button type="button" className="ml-auto min-h-11 text-xs underline" onClick={() => setLibrary('files')}>View files</button></h3>
            {media.length > 0 && <div className="grid grid-cols-4 gap-2">
              {media.map(({ messageId, attachment }) => (
                <button key={`${messageId}-${attachment.id}`} type="button" className="overflow-hidden rounded-lg" onClick={() => jumpTo(messageId)} aria-label={`Show ${attachment.name} in chat`}>
                  <img className="aspect-square w-full object-cover" src={attachment.url!} alt="" loading="lazy" />
                </button>
              ))}
            </div>}
          </section>
        </aside>
      )}
      </div>

      {library && (
        <Portal>
          <div className="fixed inset-0 z-[500] grid place-items-center bg-black/50 p-4" onClick={() => setLibrary(null)}>
            <section role="dialog" aria-modal="true" aria-labelledby="room-library-title" className="kl-light w-full max-w-lg rounded-3xl bg-white p-5 shadow-xl" onClick={(e) => e.stopPropagation()}
              onKeyDown={(e) => { if (e.key === 'Escape') setLibrary(null); }}>
              <div className="flex items-center justify-between gap-2">
                <h2 id="room-library-title" className="text-lg font-bold">{library === 'files' ? 'Recent shared files' : 'Upcoming shared events'}</h2>
                <button type="button" autoFocus className="grid h-11 w-11 place-items-center" aria-label="Close" onClick={() => setLibrary(null)}><X size={20} /></button>
              </div>
              <ul className="max-h-[65dvh] overflow-y-auto divide-y divide-gray-200">
                {libraryItems.map(({ messageId, key, label }) => (
                  <li key={key}><button type="button" className="min-h-11 w-full break-words py-2 text-left text-sm"
                    onClick={() => { setLibrary(null); jumpTo(messageId); }}>{label}</button></li>
                ))}
              </ul>
              {libraryItems.length === 0 && <p className="py-4 text-sm">{library === 'files' ? 'No files in recent messages.' : 'No upcoming events in recent messages.'}</p>}
            </section>
          </div>
        </Portal>
      )}

      {infoOpen ? (
        <GroupInfoSheet
          key={channelId}
          ministryAccess={ministryAccess}
          channelId={channelId}
          name={roomTitle}
          description={roomDescription}
          visibility={roomVisibility}
          announceOnly={announceOnly}
          canManage={canManage}
          selfId={selfId}
          onClose={() => setInfoOpen(false)}
          onChanged={(patch) => {
            if (patch.name) setVaultRoomName(patch.name);
            if (patch.description !== undefined) setRoomDescription(patch.description);
            if (patch.announceOnly !== undefined) setAnnounceOnly(patch.announceOnly);
            if (patch.ministryAccess !== undefined) setMinistryAccess(patch.ministryAccess);
          }}
        />
      ) : null}

      {actionsFor ? (
        <MessageActions
          message={actionsFor}
          selfId={selfId}
          canEdit={canEditMessage(actionsFor, selfId) && !polls[actionsFor.id] && !cards[actionsFor.id] && !requests[actionsFor.id] && !String(actionsFor.content || '').startsWith(REQUEST_PREFIX) && !String(actionsFor.content || '').startsWith(POLL_MESSAGE_PREFIX) && !isCardMessageText(actionsFor.content)}
          canDelete={actionsFor.author.id === selfId || isLeader || canDeleteOthers}
          canPin={canPin}
          isPinned={pins.some((p) => p.id === actionsFor.id)}
          onTogglePin={() => void togglePin(actionsFor)}
          onClose={() => setActionsFor(null)}
          onReact={(e) => void onToggleReaction(actionsFor, e)}
          onReply={() => startReply(actionsFor)}
          onEdit={() => startEdit(actionsFor)}
          onDelete={() => onDelete(actionsFor)}
          onReport={(reason, note) => reportChatMessage(actionsFor.id, reason, note)}
          onWarnOrBlock={
            !isDm && (isLeader || canPin) && isConductTargetId(actionsFor.author.id)
              ? () =>
                  setConductTarget({
                    userId: actionsFor.author.id,
                    name: actionsFor.author.name || 'This member',
                    place: 'chat',
                    channelId,
                  })
              : undefined
          }
        />
      ) : null}

      {conductTarget ? <ConductSheet target={conductTarget} onClose={() => setConductTarget(null)} /> : null}

      {requestComposerOpen ? (
        <RequestComposerSheet
          onCancel={() => setRequestComposerOpen(false)}
          onCreate={async (input) => {
            const { message, request } = await createRequest(channelId, input);
            setRequests((prev) => ({ ...prev, [message.id]: request }));
            setOpenRequests((prev) => [request, ...prev]);
            appendSent(message);
            setRequestComposerOpen(false);
            setError(null);
          }}
        />
      ) : null}

      {requestsOpen ? (
        <Portal>
          <div className="fixed inset-0 z-[500] bg-black/40 flex items-end lg:items-center justify-center" onClick={() => setRequestsOpen(false)}>
            <div
              onClick={(e) => e.stopPropagation()}
              role="dialog"
              aria-modal="true"
              aria-labelledby="open-requests-title"
              className="w-full max-w-[500px] max-h-[88vh] flex flex-col rounded-t-3xl lg:rounded-3xl bg-eggshell shadow-2xl p-4 pb-[max(1rem,env(safe-area-inset-bottom))] gap-3"
            >
              <div className="flex items-center justify-between px-1">
                <h2 id="open-requests-title" className="flex items-center gap-2 text-xl font-bold text-[#1A1A1A]">
                  <ClipboardList size={22} className="text-burgundy" aria-hidden /> Open requests
                </h2>
                <button
                  type="button"
                  onClick={() => setRequestsOpen(false)}
                  className="min-h-[44px] min-w-[44px] rounded-full bg-white text-gray-700 flex items-center justify-center"
                  aria-label="Close"
                >
                  <X size={20} />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto space-y-3">
                {openRequests.length ? (
                  openRequests.map((r) => (
                    <div key={r.id} className="space-y-1">
                      <RequestCard request={requests[r.messageId] || r} onAction={onRequestAction} />
                      <button
                        type="button"
                        onClick={() => {
                          setRequestsOpen(false);
                          jumpTo(r.messageId);
                        }}
                        className="text-xs font-bold text-burgundy underline underline-offset-2 px-1 min-h-[32px]"
                      >
                        Show in chat
                      </button>
                    </div>
                  ))
                ) : (
                  <p className="text-sm text-gray-500 text-center py-8">No open requests. 🙏</p>
                )}
              </div>
            </div>
          </div>
        </Portal>
      ) : null}

      {cardPickerOpen ? (
        <CardPickerSheet
          onCancel={() => setCardPickerOpen(false)}
          onShare={async (pick) => {
            const message = await shareCard(channelId, pick.kind, pick.id, pick.title, pick.note);
            appendSent(message);
            setCardPickerOpen(false);
            const fresh = await fetchCards([message.id]).catch(() => []);
            if (fresh[0]) setCards((prev) => ({ ...prev, [message.id]: fresh[0] }));
            setError(null);
          }}
        />
      ) : null}

      {pollComposerOpen ? (
        <PollComposerSheet
          onCancel={() => setPollComposerOpen(false)}
          onCreate={async (input) => {
            const { message, poll } = await createPoll(channelId, input);
            setPolls((prev) => ({ ...prev, [message.id]: poll }));
            appendSent(message);
            setPollComposerOpen(false);
            setError(null);
          }}
        />
      ) : null}

      {dmMenuOpen ? (
        <Portal>
          <div className="fixed inset-0 z-[500] bg-black/40 flex items-end lg:items-center justify-center" onClick={() => setDmMenuOpen(false)}>
            <div
              className="w-full max-w-[500px] lg:max-w-[400px] bg-white rounded-t-3xl lg:rounded-3xl shadow-2xl p-2 pb-[max(1rem,env(safe-area-inset-bottom))]"
              onClick={(e) => e.stopPropagation()}
              role="dialog"
              aria-modal="true"
              aria-label={`Options for ${roomTitle}`}
            >
              <p className="px-4 pt-3 pb-2 text-sm text-gray-500 truncate">{roomTitle}</p>
              {youBlocked ? (
                <button
                  type="button"
                  disabled={unblocking}
                  onClick={() => void unblock()}
                  className="w-full min-h-[56px] flex items-center gap-4 px-4 text-base font-semibold text-[#1A1A1A] rounded-2xl active:bg-gray-50 hover:bg-gray-50 disabled:opacity-50"
                >
                  <Ban size={20} className="text-burgundy" aria-hidden /> Unblock {roomTitle}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setDmMenuOpen(false);
                    setDmBlockOpen(true);
                  }}
                  className="w-full min-h-[56px] flex items-center gap-4 px-4 text-base font-semibold text-rose-600 rounded-2xl active:bg-rose-50 hover:bg-rose-50"
                >
                  <Ban size={20} aria-hidden /> Block {roomTitle}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setDmMenuOpen(false);
                  setDmReportOpen(true);
                }}
                className="w-full min-h-[56px] flex items-center gap-4 px-4 text-base font-semibold text-rose-600 rounded-2xl active:bg-rose-50 hover:bg-rose-50"
              >
                <Flag size={20} aria-hidden /> Report to church leaders
              </button>
              <p className="px-4 pt-1 pb-1 text-xs text-gray-500">
                Reports go privately to church leaders with the recent messages. {roomTitle} isn’t told.
              </p>
            </div>
          </div>
        </Portal>
      ) : null}

      {dmBlockOpen ? (
        <DmBlockSheet
          target={{ id: channelId, title: roomTitle }}
          onClose={() => setDmBlockOpen(false)}
          onBlocked={() => {
            setYouBlocked(true);
            setDmBlockOpen(false);
            notify(`${roomTitle} is blocked. They can’t message you.`);
          }}
          onReportInstead={() => {
            setDmBlockOpen(false);
            setDmReportOpen(true);
          }}
        />
      ) : null}

      {dmReportOpen ? (
        <DmReportSheet
          target={{ id: channelId, title: roomTitle }}
          alreadyBlocked={youBlocked}
          onClose={() => setDmReportOpen(false)}
          onSent={(alsoBlocked) => {
            if (alsoBlocked) setYouBlocked(true);
            setDmReportOpen(false);
            notify(
              alsoBlocked
                ? `Report sent to church leaders, and ${roomTitle} is blocked. Thank you.`
                : 'Report sent to church leaders. Thank you.'
            );
          }}
        />
      ) : null}
    </main>
  );
};
