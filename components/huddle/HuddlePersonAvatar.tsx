import React, { useState } from 'react';

export function HuddlePersonAvatar({ url, initials, speaking }: {
  url?: string;
  initials: string;
  speaking: boolean;
}) {
  const [failedUrl, setFailedUrl] = useState<string>();
  return (
    <span className={`pr-avatar ${speaking ? 'is-speaking' : ''}`} aria-hidden="true">
      {url && url !== failedUrl ? (
        <img src={url} alt="" referrerPolicy="no-referrer" decoding="async"
          className="h-full w-full rounded-full object-cover"
          onError={() => setFailedUrl(url)} />
      ) : initials}
    </span>
  );
}
