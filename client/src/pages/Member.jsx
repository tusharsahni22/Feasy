import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import './Member.css';

/* Member PWA UI — pixel-perfect port of the approved prototype
   (feasy-member-ui.html): same CSS values (Member.css, scoped .mapp),
   same SVG icons, same screen structure. Real data in the same slots. */

const TOKEN_KEY = 'feasy_member_token';
const REMEMBER_ID_KEY = 'feasy_member_remembered_id';
const REMEMBER_NAME_KEY = 'feasy_member_remembered_name';
const INSTALL_DISMISS_KEY = 'feasy_member_install_dismissed';
const SESSION_EXPIRED_KEY = 'feasy_member_session_expired';
// Member session auto-logs out 10 minutes after PIN login; ID stays prefilled.
function tokenExpiryMs(token) {
  try {
    const payload = JSON.parse(atob(String(token).split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
    return payload.exp ? payload.exp * 1000 : 0;
  } catch { return 0; }
}

async function memberFetch(path, { method = 'GET', body, token } = {}) {
  const res = await fetch(`/api/member${path}`, {
    method,
    credentials: 'same-origin',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.message || 'Request failed');
    err.code = data.code;
    err.status = res.status;
    throw err;
  }
  return data;
}

function fmtDate(d) {
  if (!d) return '—';
  return new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}
function fmtTime(d) {
  if (!d) return '';
  return new Date(d).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
}
function initials(name) {
  return (name || '?').split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
}
function planLabel(plan) {
  return plan ? plan[0].toUpperCase() + plan.slice(1) : '—';
}
function rememberId(identifier, name) {
  // Identifier only — the PIN is never stored on the phone.
  try {
    localStorage.setItem(REMEMBER_ID_KEY, identifier);
    if (name) localStorage.setItem(REMEMBER_NAME_KEY, name.split(' ')[0]);
  } catch { /* private mode */ }
}

/* ---------- Exact prototype SVG icons ---------- */
const ICONS = {
  home: <><path d="M3 10.5 12 3l9 7.5" /><path d="M5 9.5V21h14V9.5" /><path d="M9.5 21v-6h5v6" /></>,
  cal: <><rect x="3" y="5" width="18" height="16" rx="3" /><path d="M3 10h18M8 3v4M16 3v4" /></>,
  scan: <><path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3" /><path d="M3.5 12h17" /></>,
  card: <><rect x="2.5" y="5" width="19" height="14" rx="3" /><path d="M2.5 10h19M6 15h4" /></>,
  user: <><circle cx="12" cy="8" r="4" /><path d="M4.5 20.5c1.4-3.4 4.2-5 7.5-5s6.1 1.6 7.5 5" /></>,
  bell: <><path d="M6 9.5a6 6 0 1 1 12 0c0 4 1.5 5.5 1.5 5.5h-15S6 13.5 6 9.5" /><path d="M10 19a2.2 2.2 0 0 0 4 0" /></>,
  flame: <path d="M12 3c1 3-1.5 4.5-3 6C7.6 10.4 7 12 7 13.8A5.2 5.2 0 0 0 12.2 19 5.3 5.3 0 0 0 17.5 13.6c0-2-1-3.6-2.1-5-.4 1-1 1.8-2 2.4.3-2.7-.2-5.6-1.4-8Z" />,
  check: <path d="m4.5 12.5 5 5 10-11" />,
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3.5 2" /></>,
  chev: <path d="m9 5 7 7-7 7" />,
  food: <><path d="M4 11h16a8 8 0 0 1-16 0Z" /><path d="M9 7c0-1.5 1.5-1.8 1.5-3.5M14 7c0-1.5 1.5-1.8 1.5-3.5" /><path d="M3 20h18" /></>,
  phone: <path d="M5 4h4l2 5-2.5 1.5a12 12 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2Z" />,
  chat: <><path d="M21 12a9 9 0 0 1-13.2 8L3 21l1.1-4.6A9 9 0 1 1 21 12Z" /><path d="M8.5 11h.01M12 11h.01M15.5 11h.01" /></>,
  pin: <><path d="M12 21s-7-5.6-7-11a7 7 0 0 1 14 0c0 5.4-7 11-7 11Z" /><circle cx="12" cy="10" r="2.8" /></>,
  shield: <><path d="M12 3 5 5.8v5.4c0 4.6 3 7.9 7 9.8 4-1.9 7-5.2 7-9.8V5.8Z" /><path d="m9 11.8 2.2 2.2 4-4.2" /></>,
  lock: <><rect x="5" y="10.5" width="14" height="9.5" rx="2.5" /><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" /><circle cx="12" cy="15.2" r="1.4" /></>,
  unlock: <><rect x="5" y="10.5" width="14" height="9.5" rx="2.5" /><path d="M8 10.5V8a4 4 0 0 1 7.8-1.3" /><circle cx="12" cy="15.2" r="1.4" /></>,
  download: <><path d="M12 4v11m0 0 4.5-4.5M12 15 7.5 10.5" /><path d="M4 19.5h16" /></>,
  doc: <><path d="M7 3h7l4 4v14H7Z" /><path d="M14 3v4h4M10 12h5M10 16h5" /></>,
  dumbbell: <path d="M6.5 6.5v11M3.5 9v6M17.5 6.5v11M20.5 9v6M6.5 12h11" />,
  drop: <path d="M12 3.5s6 6.6 6 11a6 6 0 0 1-12 0c0-4.4 6-11 6-11Z" />,
  alert: <><path d="M12 4 2.8 20h18.4Z" /><path d="M12 10v4.5M12 17.2h.01" /></>,
  x: <path d="m6 6 12 12M18 6 6 18" />,
  back: <path d="M20 12H4m6-7-7 7 7 7" />,
  device: <><rect x="7" y="2.5" width="10" height="19" rx="2.5" /><path d="M11 18.5h2" /></>,
  logout: <><path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3" /><path d="m10 8-4 4 4 4M6 12h11" /></>,
  qr: <><rect x="3.5" y="3.5" width="7" height="7" rx="1.5" /><rect x="13.5" y="3.5" width="7" height="7" rx="1.5" /><rect x="3.5" y="13.5" width="7" height="7" rx="1.5" /><path d="M13.5 13.5h3v3h-3zM20.5 13.5v.01M13.5 20.5v.01M17.5 17.5h3v3h-3z" /></>,
  rupee: <path d="M6 4h12M6 8.5h12M8.5 4c5 0 7.5 2 7.5 4.7S13.5 13.5 8.5 13.5H6l7.5 6.5" />,
  heart: <path d="M12 20.5S4 15.5 4 9.8A4.6 4.6 0 0 1 12 7a4.6 4.6 0 0 1 8 2.8c0 5.7-8 10.7-8 10.7Z" />,
  eye: <><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" /><circle cx="12" cy="12" r="3" /></>,
  eyeOff: <><path d="M4 4l16 16" /><path d="M9.9 6.2A9.4 9.4 0 0 1 12 6c6 0 9.5 6 9.5 6a17.6 17.6 0 0 1-3.3 3.7M6 8.2A16.8 16.8 0 0 0 2.5 12S6 18 12 18c1.2 0 2.3-.2 3.3-.6" /><path d="M9.6 9.8a3 3 0 0 0 4.2 4.2" /></>,
  help: <><circle cx="12" cy="12" r="9" /><path d="M9.5 9.3A2.6 2.6 0 1 1 12 12.5v1.2M12 17h.01" /></>,
  spark: <><path d="M12 3l1.9 5.6L19.5 10l-5.6 1.9L12 17.5l-1.9-5.6L4.5 10l5.6-1.4Z" /><path d="M19 16.5l.8 2.2 2.2.8-2.2.8L19 22.5l-.8-2.2-2.2-.8 2.2-.8Z" /></>,
};
function Ic({ name, style }) {
  return <svg className="ic" viewBox="0 0 24 24" style={style} aria-hidden="true">{ICONS[name]}</svg>;
}

/* Fee amounts hidden by default; eye toggle reveals. State lives in
   MemberHome only (never persisted), so every app open starts hidden. */
const money = (show, v) => (show ? `₹${(v || 0).toLocaleString('en-IN')}` : '₹••••');
function EyeToggle({ show, onToggle, style }) {
  return (
    <span
      role="button" tabIndex={0} className="eye-toggle" style={style}
      aria-label={show ? 'Hide amounts' : 'Show amounts'} aria-pressed={show}
      onClick={(e) => { e.stopPropagation(); onToggle(); }}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); onToggle(); } }}
    ><Ic name={show ? 'eyeOff' : 'eye'} /></span>
  );
}

