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

type Lang = 'en' | 'lg' | 'sw';
type PopupText = { title: string; body: string; signature: string };
type Popup = {
  id: string;
  title: string;
  body: string;
  signature: string;
  mustAnswer: boolean;
  volunteerForm: boolean;
  endsAt: string;
  endsLabel: string;
  translations?: Partial<Record<'lg' | 'sw', PopupText>>;
  /** Linked RSVP event: "Register" opens its sign-up page instead of the form here. */
  rsvpUrl?: string | null;
  /** Any link the main button opens (website, form, WhatsApp, …). */
  linkUrl?: string | null;
  /** Words on the main button, chosen by the leader ('' = usual wording). */
  buttonLabel?: string;
};

/** Ready-made button words in Luganda and Kiswahili (custom words show as typed). */
const BUTTON_WORDS: Record<string, { lg: string; sw: string }> = {
  'Sign up': { lg: 'Weewandiise', sw: 'Jisajili' },
  'Register': { lg: 'Weewandiise', sw: 'Jiandikishe' },
  'Register to volunteer': { lg: 'Weewandiise okwewaayo', sw: 'Jiandikishe kujitolea' },
  'Volunteer': { lg: 'Weewaayo', sw: 'Jitolee' },
  'RSVP now': { lg: 'Weewandiise kati', sw: 'Jiandikishe sasa' },
  'Reserve my seat': { lg: 'Nkuumira ekifo', sw: 'Nihifadhie nafasi' },
  'Count me in': { lg: 'Nange nzija', sw: 'Nihesabu' },
  'Learn more': { lg: 'Manya ebisingawo', sw: 'Jifunze zaidi' },
  'Give now': { lg: 'Waayo kati', sw: 'Toa sasa' },
  'Watch live': { lg: 'Laba butereevu', sw: 'Tazama mubashara' },
  'Join on Ka Link': { lg: 'Yingira ku Ka Link', sw: 'Jiunge kwenye Ka Link' },
  'Fill in the form': { lg: 'Jjuza foomu', sw: 'Jaza fomu' },
  'Download': { lg: 'Wanula', sw: 'Pakua' },
  'Contact us': { lg: 'Tukwatagane', sw: 'Wasiliana nasi' },
  'WhatsApp us': { lg: 'Tuwandiikire ku WhatsApp', sw: 'Tuandikie WhatsApp' },
  'Read more': { lg: 'Soma ebisingawo', sw: 'Soma zaidi' },
  'Open link': { lg: 'Ggulawo', sw: 'Fungua' },
};

const LANG_NAMES: Record<Lang, string> = { en: 'English', lg: 'Luganda', sw: 'Kiswahili' };
const LANG_KEY = 'plcc_popup_lang';

