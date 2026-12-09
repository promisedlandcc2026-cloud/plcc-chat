/**
 * Who is online in Ka Link right now (Dec 9, 2026).
 *
 * One app-wide Supabase Realtime presence channel. Each open Ka Link app
 * announces only its member id (no name, phone or anything else). Someone
 * counts as online while their app is open on screen; switching away or
 * closing the app takes them off within seconds.
 *
 * Built for mobile data: presence diffs are tiny, and screens re-render only
 * for the people whose status actually changed (useSyncExternalStore per id).
 */
import { useEffect, useSyncExternalStore } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase } from './supabase';
import { onlineIdsFromState } from './presenceCore';
export { onlineIdsFromState } from './presenceCore';

const TOPIC = 'plcc-ka-link-online-v1';
/** Hidden this long (seconds away from the app) → shown offline. */
const AWAY_AFTER_MS = 20_000;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

let online: ReadonlySet<string> = new Set();
const listeners = new Set<() => void>();

function emit(next: ReadonlySet<string>) {
  online = next;
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Is this member online now? Re-renders only when *their* status changes. */
export function useIsOnline(userId: string | null | undefined): boolean {
  const id = String(userId || '').toLowerCase();
  return useSyncExternalStore(
    subscribe,
    () => (id ? online.has(id) : false),
    () => false
  );
}

/** How many members are online (for a "12 online" label). */
export function useOnlineCount(): number {
  return useSyncExternalStore(subscribe, () => online.size, () => 0);
}

/** Non-hook check (e.g. for sorting a list). */
export function isOnlineNow(userId: string | null | undefined): boolean {
  return Boolean(userId) && online.has(String(userId).toLowerCase());
}

/**
 * Join the online channel for the signed-in member. Mount once near the top of the app.
 * Pass null while signed out / not yet approved.
 */
export function useOnlinePresence(selfId: string | null | undefined) {
  useEffect(() => {
    const me = String(selfId || '').toLowerCase();
    if (!me || !UUID_RE.test(me) || !isSupabaseConfigured || typeof document === 'undefined') {
      emit(new Set());
      return;
    }
    let channel: RealtimeChannel | null = null;
    let tracked = false;
    let awayTimer: number | null = null;
    let syncTimer: number | null = null;
    let disposed = false;

    // Many people joining at once → refresh the dots at most every 1.5 s.
    const scheduleSync = () => {
      if (syncTimer !== null) return;
      syncTimer = window.setTimeout(() => {
        syncTimer = null;
        if (!channel || disposed) return;
        const ids = onlineIdsFromState(channel.presenceState());
        if (tracked) ids.add(me);
        emit(ids);
      }, 1500);
    };

    const track = () => {
      if (!channel || tracked) return;
      tracked = true;
      void channel.track({ at: Date.now() });
      scheduleSync();
    };
    const untrack = () => {
      if (!channel || !tracked) return;
      tracked = false;
      void channel.untrack();
      scheduleSync();
    };

    channel = supabase.channel(TOPIC, { config: { presence: { key: me } } });
    channel
      .on('presence', { event: 'sync' }, scheduleSync)
      .on('presence', { event: 'join' }, scheduleSync)
      .on('presence', { event: 'leave' }, scheduleSync)
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          tracked = false;
          if (document.visibilityState === 'visible') track();
          scheduleSync();
        }
      });

    const onVisibility = () => {
      if (awayTimer !== null) {
        window.clearTimeout(awayTimer);
        awayTimer = null;
      }
      if (document.visibilityState === 'visible') track();
      // A quick glance at another app (or an incoming call) doesn't flip you offline.
      else awayTimer = window.setTimeout(untrack, AWAY_AFTER_MS);
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', untrack);

    return () => {
      disposed = true;
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', untrack);
      if (awayTimer !== null) window.clearTimeout(awayTimer);
      if (syncTimer !== null) window.clearTimeout(syncTimer);
      const ch = channel;
      channel = null;
      if (ch) void supabase.removeChannel(ch);
      emit(new Set());
    };
  }, [selfId]);
}