/* Decorative QR pattern — same deterministic generator as the prototype */
function QrArt({ seed = 1042 }) {
  const cells = useMemo(() => {
    const n = 25; const cell = 100 / n; const out = [];
    let rnd = seed;
    const next = () => { rnd = (rnd * 1103515245 + 12345) % 2147483648; return rnd / 2147483648; };
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const inFinder = (x < 8 && y < 8) || (x > n - 9 && y < 8) || (x < 8 && y > n - 9);
      if (!inFinder && next() > 0.52) {
        out.push(<rect key={`${x}-${y}`} x={x * cell} y={y * cell} width={cell} height={cell} fill="#141a2c" />);
      }
    }
    const finder = (x, y, k) => (
      <g key={k}>
        <rect x={x * cell} y={y * cell} width={7 * cell} height={7 * cell} rx="2" fill="#141a2c" />
        <rect x={(x + 1) * cell} y={(y + 1) * cell} width={5 * cell} height={5 * cell} rx="1.5" fill="#f4f6fc" />
        <rect x={(x + 2) * cell} y={(y + 2) * cell} width={3 * cell} height={3 * cell} rx="1" fill="#141a2c" />
      </g>
    );
    return [...out, finder(0, 0, 'a'), finder(n - 7, 0, 'b'), finder(0, n - 7, 'c')];
  }, [seed]);
  return <svg viewBox="0 0 100 100" aria-hidden="true">{cells}</svg>;
}

/* ---------------- PWA: service worker + install prompt ---------------- */
let swRegistered = false;
function registerMemberSW() {
  if (swRegistered || !('serviceWorker' in navigator)) return;
  swRegistered = true;
  navigator.serviceWorker.register('/member-sw.js', { scope: '/' }).then((reg) => {
    reg.addEventListener('updatefound', () => {
      const worker = reg.installing;
      if (!worker) return;
      worker.addEventListener('statechange', () => {
        if (worker.state === 'installed' && navigator.serviceWorker.controller) {
          worker.postMessage('SKIP_WAITING');
        }
      });
    });
  }).catch(() => { /* PWA is progressive enhancement */ });
}
function isIOS() {
  return /iphone|ipad|ipod/i.test(navigator.userAgent)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}
function isStandalone() {
  return window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone;
}

/* Install hint — prototype .install-hint card */
function InstallHint() {
  const [promptEvent, setPromptEvent] = useState(null);
  const [hidden, setHidden] = useState(() => {
    try { return !!localStorage.getItem(INSTALL_DISMISS_KEY) || isStandalone(); } catch { return true; }
  });
  useEffect(() => {
    registerMemberSW();
    const handler = (e) => { e.preventDefault(); setPromptEvent(e); };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);
  if (hidden) return null;
  if (!promptEvent && !isIOS()) return null;
  return (
    <button
      type="button" className="install-hint"
      onClick={async () => {
        if (promptEvent) {
          promptEvent.prompt();
          await promptEvent.userChoice.catch(() => {});
        }
        try { localStorage.setItem(INSTALL_DISMISS_KEY, '1'); } catch { /* ignore */ }
        setHidden(true);
      }}
    >
      <Ic name="device" />
      <span className="grow">
        <span className="t">Install Feasy on your home screen</span>
        <span className="s" style={{ display: 'block' }}>
          {promptEvent
            ? 'Opens like an app, scans the door QR in one tap. No app store needed.'
            : 'On iPhone: tap Share, then "Add to Home Screen". Opens like an app, no app store needed.'}
        </span>
      </span>
      <span className="chev"><Ic name="chev" /></span>
    </button>
  );
}

/* ---------------- Toast + bottom sheet (prototype) ---------------- */
function useToast() {
  const [msg, setMsg] = useState('');
  const timer = useRef(null);
  const toast = useCallback((m) => {
    setMsg(m);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setMsg(''), 2600);
  }, []);
  const node = (
    <div className={`toast${msg ? ' show' : ''}`} role="status" aria-live="polite">
      <Ic name="check" /><span>{msg}</span>
    </div>
  );
  return [toast, node];
}

function Sheet({ sheet, close }) {
  const open = !!sheet;
  return (
    <>
      <div className={`sheet-backdrop${open ? ' show' : ''}`} onClick={close} />
      <div className={`sheet${open ? ' show' : ''}`} role="dialog" aria-modal="true" aria-hidden={!open}>
        <div className="grab" />
        {sheet && (
          <>
            <div className={`sheet-icon ${sheet.tone || 'green'}`}><Ic name={sheet.icon || 'check'} /></div>
            <h3>{sheet.title}</h3>
            <div className="sheet-body">{sheet.body}</div>
            {sheet.extra}
            <div className="sheet-actions">
              {(sheet.actions || [{ label: 'Done', primary: true }]).map((a, i) => (
                <button
                  key={i} type="button" className={a.primary ? 'btn-primary' : 'btn-ghost'}
                  disabled={a.disabled}
                  onClick={() => { if (a.onClick) a.onClick(); else close(); }}
                >{a.label}</button>
              ))}
            </div>
          </>
        )}
      </div>
    </>
  );
}

function PinPad({ pin, setPin, max = 4, onSubmit, busy }) {
  const press = (d) => { if (!busy && pin.length < max) setPin(pin + d); };
  return (
    <div className="keypad" aria-label="PIN keypad">
      {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((k) => (
        <button key={k} type="button" disabled={busy} onClick={() => press(k)}>{k}</button>
      ))}
      <button type="button" className="fn" aria-label="Clear PIN" disabled={busy} onClick={() => setPin('')}><Ic name="x" /></button>
      <button type="button" disabled={busy} onClick={() => press('0')}>0</button>
      <button
        type="button" className="tick" aria-label="Confirm PIN"
        disabled={busy || pin.length < max}
        onClick={() => onSubmit && onSubmit()}
      ><Ic name="check" /></button>
    </div>
  );
}
function PinDots({ pin, total = 4, shake }) {
  const count = Math.max(total, pin.length);
  return (
    <div className={`pin-dots${shake ? ' shake' : ''}`} role="img" aria-label={`PIN entry, ${pin.length} digits entered`}>
      {Array.from({ length: count }).map((_, i) => (
        <i key={i} className={i < pin.length ? 'filled' : ''} />
      ))}
    </div>
  );
}

