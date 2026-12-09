import React from 'react';
import { useIsOnline } from '../../lib/onlinePresence';

/**
 * Pulsing green dot for members who have Ka Link open right now (Dec 9).
 * Renders nothing when they're offline, so it costs no space.
 * `corner` pins it to the top-right of an avatar (parent must be `relative`).
 */
export const OnlineDot: React.FC<{
  userId: string | null | undefined;
  size?: number;
  corner?: boolean;
  className?: string;
}> = ({ userId, size = 10, corner = false, className = '' }) => {
  const online = useIsOnline(userId);
  if (!online) return null;
  return (
    <span
      role="img"
      aria-label="Online now"
      title="Online now"
      className={`ka-online-dot ${corner ? 'absolute -right-0.5 -top-0.5 z-[1]' : ''} ${className}`}
      style={{ width: size, height: size }}
    />
  );
};

/** Plain-text status for cards: "Online now" / nothing. */
export const OnlineLabel: React.FC<{ userId: string | null | undefined }> = ({ userId }) => {
  const online = useIsOnline(userId);
  if (!online) return null;
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-green-700">
      <span className="ka-online-dot" style={{ width: 8, height: 8 }} /> Online now
    </span>
  );
};
