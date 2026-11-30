import { isCallActive } from '../../lib/staleBuild';
import React from 'react';
import { ChevronLeft } from 'lucide-react';
import { useActiveKaLink } from '../../context/ActiveKaLinkContext';
import { AWC_ONE_URL, canaanCallUrl } from '../../lib/appLinks';

/** "‹ PLCC ONE" — back to the launcher with every PLCC app. */
export const BackToAwcOne: React.FC<{ className?: string; compact?: boolean }> = ({ className = '', compact = false }) => {
  const { active, openCanaanWorkspace } = useActiveKaLink();
  return (
    <a
      href={canaanCallUrl(AWC_ONE_URL, active?.channelId)}
      target={active ? '_blank' : undefined}
      onClick={(event) => {
        if (openCanaanWorkspace && (compact || window.matchMedia('(max-width: 767px)').matches) &&
            !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
          event.preventDefault();
          openCanaanWorkspace();
          return;
        }
        event.currentTarget.target = active || isCallActive() ? '_blank' : '_self';
      }}
      rel="noopener noreferrer"
      aria-label="Back to PLCC ONE, all PLCC apps"
      className={compact ? `pr-mini-btn !w-auto px-2 text-[11px] font-bold whitespace-nowrap ${className}` : `inline-flex items-center gap-1.5 h-11 rounded-full border-2 border-[#C9A35A] bg-[#15271f] pl-1.5 pr-3.5 text-[#FFE08A] text-sm font-black whitespace-nowrap shrink-0 shadow-[0_0_10px_rgba(201, 163, 90,0.35)] active:scale-95 transition-transform motion-reduce:transition-none ${className}`}
    >
      {!compact && <ChevronLeft size={18} aria-hidden />}
      {!compact && <img src="/awc-one-seal.webp" alt="" width={26} height={26} className="w-[26px] h-[26px] rounded-full max-[374px]:hidden" />}
      PLCC ONE
    </a>
  );
};