/* ---------------- Login (prototype screen) ---------------- */
export function MemberLogin() {
  const navigate = useNavigate();
  const { slug } = useParams();
  const rememberedId = (() => { try { return localStorage.getItem(REMEMBER_ID_KEY) || ''; } catch { return ''; } })();
  const rememberedName = (() => { try { return localStorage.getItem(REMEMBER_NAME_KEY) || ''; } catch { return ''; } })();
  const [identifier, setIdentifier] = useState(rememberedId);
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [confirmStage, setConfirmStage] = useState(false);
  const [setupMode, setSetupMode] = useState(false);
  const [error, setError] = useState(() => {
    try {
      if (sessionStorage.getItem(SESSION_EXPIRED_KEY)) {
        sessionStorage.removeItem(SESSION_EXPIRED_KEY);
        return 'Session expired — enter your PIN to continue.';
      }
    } catch { /* ignore */ }
    return '';
  });
  const [busy, setBusy] = useState(false);
  const [checking, setChecking] = useState(true);
  const [shake, setShake] = useState(false);
  const [sheet, setSheet] = useState(null);
  const [toast, toastNode] = useToast();

  useEffect(() => {
    registerMemberSW();
    memberFetch('/session', { method: 'POST' })
      .then((d) => {
        localStorage.setItem(TOKEN_KEY, d.token);
        if (d.member?.memberId) rememberId(rememberedId || d.member.memberId, d.member.name);
        navigate('/member', { replace: true });
      })
      .catch(() => setChecking(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navigate]);

  function useDifferentId() {
    try {
      localStorage.removeItem(REMEMBER_ID_KEY);
      localStorage.removeItem(REMEMBER_NAME_KEY);
    } catch { /* ignore */ }
    setIdentifier(''); setPin(''); setConfirmPin('');
    setSetupMode(false); setConfirmStage(false); setError('');
  }

  async function submit(activePin) {
    if (busy) return;
    if (!identifier.trim()) { setError('Enter your mobile number or Member ID first, then tap the tick.'); return; }
    if (String(activePin || '').length !== 4) { setError('PIN must be 4 digits.'); return; }
    if (setupMode && !confirmStage) {
      setConfirmStage(true); setConfirmPin(''); setError('');
      return;
    }
    if (setupMode && activePin !== pin) {
      setError('PINs do not match. Try again.');
      setConfirmStage(false); setPin(''); setConfirmPin('');
      setShake(true); setTimeout(() => setShake(false), 450);
      return;
    }
    setError(''); setBusy(true);
    try {
      const d = await memberFetch(setupMode ? '/pin/setup' : '/login', {
        method: 'POST',
        body: { identifier: identifier.trim(), pin, slug: slug || 'team-iron-champs' },
      });
      localStorage.setItem(TOKEN_KEY, d.token);
      rememberId(identifier.trim(), d.member?.name);
      navigate('/member', { replace: true });
    } catch (err) {
      if (err.code === 'PIN_NOT_SET') {
        setSetupMode(true); setConfirmStage(false);
        setPin(''); setConfirmPin('');
        setError('First time here — create a 4-digit PIN for your account.');
      } else {
        setError(err.message);
        setPin(''); setConfirmPin(''); setConfirmStage(false);
        setShake(true); setTimeout(() => setShake(false), 450);
      }
    } finally { setBusy(false); }
  }

  const activePin = setupMode && confirmStage ? confirmPin : pin;
  const setActivePin = setupMode && confirmStage ? setConfirmPin : setPin;

  // PIN is exactly 4 digits: 4th digit auto-logs in (setup: advances to
  // confirm, then auto-submits). Brief delay so the 4th dot fills first.
  useEffect(() => {
    if (busy || checking) return undefined;
    if (activePin.length !== 4) return undefined;
    if (!identifier.trim()) {
      setError('Enter your mobile number or Member ID first, then tap the tick.');
      return undefined;
    }
    const t = setTimeout(() => submit(activePin), 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activePin, setupMode, confirmStage]);


  const pinLabel = setupMode
    ? (confirmStage ? 'Re-enter your new PIN' : 'Create your 4-digit PIN')
    : busy ? 'Logging in…' : 'Enter your 4-digit PIN';

  if (checking) {
    return (
      <div style={{ background: '#0a0e1a', minHeight: '100dvh' }}>
        <div className="mapp"><div className="screens">
          <section className="screen no-nav active">
            <div className="login-hero">
              <div className="logo-mark" aria-hidden="true">F</div>
              <h2>Welcome to Feasy</h2>
              <p>Opening your membership…</p>
            </div>
          </section>
        </div></div>
      </div>
    );
  }

  return (
    <div style={{ background: '#0a0e1a', minHeight: '100dvh' }}>
      <div className="mapp">
        <div className="screens">
          <section className="screen no-nav active" aria-label="Login">
            <div className="login-hero">
              <div className="logo-mark" aria-hidden="true">F</div>
              <h2>{setupMode ? 'Create your PIN' : rememberedId && identifier === rememberedId && rememberedName ? `Welcome back, ${rememberedName}` : 'Welcome to Feasy'}</h2>
              <p>Team Iron Champs member app.<br />Your ID is remembered — just enter your PIN. Session lasts 10 minutes.</p>
            </div>

            <form onSubmit={(e) => { e.preventDefault(); submit(activePin); }}>
              <div className="field">
                <label htmlFor="login-id">Mobile number or Member ID</label>
                <input
                  id="login-id" type="tel" inputMode="tel" autoComplete="username"
                  value={identifier} onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="+91 98765 43210"
                />
              </div>
              {rememberedId && identifier === rememberedId && !setupMode && (
                <div className="login-links" style={{ justifyContent: 'flex-end', marginTop: 4 }}>
                  <button type="button" onClick={useDifferentId}>Use a different ID</button>
                </div>
              )}

              <p className="pin-label">{pinLabel}</p>
              <PinDots pin={activePin} shake={shake} />
              <PinPad pin={activePin} setPin={setActivePin} busy={busy} onSubmit={() => submit(activePin)} />

              <div className="remember-note">
                <Ic name="shield" />
                <p><b>Auto-logout in 10 minutes.</b> Your member ID stays prefilled on this phone, but your PIN is never stored — enter it again after 10 minutes to continue.</p>
              </div>

              {error && (
                <div className="form-error" style={{ marginBottom: 16 }}>
                  <Ic name="alert" /><p>{error}</p>
                </div>
              )}

            </form>

            <div className="login-links">
              <button type="button" onClick={() => setSheet({
                icon: 'lock', tone: 'amber', title: 'Forgot your PIN?',
                body: <>For your security, PINs are reset in person. <b>Visit reception</b> with your member ID — staff verify you and set a new PIN in under a minute. Your session is signed out automatically.</>,
                actions: [{ label: 'Got it', primary: true }],
              })}>Forgot PIN?</button>
              <button type="button" onClick={() => setSheet({
                icon: 'user', tone: 'amber', title: 'New member?',
                body: <>Your login is created when you join. Reception sets your <b>mobile number + PIN</b> at admission — then open this link and log in with your PIN. First time here with no PIN? Enter your mobile/ID and any PIN, and we will ask you to create one.</>,
                actions: [{ label: 'Got it', primary: true }],
              })}>New member? <b>Ask reception</b></button>
            </div>

            <InstallHint />
          </section>
        </div>
        {toastNode}
        <Sheet sheet={sheet} close={() => setSheet(null)} />
      </div>
    </div>
  );
}

/* ---------------- Member app shell ---------------- */
const NAV = [
  { id: 'home', label: 'Home', icon: 'home' },
  { id: 'attendance', label: 'Attendance', icon: 'cal' },
  { id: 'scan', label: 'Scan QR', icon: 'scan', center: true },
  { id: 'payments', label: 'Payments', icon: 'card' },
  { id: 'profile', label: 'Profile', icon: 'user' },
];
const NAV_FOR = { home: 'home', attendance: 'attendance', scan: 'scan', payments: 'payments', profile: 'profile', diet: 'home', notices: 'home' };

export function MemberHome() {
  const navigate = useNavigate();
  const [member, setMember] = useState(null);
  const [summary, setSummary] = useState({});
  const [tab, setTab] = useState('home');
  const [showAmounts, setShowAmounts] = useState(false);
  // Every page opens at the top when switching tabs.
  useEffect(() => { window.scrollTo({ top: 0, left: 0, behavior: 'instant' }); }, [tab]);
  const [attendance, setAttendance] = useState([]);
  const [payments, setPayments] = useState([]);
  const [support, setSupport] = useState(null);
  const [sheet, setSheet] = useState(null);
  const [toast, toastNode] = useToast();
  const tokenRef = useRef(localStorage.getItem(TOKEN_KEY) || '');

  const load = useCallback(async (t) => {
    const me = await memberFetch('/me', { token: t });
    setMember(me.member);
    setSummary(me.summary || {});
    const [a, p, s] = await Promise.all([
      memberFetch('/attendance', { token: t }),
      memberFetch('/payments', { token: t }),
      memberFetch('/support', { token: t }).catch(() => null),
    ]);
    setAttendance(a.attendance || []);
    setPayments(p.payments || []);
    setSupport(s);
  }, []);

  // Auto-logout when the 10-minute session expires while the app is open.
  useEffect(() => {
    const expire = () => {
      localStorage.removeItem(TOKEN_KEY);
      try { sessionStorage.setItem(SESSION_EXPIRED_KEY, '1'); } catch { /* ignore */ }
      navigate('/member/login', { replace: true });
    };
    const check = () => {
      const exp = tokenExpiryMs(tokenRef.current);
      if (exp && Date.now() >= exp) expire();
    };
    check();
    const id = setInterval(check, 5000);
    return () => clearInterval(id);
  }, [navigate]);

  useEffect(() => {
    registerMemberSW();
    const goLogin = () => {
      // 401 after having a token = session expired; ID stays prefilled.
      if (tokenRef.current) {
        try { sessionStorage.setItem(SESSION_EXPIRED_KEY, '1'); } catch { /* ignore */ }
      }
      localStorage.removeItem(TOKEN_KEY);
      navigate('/member/login', { replace: true });
    };
    const viaCookie = () => memberFetch('/session', { method: 'POST' })
      .then((d) => {
        tokenRef.current = d.token;
        localStorage.setItem(TOKEN_KEY, d.token);
        return load(d.token);
      })
      .catch(goLogin);
    if (tokenRef.current) {
      load(tokenRef.current).catch(() => {
        localStorage.removeItem(TOKEN_KEY);
        viaCookie();
      });
    } else viaCookie();
  }, [load, navigate]);

  const ctx = { member, summary, attendance, payments, support, go: setTab, toast, setSheet, tokenRef, showAmounts, toggleAmounts: () => setShowAmounts((v) => !v), reload: () => load(tokenRef.current).catch(() => {}) };

  async function logout() {
    await memberFetch('/logout', { method: 'POST' }).catch(() => {});
    localStorage.removeItem(TOKEN_KEY);
    navigate('/member/login', { replace: true });
  }
  ctx.logout = logout;

  if (!member) {
    return (
      <div style={{ background: '#0a0e1a', minHeight: '100dvh' }}>
        <div className="mapp"><div className="screens">
          <section className="screen no-nav active">
            <div className="login-hero">
              <div className="logo-mark" aria-hidden="true">F</div>
              <h2>Welcome to Feasy</h2>
              <p>Loading your membership…</p>
            </div>
          </section>
        </div></div>
      </div>
    );
  }

  return (
    <div style={{ background: '#0a0e1a', minHeight: '100dvh' }}>
      <div className="mapp">
        <div className="screens">
          {tab === 'home' && <HomeTab {...ctx} />}
          {tab === 'attendance' && <AttendanceTab {...ctx} />}
          {tab === 'scan' && <ScanTab {...ctx} />}
          {tab === 'payments' && <PaymentsTab {...ctx} />}
          {tab === 'diet' && <DietTab {...ctx} />}
          {tab === 'notices' && <NoticesTab {...ctx} />}
          {tab === 'profile' && <ProfileTab {...ctx} />}
        </div>
        <nav className="bottom-nav" aria-label="Member app navigation">
          <div className="nav-bar">
            {NAV.map((t) => t.center ? (
              <button key={t.id} type="button" className={`nav-scan${NAV_FOR[tab] === t.id ? ' active' : ''}`} aria-label="Scan QR to check in" onClick={() => setTab(t.id)}>
                <span className="scan-fab"><Ic name={t.icon} /></span>{t.label}
              </button>
            ) : (
              <button key={t.id} type="button" className={`nav-item${NAV_FOR[tab] === t.id ? ' active' : ''}`} onClick={() => setTab(t.id)}>
                <Ic name={t.icon} />{t.label}
              </button>
            ))}
          </div>
        </nav>
        {toastNode}
        <Sheet sheet={sheet} close={() => setSheet(null)} />
      </div>
    </div>
  );
}

function statusOf(member) {
  if (member.expired) return { label: 'Expired', pill: 'red', card: 'Expired membership' };
  if (member.status === 'paused') return { label: 'Paused', pill: 'amber', card: 'Paused membership' };
  if (member.status === 'active') return { label: 'Active', pill: 'green', card: 'Active membership' };
  return { label: planLabel(member.status), pill: 'amber', card: `${planLabel(member.status)} membership` };
}
function streakOf(attendance) {
  const present = new Set(attendance.filter((a) => a.status !== 'absent').map((a) => a.date));
  const key = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  let count = 0;
  const cursor = new Date();
  if (!present.has(key(cursor))) cursor.setDate(cursor.getDate() - 1);
  while (present.has(key(cursor))) { count += 1; cursor.setDate(cursor.getDate() - 1); }
  return count;
}

function HomeTab({ member, summary, attendance, go, setSheet, showAmounts, toggleAmounts }) {
  const st = statusOf(member);
  const start = member.subscriptionStart ? new Date(member.subscriptionStart) : null;
  const end = member.subscriptionEnd ? new Date(member.subscriptionEnd) : null;
  const usedPct = start && end && end > start
    ? Math.min(100, Math.max(0, Math.round(((Date.now() - start) / (end - start)) * 100)))
    : null;
  const today = summary.todayAttendance;
  const streak = streakOf(attendance);
  const monthName = new Date().toLocaleDateString('en-IN', { month: 'long' });
  const goal = 26;
  const visits = summary.monthVisits ?? 0;
  const ringOffset = 150.8 - (150.8 * Math.min(1, visits / goal));
  const diet = member.dietPlan;

  return (
    <section className="screen active" aria-label="Home">
      <div className="home-head">
        <div className="avatar" aria-hidden="true">{initials(member.name)}</div>
        <div className="grow">
          <p className="gym">{member.workspace?.name}</p>
          <h2>Namaste, {member.name?.split(' ')[0]}</h2>
        </div>
        <button type="button" className="icon-btn" aria-label="Notices" onClick={() => go('notices')}>
          <Ic name="bell" />
        </button>
      </div>

      <div className="member-card">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <span className={`pill ${st.pill}`}><span className="dot" />{st.card}</span>
          <span className="pill amber">{member.expired ? 'Renew to continue' : member.daysLeft !== null ? `${member.daysLeft} days left` : ''}</span>
        </div>
        <p className="plan">{planLabel(member.plan)}{member.plan && !/plan/i.test(member.plan) ? '' : ''}</p>
        <p className="mid">Member ID · {member.memberId}{member.classPlan ? `  ·  ${member.classPlan}` : ''}</p>
        <div className="dates">
          <div><p className="lab">Started</p><p className="val">{fmtDate(member.subscriptionStart)}</p></div>
          <div><p className="lab">Expires</p><p className="val">{fmtDate(member.subscriptionEnd)}</p></div>
          <div><p className="lab">Shift</p><p className="val">{member.shiftTiming || '—'}</p></div>
        </div>
        {usedPct !== null && (
          <div className="days">
            <div className="row"><span className="muted">Membership used</span><b>{usedPct}%</b></div>
            <div className="progress" role="img" aria-label={`${usedPct} percent of membership used`}><i style={{ width: `${usedPct}%` }} /></div>
          </div>
        )}
      </div>

      <div className="stat-grid">
        <button type="button" className="stat-card" onClick={() => go('scan')}>
          <span className="lab" style={{ color: 'var(--sky)' }}><Ic name="clock" />TODAY</span>
          <span className="big" style={{ display: 'block' }}>{today ? (today.checkOut ? 'Checked out' : 'Checked in') : 'Not in yet'}</span>
          <span className="sub" style={{ display: 'block' }}>
            {today ? `In ${fmtTime(today.checkIn)}${today.checkOut ? ` · Out ${fmtTime(today.checkOut)}` : ' · have a great workout'}` : 'Tap Scan at the door to check in'}
          </span>
        </button>
        <button type="button" className="stat-card" onClick={() => go('attendance')}>
          <span className="lab" style={{ color: 'var(--saffron)' }}><Ic name="flame" />STREAK</span>
          <span className="big" style={{ display: 'block' }}>{streak} days</span>
          <span className="sub" style={{ display: 'block' }}>{visits} visits in {monthName}</span>
        </button>
        <button type="button" className="stat-card" onClick={() => go('payments')}>
          <span className="lab" style={{ color: 'var(--coral)' }}><Ic name="rupee" />AMOUNT DUE<EyeToggle show={showAmounts} onToggle={toggleAmounts} style={{ marginLeft: 'auto' }} /></span>
          <span className="big" style={{ display: 'block' }}>{money(showAmounts, summary.amountDue)}</span>
          <span className="sub" style={{ display: 'block' }}>{summary.amountDue > 0 ? 'Monthly fee · pay at reception' : 'All clear — nothing pending'}</span>
        </button>
        <button type="button" className="stat-card" onClick={() => go('diet')}>
          <span className="lab" style={{ color: 'var(--emerald)' }}><Ic name="food" />DIET PLAN</span>
          <span className="big" style={{ display: 'block' }}>
            {diet?.caloriesTarget > 0 ? <>{diet.caloriesTarget.toLocaleString('en-IN')} <span style={{ fontSize: 15, color: 'var(--dim)' }}>kcal</span></> : '—'}
          </span>
          <span className="sub" style={{ display: 'block' }}>{diet?.title || 'Ask your trainer for a plan'}</span>
        </button>
      </div>

      <div className="section-head"><h3>Quick actions</h3></div>
      <div className="quick-grid">
        <button type="button" className="quick" onClick={() => go('scan')}><span className="tile" style={{ color: 'var(--saffron)' }}><Ic name="scan" /></span>Scan QR</button>
        <button type="button" className="quick" onClick={() => go('diet')}><span className="tile" style={{ color: 'var(--emerald)' }}><Ic name="food" /></span>Diet plan</button>
        <button type="button" className="quick" onClick={() => go('profile')}><span className="tile" style={{ color: 'var(--sky)' }}><Ic name="qr" /></span>My ID card</button>
        <button type="button" className="quick" onClick={() => go('notices')}><span className="tile" style={{ color: 'var(--violet)' }}><Ic name="chat" /></span>Contact gym</button>
      </div>

      <div className="section-head"><h3>For you</h3><button type="button" onClick={() => go('notices')}>See all</button></div>
      <button
        type="button" className="offer-card"
        onClick={() => setSheet({
          icon: 'spark', tone: 'amber', title: member.expired ? 'Renew your membership' : 'Renew early, keep your days',
          body: <>Renew at reception before <b>{fmtDate(member.subscriptionEnd)}</b> — your new plan starts only after the current one ends, so no days are lost.</>,
          actions: [{ label: 'Got it', primary: true }],
        })}
      >
        <span className="pct">{member.daysLeft !== null && !member.expired ? member.daysLeft : '—'}<br /><span style={{ fontSize: 13 }}>DAYS</span></span>
        <span className="grow">
          <b style={{ fontSize: 15.5 }}>{member.expired ? 'Membership expired — renew to continue' : `Renew ${planLabel(member.plan)} early`}</b>
          <span className="small muted" style={{ display: 'block', marginTop: 4, lineHeight: 1.5 }}>
            {member.expired ? 'Visit reception to renew and start training again.' : `Your plan runs till ${fmtDate(member.subscriptionEnd)}. Renew early at reception — new days are added after.`}
          </span>
        </span>
        <span className="chev"><Ic name="chev" /></span>
      </button>

      <div className="card today-card" style={{ marginTop: 14 }}>
        <div className="ring" aria-hidden="true">
          <svg width="58" height="58" viewBox="0 0 58 58"><circle cx="29" cy="29" r="24" fill="none" stroke="#232e4c" strokeWidth="6" /><circle cx="29" cy="29" r="24" fill="none" stroke="#34d39a" strokeWidth="6" strokeLinecap="round" strokeDasharray="150.8" strokeDashoffset={ringOffset} /></svg>
          <span className="c"><Ic name="dumbbell" /></span>
        </div>
        <div className="grow">
          <b style={{ fontSize: 15.5 }}>{monthName} goal: {goal} workouts</b>
          <p className="small muted" style={{ marginTop: 4, lineHeight: 1.5 }}>
            {visits >= goal ? `${visits} done — goal smashed. Keep it going!` : `${visits} done — ${goal - visits} more sessions to hit your goal.`}
          </p>
        </div>
      </div>

      <div style={{ marginTop: 18 }}><InstallHint /></div>
    </section>
  );
}

function AttendanceTab({ member, summary, attendance }) {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  // Monday-first, like the prototype calendar
  const firstDow = (new Date(year, month, 1).getDay() + 6) % 7;
  const presentDays = useMemo(() => {
    const set = new Set();
    attendance.forEach((a) => {
      if (a.date && a.status !== 'absent') {
        const [y, m, d] = a.date.split('-').map(Number);
        if (y === year && m === month + 1) set.add(d);
      }
    });
    return set;
  }, [attendance, year, month]);
  const absentDays = useMemo(() => {
    const set = new Set();
    attendance.forEach((a) => {
      if (a.date && a.status === 'absent') {
        const [y, m, d] = a.date.split('-').map(Number);
        if (y === year && m === month + 1) set.add(d);
      }
    });
    return set;
  }, [attendance, year, month]);
  const streak = streakOf(attendance);
  const monthLabel = now.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
  const openDays = Math.max(1, now.getDate());
  const pct = Math.min(100, Math.round(((summary.monthVisits ?? presentDays.size) / openDays) * 100));

  const weeks = useMemo(() => {
    const out = [];
    const present = attendance.filter((a) => a.status !== 'absent' && a.date);
    for (let w = 5; w >= 0; w--) {
      const start = new Date(); start.setDate(start.getDate() - start.getDay() - w * 7 + 1);
      const end = new Date(start); end.setDate(end.getDate() + 7);
      const key = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const n = present.filter((a) => a.date >= key(start) && a.date < key(end)).length;
      out.push({
        n, hot: w === 0,
        label: w === 0 ? 'This week' : start.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }),
      });
    }
    return out;
  }, [attendance]);
  const maxWeek = Math.max(2, ...weeks.map((w) => w.n));

  return (
    <section className="screen active" aria-label="Attendance">
      <div className="screen-title">
        <h2>Attendance</h2>
        <p>{monthLabel}{member.shiftTiming ? ` · ${member.shiftTiming}` : ''}</p>
      </div>

      <div className="att-summary">
        <div className="stat-card"><span className="lab" style={{ color: 'var(--emerald)' }}>VISITS</span><span className="big" style={{ display: 'block' }}>{summary.monthVisits ?? presentDays.size}</span><span className="sub" style={{ display: 'block' }}>this month</span></div>
        <div className="stat-card"><span className="lab" style={{ color: 'var(--sky)' }}>ATTENDANCE</span><span className="big" style={{ display: 'block' }}>{pct}%</span><span className="sub" style={{ display: 'block' }}>of days so far</span></div>
        <div className="stat-card"><span className="lab" style={{ color: 'var(--saffron)' }}>STREAK</span><span className="big" style={{ display: 'block' }}>{streak}<span style={{ fontSize: 15, color: 'var(--dim)' }}> days</span></span><span className="sub" style={{ display: 'block' }}>keep going</span></div>
      </div>

      <div className="card" style={{ marginTop: 16 }}>
        <div className="cal-head">
          <h3>{monthLabel}</h3>
          <span className="pill green">{summary.monthVisits ?? presentDays.size} present</span>
        </div>
        <div className="cal-grid">
          {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => <span key={d} className="dow">{d}</span>)}
          {Array.from({ length: firstDow }).map((_, i) => <span key={`x${i}`} className="cal-day" />)}
          {Array.from({ length: daysInMonth }).map((_, i) => {
            const day = i + 1;
            let cls = 'cal-day';
            if (day === now.getDate()) cls += ' today';
            else if (day > now.getDate()) cls += ' future';
            else if (presentDays.has(day)) cls += ' present';
            else if (absentDays.has(day)) cls += ' absent';
            else if (new Date(year, month, day).getDay() === 0) cls += ' rest';
            return <span key={day} className={cls}>{day}</span>;
          })}
        </div>
        <div className="cal-legend">
          <span><i style={{ background: 'rgba(52,211,154,.5)' }} />Present</span>
          <span><i style={{ background: 'rgba(255,107,107,.45)' }} />Absent</span>
          <span><i style={{ background: 'var(--surface-3)' }} />Closed / rest</span>
          <span><i style={{ background: 'var(--saffron)' }} />Today</span>
        </div>
      </div>

      <div className="section-head"><h3>Visits per week</h3><span className="small muted">Last 6 weeks</span></div>
      <div className="card">
        <div className="bars">
          {weeks.map((w, i) => (
            <div key={i} className="bar-col">
              <div className={`bar${w.hot ? ' hot' : ''}`} style={{ height: `${Math.max(10, (w.n / maxWeek) * 72)}%` }}><span className="n">{w.n}</span></div>
              <span className="blab">{w.label}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="section-head"><h3>Recent visits</h3></div>
      <div className="card" style={{ paddingTop: 6, paddingBottom: 6 }}>
        {attendance.length === 0 && <p className="empty-note">No attendance yet. Scan at the gym door to check in.</p>}
        {attendance.slice(0, 10).map((a) => {
          const absent = a.status === 'absent';
          const isToday = a.date === `${year}-${String(month + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
          return (
            <div key={a._id} className="list-row">
              <span className={`tile ${absent ? 'red' : 'green'}`}><Ic name={absent ? 'x' : 'check'} /></span>
              <span className="grow">
                <b style={{ fontSize: 14.5 }}>{isToday ? 'Today · ' : ''}{new Date(`${a.date}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })}</b>
                <span className="small muted" style={{ display: 'block', marginTop: 2 }}>
                  {absent ? 'Marked absent' : a.checkIn ? `In ${fmtTime(a.checkIn)}${a.checkOut ? ` · Out ${fmtTime(a.checkOut)}` : ' · workout in progress'}` : planLabel(a.status)}
                </span>
              </span>
              {absent
                ? <span className="pill red">Absent</span>
                : isToday && !a.checkOut
                  ? <span className="pill green">In gym</span>
                  : <b className="small">{a.durationMinutes ? `${Math.floor(a.durationMinutes / 60)}h ${a.durationMinutes % 60}m` : ''}</b>}
            </div>
          );
        })}
      </div>
    </section>
  );
}

