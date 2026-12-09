import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { MemberCardSheet, type MemberCardSeed } from '../components/people/MemberCardSheet';

/**
 * Open a member's snapshot from anywhere — chat rooms, DMs, the call screen,
 * the people panel (Dec 9, 2026).
 */
type Ctx = { openMemberCard: (seed: MemberCardSeed) => void };
const MemberCardContext = createContext<Ctx>({ openMemberCard: () => undefined });

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const MemberCardProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [seed, setSeed] = useState<MemberCardSeed | null>(null);
  const openMemberCard = useCallback((next: MemberCardSeed) => {
    // Guests and system messages have no member id — nothing to show.
    if (next?.id && UUID_RE.test(next.id)) setSeed(next);
  }, []);
  const close = useCallback(() => setSeed(null), []);
  const value = useMemo(() => ({ openMemberCard }), [openMemberCard]);
  return (
    <MemberCardContext.Provider value={value}>
      {children}
      {seed ? <MemberCardSheet key={seed.id} seed={seed} onClose={close} /> : null}
    </MemberCardContext.Provider>
  );
};

export function useMemberCardOpener(): Ctx['openMemberCard'] {
  return useContext(MemberCardContext).openMemberCard;
}
