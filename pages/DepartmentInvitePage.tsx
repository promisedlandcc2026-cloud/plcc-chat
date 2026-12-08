import React, { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { redeemDepartmentInvite } from '../lib/communityChatClient';
import type { LobbyAdmission } from '../lib/lobbyGuestClient';
import { GuestRoom, kvCard, kvShell } from './VisitPrayerRoom';

export default function DepartmentInvitePage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const invite = params.get('k') || '';
  const [admission, setAdmission] = useState<LobbyAdmission | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function accept() {
    setBusy(true);
    setError('');
    try {
      const result = await redeemDepartmentInvite(invite);
      if (result.scope === 'room') {
        navigate(`/community/chat/${encodeURIComponent(result.channelId)}?tab=ministries`, { replace: true });
      } else {
        setAdmission(result);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not open the invitation.');
    } finally {
      setBusy(false);
    }
  }

  if (admission) return (
    <GuestRoom admission={admission} name="Member"
      onLeave={() => navigate('/community/chat?tab=ministries', { replace: true })}
      onDropped={() => { setAdmission(null); setError('The call disconnected. Tap Accept invitation to reconnect.'); }}
    />
  );

  return (
    <main className={kvShell}>
      <section className={kvCard}>
        <h1 className="text-xl font-extrabold">Ka Link ministry invitation</h1>
        {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
        <button type="button" disabled={busy || !invite} onClick={() => void accept()} className="mt-4 min-h-11 rounded-xl bg-burgundy px-4 font-bold text-white disabled:opacity-50">
          {busy ? 'Opening…' : 'Accept invitation'}
        </button>
        <Link to="/community/chat?tab=ministries" className="mt-4 block text-sm font-bold underline">Back to Ka Link</Link>
      </section>
    </main>
  );
}
