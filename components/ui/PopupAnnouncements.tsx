/**
 * PLCC pop-up announcements (Dec 11 2026) — the same file is used in PLCC ONE/Canaan, Ka Link,
 * Tribes and the church website. Leaders publish these in Canaan → Pop-up announcements.
 *
 * Shows live announcements for this app one at a time. When an announcement must be answered
 * there is no close button: the person taps an answer ("I've read this", or for a volunteer call
 * "Register to volunteer" / "Not this time"). Answers are saved to the person's account (so it
 * stops on every app) and on the device. Everything switches off by itself at the end time.
 * Self-contained styles so it looks the same in every app.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';

export type PopupPlatform = 'canaan' | 'kalink' | 'tribes' | 'website';

type Popup = {
  id: string;
  title: string;
  body: string;
  signature: string;
  mustAnswer: boolean;
  volunteerForm: boolean;
  endsAt: string;
  endsLabel: string;
};

type Props = {
  /** Origin of PLCC ONE / Canaan, e.g. "https://one.plccone.org" ("" when running inside Canaan). */
  apiBase?: string;
  /** Full address of the pop-ups API instead (the website uses its own pass-through, /api/popups). */
  endpoint?: string;
  platform: PopupPlatform;
  /** Supabase access token of the signed-in member, or null. */
  getToken?: () => Promise<string | null | undefined>;
  /** Re-check when the signed-in account changes. */
  userKey?: string | null;
};

const ANSWERED_KEY = (id: string) => `plcc_popup_answered_${id}`;
const SOURCE: Record<PopupPlatform, string> = { canaan: 'PLCC ONE', kalink: 'Ka Link', tribes: 'Tribes', website: 'Website' };

function answeredHere(id: string): boolean {
  try {
    return localStorage.getItem(ANSWERED_KEY(id)) === '1';
  } catch {
    return false;
  }
}
function rememberAnswered(id: string) {
  try {
    localStorage.setItem(ANSWERED_KEY(id), '1');
  } catch {
    /* private mode */
  }
}