/** Words on the pop-up itself. The announcement text comes from the leader who posted it. */
const UI: Record<Lang, Record<string, string>> = {
  en: {
    badge: 'Announcement', language: 'Language', register: 'Register to volunteer', rsvp: 'RSVP now', notNow: 'Not this time', read: 'I’ve read this',
    closes: 'Registration closes {date} (church time).', more: '{n} more announcement(s) after this.',
    formTitle: 'Volunteer registration', name: 'Full name', phone: 'Phone number', email: 'Email', optional: '(optional)',
    serve: 'Where would you like to serve?', anyDept: 'Any department (where needed)', when: 'When are you available?',
    whenHint: 'e.g. All night, before midnight, setup on the 31st', else: 'Anything else?', send: 'Send registration', sending: 'Sending…',
    back: 'Back', private: 'Your details go to PLCC Church Administration only.', thanksTitle: 'Thank you for stepping forward!',
    thanks: 'Your registration has been sent to PLCC Church Administration. They will get back to you. God bless you!', close: 'Close',
    englishOnly: 'This announcement is in English only.',
    closedTitle: 'Registration has closed', sendFail: 'We couldn’t send your registration. Please check your connection and try again.',
  },
  lg: {
    badge: 'Ekirango', language: 'Olulimi', register: 'Weewandiise okwewaayo', rsvp: 'Weewandiise kati', notNow: 'Si kati', read: 'Nkisomye',
    closes: 'Okwewandiisa kuggalwa {date} (essaawa z’ekkanisa).', more: 'Waliwo ebirango {n} ebirala oluvannyuma lw’kino.',
    formTitle: 'Okwewandiisa okwewaayo', name: 'Erinnya lyo lyonna', phone: 'Ennamba y’essimu', email: 'Email', optional: '(si kya buwaze)',
    serve: 'Wandyagadde kuweereza mu kitongole ki?', anyDept: 'Ekitongole kyonna (we beetaaga)', when: 'Oba weetegefu ddi?',
    whenHint: 'okug. Ekiro kyonna, nga ttumbi terinnatuuka, okutegeka nga 31', else: 'Ekirala kyonna?', send: 'Weereza', sending: 'Kiweerezebwa…',
    back: 'Ddayo', private: 'Ebikukwatako bigenda eri Abakulira Ekkanisa ya PLCC bokka.', thanksTitle: 'Webale nnyo okwewaayo!',
    thanks: 'Okwewandiisa kwo kuweerezeddwa eri Abakulira Ekkanisa ya PLCC. Bajja kukuddamu. Katonda akuwe omukisa!', close: 'Ggalawo',
    englishOnly: 'Ekirango kino kiri mu Lungereza kyokka.',
    closedTitle: 'Okwewandiisa kuggaddwa', sendFail: 'Tetusobodde kuweereza kwewandiisa kwo. Kebera akatimbe ogezeeko nate.',
  },
  sw: {
    badge: 'Tangazo', language: 'Lugha', register: 'Jiandikishe kujitolea', rsvp: 'Jiandikishe sasa', notNow: 'Si wakati huu', read: 'Nimesoma',
    closes: 'Usajili unafungwa {date} (saa za kanisa).', more: 'Matangazo {n} zaidi baada ya hili.',
    formTitle: 'Usajili wa kujitolea', name: 'Jina kamili', phone: 'Namba ya simu', email: 'Barua pepe', optional: '(si lazima)',
    serve: 'Ungependa kuhudumu katika idara gani?', anyDept: 'Idara yoyote (inapohitajika)', when: 'Unapatikana lini?',
    whenHint: 'mf. Usiku mzima, kabla ya saa sita usiku, maandalizi tarehe 31', else: 'Jambo lingine lolote?', send: 'Tuma usajili', sending: 'Inatuma…',
    back: 'Rudi', private: 'Taarifa zako zinatumwa kwa Utawala wa Kanisa la PLCC pekee.', thanksTitle: 'Asante kwa kujitokeza!',
    thanks: 'Usajili wako umetumwa kwa Utawala wa Kanisa la PLCC. Watawasiliana nawe. Mungu akubariki!', close: 'Funga',
    englishOnly: 'Tangazo hili liko kwa Kiingereza pekee.',
    closedTitle: 'Usajili umefungwa', sendFail: 'Hatukuweza kutuma usajili wako. Tafadhali angalia mtandao wako ujaribu tena.',
  },
};

/** Saved choice → website language cookie → phone language → English. */
function startingLang(): Lang {
  try {
    const saved = localStorage.getItem(LANG_KEY);
    if (saved === 'en' || saved === 'lg' || saved === 'sw') return saved;
  } catch {
    /* private mode */
  }
  const cookie = typeof document !== 'undefined' ? document.cookie.match(/(?:^|; )plcc_lang=(en|lg|sw)/)?.[1] : undefined;
  if (cookie) return cookie as Lang;
  const nav = typeof navigator !== 'undefined' ? (navigator.languages || [navigator.language]).map((l) => String(l).toLowerCase()) : [];
  if (nav.some((l) => l.startsWith('lg'))) return 'lg';
  if (nav.some((l) => l.startsWith('sw'))) return 'sw';
  return 'en';
}