function ScanTab({ member, summary, attendance, tokenRef, reload, setSheet, go }) {
  const [busy, setBusy] = useState(false);
  const today = summary.todayAttendance;
  const denied = member.expired || member.status !== 'active';

  async function checkIn() {
    setBusy(true);
    try {
      const d = await memberFetch('/checkin', { method: 'POST', token: tokenRef.current });
      reload();
      if (d.action === 'checked_in') {
        setSheet({
          icon: 'unlock', tone: 'green', title: 'Checked in',
          body: <>Welcome, <b>{member.name?.split(' ')[0]}</b>. Membership active till {fmtDate(member.subscriptionEnd)}.<br />Have a great workout!</>,
          actions: [{ label: 'Done', primary: true, onClick: () => { setSheet(null); go('home'); } }],
        });
      } else if (d.action === 'already_checked_in') {
        setSheet({
          icon: 'clock', tone: 'amber', title: 'Already checked in',
          body: <>You are already inside{today?.checkIn ? <> since <b>{fmtTime(today.checkIn)}</b></> : ''}. Tap Check out when you leave.</>,
          actions: [{ label: 'Got it', primary: true }],
        });
      } else {
        setSheet({
          icon: 'check', tone: 'green', title: 'Checked out',
          body: <>{d.message}</>,
          actions: [{ label: 'Done', primary: true, onClick: () => { setSheet(null); go('home'); } }],
        });
      }
    } catch (err) {
      setSheet({
        icon: 'x', tone: 'red', title: 'Entry denied',
        body: <>{err.message}</>,
        actions: [{ label: 'View payments', primary: true, onClick: () => { setSheet(null); go('payments'); } }, { label: 'Close' }],
      });
    } finally { setBusy(false); }
  }

  return (
    <section className="screen active" aria-label="Scan QR to check in">
      <div className="scan-wrap">
        <div className="screen-title">
          <h2>Scan to enter</h2>
          <p>Point your camera at the QR fixed beside the gym door.</p>
        </div>

        <div className="door-status">
          <span className="pulse" aria-hidden="true" style={denied ? { background: 'var(--coral)', boxShadow: 'none', animation: 'none' } : undefined} />
          <span className="grow"><b>Main door</b> <span className="muted">· {member.workspace?.name}</span></span>
          <span className={`pill ${denied ? 'red' : 'green'}`}>{denied ? 'Denied' : 'Ready'}</span>
        </div>

        <div className="viewfinder" role="img" aria-label="Camera viewfinder showing the gym door QR code">
          <div className="grid-bg" />
          <div className="vf-qr"><QrArt seed={987654} /></div>
          <span className="corner tl" /><span className="corner tr" />
          <span className="corner bl" /><span className="corner br" />
          <span className="scan-line" />
          <p className="vf-label">{member.workspace?.name} · Main Entrance</p>
        </div>

        <div className="scan-actions">
          {denied ? (
            <button
              type="button" className="btn-primary"
              onClick={() => setSheet({
                icon: 'x', tone: 'red', title: 'Entry denied',
                body: <>{member.expired ? <>Your plan has <b>expired</b> on {fmtDate(member.subscriptionEnd)}.</> : <>Your membership is <b>{member.status}</b>.</>} Please renew at reception to check in.</>,
                actions: [{ label: 'View payments', primary: true, onClick: () => { setSheet(null); go('payments'); } }, { label: 'Close' }],
              })}
            >
              <span className="row" style={{ justifyContent: 'center', gap: 9 }}><Ic name="scan" />Check in</span>
            </button>
          ) : (
            <button type="button" className="btn-primary" disabled={busy} onClick={checkIn}>
              <span className="row" style={{ justifyContent: 'center', gap: 9 }}>
                <Ic name="scan" />{busy ? 'Please wait…' : today && !today.checkOut ? 'Check out' : 'Check in now'}
              </span>
            </button>
          )}
          <a className="btn-ghost" href={`/checkin/${member.workspace?.slug || 'team-iron-champs'}`}>Open desk QR check-in page</a>
        </div>

        <div className="denied-note" style={{ marginTop: 16 }}>
          <Ic name="alert" />
          <p><b>If entry is denied</b> — expired plan, paused membership, or already checked in — you will see the reason here, with a one-tap option to contact reception.</p>
        </div>

        <div className="section-head"><h3>No camera? Use your ID</h3></div>
        <button type="button" className="card id-fallback" onClick={() => go('profile')}>
          <span className="mini-qr"><QrArt seed={1042} /></span>
          <span className="grow">
            <b style={{ fontSize: 15.5 }}>Digital member ID</b>
            <span className="small muted" style={{ display: 'block', marginTop: 3, lineHeight: 1.5 }}>Show {member.memberId} at reception — staff can check you in.</span>
          </span>
          <span className="chev"><Ic name="chev" /></span>
        </button>

        <div className="section-head"><h3>Recent entries</h3></div>
        <div className="card" style={{ paddingTop: 6, paddingBottom: 6 }}>
          {attendance.filter((a) => a.status !== 'absent').length === 0 && <p className="empty-note">No entries yet.</p>}
          {attendance.filter((a) => a.status !== 'absent').slice(0, 3).map((a) => (
            <div key={a._id} className="list-row">
              <span className={`tile ${a.checkOut ? 'sky' : 'green'}`}><Ic name={a.checkOut ? 'clock' : 'unlock'} /></span>
              <span className="grow">
                <b style={{ fontSize: 14.5 }}>{new Date(`${a.date}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })}{a.checkIn ? ` · ${fmtTime(a.checkIn)}` : ''}</b>
                <span className="small muted" style={{ display: 'block', marginTop: 2 }}>
                  {a.checkOut ? `Checked out ${fmtTime(a.checkOut)}` : 'Checked in'}
                </span>
              </span>
              <span className={`pill ${a.checkOut ? 'sky' : 'green'}`}>{a.checkOut ? 'Out' : 'In'}</span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function PaymentsTab({ member, summary, payments, toast, setSheet, showAmounts, toggleAmounts }) {
  const due = summary.amountDue || 0;
  return (
    <section className="screen active" aria-label="Payments">
      <div className="screen-title">
        <h2>Payments</h2>
        <p>{planLabel(member.plan)} · {member.memberId}</p>
      </div>

      <div className="pay-hero">
        <div className="due-card" style={due > 0 ? undefined : { background: 'linear-gradient(120deg,rgba(52,211,154,.16),rgba(52,211,154,.04))', borderColor: 'rgba(52,211,154,.35)' }}>
          <span className={`tile ${due > 0 ? 'red' : 'green'}`} style={{ width: 50, height: 50, borderRadius: 15, display: 'grid', placeItems: 'center' }}>
            <Ic name={due > 0 ? 'alert' : 'check'} />
          </span>
          <span className="grow">
            <span className="small muted" style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 600 }}>Amount due{due > 0 ? ' · monthly fee' : ''}<EyeToggle show={showAmounts} onToggle={toggleAmounts} /></span>
            <span className="amount" style={{ fontSize: 29 }}>{money(showAmounts, due)}</span>
            <span className="small muted" style={{ display: 'block', marginTop: 2 }}>
              {due > 0 ? 'Pay at reception or UPI' : 'Nothing pending. Thank you!'}
            </span>
          </span>
        </div>
        <div className="stat-card">
          <span className="lab" style={{ color: 'var(--emerald)' }}><Ic name="check" />TOTAL PAID</span>
          <span className="big" style={{ display: 'block' }}>{money(showAmounts, summary.totalPaid)}</span>
          <span className="sub" style={{ display: 'block' }}>since {fmtDate(member.subscriptionStart)}</span>
        </div>
        <div className="stat-card">
          <span className="lab" style={{ color: 'var(--saffron)' }}><Ic name="cal" />RENEWAL</span>
          <span className="big" style={{ display: 'block', fontSize: 21, paddingTop: 3 }}>{fmtDate(member.subscriptionEnd)}</span>
          <span className="sub" style={{ display: 'block' }}>{member.expired ? 'expired' : member.daysLeft !== null ? `${member.daysLeft} days remaining` : ''}</span>
        </div>
      </div>

      <button
        type="button" className="offer-card" style={{ marginTop: 14 }}
        onClick={() => setSheet({
          icon: 'spark', tone: 'amber', title: 'Renew early, keep your days',
          body: <>Renew at reception before <b>{fmtDate(member.subscriptionEnd)}</b> — your new plan starts only after the current one ends, so no days are lost.</>,
          actions: [{ label: 'Got it', primary: true }],
        })}
      >
        <span className="pct">{member.daysLeft !== null && !member.expired ? member.daysLeft : '—'}<br /><span style={{ fontSize: 13 }}>DAYS</span></span>
        <span className="grow">
          <b style={{ fontSize: 15.5 }}>Early renewal: {planLabel(member.plan)}</b>
          <span className="small muted" style={{ display: 'block', marginTop: 4, lineHeight: 1.5 }}>
            Renew before {fmtDate(member.subscriptionEnd)} at reception. New plan starts after your current plan ends.
          </span>
        </span>
        <span className="chev"><Ic name="chev" /></span>
      </button>

      <div className="section-head"><h3>Payment history</h3></div>
      <div className="card" style={{ paddingTop: 6, paddingBottom: 6 }}>
        {payments.length === 0 && <p className="empty-note">No payments recorded yet.</p>}
        {payments.map((p, i) => (
          <div key={p._id} className="list-row">
            <span className={`tile ${['green', 'green', 'amber', 'violet'][Math.min(i, 3)]}`}><Ic name={i < 2 ? 'rupee' : i === 2 ? 'dumbbell' : 'spark'} /></span>
            <span className="grow">
              <b style={{ fontSize: 15 }}>{money(showAmounts, p.amount)} {p.note && <span className="muted small" style={{ fontWeight: 500 }}>· {p.note}</span>}</b>
              <span className="small muted" style={{ display: 'block', marginTop: 2 }}>
                {fmtDate(p.paidAt)} · {planLabel(p.method)}{p.forMonth ? ` · covers ${p.forMonth}` : ''}
              </span>
              {p.discountAmount > 0 && <span className="pill green" style={{ marginTop: 7 }}>{money(showAmounts, p.discountAmount)} discount applied</span>}
            </span>
            <button type="button" className="receipt-btn" onClick={() => toast('Receipt available at reception')}><Ic name="download" />Receipt</button>
          </div>
        ))}
      </div>

      <div className="remember-note" style={{ marginTop: 16 }}>
        <Ic name="shield" />
        <p><b>Every payment, on record.</b> Payments are recorded by Feasy the moment reception receives them — no more paper slips.</p>
      </div>
    </section>
  );
}

function DietTab({ member, go, toast }) {
  const diet = member.dietPlan;
  const has = diet?.details || diet?.title;
  return (
    <section className="screen active" aria-label="Diet plan">
      <div className="screen-title">
        <h2>Diet plan</h2>
        <p>{has ? `${diet.title || 'Your plan'}${diet.updatedAt ? ` · updated ${fmtDate(diet.updatedAt)}` : ''}` : 'No plan assigned yet'}</p>
      </div>

      {has ? (
        <>
          <div className="member-card" style={{ marginTop: 20 }}>
            <span className="pill green"><span className="dot" />Current plan</span>
            <p className="plan">{diet.title || 'Your diet plan'}</p>
            <p className="mid">{member.name} · {member.memberId}</p>
            <div className="dates">
              <div><p className="lab">Calories</p><p className="val">{diet.caloriesTarget > 0 ? `${diet.caloriesTarget.toLocaleString('en-IN')} kcal` : '—'}</p></div>
              <div><p className="lab">Updated</p><p className="val">{fmtDate(diet.updatedAt)}</p></div>
              <div><p className="lab">Plan</p><p className="val">{planLabel(member.plan)}</p></div>
            </div>
          </div>

          {diet.caloriesTarget > 0 && (
            <div className="card" style={{ marginTop: 14 }}>
              <h3 style={{ fontSize: 16 }}>Daily targets</h3>
              <div className="macro-row">
                <div className="row"><span className="muted">Calories</span><b>{diet.caloriesTarget.toLocaleString('en-IN')} kcal</b></div>
                <div className="progress green"><i style={{ width: '82%' }} /></div>
              </div>
              <div className="macro-row">
                <div className="row"><span className="muted" style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}><Ic name="drop" style={{ width: 16, height: 16, color: 'var(--sky)' }} />Water</span><b>3.5 litres</b></div>
                <div className="progress"><i style={{ width: '70%', background: 'linear-gradient(90deg,#1d9be0,var(--sky))' }} /></div>
              </div>
            </div>
          )}

          <div className="section-head"><h3>Your meals</h3><span className="small muted">From your trainer</span></div>
          <div className="card" style={{ paddingTop: 4, paddingBottom: 4 }}>
            <div className="meal">
              <div className="time"><p className="t">Daily</p><p className="ap">PLAN</p></div>
              <div className="rail"><i /></div>
              <div className="grow">
                <h4>{diet.title || 'Diet plan'}</h4>
                <p style={{ whiteSpace: 'pre-wrap' }}>{diet.details || 'Details are in the full plan PDF.'}</p>
                {diet.caloriesTarget > 0 && <p className="kcal">{diet.caloriesTarget.toLocaleString('en-IN')} kcal daily target</p>}
              </div>
            </div>
          </div>

          <div style={{ display: 'grid', gap: 11, marginTop: 18 }}>
            {diet.pdfUrl ? (
              <a className="btn-primary" href={diet.pdfUrl} target="_blank" rel="noreferrer">
                <span className="row" style={{ justifyContent: 'center', gap: 9 }}><Ic name="doc" />View full plan PDF</span>
              </a>
            ) : (
              <button type="button" className="btn-primary" onClick={() => toast('Ask your trainer for the plan PDF')}>
                <span className="row" style={{ justifyContent: 'center', gap: 9 }}><Ic name="doc" />View full plan PDF</span>
              </button>
            )}
            <button type="button" className="btn-ghost" onClick={() => go('notices')}>Ask coach for a change</button>
          </div>
        </>
      ) : (
        <>
          <div className="member-card" style={{ marginTop: 20 }}>
            <span className="pill amber"><span className="dot" />No plan yet</span>
            <p className="plan">Diet plan</p>
            <p className="mid">Ask your trainer to assign a plan for {member.memberId}</p>
          </div>
          <div className="card" style={{ marginTop: 14 }}>
            <p className="empty-note">No diet plan assigned yet. Your trainer can add calories, meals and a PDF here.</p>
          </div>
          <div style={{ display: 'grid', gap: 11, marginTop: 18 }}>
            <button type="button" className="btn-ghost" onClick={() => go('notices')}>Ask coach for a plan</button>
          </div>
        </>
      )}
    </section>
  );
}

function NoticesTab({ member, support, setSheet, toast, go }) {
  const ws = support?.workspace || member.workspace || {};
  const phone = (ws.contactPhone || '').replace(/[^\d+]/g, '');
  const supportSheet = (title) => setSheet({
    icon: 'chat', tone: 'amber', title,
    body: <>Please contact <b>{ws.name || member.workspace?.name}</b> reception{phone ? <> on <b>{ws.contactPhone}</b></> : ''} — they can help with this right away.</>,
    actions: phone
      ? [{ label: 'Call reception', primary: true, onClick: () => { window.location.href = `tel:${phone}`; } }, { label: 'Close' }]
      : [{ label: 'Got it', primary: true }],
  });
  return (
    <section className="screen active" aria-label="Notices and support">
      <div className="screen-title">
        <h2>Notices &amp; support</h2>
        <p>Announcements from {ws.name || member.workspace?.name}</p>
      </div>

      <div className="stack">
        <div className="card notice-card">
          <span className="tile sky" style={{ width: 46, height: 46, borderRadius: 14, display: 'grid', placeItems: 'center' }}><Ic name="bell" /></span>
          <span className="grow">
            <h4>No new notices</h4>
            <p>Announcements from your gym will appear here.</p>
            <p className="tiny" style={{ color: 'var(--faint)', marginTop: 7 }}>{ws.name || member.workspace?.name}</p>
          </span>
        </div>
        {member.daysLeft !== null && member.daysLeft <= 30 && (
          <button type="button" className="card notice-card" onClick={() => go('payments')}>
            <span className="tile amber" style={{ width: 46, height: 46, borderRadius: 14, display: 'grid', placeItems: 'center' }}><Ic name="spark" /></span>
            <span className="grow">
              <span className="row" style={{ justifyContent: 'space-between', gap: 8 }}>
                <h4>{member.expired ? 'Membership expired' : `Renewal due in ${member.daysLeft} days`}</h4>
                <span className={`pill ${member.expired ? 'red' : 'amber'}`}>{member.expired ? 'Expired' : 'Renewal'}</span>
              </span>
              <p>Your {planLabel(member.plan)} plan {member.expired ? 'expired on' : 'runs till'} {fmtDate(member.subscriptionEnd)}. Renew at reception — no days are lost when you renew early.</p>
            </span>
          </button>
        )}
      </div>

      <div className="section-head"><h3>Talk to the gym</h3></div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
        {phone ? (
          <>
            <a className="btn-ghost" href={`https://wa.me/${phone.replace('+', '')}`} target="_blank" rel="noreferrer">
              <span className="row" style={{ justifyContent: 'center', gap: 8 }}><Ic name="chat" style={{ color: 'var(--emerald)' }} />WhatsApp</span>
            </a>
            <a className="btn-ghost" href={`tel:${phone}`}>
              <span className="row" style={{ justifyContent: 'center', gap: 8 }}><Ic name="phone" style={{ color: 'var(--sky)' }} />Call gym</span>
            </a>
          </>
        ) : (
          <>
            <button type="button" className="btn-ghost" onClick={() => toast('Gym contact number is not added yet')}>
              <span className="row" style={{ justifyContent: 'center', gap: 8 }}><Ic name="chat" style={{ color: 'var(--emerald)' }} />WhatsApp</span>
            </button>
            <button type="button" className="btn-ghost" onClick={() => toast('Gym contact number is not added yet')}>
              <span className="row" style={{ justifyContent: 'center', gap: 8 }}><Ic name="phone" style={{ color: 'var(--sky)' }} />Call gym</span>
            </button>
          </>
        )}
      </div>
      {ws.address && <p className="small muted" style={{ marginTop: 14, lineHeight: 1.55 }}>{ws.address}</p>}

      <div className="section-head"><h3>Raise a request</h3></div>
      <div className="card" style={{ paddingTop: 6, paddingBottom: 6 }}>
        {[
          ['amber', 'rupee', 'Payment issue', 'Wrong amount, missing receipt…'],
          ['sky', 'user', 'Correct my details', 'Name, mobile, emergency contact…'],
          ['violet', 'clock', 'Pause membership', 'Travel or injury freeze request'],
          ['red', 'lock', 'Reset my PIN', 'Reception verifies you in person'],
        ].map(([tone, icon, title, sub]) => (
          <button key={title} type="button" className="list-row" onClick={() => supportSheet(title)}>
            <span className={`tile ${tone}`}><Ic name={icon} /></span>
            <span className="grow"><b style={{ fontSize: 15 }}>{title}</b><span className="small muted" style={{ display: 'block', marginTop: 2 }}>{sub}</span></span>
            <span className="chev"><Ic name="chev" /></span>
          </button>
        ))}
      </div>
    </section>
  );
}

function ProfileTab({ member, support, tokenRef, go, logout, setSheet, toast, reload }) {
  const st = statusOf(member);
  const ws = support?.workspace || member.workspace || {};
  const [reminders, setReminders] = useState(true);
  const [offers, setOffers] = useState(false);
  const rememberedId = (() => { try { return localStorage.getItem(REMEMBER_ID_KEY) || ''; } catch { return ''; } })();

  function changePinSheet() {
    setSheet({
      icon: 'lock', tone: 'amber', title: 'Change PIN',
      body: <>Enter your current PIN, then choose a new 4-digit PIN. Changing it <b>signs out all other phones</b> — this phone stays logged in.</>,
      extra: <ChangePinForm tokenRef={tokenRef} setSheet={setSheet} toast={toast} reload={reload} />,
      actions: [{ label: 'Cancel' }],
    });
  }

  return (
    <section className="screen active profile-screen" aria-label="Profile">
      <div className="profile-head">
        <div className="avatar" aria-hidden="true">{initials(member.name)}</div>
        <h2>{member.name}</h2>
        <p>Member since {fmtDate(member.subscriptionStart)} · {planLabel(member.plan)}</p>
        <span className={`pill ${st.pill}`} style={{ marginTop: 12 }}>
          <span className="dot" />{st.label} · expires {fmtDate(member.subscriptionEnd)}
        </span>
      </div>

      <div className="digital-id">
        <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <div>
            <p className="tiny" style={{ color: 'var(--faint)', fontWeight: 700, letterSpacing: '.12em' }}>{(member.workspace?.name || '').toUpperCase()}</p>
            <p style={{ fontFamily: 'var(--font-display)', fontSize: 20, fontWeight: 700, marginTop: 6 }}>{member.name}</p>
            <p className="small muted" style={{ marginTop: 3, letterSpacing: '.06em' }}>{member.memberId}{member.shiftTiming ? ` · ${member.shiftTiming}` : ''}</p>
            <span className={`pill ${st.pill}`} style={{ marginTop: 13 }}>{member.expired ? 'Expired member' : 'Valid member'}</span>
          </div>
          <div className="qr-box"><QrArt seed={1042} /></div>
        </div>
        <div className="barcode" role="img" aria-label={`Member barcode ${member.memberId}`} />
        <p className="tiny muted" style={{ textAlign: 'center', marginTop: 8, letterSpacing: '.3em' }}>
          {String(member.memberId || '').split('').join(' ')}
        </p>
      </div>

      <div className="section-head">
        <h3>My details</h3>
        <button type="button" onClick={() => go('notices')}>Request change</button>
      </div>
      <div className="card" style={{ paddingTop: 8, paddingBottom: 8 }}>
        <div className="kv"><span className="k">Mobile</span><span className="v">{member.phone || '—'}</span></div>
        <div className="kv"><span className="k">Member ID</span><span className="v">{member.memberId}</span></div>
        <div className="kv"><span className="k">Plan / class</span><span className="v">{planLabel(member.plan)}{member.classPlan ? ` · ${member.classPlan}` : ''}</span></div>
        <div className="kv"><span className="k">Shift timing</span><span className="v">{member.shiftTiming || '—'}</span></div>
        <div className="kv"><span className="k">Joined</span><span className="v">{fmtDate(member.subscriptionStart)}</span></div>
        {member.bloodGroup && <div className="kv"><span className="k">Blood group</span><span className="v">{member.bloodGroup}</span></div>}
      </div>

      <div className="section-head"><h3>My gym</h3></div>
      <div className="card" style={{ paddingTop: 6, paddingBottom: 6 }}>
        <button type="button" className="list-row" onClick={() => go('notices')}>
          <span className="tile sky"><Ic name="pin" /></span>
          <span className="grow"><b style={{ fontSize: 15 }}>{member.workspace?.name}</b><span className="small muted" style={{ display: 'block', marginTop: 2 }}>{ws.address || 'Tap for contact details'}</span></span>
          <span className="chev"><Ic name="chev" /></span>
        </button>
        <button type="button" className="list-row" onClick={() => go('notices')}>
          <span className="tile violet"><Ic name="bell" /></span>
          <span className="grow"><b style={{ fontSize: 15 }}>Notices &amp; support</b><span className="small muted" style={{ display: 'block', marginTop: 2 }}>Announcements, offers, requests</span></span>
          <span className="chev"><Ic name="chev" /></span>
        </button>
        <button type="button" className="list-row" onClick={() => go('diet')}>
          <span className="tile green"><Ic name="food" /></span>
          <span className="grow"><b style={{ fontSize: 15 }}>Diet plan</b><span className="small muted" style={{ display: 'block', marginTop: 2 }}>{member.dietPlan?.title || 'Ask your trainer'}</span></span>
          <span className="chev"><Ic name="chev" /></span>
        </button>
      </div>

      <div className="section-head"><h3>Account &amp; security</h3></div>
      <div className="card" style={{ paddingTop: 6, paddingBottom: 6 }}>
        <button type="button" className="list-row" onClick={changePinSheet}>
          <span className="tile amber"><Ic name="lock" /></span>
          <span className="grow"><b style={{ fontSize: 15 }}>Change PIN</b><span className="small muted" style={{ display: 'block', marginTop: 2 }}>Used when logging in on a new phone</span></span>
          <span className="chev"><Ic name="chev" /></span>
        </button>
        <button
          type="button" className="list-row"
          onClick={() => setSheet({
            icon: 'device', tone: 'amber', title: 'Session & remembered ID',
            body: <><b>Session auto-logs out in 10 minutes</b> after PIN login (max 2 phones).<br /><br />Lost your phone? Log out here or ask reception — the session stops working instantly. This phone remembers your ID{rememberedId ? <> (<b>{rememberedId}</b>)</> : ''} for faster login; your PIN is never stored.</>,
            actions: [
              {
                label: 'Forget remembered ID', onClick: () => {
                  try {
                    localStorage.removeItem(REMEMBER_ID_KEY);
                    localStorage.removeItem(REMEMBER_NAME_KEY);
                  } catch { /* ignore */ }
                  setSheet(null); toast('Remembered ID forgotten');
                },
              },
              { label: 'Close', primary: true },
            ],
          })}
        >
          <span className="tile sky"><Ic name="device" /></span>
          <span className="grow"><b style={{ fontSize: 15 }}>Session &amp; remembered ID</b><span className="small muted" style={{ display: 'block', marginTop: 2 }}>{member.rememberedDevices ?? '—'} phone{(member.rememberedDevices ?? 0) === 1 ? '' : 's'} · auto-logout in 10 min</span></span>
          <span className="chev"><Ic name="chev" /></span>
        </button>
        <div className="list-row">
          <span className="tile green"><Ic name="bell" /></span>
          <span className="grow"><b style={{ fontSize: 15 }}>Expiry &amp; due reminders</b><span className="small muted" style={{ display: 'block', marginTop: 2 }}>Renewal, payment due, gym closures</span></span>
          <button type="button" className="switch" role="switch" aria-checked={reminders} aria-label="Expiry and due reminders"
            onClick={() => { setReminders(!reminders); toast(!reminders ? 'Notifications turned on' : 'Notifications turned off'); }} />
        </div>
        <div className="list-row">
          <span className="tile violet"><Ic name="spark" /></span>
          <span className="grow"><b style={{ fontSize: 15 }}>Offers &amp; events</b><span className="small muted" style={{ display: 'block', marginTop: 2 }}>Discounts, workshops, challenges</span></span>
          <button type="button" className="switch" role="switch" aria-checked={offers} aria-label="Offers and events notifications"
            onClick={() => { setOffers(!offers); toast(!offers ? 'Notifications turned on' : 'Notifications turned off'); }} />
        </div>
      </div>

      <button
        type="button" className="logout-btn"
        onClick={() => setSheet({
          icon: 'logout', tone: 'red', title: 'Log out of Feasy?',
          body: <>This phone will forget your login. Next time you will need your <b>mobile number + PIN</b> again — your membership and attendance stay safe.</>,
          actions: [
            { label: 'Log out', primary: true, onClick: () => { setSheet(null); logout(); } },
            { label: 'Stay logged in' },
          ],
        })}
      >
        <span className="row" style={{ justifyContent: 'center', gap: 9 }}><Ic name="logout" />Log out</span>
      </button>
      <p className="tiny muted" style={{ textAlign: 'center', marginTop: 16 }}>Feasy Member</p>
    </section>
  );
}

function ChangePinForm({ tokenRef, setSheet, toast, reload }) {
  const [stage, setStage] = useState('current'); // current -> new
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [shake, setShake] = useState(false);
  const pin = stage === 'current' ? currentPin : newPin;
  const setPin = stage === 'current' ? setCurrentPin : setNewPin;

  async function submit() {
    if (stage === 'current') { setStage('new'); setError(''); return; }
    setBusy(true); setError('');
    try {
      const d = await memberFetch('/pin/change', {
        method: 'POST', token: tokenRef.current, body: { currentPin, newPin },
      });
      setSheet(null);
      toast(d.message || 'PIN changed — other devices signed out');
      reload();
    } catch (err) {
      setError(err.message);
      setStage('current'); setCurrentPin(''); setNewPin('');
      setShake(true); setTimeout(() => setShake(false), 450);
    } finally { setBusy(false); }
  }

  // 4th digit auto-advances (current -> new) and auto-submits the new PIN.
  useEffect(() => {
    if (busy || pin.length !== 4) return undefined;
    const t = setTimeout(() => submit(), 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pin, stage]);

  return (
    <div>
      <p className="pin-label" style={{ marginTop: 6 }}>{stage === 'current' ? 'Enter your current PIN' : 'Choose a new 4-digit PIN'}</p>
      <PinDots pin={pin} shake={shake} />
      <PinPad pin={pin} setPin={setPin} busy={busy} onSubmit={submit} />
      {error && <div className="form-error"><Ic name="alert" /><p>{error}</p></div>}
    </div>
  );
}
