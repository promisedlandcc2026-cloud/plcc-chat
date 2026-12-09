import React from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, CalendarDays, Loader2, MessageCircle, Users } from 'lucide-react';
import {
  MemberAvatar,
  memberSinceLabel,
  useMemberCard,
  useStartDm,
  type MemberCardSeed,
} from '../components/people/MemberCardSheet';
import { OnlineLabel } from '../components/people/OnlineDot';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Full member profile inside Ka Link (Dec 9, 2026) — opened from
 * "View full profile" on the snapshot card. Church-public details only.
 */
const MemberProfilePage: React.FC = () => {
  const { memberId = '' } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const valid = UUID_RE.test(memberId);
  const passed = (location.state as { seed?: MemberCardSeed } | null)?.seed;
  const seed: MemberCardSeed | null = valid ? { id: memberId, name: passed?.name, avatarUrl: passed?.avatarUrl } : null;
  const { card, error, loading } = useMemberCard(seed);
  const { start, opening, dmError } = useStartDm();
  const name = card?.name || seed?.name || 'PLCC member';
  const since = memberSinceLabel(card?.joinedOn ?? null);

  const back = () => (window.history.length > 1 ? navigate(-1) : navigate('/community/chat'));

  return (
    <div className="min-h-[100dvh] pb-28">
      <div className="relative h-48 overflow-hidden bg-gradient-to-br from-[#022716] via-[#1d372c] to-[#3d5a2a]">
        {card?.coverUrl ? (
          <img src={card.coverUrl} alt="" referrerPolicy="no-referrer" className="absolute inset-0 h-full w-full object-cover object-center" />
        ) : null}
        <span className="absolute inset-0 bg-gradient-to-b from-black/35 via-transparent to-black/30" aria-hidden />
        <button
          type="button"
          onClick={back}
          aria-label="Back"
          className="absolute left-3 top-[max(0.75rem,env(safe-area-inset-top))] grid h-11 w-11 place-items-center rounded-full bg-black/45 text-white"
        >
          <ArrowLeft size={22} />
        </button>
      </div>

      <div className="mx-auto max-w-[560px] px-4">
        <div className="ka-profile-card relative -mt-12 rounded-3xl bg-white p-5 text-[#1A1A1A] shadow-xl">
          {!valid ? (
            <p className="text-sm text-gray-600">That profile link isn’t valid.</p>
          ) : (
            <>
              <div className="-mt-16 flex justify-center">
                <MemberAvatar id={memberId} name={name} url={card?.avatarUrl ?? seed?.avatarUrl} size={104} ring />
              </div>
              <div className="mt-3 text-center">
                <h1 className="text-2xl font-bold leading-tight">{name}</h1>
                <div className="mt-1 flex flex-wrap items-center justify-center gap-2">
                  {card?.badge ? (
                    <span className="rounded-full bg-[#C9A35A]/20 px-2.5 py-0.5 text-xs font-bold text-[#7a5a17]">{card.badge}</span>
                  ) : null}
                  {card?.title && card.title !== card.badge ? <span className="text-sm text-gray-600">{card.title}</span> : null}
                </div>
                <div className="mt-2 flex justify-center">
                  <OnlineLabel userId={memberId} />
                </div>
              </div>

              {loading && !card ? (
                <div className="mt-6 flex justify-center text-gray-400">
                  <Loader2 className="animate-spin" aria-label="Loading profile" />
                </div>
              ) : null}
              {error && !card ? <p className="mt-4 text-center text-sm text-red-700">{error}</p> : null}

              {card && !card.isSelf ? (
                <button
                  type="button"
                  onClick={() => void start(memberId, name)}
                  disabled={opening}
                  className="mt-5 flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#C9A35A] font-bold text-[#1A1A1A] disabled:opacity-60"
                >
                  {opening ? <Loader2 size={18} className="animate-spin" /> : <MessageCircle size={18} />} Message {name.split(/\s+/)[0]}
                </button>
              ) : null}
              {dmError ? <p className="mt-2 text-center text-sm text-red-700">{dmError}</p> : null}

              {card?.bio ? (
                <section className="mt-6">
                  <h2 className="mb-1 text-sm font-bold uppercase tracking-wide text-gray-500">About</h2>
                  <p className="whitespace-pre-line text-[15px] leading-relaxed text-gray-800">{card.bio}</p>
                </section>
              ) : null}

              {card?.departments.length ? (
                <section className="mt-6">
                  <h2 className="mb-2 flex items-center gap-1.5 text-sm font-bold uppercase tracking-wide text-gray-500">
                    <Users size={15} /> Departments
                  </h2>
                  <ul className="divide-y divide-gray-100 overflow-hidden rounded-2xl border border-gray-100 bg-white">
                    {card.departments.map((d) => (
                      <li key={d.name} className="flex items-center justify-between gap-3 px-4 py-3">
                        <span className="font-semibold text-[#1d372c]">{d.name}</span>
                        {d.role ? <span className="text-xs font-semibold text-gray-500">{d.role}</span> : null}
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}

              {card?.ministries.length ? (
                <section className="mt-6">
                  <h2 className="mb-2 text-sm font-bold uppercase tracking-wide text-gray-500">Ministries</h2>
                  <div className="flex flex-wrap gap-2">
                    {card.ministries.map((m) => (
                      <span key={m} className="rounded-full border border-[#1d372c]/15 bg-white px-3 py-1.5 text-sm font-medium text-[#1d372c]">
                        {m}
                      </span>
                    ))}
                  </div>
                </section>
              ) : null}

              {since ? (
                <p className="mt-6 flex items-center justify-center gap-1.5 text-sm text-gray-500">
                  <CalendarDays size={15} /> {since}
                </p>
              ) : null}

              {card && !card.bio && !card.departments.length && !card.ministries.length ? (
                <p className="mt-6 text-center text-sm text-gray-500">
                  {card.isSelf
                    ? 'Add a short bio and your ministries in PLCC Canaan so others can get to know you.'
                    : `${name.split(/\s+/)[0]} hasn’t added more about themselves yet.`}
                </p>
              ) : null}
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export default MemberProfilePage;