export default function PopupAnnouncements({ apiBase = '', endpoint, platform, getToken, userKey }: Props) {
  const [queue, setQueue] = useState<Popup[]>([]);
  const [departments, setDepartments] = useState<string[]>([]);
  const [me, setMe] = useState<{ name: string; phone: string; email: string } | null>(null);
  const [view, setView] = useState<'notice' | 'form' | 'thanks' | 'closed'>('notice');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [closedMsg, setClosedMsg] = useState('');
  const [form, setForm] = useState({ name: '', phone: '', email: '', departments: [] as string[], availability: '', notes: '', website: '' });
  const dialogRef = useRef<HTMLDivElement>(null);
  const url = endpoint || `${apiBase.replace(/\/$/, '')}/api/vault?resource=popups`;
  const join = url.includes('?') ? '&' : '?';

  const headers = useCallback(async (): Promise<Record<string, string>> => {
    const h: Record<string, string> = { 'Content-Type': 'application/json' };
    try {
      const token = getToken ? await getToken() : null;
      if (token) h.Authorization = `Bearer ${token}`;
    } catch {
      /* not signed in */
    }
    return h;
  }, [getToken]);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const res = await fetch(`${url}${join}platform=${platform}`, { headers: await headers() });
        if (!res.ok) return;
        const data = await res.json();
        if (!alive || !data?.ok) return;
        const list: Popup[] = (data.popups || []).filter((p: Popup) => !answeredHere(p.id) && Date.parse(p.endsAt) > Date.now());
        setQueue(list);
        setDepartments(Array.isArray(data.departments) ? data.departments : []);
        if (data.me) {
          setMe(data.me);
          setForm((f) => ({ ...f, name: f.name || data.me.name || '', phone: f.phone || data.me.phone || '', email: f.email || data.me.email || '' }));
        }
      } catch {
        /* offline: try again next open */
      }
    })();
    return () => {
      alive = false;
    };
  }, [url, platform, headers, userKey]);

  const current = queue[0] || null;

  // Switch off by itself at the end time even if the screen stays open.
  useEffect(() => {
    if (!current) return;
    const ms = Date.parse(current.endsAt) - Date.now();
    if (ms <= 0) return;
    const t = window.setTimeout(() => setQueue((q) => q.filter((p) => p.id !== current.id)), Math.min(ms, 2_147_000_000));
    return () => window.clearTimeout(t);
  }, [current]);

  useEffect(() => {
    if (current) dialogRef.current?.focus();
  }, [current, view]);

  const next = (id: string) => {
    rememberAnswered(id);
    setQueue((q) => q.filter((p) => p.id !== id));
    setView('notice');
    setError('');
    setClosedMsg('');
  };

  const send = async (answer: 'acknowledged' | 'declined' | 'registered') => {
    if (!current) return;
    setBusy(true);
    setError('');
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: await headers(),
        body: JSON.stringify({ action: 'answer', id: current.id, answer, source: SOURCE[platform], ...(answer === 'registered' ? { form } : {}) }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 410) {
        rememberAnswered(current.id);
        setClosedMsg(data?.error || 'Registration has closed.');
        setView('closed');
        return;
      }
      if (!res.ok || !data?.ok) {
        if (answer === 'registered') {
          setError(data?.error || 'We couldn’t send your registration. Please check your connection and try again.');
          return;
        }
        // A read receipt that didn't reach the server shouldn't trap anyone: the device remembers it.
      }
      if (answer === 'registered') {
        rememberAnswered(current.id);
        setView('thanks');
      } else {
        next(current.id);
      }
    } catch {
      if (answer === 'registered') setError('We couldn’t send your registration. Please check your connection and try again.');
      else next(current.id);
    } finally {
      setBusy(false);
    }
  };

  if (!current) return null;
  const toggleDept = (d: string) =>
    setForm((f) => ({ ...f, departments: f.departments.includes(d) ? f.departments.filter((x) => x !== d) : [...f.departments, d] }));
  const deptOptions = ['Any department (where needed)', ...departments];

  return (
    <div className="plcc-pop-overlay" role="presentation">
      <style>{STYLES}</style>
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="plcc-pop-title"
        className="plcc-pop-card"
        onKeyDown={(e) => {
          if (e.key === 'Escape' && !current.mustAnswer && view === 'notice') next(current.id);
        }}
      >
        {!current.mustAnswer && view === 'notice' && (
          <button type="button" className="plcc-pop-x" aria-label="Close" onClick={() => next(current.id)}>×</button>
        )}
        <div className="plcc-pop-badge">Announcement</div>

        {view === 'notice' && (
          <>
            <h2 id="plcc-pop-title" className="plcc-pop-title">{current.title}</h2>
            <div className="plcc-pop-body">{current.body}</div>
            {current.signature && <p className="plcc-pop-sign">{current.signature}</p>}
            {current.volunteerForm && <p className="plcc-pop-deadline">Registration closes {current.endsLabel} (church time).</p>}
            <div className="plcc-pop-actions">
              {current.volunteerForm ? (
                <>
                  <button type="button" className="plcc-pop-primary" disabled={busy} onClick={() => setView('form')}>Register to volunteer</button>
                  <button type="button" className="plcc-pop-secondary" disabled={busy} onClick={() => void send('declined')}>Not this time</button>
                </>
              ) : (
                <button type="button" className="plcc-pop-primary" disabled={busy} onClick={() => void send('acknowledged')}>I’ve read this</button>
              )}
            </div>
            {current.mustAnswer && queue.length > 1 && <p className="plcc-pop-small">{queue.length - 1} more announcement{queue.length > 2 ? 's' : ''} after this.</p>}
          </>
        )}

        {view === 'form' && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void send('registered');
            }}
          >
            <h2 id="plcc-pop-title" className="plcc-pop-title">Volunteer registration</h2>
            <p className="plcc-pop-small" style={{ marginTop: 0 }}>{current.title}</p>
            <label className="plcc-pop-label">Full name
              <input className="plcc-pop-input" required value={form.name} autoComplete="name" onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </label>
            <label className="plcc-pop-label">Phone number
              <input className="plcc-pop-input" required type="tel" value={form.phone} autoComplete="tel" placeholder="+256 …" onChange={(e) => setForm({ ...form, phone: e.target.value })} />
            </label>
            <label className="plcc-pop-label">Email <span className="plcc-pop-opt">(optional)</span>
              <input className="plcc-pop-input" type="email" value={form.email} autoComplete="email" onChange={(e) => setForm({ ...form, email: e.target.value })} />
            </label>
            <fieldset className="plcc-pop-fieldset">
              <legend className="plcc-pop-label" style={{ marginBottom: 6 }}>Where would you like to serve?</legend>
              <div className="plcc-pop-chips">
                {deptOptions.map((d) => (
                  <button type="button" key={d} aria-pressed={form.departments.includes(d)} className={`plcc-pop-chip${form.departments.includes(d) ? ' on' : ''}`} onClick={() => toggleDept(d)}>{d}</button>
                ))}
              </div>
            </fieldset>
            <label className="plcc-pop-label">When are you available? <span className="plcc-pop-opt">(optional)</span>
              <input className="plcc-pop-input" value={form.availability} placeholder="e.g. All night, before midnight, setup on the 31st" onChange={(e) => setForm({ ...form, availability: e.target.value })} />
            </label>
            <label className="plcc-pop-label">Anything else? <span className="plcc-pop-opt">(optional)</span>
              <textarea className="plcc-pop-input" rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
            </label>
            <input aria-hidden="true" tabIndex={-1} autoComplete="off" className="plcc-pop-trap" value={form.website} onChange={(e) => setForm({ ...form, website: e.target.value })} />
            {error && <p role="alert" className="plcc-pop-error">{error}</p>}
            <div className="plcc-pop-actions">
              <button type="submit" className="plcc-pop-primary" disabled={busy}>{busy ? 'Sending…' : 'Send registration'}</button>
              <button type="button" className="plcc-pop-secondary" disabled={busy} onClick={() => { setView('notice'); setError(''); }}>Back</button>
            </div>
            {!me && <p className="plcc-pop-small">Your details go to PLCC Church Administration only.</p>}
          </form>
        )}

        {view === 'thanks' && (
          <>
            <h2 id="plcc-pop-title" className="plcc-pop-title">Thank you for stepping forward!</h2>
            <p className="plcc-pop-body">Your registration has been sent to PLCC Church Administration. They will get back to you. God bless you!</p>
            <div className="plcc-pop-actions">
              <button type="button" className="plcc-pop-primary" onClick={() => next(current.id)}>Close</button>
            </div>
          </>
        )}

        {view === 'closed' && (
          <>
            <h2 id="plcc-pop-title" className="plcc-pop-title">Registration has closed</h2>
            <p className="plcc-pop-body">{closedMsg}</p>
            <div className="plcc-pop-actions">
              <button type="button" className="plcc-pop-primary" onClick={() => next(current.id)}>Close</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

const STYLES = `
.plcc-pop-overlay{position:fixed;inset:0;z-index:2147483000;background:rgba(6,20,14,.72);display:flex;align-items:center;justify-content:center;padding:16px;padding-bottom:max(16px,env(safe-area-inset-bottom));font-family:Inter,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;-webkit-font-smoothing:antialiased}
.plcc-pop-card{position:relative;width:100%;max-width:520px;max-height:calc(100dvh - 32px);overflow-y:auto;background:#FBF7EE;color:#14241c;border-radius:24px;box-shadow:0 30px 80px -20px rgba(0,0,0,.55);padding:26px 22px 22px;border-top:6px solid #D4A64A;outline:none}
.plcc-pop-badge{display:inline-block;background:#1d372c;color:#F3E3BC;font-size:11px;font-weight:800;letter-spacing:.18em;text-transform:uppercase;border-radius:999px;padding:6px 12px}
.plcc-pop-title{margin:14px 0 10px;font-family:Fraunces,Georgia,serif;font-size:24px;line-height:1.2;font-weight:700;color:#14241c}
.plcc-pop-body{white-space:pre-wrap;font-size:16px;line-height:1.55;color:#24342c}
.plcc-pop-sign{margin:14px 0 0;font-weight:700;color:#1d372c}
.plcc-pop-deadline{margin:14px 0 0;padding:10px 12px;border-radius:12px;background:#F3E6C6;color:#5a4210;font-size:14px;font-weight:700}
.plcc-pop-actions{display:flex;flex-direction:column;gap:10px;margin-top:20px}
.plcc-pop-primary,.plcc-pop-secondary{min-height:52px;border-radius:16px;font-size:16px;font-weight:800;cursor:pointer;border:0;padding:0 18px}
.plcc-pop-primary{background:#1d372c;color:#fff}
.plcc-pop-primary:disabled,.plcc-pop-secondary:disabled{opacity:.6;cursor:default}
.plcc-pop-secondary{background:#fff;color:#1d372c;border:1.5px solid #d9cfb8}
.plcc-pop-x{position:absolute;top:10px;right:12px;width:44px;height:44px;border:0;background:transparent;font-size:30px;line-height:1;color:#5b665f;cursor:pointer}
.plcc-pop-small{margin:12px 0 0;font-size:13px;color:#5b665f}
.plcc-pop-label{display:block;margin-top:12px;font-size:14px;font-weight:700;color:#24342c}
.plcc-pop-opt{font-weight:400;color:#6b746d}
.plcc-pop-input{display:block;width:100%;box-sizing:border-box;margin-top:5px;min-height:48px;border-radius:14px;border:1.5px solid #d9cfb8;background:#fff;padding:10px 14px;font-size:16px;color:#14241c;font-family:inherit}
.plcc-pop-input:focus{outline:2px solid #D4A64A;outline-offset:1px}
.plcc-pop-fieldset{border:0;margin:12px 0 0;padding:0}
.plcc-pop-chips{display:flex;flex-wrap:wrap;gap:8px}
.plcc-pop-chip{min-height:40px;border-radius:999px;border:1.5px solid #d9cfb8;background:#fff;color:#24342c;padding:0 14px;font-size:14px;font-weight:600;cursor:pointer}
.plcc-pop-chip.on{background:#1d372c;border-color:#1d372c;color:#fff}
.plcc-pop-error{margin:12px 0 0;color:#a3261b;font-weight:700;font-size:14px}
.plcc-pop-trap{position:absolute;left:-9999px;width:1px;height:1px;opacity:0}
@media (min-width:480px){.plcc-pop-actions{flex-direction:row-reverse}.plcc-pop-actions>button{flex:1}}
`;
