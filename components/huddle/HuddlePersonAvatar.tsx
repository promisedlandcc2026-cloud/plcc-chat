import React, { useRef, useState } from 'react';
import { X } from 'lucide-react';

export function HuddlePersonAvatar({ url, name, initials, speaking }: {
  url?: string;
  name: string;
  initials: string;
  speaking: boolean;
}) {
  const [failedUrl, setFailedUrl] = useState<string>();
  const dialog = useRef<HTMLDialogElement>(null);
  const avatarClass = `pr-avatar ${speaking ? 'is-speaking' : ''}`;

  if (!url || url === failedUrl) {
    return <span className={avatarClass} aria-hidden="true">{initials}</span>;
  }

  return (
    <>
      <button
        type="button"
        className={`${avatarClass} focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#f3d27a]`}
        aria-haspopup="dialog"
        aria-label={`View profile photo for ${name}`}
        onClick={() => dialog.current?.showModal()}
      >
        <img
          src={url}
          alt=""
          referrerPolicy="no-referrer"
          decoding="async"
          className="h-full w-full rounded-full object-cover"
          onError={() => setFailedUrl(url)}
        />
      </button>
      <dialog
        ref={dialog}
        aria-label={`Profile photo for ${name}`}
        className="m-auto max-h-[90dvh] max-w-[calc(100%-2rem)] overflow-auto rounded-2xl border border-white/20 bg-[#10251c] p-0 text-white backdrop:bg-black/75"
        onClick={(event) => {
          if (event.target === event.currentTarget) event.currentTarget.close();
        }}
      >
        <div className="flex items-center justify-between gap-4 px-4 py-2">
          <p className="min-w-0 break-words text-sm font-semibold">{name}</p>
          <button type="button" aria-label="Close profile photo" className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-white/10"
            onClick={() => dialog.current?.close()}>
            <X size={20} aria-hidden />
          </button>
        </div>
        <img src={url} alt={`${name}'s profile photo`} referrerPolicy="no-referrer" loading="lazy"
          className="mx-auto max-h-[72dvh] max-w-full object-contain" />
      </dialog>
    </>
  );
}