/** The deadline in the chosen language (Kampala time). */
function deadlineIn(lang: Lang, iso: string, fallback: string): string {
  if (lang === 'en') return fallback;
  try {
    // Kiswahili month names; Luganda isn't in browsers' date lists, so numbers (31/12/2026, 22:00).
    return lang === 'sw'
      ? new Intl.DateTimeFormat('sw', { timeZone: 'Africa/Kampala', day: 'numeric', month: 'long', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: false }).format(new Date(iso))
      : new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Kampala', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso));
  } catch {
    return fallback;
  }
}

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
  const [lang, setLangState] = useState<Lang>('en');
  useEffect(() => setLangState(startingLang()), []);
  const setLang = (next: Lang) => {
    setLangState(next);
    try {
      localStorage.setItem(LANG_KEY, next);
    } catch {
      /* private mode */
    }
  };
  const t = (key: string, vars?: Record<string, string | number>) =>
    (UI[lang][key] || UI.en[key]).replace(/\{(\w+)\}/g, (_, k) => String(vars?.[k] ?? ''));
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
          setError(lang === 'en' && data?.error ? data.error : t('sendFail'));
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
      if (answer === 'registered') setError(t('sendFail'));
      else next(current.id);
    } finally {
      setBusy(false);
    }
  };

  if (!current) return null;
  /** Open the linked page (RSVP or any link). Opened first (so phones don't block it), then the answer is sent. */
  const openRsvp = () => {
    const target = (current.linkUrl || current.rsvpUrl)!;
    const sameApp = (() => {
      try {
        return new URL(target, window.location.href).origin === window.location.origin;
      } catch {
        return false;
      }
    })();
    const record = async () => {
      try {
        await fetch(url, {
          method: 'POST',
          keepalive: true,
          headers: await headers(),
          body: JSON.stringify({ action: 'answer', id: current.id, answer: 'acknowledged', source: `${SOURCE[platform]} (${current.linkUrl ? 'link' : 'RSVP'})` }),
        });
      } catch {
        /* the device still remembers */
      }
    };
    rememberAnswered(current.id);
    if (sameApp) {
      void record().finally(() => window.location.assign(target));
    } else {
      window.open(target, '_blank', 'noopener');
      void record();
      next(current.id);
    }
  };
  /** The main button's words: the leader's choice (translated when it's a ready-made one), else the usual. */
  const mainLabel = (fallback: string) => {
    const chosen = (current.buttonLabel || '').trim();
    if (!chosen) return fallback;
    return lang === 'en' ? chosen : BUTTON_WORDS[chosen]?.[lang] || chosen;
  };
  const opensPage = Boolean(current.linkUrl || current.rsvpUrl);
  // Languages this announcement can be read in (English always; others when the leader added them).
  const langs: Lang[] = ['en', ...(['lg', 'sw'] as const).filter((l) => current.translations?.[l])];
  const textLang: Lang = langs.includes(lang) ? lang : 'en';
  const text: PopupText = textLang === 'en' ? current : (current.translations![textLang as 'lg' | 'sw'] as PopupText);
  const toggleDept = (d: string) =>
    setForm((f) => ({ ...f, departments: f.departments.includes(d) ? f.departments.filter((x) => x !== d) : [...f.departments, d] }));
  const ANY = 'Any department (where needed)'; // stored in English so Church Administration can read it
  const deptOptions = [ANY, ...departments];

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
        <div className="plcc-pop-top" style={!current.mustAnswer && view === 'notice' ? { paddingRight: 40 } : undefined}>
          <div className="plcc-pop-badge">{t('badge')}</div>
          <div className="plcc-pop-langs" role="group" aria-label={t('language')}>
            {(['en', 'lg', 'sw'] as Lang[]).map((l) => (
              <button key={l} type="button" aria-pressed={lang === l} className={`plcc-pop-lang${lang === l ? ' on' : ''}`} onClick={() => setLang(l)}>
                {LANG_NAMES[l]}
              </button>
            ))}
          </div>
        </div>

        {view === 'notice' && (
          <>
            {textLang !== lang && <p className="plcc-pop-small" style={{ marginTop: 12 }}>{t('englishOnly')}</p>}
            <h2 id="plcc-pop-title" className="plcc-pop-title" lang={textLang}>{text.title}</h2>
            <div className="plcc-pop-body" lang={textLang}>{text.body}</div>
            {(text.signature || current.signature) && <p className="plcc-pop-sign">{text.signature || current.signature}</p>}
            {(current.volunteerForm || current.rsvpUrl) && !current.linkUrl && <p className="plcc-pop-deadline">{t('closes', { date: deadlineIn(lang, current.endsAt, current.endsLabel) })}</p>}
            <div className="plcc-pop-actions">
              {opensPage ? (
                <>
                  <button type="button" className="plcc-pop-primary" disabled={busy} onClick={openRsvp}>{mainLabel(current.linkUrl ? (lang === 'en' ? 'Learn more' : BUTTON_WORDS['Learn more'][lang]) : current.volunteerForm ? t('register') : t('rsvp'))}</button>
                  <button type="button" className="plcc-pop-secondary" disabled={busy} onClick={() => void send('declined')}>{t('notNow')}</button>
                </>
              ) : current.volunteerForm ? (
                <>
                  <button type="button" className="plcc-pop-primary" disabled={busy} onClick={() => setView('form')}>{mainLabel(t('register'))}</button>
                  <button type="button" className="plcc-pop-secondary" disabled={busy} onClick={() => void send('declined')}>{t('notNow')}</button>
                </>
              ) : (
                <button type="button" className="plcc-pop-primary" disabled={busy} onClick={() => void send('acknowledged')}>{mainLabel(t('read'))}</button>
              )}
            </div>
            {current.mustAnswer && queue.length > 1 && <p className="plcc-pop-small">{t('more', { n: queue.length - 1 })}</p>}
          </>
        )}

        {view === 'form' && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void send('registered');
            }}
          >
            <h2 id="plcc-pop-title" className="plcc-pop-title">{t('formTitle')}</h2>
            <p className="plcc-pop-small" style={{ marginTop: 0 }}>{text.title}</p>
            <label className="plcc-pop-label">{t('name')}
              <input className="plcc-pop-input" required value={form.name} autoComplete="name" onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </label>
            <label className="plcc-pop-label">{t('phone')}
              <input className="plcc-pop-input" required type="tel" value={form.phone} autoComplete="tel" placeholder="+256 …" onChange={(e) => setForm({ ...form, phone: e.target.value })} />
            </label>
            <label className="plcc-pop-label">{t('email')} <span className="plcc-pop-opt">{t('optional')}</span>
              <input className="plcc-pop-input" type="email" value={form.email} autoComplete="email" onChange={(e) => setForm({ ...form, email: e.target.value })} />
            </label>
            <fieldset className="plcc-pop-fieldset">
              <legend className="plcc-pop-label" style={{ marginBottom: 6 }}>{t('serve')}</legend>
              <div className="plcc-pop-chips">
                {deptOptions.map((d) => (
                  <button type="button" key={d} aria-pressed={form.departments.includes(d)} className={`plcc-pop-chip${form.departments.includes(d) ? ' on' : ''}`} onClick={() => toggleDept(d)}>{d === ANY ? t('anyDept') : d}</button>
                ))}
              </div>
            </fieldset>
            <label className="plcc-pop-label">{t('when')} <span className="plcc-pop-opt">{t('optional')}</span>
              <input className="plcc-pop-input" value={form.availability} placeholder={t('whenHint')} onChange={(e) => setForm({ ...form, availability: e.target.value })} />
            </label>
            <label className="plcc-pop-label">{t('else')} <span className="plcc-pop-opt">{t('optional')}</span>
              <textarea className="plcc-pop-input" rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
            </label>
            <input aria-hidden="true" tabIndex={-1} autoComplete="off" className="plcc-pop-trap" value={form.website} onChange={(e) => setForm({ ...form, website: e.target.value })} />
            {error && <p role="alert" className="plcc-pop-error">{error}</p>}
            <div className="plcc-pop-actions">
              <button type="submit" className="plcc-pop-primary" disabled={busy}>{busy ? t('sending') : t('send')}</button>
              <button type="button" className="plcc-pop-secondary" disabled={busy} onClick={() => { setView('notice'); setError(''); }}>{t('back')}</button>
            </div>
            {!me && <p className="plcc-pop-small">{t('private')}</p>}
          </form>
        )}

        {view === 'thanks' && (
          <>
            <h2 id="plcc-pop-title" className="plcc-pop-title">{t('thanksTitle')}</h2>
            <p className="plcc-pop-body">{t('thanks')}</p>
            <div className="plcc-pop-actions">
              <button type="button" className="plcc-pop-primary" onClick={() => next(current.id)}>{t('close')}</button>
            </div>
          </>
        )}

        {view === 'closed' && (
          <>
            <h2 id="plcc-pop-title" className="plcc-pop-title">{t('closedTitle')}</h2>
            <p className="plcc-pop-body">{closedMsg}</p>
            <div className="plcc-pop-actions">
              <button type="button" className="plcc-pop-primary" onClick={() => next(current.id)}>{t('close')}</button>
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
.plcc-pop-top{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px}
.plcc-pop-langs{display:inline-flex;gap:4px;background:#efe7d4;border-radius:999px;padding:4px}
.plcc-pop-lang{min-height:36px;border:0;border-radius:999px;background:transparent;color:#24342c;font-size:13px;font-weight:700;padding:0 12px;cursor:pointer}
.plcc-pop-lang.on{background:#1d372c;color:#fff}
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
