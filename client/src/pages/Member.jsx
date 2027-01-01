import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import './Member.css';

/* Member PWA UI — pixel-perfect port of the approved prototype
   (feasy-member-ui.html): same CSS values (Member.css, scoped .mapp),
   same SVG icons, same screen structure. Real data in the same slots. */

const TOKEN_KEY = 'feasy_member_token'; // legacy key, cleared on sight
const TOKEN_EXPIRY_KEY = 'feasy_member_token_expiry';
const LOGGED_OUT_KEY = 'feasy_member_logged_out';
const DEFAULT_SLUG = 'team-iron-champs';
// Member JWT lives in memory only (never localStorage). On reload it is
// re-exchanged from the HttpOnly session cookie via POST /session, so an
// XSS payload cannot lift a persisted token. Only the expiry is stored.
let memoryToken = '';
function setMemberToken(token) {
  memoryToken = token || '';
  try {
    localStorage.removeItem(TOKEN_KEY);
    if (token) sessionStorage.setItem(TOKEN_EXPIRY_KEY, String(tokenExpiryMs(token)));
    else sessionStorage.removeItem(TOKEN_EXPIRY_KEY);
  } catch { /* private mode */ }
}
function clearMemberToken() { setMemberToken(''); }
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

async function apiFetch(url, { method = 'GET', body, token } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(url, {
      method,
      credentials: 'same-origin',
      signal: controller.signal,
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
  } catch (err) {
    if (err.name === 'AbortError') {
      const e = new Error('Request timed out — check your connection and try again.');
      e.code = 'TIMEOUT'; e.status = 0; throw e;
    }
    if (err instanceof TypeError) {
      const e = new Error('You appear to be offline — check your connection and try again.');
      e.code = 'OFFLINE'; e.status = 0; throw e;
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}
const memberFetch = (path, opts) => apiFetch(`/api/member${path}`, opts);
const isAuthError = (err) => err?.status === 401;
const isOfflineError = (err) => err?.status === 0;

/* ---- Asia/Kolkata business dates (members are IST; server/host may be UTC) ---- */
const IST = 'Asia/Kolkata';
function istParts(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: IST, year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short',
  }).formatToParts(date);
  const get = (t) => parts.find((x) => x.type === t)?.value;
  return {
    year: Number(get('year')), month: Number(get('month')), day: Number(get('day')),
    weekday: get('weekday'),
  };
}
const pad2 = (n) => String(n).padStart(2, '0');
const dateKey = (y, m, d) => `${y}-${pad2(m)}-${pad2(d)}`;
function istTodayKey() { const t = istParts(); return dateKey(t.year, t.month, t.day); }
function shiftKey(key, days) {
  const [y, m, d] = key.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days, 12));
  return dateKey(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}
function keyDow(key) { // 0=Sunday .. 6=Saturday, for a YYYY-MM-DD business date
  const [y, m, d] = key.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12)).getUTCDay();
}
function fmtKey(key, opts = { weekday: 'short', day: 'numeric', month: 'short' }) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12)).toLocaleDateString('en-IN', { ...opts, timeZone: 'UTC' });
}
function normalizeWaPhone(raw) {
  let digits = String(raw || '').replace(/\D/g, '');
  if (digits.startsWith('0')) digits = digits.slice(1);
  if (digits.length === 10) digits = `91${digits}`; // India default country code
  return digits;
}
function safeHttpUrl(url) {
  try {
    const u = new URL(String(url || ''));
    return (u.protocol === 'https:' || u.protocol === 'http:') ? u.href : '';
  } catch { return ''; }
}

function fmtDate(d) {
  if (!d) return '—';
  return new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: IST });
}
function fmtTime(d) {
  if (!d) return '';
  return new Date(d).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: IST });
}
function initials(name) {
  return (name || '?').split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
}
const dayCount = (n) => `${n} day${Number(n) === 1 ? '' : 's'}`;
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
    <button
      type="button" className={`eye-toggle${show ? ' is-on' : ''}`} style={style} title={show ? 'Amounts visible — tap to hide' : 'Amounts hidden — tap to show'}
      aria-label={show ? 'Hide amounts' : 'Show amounts'} aria-pressed={show}
      onClick={(e) => { e.stopPropagation(); onToggle(); }}
    ><Ic name={show ? 'eyeOff' : 'eye'} /></button>
  );
}

/* Real Code 39 barcode encoding the member ID (start/stop *, each char
   9 bar/space elements, wide:narrow = 3:1). Scannable by reception
   barcode readers; the ID text is printed under it. No decorative QR. */
const CODE39 = {
  '0': 'nnnwwnwnn', '1': 'wnnwnnnnw', '2': 'nnwwnnnnw', '3': 'wnwwnnnnn',
  '4': 'nnnwwnnnw', '5': 'wnnwwnnnn', '6': 'nnwwwnnnn', '7': 'nnnwnnwnw',
  '8': 'wnnwnnwnn', '9': 'nnwwnnwnn', A: 'wnnnnwnnw', B: 'nnwnnwnnw',
  C: 'wnwnnwnnn', D: 'nnnnwwnnw', E: 'wnnnwwnnn', F: 'nnwnwwnnn',
  G: 'nnnnnwwnw', H: 'wnnnnwwnn', I: 'nnwnnwwnn', J: 'nnnnwwwnn',
  K: 'wnnnnnnww', L: 'nnwnnnnww', M: 'wnwnnnnwn', N: 'nnnnwnnww',
  O: 'wnnnwnnwn', P: 'nnwnwnnwn', Q: 'nnnnnnwww', R: 'wnnnnnwwn',
  S: 'nnwnnnwwn', T: 'nnnnwnwwn', U: 'wwnnnnnnw', V: 'nwwnnnnnw',
  W: 'wwwnnnnnn', X: 'nwnnwnnnw', Y: 'wwnnwnnnn', Z: 'nwwnwnnnn',
  '-': 'nwnnnnwnw', '.': 'wwnnnnwnn', ' ': 'nwwnnnwnn', '*': 'nwnnwnwnn',
  $: 'nwnwnwnnn', '/': 'nwnwnnnwn', '+': 'nwnnnwnwn', '%': 'nnnwnwnwn',
};
function Barcode({ value, height = 64, dark = '#111318' }) {
  // Crisp Code 39: integer module units, wide:narrow = 3:1, generous
  // quiet zones, black bars on pure white, NO aspect distortion
  // (preserveAspectRatio meet + height auto) so bars stay sharp and
  // scannable at any screen width.
  const text = String(value || '').toUpperCase().split('')
    .filter((c) => CODE39[c]).join('') || 'MEMBER';
  const encoded = `*${text}*`;
  const rects = [];
  let x = 12; // left quiet zone (modules)
  encoded.split('').forEach((ch, ci) => {
    CODE39[ch].split('').forEach((el, ei) => {
      const w = el === 'w' ? 3 : 1;
      if (ei % 2 === 0) rects.push(<rect key={`${ci}-${ei}`} x={x} y={0} width={w} height={height} fill={dark} />);
      x += w;
    });
    x += 1; // inter-character gap
  });
  const width = x + 11; // right quiet zone
  return (
    <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`Member ID barcode ${text}`}
      style={{ width: '100%', height: 'auto', display: 'block' }}
      preserveAspectRatio="xMidYMid meet" shapeRendering="crispEdges">
      <rect x={0} y={0} width={width} height={height} fill="#ffffff" />
      {rects}
    </svg>
  );
}

/* ---- v3 graphic helpers (prototype feasy-member-app-v3) ---- */
let ringSeq = 0;
function ProgressRing({ pct, size = 104, stroke = 10, from = '#2dd4bf', to = '#3fb97f', track = 'rgba(255,255,255,.18)', children, label }) {
  const [id] = useState(() => `v3ring${++ringSeq}`);
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const clamped = Math.min(100, Math.max(0, pct || 0));
  return (
    <span className="v3-ring" style={{ width: size, height: size }} role="img" aria-label={label}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor={from} /><stop offset="1" stopColor={to} />
          </linearGradient>
        </defs>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={track} strokeWidth={stroke} />
        <circle className="v3-ring-anim" style={{ '--c': c.toFixed(1), '--off': (c * (1 - clamped / 100)).toFixed(1) }}
          cx={size / 2} cy={size / 2} r={r} fill="none" stroke={`url(#${id})`} strokeWidth={stroke} strokeLinecap="round" />
      </svg>
      <span className="v3-ring-c">{children}</span>
    </span>
  );
}
function EmptyArt({ kind = 'doc' }) {
  return (
    <svg className="v3-empty-art" viewBox="0 0 120 96" width="120" height="96" aria-hidden="true">
      <circle cx="60" cy="46" r="34" fill="rgba(110,123,242,.14)" />
      <circle cx="60" cy="46" r="24" fill="rgba(45,212,191,.12)" />
      {kind === 'rupee' ? (
        <text x="60" y="60" textAnchor="middle" fontSize="34" fontWeight="800" fill="var(--v2-accent, #6e7bf2)">₹</text>
      ) : (
        <g fill="none" stroke="var(--v2-accent, #6e7bf2)" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round">
          <rect x="42" y="26" width="36" height="42" rx="7" />
          <path d="M51 40h18M51 50h18M51 60h11" />
        </g>
      )}
      <circle cx="24" cy="22" r="3" fill="#f0a13c" /><circle cx="98" cy="30" r="2.5" fill="#2dd4bf" />
      <circle cx="92" cy="74" r="3" fill="#8b5cf6" /><circle cx="26" cy="72" r="2.5" fill="#6e7bf2" />
    </svg>
  );
}

/* ---------------- PWA: service worker + install prompt ---------------- */
let swRegistered = false;
function registerMemberSW() {
  if (!document.querySelector('link[rel="manifest"]')) {
    const link = document.createElement('link');
    link.rel = 'manifest'; link.href = '/manifest.webmanifest';
    document.head.appendChild(link);
  }
  document.title = 'TIC Members';
  for (const [name, content] of [['apple-mobile-web-app-capable','yes'],['mobile-web-app-capable','yes'],['apple-mobile-web-app-title','TIC Members'],['apple-mobile-web-app-status-bar-style','black-translucent']]) {
    let meta = document.querySelector(`meta[name="${name}"]`);
    if (!meta) { meta = document.createElement('meta'); meta.name = name; document.head.appendChild(meta); }
    meta.setAttribute('content', content);
  }
  let fav = document.querySelector('link[rel="icon"]');
  if (!fav) { fav = document.createElement('link'); fav.rel = 'icon'; document.head.appendChild(fav); }
  fav.type = 'image/svg+xml'; fav.href = '/icons/member-m1.svg';
  let touch = document.querySelector('link[rel="apple-touch-icon"]');
  if (!touch) { touch = document.createElement('link'); touch.rel = 'apple-touch-icon'; document.head.appendChild(touch); }
  touch.href = '/icons/member-m1-180.png';
  if (swRegistered || !('serviceWorker' in navigator)) return;
  swRegistered = true;
  // Scope '/member' keeps the SW off landing/staff/admin pages while
  // still controlling the manifest start_url (/member).
  navigator.serviceWorker.register('/member-sw.js', { scope: '/member' }).then((reg) => {
    reg.addEventListener('updatefound', () => {
      const worker = reg.installing;
      if (!worker) return;
      worker.addEventListener('statechange', () => {
        if (worker.state === 'installed' && navigator.serviceWorker.controller) {
          window.dispatchEvent(new CustomEvent('feasy-sw-update', { detail: { worker } }));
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
            ? 'Opens like an app for one-tap check-in. No app store needed.'
            : 'On iPhone: tap Share, then "Add to Home Screen". Opens like an app, no app store needed.'}
        </span>
      </span>
      <span className="chev"><Ic name="chev" /></span>
    </button>
  );
}

/* ---------------- Toast + bottom sheet (prototype) ---------------- */
function useToast() {
  const [toastState, setToastState] = useState({ msg: '', type: 'success' });
  const timer = useRef(null);
  const toast = useCallback((m, type = 'success') => {
    setToastState({ msg: m, type });
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setToastState((t) => ({ ...t, msg: '' })), 3200);
  }, []);
  const { msg, type } = toastState;
  const node = (
    <div className={`toast toast-${type}${msg ? ' show' : ''}`} role={type === 'error' ? 'alert' : 'status'} aria-live="polite">
      <Ic name={type === 'error' ? 'x' : type === 'info' ? 'alert' : 'check'} /><span>{msg}</span>
    </div>
  );
  return [toast, node];
}

function Sheet({ sheet, close }) {
  const open = !!sheet;
  const sheetRef = useRef(null);
  const returnFocusRef = useRef(null);
  const [lastSheet, setLastSheet] = useState(null);
  const [dragY, setDragY] = useState(0);
  const dragRef = useRef(null);
  useEffect(() => { if (sheet) { setLastSheet(sheet); setDragY(0); } }, [sheet]);
  const shown = sheet || lastSheet;
  useEffect(() => {
    if (!open) return undefined;
    returnFocusRef.current = document.activeElement;
    const node = sheetRef.current;
    const focusables = () => Array.from(
      node?.querySelectorAll('button:not(:disabled), a[href], input:not(:disabled)') || []
    );
    const t = setTimeout(() => focusables()[0]?.focus(), 60);
    const onKey = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); close(); }
      if (e.key === 'Tab') {
        const els = focusables();
        if (!els.length) return;
        const first = els[0]; const last = els[els.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener('keydown', onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden'; // no scroll-chaining behind sheet
    if (node) node.scrollTop = 0;
    return () => {
      clearTimeout(t);
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
      returnFocusRef.current?.focus?.();
    };
  }, [open, close]);
  return (
    <>
      <div className={`sheet-backdrop${open ? ' show' : ''}`} onClick={close} />
      <div ref={sheetRef} className={`sheet${open ? ' show' : ''}${dragY ? ' dragging' : ''}`}
        style={dragY ? { transform: `translate(-50%, ${dragY}px)` } : undefined}
        role="dialog" aria-modal="true" aria-hidden={!open} aria-label={shown?.title}>
        <div className="grab" role="button" aria-label="Drag down or tap to close" tabIndex={open ? 0 : -1}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); close(); } }}
          onPointerDown={(e) => { dragRef.current = { y: e.clientY, moved: false }; e.currentTarget.setPointerCapture?.(e.pointerId); }}
          onPointerMove={(e) => { if (dragRef.current) { const dy = Math.max(0, e.clientY - dragRef.current.y); if (dy > 4) dragRef.current.moved = true; setDragY(dy); } }}
          onPointerUp={() => { const d = dragRef.current; dragRef.current = null; if (!d?.moved || dragY > 90) close(); setDragY(0); }}
          onPointerCancel={() => { dragRef.current = null; setDragY(0); }} />
        <button type="button" className="sheet-close" aria-label="Close" onClick={close}><Ic name="x" /></button>
        {shown && (
          <>
            <div className={`sheet-icon ${shown.tone || 'green'}`}><Ic name={shown.icon || 'check'} /></div>
            <h3>{shown.title}</h3>
            <div className="sheet-body">{shown.body}</div>
            {shown.extra}
            <div className="sheet-actions">
              {(shown.actions || [{ label: 'Done', primary: true }]).map((a, i) => (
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
  // Functional updates so rapid taps never lose/duplicate a digit.
  // Owner decision: yellow tick instead of backspace + auto-login at 4.
  const press = (d) => { if (!busy) setPin((prev) => (prev.length < max ? prev + d : prev)); };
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

// Member routes only: lock viewport zoom (restored on unmount so landing/admin keep a11y zoom).
// H5 wontfix-owner: zoom-lock is owner-requested for the member PWA; do not remove.
// Member App v2 theme: Linear Dark / Apple Light, switched ONLY in
// Profile > Settings > Appearance, persisted on this phone.
function useMemberTheme() {
  const [theme, setTheme] = useState(() => {
    try { return localStorage.getItem('feasy-member-theme') === 'light' ? 'light' : 'dark'; }
    catch { return 'dark'; }
  });
  useEffect(() => {
    try { localStorage.setItem('feasy-member-theme', theme); } catch { /* private mode */ }
  }, [theme]);
  return [theme, setTheme];
}
const memberShellBg = (theme) => (theme === 'light' ? '#eef0f4' : '#0a0d1c');

function useMemberViewportLock() {
  useEffect(() => {
    const meta = document.querySelector('meta[name="viewport"]');
    const prev = meta ? meta.getAttribute('content') : null;
    if (meta) meta.setAttribute('content', 'width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover');
    const prevent = (e) => e.preventDefault();
    document.addEventListener('gesturestart', prevent);
    document.addEventListener('gesturechange', prevent);
    return () => {
      if (meta && prev != null) meta.setAttribute('content', prev);
      document.removeEventListener('gesturestart', prevent);
      document.removeEventListener('gesturechange', prevent);
    };
  }, []);
}

export function MemberLogin() {
  useMemberViewportLock();
  const [theme] = useMemberTheme();
  const navigate = useNavigate();
  const { slug: slugParam } = useParams();
  const slug = (slugParam || DEFAULT_SLUG).toLowerCase();
  const memberPath = slugParam ? `/w/${slug}/member` : '/member';
  const [workspace, setWorkspace] = useState(null);
  const [slugNotFound, setSlugNotFound] = useState(false);
  const [rememberOptIn, setRememberOptIn] = useState(true); // owner: prefilled by default, opt-out available
  const submitGuard = useRef(false);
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
  const [, toastNode] = useToast();

  useEffect(() => {
    registerMemberSW();
    let cancelled = false;
    (async () => {
      // Workspace lookup first: unknown slug is a real not-found, and the
      // gym name comes from the API, never hardcoded.
      try {
        const info = await apiFetch(`/api/attendance/public/info/${encodeURIComponent(slug)}`);
        if (!cancelled) setWorkspace(info.workspace || info.tenant || info);
      } catch (err) {
        if (!cancelled && err.status === 404) { setSlugNotFound(true); setChecking(false); return; }
        // Offline/other: still allow PIN entry; login itself will surface errors.
      }
      // Skip cookie auto-exchange right after an explicit logout, even if
      // the server logout call failed and the cookie survived.
      try {
        if (sessionStorage.getItem(LOGGED_OUT_KEY)) { setChecking(false); return; }
      } catch { /* ignore */ }
      try {
        const d = await memberFetch('/session', { method: 'POST' });
        if (cancelled) return;
        setMemberToken(d.token);
        if (d.member?.memberId && rememberOptIn) rememberId(rememberedId || d.member.memberId, d.member.name);
        navigate(memberPath, { replace: true });
      } catch {
        if (!cancelled) setChecking(false);
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navigate, slug]);

  function useDifferentId() {
    try {
      localStorage.removeItem(REMEMBER_ID_KEY);
      localStorage.removeItem(REMEMBER_NAME_KEY);
    } catch { /* ignore */ }
    setIdentifier(''); setPin(''); setConfirmPin('');
    setSetupMode(false); setConfirmStage(false); setError('');
  }

  async function submit(activePin) {
    if (busy || submitGuard.current) return;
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
    setError(''); setBusy(true); submitGuard.current = true;
    try {
      const d = await memberFetch(setupMode ? '/pin/setup' : '/login', {
        method: 'POST',
        body: { identifier: identifier.trim(), pin, slug },
      });
      setMemberToken(d.token);
      try { sessionStorage.removeItem(LOGGED_OUT_KEY); } catch { /* ignore */ }
      if (rememberOptIn) rememberId(identifier.trim(), d.member?.name);
      else {
        try {
          localStorage.removeItem(REMEMBER_ID_KEY);
          localStorage.removeItem(REMEMBER_NAME_KEY);
        } catch { /* ignore */ }
      }
      navigate(memberPath, { replace: true });
    } catch (err) {
      if (err.code === 'PIN_NOT_SET') {
        setSetupMode(true); setConfirmStage(false);
        setPin(''); setConfirmPin('');
        setError('First time here — create a 4-digit PIN for your account.');
      } else {
        setError(isOfflineError(err) ? err.message : (err.message || 'Login failed. Try again.'));
        setPin(''); setConfirmPin(''); setConfirmStage(false);
        setShake(true); setTimeout(() => setShake(false), 450);
      }
    } finally { setBusy(false); submitGuard.current = false; }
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
    // identifier included: typing/fixing the ID after the PIN is complete
    // retriggers auto-login.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activePin, setupMode, confirmStage, identifier]);


  const pinLabel = setupMode
    ? (confirmStage ? 'Re-enter your new PIN' : 'Create your 4-digit PIN')
    : busy ? 'Logging in…' : 'Enter your 4-digit PIN';

  if (slugNotFound) {
    return (
      <div style={{ background: memberShellBg(theme), minHeight: '100dvh' }}>
        <div className="mapp mapp-login" data-theme={theme}><div className="screens">
          <section className="screen no-nav active" aria-label="Gym not found">
            <div className="login-hero">
              <div className="logo-mark" aria-hidden="true">F</div>
              <h2>Gym not found</h2>
              <p>We could not find a gym at this link. Check the link from your gym, or ask reception for the correct one.</p>
            </div>
          </section>
        </div></div>
      </div>
    );
  }
  if (checking) {
    return (
      <div style={{ background: memberShellBg(theme), minHeight: '100dvh' }}>
        <div className="mapp mapp-login" data-theme={theme}><div className="screens">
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
  const gymName = workspace?.name || 'your gym';

  return (
    <div style={{ background: memberShellBg(theme), minHeight: '100dvh' }}>
      <div className="mapp mapp-login" data-theme={theme}>
        <div className="screens">
          <section className="screen no-nav active" aria-label="Login">
            <div className="login-hero">
              <div className="logo-mark" aria-hidden="true">F</div>
              <h2>{setupMode ? 'Create your PIN' : rememberedId && identifier === rememberedId && rememberedName ? `Welcome back, ${rememberedName}` : 'Welcome to Feasy'}</h2>
              <p>{gymName} member app.<br />{rememberOptIn ? 'Your ID is remembered on this phone — just enter your PIN.' : 'Enter your ID and PIN.'} Session lasts 10 minutes.</p>
            </div>

            <form onSubmit={(e) => { e.preventDefault(); submit(activePin); }}>
              <div className="field">
                <label htmlFor="login-id">Mobile number or Member ID</label>
                <input
                  id="login-id" type="text" inputMode="text" autoComplete="username"
                  autoCapitalize="characters" autoCorrect="off" spellCheck={false}
                  value={identifier} onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="Mobile number or Member ID"
                  readOnly={setupMode} aria-readonly={setupMode}
                />
              </div>
              {rememberedId && identifier === rememberedId && !setupMode && (
                <div className="login-links" style={{ justifyContent: 'flex-end', marginTop: 4 }}>
                  <button type="button" onClick={useDifferentId}>Use a different ID</button>
                </div>
              )}
              {setupMode ? (
                <div className="login-links" style={{ justifyContent: 'flex-start', marginTop: 4 }}>
                  <button type="button" onClick={() => {
                    setSetupMode(false); setConfirmStage(false);
                    setPin(''); setConfirmPin(''); setError('');
                  }}>← Back to login</button>
                </div>
              ) : (
                <label className="remember-opt" htmlFor="remember-id">
                  <input
                    id="remember-id" type="checkbox" checked={rememberOptIn}
                    onChange={(e) => {
                      setRememberOptIn(e.target.checked);
                      if (!e.target.checked) {
                        try {
                          localStorage.removeItem(REMEMBER_ID_KEY);
                          localStorage.removeItem(REMEMBER_NAME_KEY);
                        } catch { /* ignore */ }
                      }
                    }}
                  />
                  <span>Remember my ID on this phone (PIN is never stored)</span>
                </label>
              )}

              <p className="pin-label">{busy && <span className="pin-spinner" aria-hidden="true" />}{pinLabel}</p>
              <PinDots pin={activePin} shake={shake} />
              <PinPad pin={activePin} setPin={setActivePin} busy={busy} onSubmit={() => submit(activePin)} />


              {error && (
                <div className="form-error" style={{ marginBottom: 16 }} role="alert" aria-live="assertive">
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
  { id: 'scan', label: 'Scan', icon: 'scan', center: true },
  { id: 'payments', label: 'Payments', icon: 'card' },
  { id: 'profile', label: 'Profile', icon: 'user' },
];
const NAV_FOR = { home: 'home', attendance: 'attendance', scan: 'scan', payments: 'payments', profile: 'profile', diet: null, notices: null };

const TAB_IDS = ['home', 'attendance', 'scan', 'payments', 'profile', 'diet', 'notices'];

// Effective plan features from the member payload (plan OR super-admin
// override, computed server-side). Locked features are hidden from
// members entirely — no upgrade prompts in the member app. A payload
// without features (older server) keeps everything visible.
function memberFeatures(member) {
  return member?.features || member?.workspace?.features || null;
}
function hasMemberFeature(member, feature) {
  const features = memberFeatures(member);
  return !features || features[feature] !== false;
}
export function MemberHome() {
  const [theme, setTheme] = useMemberTheme();
  useMemberViewportLock();
  const navigate = useNavigate();
  const { slug: slugParam } = useParams();
  const loginPath = slugParam ? `/w/${slugParam.toLowerCase()}/member/login` : '/member/login';
  const [member, setMember] = useState(null);
  const [summary, setSummary] = useState({});
  const [loadError, setLoadError] = useState('');
  const [tab, setTabState] = useState(() => {
    const h = window.location.hash.replace('#', '');
    return TAB_IDS.includes(h) ? h : 'home';
  });
  const setTab = useCallback((next) => {
    setTabState(next);
    try { window.history.replaceState(null, '', `#${next}`); } catch { /* ignore */ }
  }, []);
  useEffect(() => {
    const onHash = () => {
      const h = window.location.hash.replace('#', '');
      if (TAB_IDS.includes(h)) setTabState(h);
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  const [showAmounts, setShowAmounts] = useState(false);
  // Every page opens at the top when switching tabs.
  useEffect(() => { window.scrollTo({ top: 0, left: 0, behavior: 'instant' }); }, [tab]);
  const [attendance, setAttendance] = useState([]);
  const [payments, setPayments] = useState([]);
  const [support, setSupport] = useState(null);
  const [notices, setNotices] = useState([]);
  const [seenNotices, setSeenNotices] = useState(() => {
    try { const v = JSON.parse(localStorage.getItem('feasy-seen-notices') || '[]'); return Array.isArray(v) ? v : []; } catch { return []; }
  });
  const unreadNotices = notices.filter((n) => !seenNotices.includes(String(n._id || n.id || n.title)));
  const markNoticesRead = useCallback(() => {
    setNotices((cur) => {
      const ids = cur.map((n) => String(n._id || n.id || n.title));
      setSeenNotices(ids);
      try { localStorage.setItem('feasy-seen-notices', JSON.stringify(ids)); } catch { /* ignore */ }
      return cur;
    });
  }, []);
  const [dataErrors, setDataErrors] = useState({});
  const [sheet, setSheet] = useState(null);
  const [toast, toastNode] = useToast();
  const tokenRef = useRef(memoryToken);
  const lastLoadRef = useRef(0);

  // Partial data: a failing attendance/payments/support call never
  // discards a good /me. Only /me failure rejects (401 vs offline is
  // distinguished by the caller).
  const load = useCallback(async (t) => {
    const me = await memberFetch('/me', { token: t });
    setMember(me.member);
    setSummary(me.summary || {});
    lastLoadRef.current = Date.now();
    const noticesLocked = !hasMemberFeature(me.member, 'notices');
    if (noticesLocked) setNotices([]);
    const [a, p, sup, not] = await Promise.allSettled([
      memberFetch('/attendance', { token: t }),
      memberFetch('/payments', { token: t }),
      memberFetch('/support', { token: t }),
      noticesLocked ? Promise.resolve({ notices: [] }) : memberFetch('/notices', { token: t }),
    ]);
    if (a.status === 'fulfilled') setAttendance(a.value.attendance || []);
    if (p.status === 'fulfilled') setPayments(p.value.payments || []);
    if (sup.status === 'fulfilled') setSupport(sup.value);
    if (not.status === 'fulfilled') setNotices(Array.isArray(not.value.notices) ? not.value.notices : []);
    setDataErrors({
      attendance: a.status === 'rejected', payments: p.status === 'rejected',
      support: sup.status === 'rejected', notices: not.status === 'rejected',
    });
    if ([a, p, sup, not].some((r) => r.status === 'rejected' && !isAuthError(r.reason))) {
      toast('Some details could not load. Check your connection and reopen the app.', 'error');
    }
  }, [toast]);

  // Auto-logout when the 10-minute session expires while the app is open.
  useEffect(() => {
    const expire = () => {
      clearMemberToken();
      tokenRef.current = '';
      try { sessionStorage.setItem(SESSION_EXPIRED_KEY, '1'); } catch { /* ignore */ }
      navigate(loginPath, { replace: true });
    };
    const check = () => {
      const exp = tokenExpiryMs(tokenRef.current);
      if (exp && Date.now() >= exp) expire();
    };
    check();
    const id = setInterval(check, 5000);
    return () => clearInterval(id);
  }, [navigate, loginPath]);

  useEffect(() => {
    registerMemberSW();
    const onUpdate = (e) => {
      setSheet({
        icon: 'spark', tone: 'amber', title: 'Update available',
        body: <>A new version of the member app is ready.</>,
        actions: [
          {
            label: 'Update now', primary: true,
            onClick: () => {
              e.detail?.worker?.postMessage('SKIP_WAITING');
              setTimeout(() => window.location.reload(), 300);
            },
          },
          { label: 'Later' },
        ],
      });
    };
    window.addEventListener('feasy-sw-update', onUpdate);
    return () => window.removeEventListener('feasy-sw-update', onUpdate);
  }, []);

  const boot = useCallback(async () => {
    setLoadError('');
    const goLoginExpired = () => {
      clearMemberToken();
      tokenRef.current = '';
      try { sessionStorage.setItem(SESSION_EXPIRED_KEY, '1'); } catch { /* ignore */ }
      navigate(loginPath, { replace: true });
    };
    const viaCookie = async () => {
      const d = await memberFetch('/session', { method: 'POST' });
      tokenRef.current = d.token;
      setMemberToken(d.token);
      await load(d.token);
    };
    try {
      if (tokenRef.current) {
        try {
          await load(tokenRef.current);
        } catch (err) {
          if (!isAuthError(err)) throw err; // offline != session expired
          clearMemberToken(); tokenRef.current = '';
          await viaCookie();
        }
      } else {
        await viaCookie();
      }
    } catch (err) {
      if (isAuthError(err)) goLoginExpired();
      else setLoadError(err.message || 'Could not load your membership.');
    }
  }, [load, navigate, loginPath]);

  useEffect(() => { boot(); }, [boot]);

  // Refetch when returning to the app (throttled to once per 30s).
  useEffect(() => {
    const maybeRefetch = () => {
      if (document.visibilityState === 'hidden') return;
      if (!tokenRef.current || Date.now() - lastLoadRef.current < 30000) return;
      load(tokenRef.current).catch((err) => {
        if (isAuthError(err)) boot();
      });
    };
    document.addEventListener('visibilitychange', maybeRefetch);
    window.addEventListener('focus', maybeRefetch);
    return () => {
      document.removeEventListener('visibilitychange', maybeRefetch);
      window.removeEventListener('focus', maybeRefetch);
    };
  }, [load, boot]);

  const features = memberFeatures(member);
  const canScan = hasMemberFeature(member, 'qrAttendance');
  const canDiet = hasMemberFeature(member, 'diet');
  const canNotices = hasMemberFeature(member, 'notices');

  // A deep-linked / stale tab for a locked feature falls back home.
  useEffect(() => {
    if (!member) return;
    if ((tab === 'scan' && !canScan) || (tab === 'diet' && !canDiet) || (tab === 'notices' && !canNotices)) {
      setTab('home');
    }
  }, [member, tab, canScan, canDiet, canNotices, setTab]);

  const ctx = { member, theme, setTheme, features, summary, attendance, payments, support, notices, unreadNotices, markNoticesRead, dataErrors, go: setTab, toast, setSheet, tokenRef, showAmounts, toggleAmounts: () => setShowAmounts((v) => !v), reload: () => load(tokenRef.current).catch(() => {}) };

  async function logout() {
    // Always clear local state and go to login, even if the server call
    // fails; the logged-out flag stops cookie auto-exchange bouncing back.
    try { sessionStorage.setItem(LOGGED_OUT_KEY, '1'); } catch { /* ignore */ }
    await memberFetch('/logout', { method: 'POST', token: tokenRef.current }).catch(() => {});
    clearMemberToken();
    tokenRef.current = '';
    navigate(loginPath, { replace: true });
  }
  ctx.logout = logout;

  if (!member) {
    return (
      <div style={{ background: memberShellBg(theme), minHeight: '100dvh' }}>
        <div className="mapp mapp-login" data-theme={theme}><div className="screens">
          <section className="screen no-nav active">
            <div className="login-hero">
              <div className="logo-mark" aria-hidden="true">F</div>
              <h2>Welcome to Feasy</h2>
              <p>{loadError || 'Loading your membership…'}</p>
            </div>
            {loadError && (
              <div style={{ display: 'grid', gap: 11, marginTop: 18 }}>
                <button type="button" className="btn-primary" onClick={boot}>Try again</button>
                <button type="button" className="btn-ghost" onClick={() => navigate(loginPath, { replace: true })}>Go to login</button>
              </div>
            )}
          </section>
        </div></div>
      </div>
    );
  }

  return (
    <div style={{ background: memberShellBg(theme), minHeight: '100dvh' }}>
      <div className="mapp" data-theme={theme}>
        <div className="screens">
          {tab === 'home' && <HomeTab {...ctx} />}
          {tab === 'attendance' && <AttendanceTab {...ctx} />}
          {tab === 'scan' && canScan && <ScanTab {...ctx} />}
          {tab === 'payments' && <PaymentsTab {...ctx} />}
          {tab === 'diet' && canDiet && <DietTab {...ctx} />}
          {tab === 'notices' && canNotices && <NoticesTab {...ctx} />}
          {tab === 'profile' && <ProfileTab {...ctx} />}
        </div>
        <nav className="bottom-nav" aria-label="Member app navigation">
          <div className="nav-bar">
            {NAV.filter((t) => t.id !== 'scan' || canScan).map((t) => t.center ? (
              <button key={t.id} type="button" className={`nav-scan${NAV_FOR[tab] === t.id ? ' active' : ''}`} aria-label="Scan desk code to check in" aria-current={NAV_FOR[tab] === t.id ? 'page' : undefined} onClick={() => setTab(t.id)}>
                <span className="scan-fab"><Ic name={t.icon} /></span>{t.label}
              </button>
            ) : (
              <button key={t.id} type="button" className={`nav-item${NAV_FOR[tab] === t.id ? ' active' : ''}`} aria-current={NAV_FOR[tab] === t.id ? 'page' : undefined} onClick={() => setTab(t.id)}>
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
function presentKeySet(attendance) {
  return new Set(attendance.filter((a) => a.status !== 'absent' && a.date).map((a) => a.date));
}
function streakOf(attendance) {
  const present = presentKeySet(attendance);
  let cursor = istTodayKey();
  // Today not yet visited doesn't break the streak; Sundays are closed
  // and are skipped rather than counted as missed days.
  if (keyDow(cursor) === 0 || !present.has(cursor)) {
    do { cursor = shiftKey(cursor, -1); } while (keyDow(cursor) === 0);
  }
  let count = 0;
  while (present.has(cursor)) {
    count += 1;
    do { cursor = shiftKey(cursor, -1); } while (keyDow(cursor) === 0);
  }
  return count;
}
function openDaysBetween(fromKey, toKey) {
  // Inclusive count of non-Sunday (open) days.
  if (!fromKey || !toKey || fromKey > toKey) return 0;
  let n = 0; let k = fromKey;
  while (k <= toKey) { if (keyDow(k) !== 0) n += 1; k = shiftKey(k, 1); }
  return n;
}
function joinKeyOf(member) {
  const raw = member?.joinedAt || member?.createdAt || member?.subscriptionStart;
  if (!raw) return null;
  const t = istParts(new Date(raw));
  return dateKey(t.year, t.month, t.day);
}
function isStaleOpenVisit(a) {
  return a && !a.checkOut && a.checkIn
    && (Date.now() - new Date(a.checkIn).getTime() > 12 * 60 * 60 * 1000);
}

function HomeTab({ member, summary, attendance, notices, unreadNotices = [], go, setSheet, showAmounts, toggleAmounts }) {
  const canScan = hasMemberFeature(member, 'qrAttendance');
  const canDiet = hasMemberFeature(member, 'diet');
  const canNotices = hasMemberFeature(member, 'notices');
  const st = statusOf(member);
  const start = member.subscriptionStart ? new Date(member.subscriptionStart) : null;
  const end = member.subscriptionEnd ? new Date(member.subscriptionEnd) : null;
  const usedPct = start && end && end > start
    ? Math.min(100, Math.max(0, Math.round(((Date.now() - start) / (end - start)) * 100)))
    : null;
  const today = summary.todayAttendance;
  const todayStale = isStaleOpenVisit(today);
  const streak = streakOf(attendance);
  const istNow = istParts();
  const monthName = fmtKey(dateKey(istNow.year, istNow.month, 1), { month: 'long' });
  const openThisMonth = openDaysBetween(
    dateKey(istNow.year, istNow.month, 1),
    dateKey(istNow.year, istNow.month, new Date(Date.UTC(istNow.year, istNow.month, 0)).getUTCDate())
  );
  const goal = Math.min(20, openThisMonth); // realistic monthly target, capped by open days
  const visits = summary.monthVisits ?? 0;
  const ringOffset = 150.8 - (150.8 * Math.min(1, visits / goal));
  const diet = member.dietPlan;
  // Current Mon–Sun week dots for the streak card (real attendance).
  const presentSet = presentKeySet(attendance);
  const todayKey = dateKey(istNow.year, istNow.month, istNow.day);
  const weekMonday = shiftKey(todayKey, -((keyDow(todayKey) + 6) % 7));
  const weekDots = ['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((lab, i) => {
    const k = shiftKey(weekMonday, i);
    return { lab, key: k, present: presentSet.has(k), today: k === todayKey, future: k > todayKey, sunday: i === 6 };
  });

  return (
    <section className="screen active" aria-label="Home">
      <div className="home-head">
        <div className="avatar-ring"><div className="avatar" aria-hidden="true">{initials(member.name)}</div></div>
        <div className="grow">
          <p className="gym">{member.workspace?.name}</p>
          <h2>Namaste, {member.name?.split(' ')[0]}</h2>
        </div>
        {canNotices && (
        <button type="button" className="icon-btn bell-btn" aria-label={unreadNotices.length ? `Notices, ${unreadNotices.length} unread` : 'Notices'} onClick={() => go('notices')}>
          <Ic name="bell" />
          {unreadNotices.length > 0 && <span className="bell-count" aria-hidden="true">{unreadNotices.length > 9 ? '9+' : unreadNotices.length}</span>}
        </button>
        )}
      </div>

      <div className="member-card v3-hero">
        <span className="hero-pattern" aria-hidden="true" />
        <span className="hero-rings" aria-hidden="true" />
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <span className={`pill ${st.pill}`}><span className="dot" />{st.card}</span>
          <span className="pill amber">{member.expired ? 'Renew to continue' : member.daysLeft !== null ? `${dayCount(member.daysLeft)} left` : ''}</span>
        </div>
        <div className="hero-main">
          <div className="grow">
            <p className="plan">{planLabel(member.plan)}{member.plan && !/plan/i.test(member.plan) ? '' : ''}</p>
            <p className="mid">Member ID · {member.memberId}{member.classPlan ? `  ·  ${member.classPlan}` : ''}</p>
          </div>
          {member.daysLeft !== null && usedPct !== null && (
            <ProgressRing pct={100 - usedPct} size={96} stroke={9}
              label={`${member.daysLeft} days left, ${100 - usedPct} percent of membership remaining`}>
              <b>{member.expired ? 0 : member.daysLeft}</b><span>days left</span>
            </ProgressRing>
          )}
        </div>
        <div className="dates">
          <div><p className="lab">Started</p><p className="val">{fmtDate(member.subscriptionStart)}</p></div>
          <div><p className="lab">Expires</p><p className="val">{fmtDate(member.subscriptionEnd)}</p></div>
          <div className="shift-cell"><p className="lab">Shift</p><p className="val">{(member.shiftTiming || '—').replace(/\s*\(.*\)\s*$/, '') || '—'}{/\(([^)]+)\)/.test(member.shiftTiming || '') && <span className="shift-time">{(member.shiftTiming.match(/\(([^)]+)\)/) || [])[1]}</span>}</p></div>
        </div>
        {usedPct !== null && (
          <div className="days">
            <div className="row"><span className="muted">Membership used</span><b>{usedPct}%</b></div>
            <div className="progress" role="img" aria-label={`${usedPct} percent of membership used`}><i style={{ width: `${usedPct}%` }} /></div>
          </div>
        )}
      </div>

      <div className="stat-grid stat-pair">
        <button type="button" className="stat-card" onClick={() => go(canScan ? 'scan' : 'attendance')}>
          <span className="lab" style={{ color: 'var(--sky)' }}><Ic name="clock" />TODAY</span>
          <span className="big" style={{ display: 'block' }}>{today ? (today.checkOut ? 'Checked out' : todayStale ? 'No check-out' : 'Checked in') : 'Not in yet'}</span>
          <span className="sub" style={{ display: 'block' }}>
            {today ? `In ${fmtTime(today.checkIn)}${today.checkOut ? ` · Out ${fmtTime(today.checkOut)}` : todayStale ? ' · no check-out recorded' : ' · have a great workout'}` : canScan ? 'Tap Scan at the desk to check in' : 'Ask reception to mark your attendance'}
          </span>
        </button>
        <button type="button" className="stat-card streak-card" onClick={() => go('attendance')}>
          <span className="streak-top">
            <span className="flame-badge" aria-hidden="true"><Ic name="flame" /></span>
            <span>
              <span className="lab" style={{ color: 'var(--amber)' }}>STREAK</span>
              <span className="big" style={{ display: 'block' }}>{dayCount(streak)}</span>
            </span>
          </span>
          <span className="week-dots" role="img" aria-label={`This week: ${weekDots.filter((d) => d.present).length} of 6 open days visited`}>
            {weekDots.map((d) => (
              <span key={d.key} className={`week-dot${d.present ? ' on' : ''}${d.today ? ' today' : ''}${d.future || d.sunday ? ' dim' : ''}`}>
                <i aria-hidden="true" /><em>{d.lab}</em>
              </span>
            ))}
          </span>
          <span className="sub" style={{ display: 'block' }}>{visits} visits in {monthName}</span>
        </button>
      </div>
      <div className="stat-card due-card">
        <button type="button" className="due-main" onClick={() => go('payments')} aria-label="Open payments">
          <span className="lab due-lab" style={{ color: summary.amountDue > 0 ? 'var(--coral)' : 'var(--emerald)' }}><Ic name={summary.amountDue > 0 ? 'rupee' : 'check'} />AMOUNT DUE</span>
          <span className="big">{summary.amountDue == null ? '—' : money(showAmounts, summary.amountDue)}</span>
          <span className="sub">{summary.amountDue == null ? 'Could not load — reopen the app'
            : summary.amountDue > 0 ? `${summary.dueLabel || 'Fee due'} · pay at reception`
              : [summary.duesStatusLabel, summary.lastFeeLabel,
                  showAmounts ? summary.nextDueLabel : (summary.nextDue?.date ? `Next due by ${fmtDate(summary.nextDue.date)}` : '')]
                  .filter(Boolean).join(' · ') || 'All clear — nothing pending'}</span>
        </button>
        <div className="due-side">
          <EyeToggle show={showAmounts} onToggle={toggleAmounts} />
          <span className="due-hint">{showAmounts ? 'Tap eye to hide' : 'Tap eye to show'}</span>
        </div>
      </div>
      {canDiet && (
      <div className="stat-grid stat-single">
        <button type="button" className="stat-card" onClick={() => go('diet')}>
          <span className="lab" style={{ color: 'var(--emerald)' }}><Ic name="food" />DIET PLAN</span>
          <span className="big" style={{ display: 'block' }}>
            {diet?.caloriesTarget > 0 ? <>{diet.caloriesTarget.toLocaleString('en-IN')} <span style={{ fontSize: 15, color: 'var(--dim)' }}>kcal</span></> : '—'}
          </span>
          <span className="sub" style={{ display: 'block' }}>{diet?.title || 'Ask your trainer for a plan'}</span>
        </button>
      </div>
      )}

      <div className="section-head"><h3>Quick actions</h3></div>
      <div className="quick-grid" style={{ gridTemplateColumns: `repeat(${1 + (canScan ? 1 : 0) + (canDiet ? 1 : 0) + (canNotices ? 1 : 0)}, 1fr)` }}>
        {canScan && <button type="button" className="quick" onClick={() => go('scan')} aria-label="Scan gym QR to check in"><span className="tile" style={{ color: 'var(--amber)' }}><Ic name="scan" /></span><span className="quick-lab">Scan QR</span></button>}
        {canDiet && <button type="button" className="quick" onClick={() => go('diet')} aria-label="Diet plan"><span className="tile" style={{ color: 'var(--emerald)' }}><Ic name="food" /></span><span className="quick-lab">Diet</span></button>}
        <button type="button" className="quick" onClick={() => go('profile')} aria-label="My ID card"><span className="tile" style={{ color: 'var(--sky)' }}><Ic name="qr" /></span><span className="quick-lab">ID card</span></button>
        {canNotices && <button type="button" className="quick" onClick={() => go('notices')}><span className="tile" style={{ color: 'var(--violet)' }}><Ic name="chat" /></span><span className="quick-lab">Contact</span></button>}
      </div>

      <div className="section-head"><h3>For you</h3>{canNotices && <button type="button" onClick={() => go('notices')}>See all</button>}</div>
      <button
        type="button" className={`offer-card${member.expired ? ' expired' : ''}`}
        onClick={() => setSheet({
          icon: 'spark', tone: 'amber', title: member.expired ? 'Renew now' : 'Renew your membership',
          body: member.expired
            ? <>Your plan expired on <b>{fmtDate(member.subscriptionEnd)}</b>. Visit reception to renew and start training again.</>
            : <>Your plan runs till <b>{fmtDate(member.subscriptionEnd)}</b>. Renew at reception — ask them how the new plan dates will be set.</>,
          actions: [{ label: 'Got it', primary: true }],
        })}
      >
        <span className="pct">{member.daysLeft !== null && !member.expired ? member.daysLeft : '—'}<br /><span style={{ fontSize: 13 }}>DAYS</span></span>
        <span className="grow">
          <b style={{ fontSize: 15.5 }}>{member.expired ? 'Membership expired — renew to continue' : `Renew ${planLabel(member.plan)} early`}</b>
          <span className="small muted" style={{ display: 'block', marginTop: 4, lineHeight: 1.5 }}>
            {member.expired ? 'Renew now at reception to start training again.' : `Your plan runs till ${fmtDate(member.subscriptionEnd)}. Renew at reception.`}
          </span>
        </span>
        <span className="chev"><Ic name="chev" /></span>
      </button>

      <div className="card today-card" style={{ marginTop: 14 }}>
        <div className="ring" aria-hidden="true">
          <svg width="58" height="58" viewBox="0 0 58 58"><circle cx="29" cy="29" r="24" fill="none" stroke="rgba(148,163,255,.18)" strokeWidth="6" /><circle cx="29" cy="29" r="24" fill="none" stroke="#3fb97f" strokeWidth="6" strokeLinecap="round" strokeDasharray="150.8" strokeDashoffset={ringOffset} /></svg>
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

function AttendanceTab({ member, attendance, dataErrors, reload }) {
  const istNow = istParts();
  const todayKey = dateKey(istNow.year, istNow.month, istNow.day);
  const [view, setView] = useState({ year: istNow.year, month: istNow.month });
  const isCurrentMonth = view.year === istNow.year && view.month === istNow.month;
  const daysInMonth = new Date(Date.UTC(view.year, view.month, 0)).getUTCDate();
  const firstKey = dateKey(view.year, view.month, 1);
  const lastKey = dateKey(view.year, view.month, daysInMonth);
  // Monday-first calendar (Mon=0 .. Sun=6)
  const firstDow = (keyDow(firstKey) + 6) % 7;

  const { presentDays, absentDays, heatDays } = useMemo(() => {
    const present = new Set(); const absent = new Set(); const heat = new Map();
    attendance.forEach((a) => {
      if (!a.date || a.date < firstKey || a.date > lastKey) return;
      const d = Number(a.date.split('-')[2]);
      if (a.status === 'absent') absent.add(d);
      else {
        present.add(d);
        // Heat intensity from real workout length (unknown length = mid).
        const mins = a.durationMinutes || 0;
        heat.set(d, mins >= 90 ? 3 : mins >= 45 ? 2 : mins > 0 ? 1 : 2);
      }
    });
    return { presentDays: present, absentDays: absent, heatDays: heat };
  }, [attendance, firstKey, lastKey]);

  const streak = streakOf(attendance);
  const monthLabel = fmtKey(firstKey, { month: 'long', year: 'numeric' });
  // % denominator: open days (excl. closed Sundays) from the later of
  // month-start / join date, up to today (or month end for past months).
  const joinKey = joinKeyOf(member);
  const denomFrom = joinKey && joinKey > firstKey ? joinKey : firstKey;
  const denomTo = isCurrentMonth ? todayKey : lastKey;
  const openDays = openDaysBetween(denomFrom, denomTo);
  const pct = openDays > 0 ? Math.min(100, Math.round((presentDays.size / openDays) * 100)) : 0;

  const weeks = useMemo(() => {
    const present = presentKeySet(attendance);
    // Monday of the current IST week (Sunday belongs to the week that
    // started the previous Monday, not tomorrow).
    const mondayOffset = (keyDow(todayKey) + 6) % 7;
    const thisMonday = shiftKey(todayKey, -mondayOffset);
    const out = [];
    for (let w = 5; w >= 0; w--) {
      const start = shiftKey(thisMonday, -w * 7);
      const end = shiftKey(start, 7);
      let n = 0;
      present.forEach((k) => { if (k >= start && k < end) n += 1; });
      out.push({
        n, hot: w === 0,
        label: w === 0 ? 'This week' : fmtKey(start, { day: 'numeric', month: 'short' }),
        short: w === 0 ? 'This wk' : fmtKey(start, { day: 'numeric', month: 'short' }),
      });
    }
    return out;
  }, [attendance, todayKey]);
  const maxWeek = Math.max(2, ...weeks.map((w) => w.n));

  const moveMonth = (delta) => {
    setView((v) => {
      const dt = new Date(Date.UTC(v.year, v.month - 1 + delta, 1));
      const next = { year: dt.getUTCFullYear(), month: dt.getUTCMonth() + 1 };
      if (next.year > istNow.year || (next.year === istNow.year && next.month > istNow.month)) return v;
      return next;
    });
  };

  return (
    <section className="screen active" aria-label="Attendance">
      <div className="screen-title">
        <h2>Attendance</h2>
        <p>{monthLabel}{member.shiftTiming ? ` · ${member.shiftTiming}` : ''}</p>
      </div>

      {/* Order per owner: calendar first, then week-wise bar graph, then summary + history */}
      <div className="card" style={{ marginTop: 20 }}>
        <div className="cal-head">
          <button type="button" className="cal-nav" aria-label="Previous month" onClick={() => moveMonth(-1)}>‹</button>
          <h3>{monthLabel}</h3>
          <button type="button" className="cal-nav" aria-label="Next month" disabled={isCurrentMonth} onClick={() => moveMonth(1)}>›</button>
          <span className="pill green">{presentDays.size} present</span>
        </div>
        <div className="cal-grid">
          {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => <span key={d} className="dow">{d}</span>)}
          {Array.from({ length: firstDow }).map((_, i) => <span key={`x${i}`} className="cal-day" />)}
          {Array.from({ length: daysInMonth }).map((_, i) => {
            const day = i + 1;
            const key = dateKey(view.year, view.month, day);
            const isToday = key === todayKey;
            const isSunday = keyDow(key) === 0;
            const beforeJoin = joinKey && key < joinKey;
            let cls = 'cal-day';
            let label = `${fmtKey(key, { day: 'numeric', month: 'long' })}`;
            if (presentDays.has(day)) { cls += ' present'; label += ', present'; }
            else if (key > todayKey) { cls += ' future'; }
            else if (isSunday) { cls += ' rest'; label += ', closed (Sunday)'; }
            else if (beforeJoin) { cls += ' future'; label += ', before joining'; }
            else if (absentDays.has(day)) { cls += ' absent'; label += ', marked absent'; }
            else if (key < todayKey) { cls += ' novisit'; label += ', no visit recorded'; }
            if (isToday) { cls += ' today'; label += ', today'; }
            const heat = heatDays.get(day);
            return (
              <span key={day} className={cls} role="img" aria-label={label}>{day}
                {heat && <i className={`heat heat-${heat}`} aria-hidden="true" />}
              </span>
            );
          })}
        </div>
        <div className="cal-legend">
          <span><i style={{ background: 'rgba(63,185,127,.15)', border: '1px solid rgba(63,185,127,.5)' }} />Present</span>
          <span><i style={{ background: 'rgba(255,107,107,.1)', border: '1px solid rgba(255,107,107,.45)' }} />Absent</span>
          <span><i style={{ background: 'var(--surface-2)', border: '1px solid var(--border)' }} />No visit / closed</span>
          <span><i style={{ background: 'var(--amber)' }} />Today</span>
        </div>
      </div>


      <div className="section-head"><h3>Visits per week</h3><span className="small muted">Last 6 weeks</span></div>
      <div className="card">
        <div className="bars">
          {weeks.map((w, i) => (
            <div key={i} className="bar-col">
              <div className={`bar v3-bar${w.hot ? ' hot' : ''}${w.n === 0 ? ' zero' : ''}`} style={{ '--bar-h': w.n === 0 ? '3px' : `${Math.max(10, (w.n / maxWeek) * 72)}%`, animationDelay: `${i * 70}ms` }} role="img" aria-label={`${w.label}: ${w.n} visit${w.n === 1 ? '' : 's'}`}><span className="n">{w.n}</span></div>
              <span className="blab">{w.short}</span>
            </div>
          ))}
        </div>
      </div>


      <div className="att-summary">
        <div className="stat-card"><span className="lab" style={{ color: 'var(--emerald)' }}>VISITS</span><span className="big" style={{ display: 'block' }}>{presentDays.size}</span><span className="sub" style={{ display: 'block' }}>{isCurrentMonth ? 'this month' : 'that month'}</span></div>
        <div className="stat-card"><span className="lab" style={{ color: 'var(--sky)' }}>ATTENDANCE</span><span className="big" style={{ display: 'block' }}>{pct}%</span><span className="sub" style={{ display: 'block' }}>of {openDays} open days</span></div>
        <div className="stat-card"><span className="lab" style={{ color: 'var(--amber)' }}>STREAK</span><span className="big" style={{ display: 'block' }}>{streak}<span style={{ fontSize: 15, color: 'var(--dim)' }}> {streak === 1 ? 'day' : 'days'}</span></span><span className="sub" style={{ display: 'block' }}>Sundays skipped</span></div>
      </div>

      <div className="section-head"><h3>Recent visits</h3></div>
      <div className="card" style={{ paddingTop: 6, paddingBottom: 6 }}>
        {attendance.length === 0 && (dataErrors?.attendance
          ? <div className="empty-note"><p>Attendance could not load — this does not mean you have no visits.</p><button type="button" className="btn-ghost retry-btn" onClick={reload}>Try again</button></div>
          : <p className="empty-note">{hasMemberFeature(member, 'qrAttendance') ? 'No attendance yet. Scan the gym QR at the entrance to check in.' : 'No attendance yet. Ask reception to mark your attendance.'}</p>)}
        {attendance.slice(0, 10).map((a) => {
          const absent = a.status === 'absent';
          const isToday = a.date === todayKey;
          const stale = isStaleOpenVisit(a);
          return (
            <div key={a._id || a.date} className="list-row">
              <span className={`tile ${absent ? 'red' : 'green'}`}><Ic name={absent ? 'x' : 'check'} /></span>
              <span className="grow">
                <b style={{ fontSize: 14.5 }}>{isToday ? 'Today · ' : ''}{a.date ? fmtKey(a.date) : ''}</b>
                <span className="small muted" style={{ display: 'block', marginTop: 2 }}>
                  {absent ? 'Marked absent'
                    : a.checkIn ? `In ${fmtTime(a.checkIn)}${a.checkOut ? ` · Out ${fmtTime(a.checkOut)}` : stale ? ' · no check-out recorded' : ' · workout in progress'}`
                    : planLabel(a.status)}
                </span>
              </span>
              {absent
                ? <span className="pill red">Absent</span>
                : stale
                  ? <span className="pill amber">No check-out</span>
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
  const [cameraOn, setCameraOn] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [scanHint, setScanHint] = useState('');
  const [manualCode, setManualCode] = useState('');
  const [showManual, setShowManual] = useState(false);
  const [locStatus, setLocStatus] = useState('');
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const scanTimerRef = useRef(null);
  const submittedRef = useRef(false);
  const lastInvalidRef = useRef(0);
  const today = summary.todayAttendance;
  const todayStale = isStaleOpenVisit(today);
  const denied = member.expired || member.status !== 'active';

  const cameraGenRef = useRef(0);
  const stopCamera = useCallback(() => {
    cameraGenRef.current += 1;
    clearInterval(scanTimerRef.current);
    scanTimerRef.current = null;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setCameraOn(false);
  }, []);

  const submitDeskToken = useCallback(async (payload) => {
    const deskToken = String(payload || '').trim();
    if (!deskToken || submittedRef.current) return;
    submittedRef.current = true;
    stopCamera();
    setBusy(true);
    setScanHint('');
    try {
      const body = { deskToken };
      if (deskToken.startsWith('FEASY-GYM:')) {
        // Printed poster QR: prove presence with GPS.
        setLocStatus('Getting your location…');
        const pos = await new Promise((resolve, reject) => {
          if (!navigator.geolocation) {
            reject(new Error('Location is not available on this phone. Ask reception to check you in.'));
            return;
          }
          navigator.geolocation.getCurrentPosition(resolve, (err) => {
            reject(new Error(err?.code === 1
              ? 'Location permission denied. Allow location access for this app, then scan the gym QR again.'
              : 'Could not get your location. Move near the entrance and scan again.'));
          }, { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 });
        });
        body.lat = pos.coords.latitude;
        body.lng = pos.coords.longitude;
        body.accuracy = pos.coords.accuracy;
        setLocStatus('Location found — marking attendance…');
      }
      const d = await memberFetch('/checkin', {
        method: 'POST', token: tokenRef.current, body,
      });
      reload();
      if (d.action === 'checked_in') {
        setSheet({
          icon: 'check', tone: 'green', title: 'Checked in',
          body: <>Welcome, <b>{member.name?.split(' ')[0]}</b>. Membership active till {fmtDate(member.subscriptionEnd)}.<br />Have a great workout!</>,
          actions: [{ label: 'Done', primary: true, onClick: () => { setSheet(null); go('home'); } }],
        });
      } else if (d.action === 'already_checked_in') {
        setSheet({
          icon: 'clock', tone: 'amber', title: 'Already checked in',
          body: <>You are already checked in{today?.checkIn ? <> since <b>{fmtTime(today.checkIn)}</b></> : ''}. Scan again when you leave to check out.</>,
          actions: [{ label: 'Got it', primary: true, onClick: () => { setSheet(null); go('home'); } }],
        });
      } else {
        setSheet({
          icon: 'check', tone: 'green', title: 'Checked out',
          body: <>{d.message || 'Check-out recorded. See you next time!'}</>,
          actions: [{ label: 'Done', primary: true, onClick: () => { setSheet(null); go('home'); } }],
        });
      }
    } catch (err) {
      setSheet({
        icon: 'x', tone: 'red', title: 'Check-in failed',
        body: <>{err.message}</>,
        actions: [
          {
            label: 'Scan again', primary: true,
            onClick: () => { setSheet(null); submittedRef.current = false; startCameraRef.current?.(); },
          },
          { label: 'View payments', onClick: () => { setSheet(null); go('payments'); } },
          { label: 'Close', onClick: () => { setSheet(null); go('home'); } },
        ],
      });
    } finally {
      setLocStatus('');
      setBusy(false);
      setTimeout(() => { submittedRef.current = false; }, 1500);
    }
  }, [member, today, tokenRef, reload, setSheet, go, stopCamera]);

  const attachStream = useCallback((stream) => {
    const video = videoRef.current;
    if (!video || !stream) return false;
    if (video.srcObject !== stream) video.srcObject = stream;
    video.muted = true;
    video.setAttribute('playsinline', '');
    video.setAttribute('webkit-playsinline', '');
    const pr = video.play();
    if (pr?.catch) pr.catch(() => { setTimeout(() => video.play().catch(() => {}), 250); });
    return true;
  }, []);
  // Re-attach after every render while camera is on: fixes iOS black
  // viewfinder where getUserMedia resolved before <video> mounted.
  useEffect(() => {
    if (cameraOn && streamRef.current) attachStream(streamRef.current);
  });
  const startCamera = useCallback(async () => {
    const gen = ++cameraGenRef.current;
    setCameraError('');
    setScanHint('');
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Camera is not available in this browser. Type the desk code below instead.');
      return;
    }
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 1280 } },
        audio: false,
      });
    } catch (err) {
      setCameraOn(false);
      setCameraError(err?.name === 'NotAllowedError'
        ? 'Camera permission was denied. Allow camera access in your browser settings, or type the desk code below.'
        : 'Could not start the camera. Type the desk code below instead.');
      return;
    }
    if (cameraGenRef.current !== gen) { stream.getTracks().forEach((tr) => tr.stop()); return; }
    streamRef.current?.getTracks().forEach((tr) => tr.stop());
    streamRef.current = stream;
    setCameraOn(true);
    // Attach immediately if mounted; the effect below re-attaches after
    // render (iOS: video must exist + muted/playsInline before play()).
    attachStream(stream);

    // jsQR decodes in-browser everywhere, including iOS Safari where
    // BarcodeDetector does not exist. Loaded lazily with the Scan tab.
    let jsQR;
    try {
      jsQR = (await import('jsqr')).default;
    } catch {
      setCameraError('Could not load the QR scanner. Type the desk code below instead.');
      stopCamera();
      return;
    }
    if (streamRef.current !== stream) return;
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    clearInterval(scanTimerRef.current);
    scanTimerRef.current = setInterval(() => {
      const v = videoRef.current;
      if (!v || v.readyState < 2 || !v.videoWidth || submittedRef.current) return;
      // Downscale frames: faster decode, still plenty for a desk QR.
      const scale = Math.min(1, 640 / v.videoWidth);
      canvas.width = Math.round(v.videoWidth * scale);
      canvas.height = Math.round(v.videoHeight * scale);
      ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
      let code = null;
      try {
        const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
        code = jsQR(img.data, img.width, img.height, { inversionAttempts: 'dontInvert' });
      } catch { /* frame not ready — keep scanning */ }
      if (!code?.data) return;
      const payload = String(code.data).trim();
      if (payload.startsWith('FEASY-DESK:') || payload.startsWith('FEASY-GYM:')) {
        submitDeskToken(payload);
      } else if (Date.now() - lastInvalidRef.current > 2500) {
        lastInvalidRef.current = Date.now();
        setScanHint('That QR is not a gym code. Point the camera at the QR poster at the gym entrance.');
      }
    }, 180);
  }, [stopCamera, submitDeskToken, attachStream]);
  const startCameraRef = useRef(startCamera);
  startCameraRef.current = startCamera;

  // Real scanner: camera starts as soon as the Scan tab opens and stops
  // when leaving it. Attendance is marked only by scanning the desk QR.
  useEffect(() => {
    startCamera();
    return stopCamera;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <section className="screen active" aria-label="Scan desk QR to check in">
      <div className="scan-wrap">
        <div className="screen-title">
          <h2>Scan to check in</h2>
          <p>Point your camera at the QR poster at the gym entrance. Your location confirms you are at the gym.</p>
        </div>

        <div className="door-status">
          <span className="pulse" aria-hidden="true" style={denied ? { background: 'var(--coral)', boxShadow: 'none', animation: 'none' } : undefined} />
          <span className="grow"><b>Gym entrance</b> <span className="muted">· {member.workspace?.name}</span></span>
          <span className={`pill ${denied ? 'red' : 'green'}`}>{denied ? (member.expired ? 'Expired' : planLabel(member.status)) : today && !today.checkOut && !todayStale ? 'Checked in' : 'Ready'}</span>
        </div>

        <div className="viewfinder" aria-label="Camera viewfinder for the desk QR">
          <video ref={videoRef} className="scan-video" playsInline muted autoPlay
            onLoadedMetadata={(e) => { e.currentTarget.muted = true; e.currentTarget.play().catch(() => {}); }}
            aria-label="Camera preview" style={{ opacity: cameraOn ? 1 : 0 }} />
          {!cameraOn && (
            <>
              <div className="grid-bg" />
              <p className="vf-label" style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', padding: 24, textAlign: 'center' }}>
                {locStatus || (busy ? 'Marking your attendance…' : cameraError ? 'Camera is off.' : 'Starting camera…')}
              </p>
            </>
          )}
          <span className="corner tl" /><span className="corner tr" />
          <span className="corner bl" /><span className="corner br" />
          {cameraOn && <span className="scan-line" />}
          {cameraOn && (
            <p className="vf-label vf-pill" style={{ zIndex: 3 }}>{member.workspace?.name} · Gym entrance</p>
          )}
        </div>

        {scanHint && cameraOn && (
          <div className="form-error" role="alert" aria-live="polite" style={{ marginTop: 14 }}>
            <Ic name="alert" /><p>{scanHint}</p>
          </div>
        )}

        {cameraOn && !showManual && (
          <div className="scan-actions">
            <button type="button" className="btn-ghost" onClick={() => setShowManual(true)}>Type gym code instead</button>
          </div>
        )}
        {cameraOn && showManual && (
          <form className="manual-code" onSubmit={(e) => { e.preventDefault(); submitDeskToken(manualCode); }}>
            <label htmlFor="manual-gym-code">Type the gym code</label>
            <div className="manual-code-row">
              <input id="manual-gym-code" type="text" inputMode="text" autoCapitalize="characters"
                autoComplete="off" spellCheck={false} placeholder="FEASY-GYM:…"
                value={manualCode} onChange={(e) => setManualCode(e.target.value)} />
              <button type="submit" className="btn-primary" disabled={busy || !manualCode.trim()}>
                {today && !today.checkOut && !todayStale ? 'Check out' : 'Check in'}
              </button>
            </div>
            <p className="small muted" style={{ marginTop: 8, lineHeight: 1.5 }}>Ask reception for the gym code. Your location must be at the gym for check-in to work.</p>
          </form>
        )}

        {cameraError && (
          <>
            <div className="form-error" role="alert" aria-live="assertive" style={{ marginTop: 14 }}>
              <Ic name="alert" /><p>{cameraError}</p>
            </div>
            <div className="scan-actions">
              <button type="button" className="btn-primary" disabled={busy} onClick={startCamera}>
                <span className="row" style={{ justifyContent: 'center', gap: 9 }}>
                  <Ic name="scan" />Try camera again
                </span>
              </button>
              <form
                className="manual-code"
                onSubmit={(e) => { e.preventDefault(); submitDeskToken(manualCode); }}
              >
                <label htmlFor="manual-desk-code">No camera? Type the gym code</label>
                <div className="manual-code-row">
                  <input
                    id="manual-desk-code" type="text" inputMode="text" autoCapitalize="characters"
                    autoComplete="off" spellCheck={false}
                    placeholder="FEASY-GYM:…"
                    value={manualCode} onChange={(e) => setManualCode(e.target.value)}
                  />
                  <button type="submit" className="btn-primary" disabled={busy || !manualCode.trim()}>
                    {today && !today.checkOut && !todayStale ? 'Check out' : 'Check in'}
                  </button>
                </div>
                <p className="small muted" style={{ marginTop: 8, lineHeight: 1.5 }}>
                  Ask reception for the gym code. Your location must be at the gym for check-in to work.
                </p>
              </form>
            </div>
          </>
        )}

        {denied && (
          <div className="denied-note" style={{ marginTop: 16 }} role="alert">
            <Ic name="alert" />
            <p><b>Check-in is currently blocked</b> — your membership is {member.expired ? 'expired' : planLabel(member.status).toLowerCase()}. Please visit reception; they can renew or check you in with your member ID.</p>
          </div>
        )}

        <div className="section-head"><h3>No code? Use your ID</h3></div>
        <button type="button" className="card id-fallback" onClick={() => go('profile')}>
          <span className="mini-barcode"><Barcode value={member.memberId} height={40} /></span>
          <span className="grow">
            <b style={{ fontSize: 15.5 }}>Digital member ID</b>
            <span className="small muted" style={{ display: 'block', marginTop: 3, lineHeight: 1.5 }}>Show {member.memberId} at reception — staff can check you in.</span>
          </span>
          <span className="chev"><Ic name="chev" /></span>
        </button>

        <div className="section-head"><h3>Recent entries</h3></div>
        <div className="card" style={{ paddingTop: 6, paddingBottom: 6 }}>
          {attendance.filter((a) => a.status !== 'absent').length === 0 && <p className="empty-note">No entries yet.</p>}
          {attendance.filter((a) => a.status !== 'absent').slice(0, 3).map((a) => {
            const stale = isStaleOpenVisit(a);
            return (
              <div key={a._id || a.date} className="list-row">
                <span className={`tile ${a.checkOut ? 'sky' : stale ? 'amber' : 'green'}`}><Ic name={a.checkOut || stale ? 'clock' : 'check'} /></span>
                <span className="grow">
                  <b style={{ fontSize: 14.5 }}>{a.date ? fmtKey(a.date) : ''}{a.checkIn ? ` · ${fmtTime(a.checkIn)}` : ''}</b>
                  <span className="small muted" style={{ display: 'block', marginTop: 2 }}>
                    {a.checkOut ? `Checked out ${fmtTime(a.checkOut)}` : stale ? 'No check-out recorded' : 'Checked in'}
                  </span>
                </span>
                <span className={`pill ${a.checkOut ? 'sky' : stale ? 'amber' : 'green'}`}>{a.checkOut ? 'Out' : stale ? 'No out' : 'In'}</span>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

function PaymentsTab({ member, summary, payments, setSheet, showAmounts, toggleAmounts, dataErrors, reload }) {
  const due = summary.amountDue || 0;
  const pStart = member.subscriptionStart ? new Date(member.subscriptionStart) : null;
  const pEnd = member.subscriptionEnd ? new Date(member.subscriptionEnd) : null;
  const remainingPct = pStart && pEnd && pEnd > pStart
    ? Math.min(100, Math.max(0, Math.round(((pEnd - Date.now()) / (pEnd - pStart)) * 100)))
    : null;
  return (
    <section className="screen active" aria-label="Payments">
      <div className="screen-title">
        <h2>Payments</h2>
        <p>{planLabel(member.plan)} · {member.memberId}</p>
      </div>

      <div className="pay-hero">
        <div className="due-card" style={due > 0 ? undefined : { background: 'linear-gradient(120deg,rgba(63,185,127,.16),rgba(63,185,127,.04))', borderColor: 'rgba(63,185,127,.35)' }}>
          <span className={`tile ${due > 0 ? 'red' : 'green'}`} style={{ width: 50, height: 50, borderRadius: 15, display: 'grid', placeItems: 'center' }}>
            <Ic name={due > 0 ? 'alert' : 'check'} />
          </span>
          <span className="grow">
            <span className="small muted" style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 600 }}>Amount due{due > 0 ? ` · ${summary.dueLabel || 'monthly fee'}` : ''}<EyeToggle show={showAmounts} onToggle={toggleAmounts} /></span>
            <span className="amount" style={{ fontSize: 29 }}>{money(showAmounts, due)}</span>
            <span className="small muted" style={{ display: 'block', marginTop: 2, lineHeight: 1.55 }}>
              {due > 0 ? 'Pay at reception or UPI'
                : [summary.duesStatusLabel, summary.lastFeeLabel,
                    showAmounts ? summary.nextDueLabel : (summary.nextDue?.date ? `Next due by ${fmtDate(summary.nextDue.date)}` : '')]
                    .filter(Boolean).join(' · ') || 'Nothing pending. Thank you!'}
            </span>
          </span>
        </div>
        <div className="stat-card">
          <span className="lab" style={{ color: 'var(--emerald)' }}><Ic name="check" />TOTAL PAID</span>
          <span className="big" style={{ display: 'block' }}>{money(showAmounts, summary.totalPaid)}</span>
          <span className="sub" style={{ display: 'block' }}>since {fmtDate(member.subscriptionStart)}</span>
        </div>
        <div className="stat-card renewal-card">
          <span className="lab" style={{ color: 'var(--amber)' }}><Ic name="cal" />RENEWAL</span>
          {remainingPct !== null && member.daysLeft !== null ? (
            <span className="renewal-donut">
              <ProgressRing pct={remainingPct} size={92} stroke={10} from="#6e7bf2" to="#2dd4bf"
                track="var(--v2-track, rgba(148,163,255,.18))"
                label={`${member.daysLeft} days left until renewal on ${fmtDate(member.subscriptionEnd)}`}>
                <b>{member.expired ? 0 : member.daysLeft}d</b><span>left</span>
              </ProgressRing>
            </span>
          ) : null}
          <span className="big" style={{ display: 'block', fontSize: 21, paddingTop: 3 }}>{fmtDate(member.subscriptionEnd)}</span>
          <span className="sub" style={{ display: 'block' }}>{member.expired ? 'expired' : member.daysLeft !== null ? `${dayCount(member.daysLeft)} remaining` : ''}</span>
        </div>
      </div>

      <button
        type="button" className={`offer-card${member.expired ? ' expired' : ''}`} style={{ marginTop: 14 }}
        onClick={() => setSheet({
          icon: 'spark', tone: 'amber', title: member.expired ? 'Renew now' : 'Renew your membership',
          body: member.expired
            ? <>Your plan expired on <b>{fmtDate(member.subscriptionEnd)}</b>. Visit reception to renew.</>
            : <>Your plan runs till <b>{fmtDate(member.subscriptionEnd)}</b>. Renew at reception — ask them how the new plan dates will be set.</>,
          actions: [{ label: 'Got it', primary: true }],
        })}
      >
        <span className="pct">{member.daysLeft !== null && !member.expired ? member.daysLeft : '—'}<br /><span style={{ fontSize: 13 }}>DAYS</span></span>
        <span className="grow">
          <b style={{ fontSize: 15.5 }}>{member.expired ? `Renew now: ${planLabel(member.plan)}` : `Renewal: ${planLabel(member.plan)}`}</b>
          <span className="small muted" style={{ display: 'block', marginTop: 4, lineHeight: 1.5 }}>
            {member.expired
              ? `Expired on ${fmtDate(member.subscriptionEnd)}. Renew at reception to continue.`
              : `Runs till ${fmtDate(member.subscriptionEnd)}. Renew at reception.`}
          </span>
        </span>
        <span className="chev"><Ic name="chev" /></span>
      </button>

      <div className="section-head"><h3>Payment history</h3></div>
      <div className="card" style={{ paddingTop: 6, paddingBottom: 6 }}>
        {payments.length === 0 && (dataErrors?.payments
          ? <div className="empty-note"><p>Payments could not load — this does not mean you have no payments.</p><button type="button" className="btn-ghost retry-btn" onClick={reload}>Try again</button></div>
          : (
            <div className="v3-empty">
              <EmptyArt kind="rupee" />
              <b>No payments recorded yet</b>
              <p>When reception records a payment, its receipt will appear here.</p>
            </div>
          ))}
        {payments.map((p) => (
          <div key={p._id} className="list-row">
            <span className="tile green"><Ic name={/upi|card|online|bank/i.test(p.method || '') ? 'card' : /cash/i.test(p.method || '') ? 'rupee' : 'doc'} /></span>
            <span className="grow">
              <b style={{ fontSize: 15 }}>{money(showAmounts, p.amount)} {p.note && <span className="muted small" style={{ fontWeight: 500 }}>· {p.note}</span>}</b>
              <span className="small muted" style={{ display: 'block', marginTop: 2 }}>
                {fmtDate(p.paidAt)}{p.method ? ` · ${planLabel(p.method)}` : ' · no fee charged'}{p.forMonthLabel ? ` · fee for ${p.forMonthLabel}` : p.forMonth ? ` · fee for ${p.forMonth}` : ''}
              </span>
              <span className="pill sky" style={{ marginTop: 7 }}>{p.tag === 'other' && p.customTag ? p.customTag : ({ on_time: 'On time', late_fee: 'Late fee', extension: 'Extension', extension_without_fee: 'Extension without fee', admission: 'Admission', other: 'Other' }[p.tag] || 'Untagged')}</span>
              {p.discountAmount > 0 && <span className="pill green" style={{ marginTop: 7, marginLeft: 6 }}>{money(showAmounts, p.discountAmount)} discount applied</span>}
            </span>
            <button
              type="button" className="receipt-btn"
              onClick={() => setSheet({
                icon: 'doc', tone: 'green', title: 'Payment receipt',
                body: (
                  <span className="receipt-print" style={{ display: 'block', textAlign: 'left' }}>
                    <b>{member.workspace?.name || 'Feasy'}</b><br />
                    Member: {member.name} ({member.memberId})<br />
                    Amount: <b>{money(showAmounts, p.amount)}</b>
                    {p.discountAmount > 0 ? <> · Discount {money(showAmounts, p.discountAmount)}</> : null}
                    {!showAmounts ? <><br />Amounts are hidden — close this, tap the eye to show them, then open the receipt again.</> : null}<br />
                    {p.tag === 'extension_without_fee' && !(p.amount > 0)
                      ? <>Granted: {fmtDate(p.paidAt)} · Extension without fee</>
                      : <>Paid: {fmtDate(p.paidAt)} · {planLabel(p.method)}</>}
                    {p.forMonth ? <><br />Fee for: {p.forMonthLabel || p.forMonth}</> : null}
                    <br />Tag: {p.tag === 'other' && p.customTag ? p.customTag : ({ on_time: 'On time', late_fee: 'Late fee', extension: 'Extension', extension_without_fee: 'Extension without fee', admission: 'Admission', other: 'Other' }[p.tag] || 'Untagged')}
                    {p.note ? <><br />Note: {p.note}</> : null}
                    {p.receiptNo || p._id ? <><br />Ref: {p.receiptNo || p._id}</> : null}
                  </span>
                ),
                actions: [
                  { label: 'Print / save PDF', primary: true, onClick: () => window.print() },
                  { label: 'Close' },
                ],
              })}
            ><Ic name="download" />Receipt</button>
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
  const pdfUrl = safeHttpUrl(diet?.pdfUrl);
  const has = diet?.details || diet?.title || pdfUrl || diet?.caloriesTarget > 0;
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
              <h3 style={{ fontSize: 16 }}>Daily target</h3>
              <div className="macro-row">
                <div className="row"><span className="muted">Calories (set by your trainer)</span><b>{diet.caloriesTarget.toLocaleString('en-IN')} kcal</b></div>
              </div>
              {/* Macro rings only when the trainer actually set macro
                  targets — never invented numbers. */}
              {(diet.proteinTarget > 0 || diet.carbsTarget > 0 || diet.fatsTarget > 0) && (
                <div className="macro-rings">
                  {[
                    ['Protein', diet.proteinTarget, '#6e7bf2', '#8b5cf6'],
                    ['Carbs', diet.carbsTarget, '#f0a13c', '#f59e0b'],
                    ['Fats', diet.fatsTarget, '#2dd4bf', '#3fb97f'],
                  ].filter(([, v]) => v > 0).map(([name, v, from, to]) => {
                    const kcalShare = diet.caloriesTarget > 0
                      ? Math.min(100, Math.round(((name === 'Fats' ? v * 9 : v * 4) / diet.caloriesTarget) * 100))
                      : 0;
                    return (
                      <span key={name} className="macro">
                        <ProgressRing pct={kcalShare} size={80} stroke={8} from={from} to={to}
                          track="var(--v2-track, rgba(148,163,255,.18))"
                          label={`${name} target ${v} grams, ${kcalShare} percent of daily calories`}>
                          <b>{v}g</b>
                        </ProgressRing>
                        <span>{name} · {kcalShare}% kcal</span>
                      </span>
                    );
                  })}
                </div>
              )}
              <p className="small muted" style={{ lineHeight: 1.55 }}>This is the target your trainer set — the app does not track what you eat or drink.</p>
            </div>
          )}

          <div className="section-head"><h3>Your meals</h3><span className="small muted">From your trainer</span></div>
          <div className="card" style={{ paddingTop: 4, paddingBottom: 4 }}>
            <div className="meal">
              <div className="time"><p className="t">Daily</p><p className="ap">PLAN</p></div>
              <div className="rail"><i /></div>
              <div className="grow">
                <h4>{diet.title || 'Diet plan'}</h4>
                <p style={{ whiteSpace: 'pre-wrap' }}>{diet.details || (pdfUrl ? 'Details are in the full plan PDF below.' : 'Ask your trainer for the plan details.')}</p>
                {diet.caloriesTarget > 0 && <p className="kcal">{diet.caloriesTarget.toLocaleString('en-IN')} kcal daily target</p>}
              </div>
            </div>
          </div>

          <div style={{ display: 'grid', gap: 11, marginTop: 18 }}>
            {pdfUrl ? (
              <a className="btn-primary" href={pdfUrl} target="_blank" rel="noreferrer">
                <span className="row" style={{ justifyContent: 'center', gap: 9 }}><Ic name="doc" />View full plan PDF</span>
              </a>
            ) : (
              <button type="button" className="btn-primary" onClick={() => toast('Ask your trainer for the plan PDF', 'info')}>
                <span className="row" style={{ justifyContent: 'center', gap: 9 }}><Ic name="doc" />Ask trainer for plan PDF</span>
              </button>
            )}
            {hasMemberFeature(member, 'notices') && <button type="button" className="btn-ghost" onClick={() => go('notices')}>Ask trainer for a change</button>}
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
            {hasMemberFeature(member, 'notices') && <button type="button" className="btn-ghost" onClick={() => go('notices')}>Ask trainer for a plan</button>}
          </div>
        </>
      )}
    </section>
  );
}

function NoticesTab({ member, support, notices: gymNotices, setSheet, go, dataErrors, reload, markNoticesRead }) {
  useEffect(() => { markNoticesRead?.(); }, [markNoticesRead, gymNotices?.length]);
  const ws = support?.workspace || member.workspace || {};
  // Real gym contact from tenant branding (set by the gym) — never a
  // placeholder. Owner's number arrives via branding contactPhone.
  const rawPhone = ws.contactPhone || ws.phone || member.workspace?.contactPhone || '';
  const waPhone = normalizeWaPhone(rawPhone);
  const telPhone = waPhone ? `+${waPhone}` : '';
  // Gym announcements from GET /api/member/notices (server filters expired;
  // re-check here so a notice expiring while the app is open drops off),
  // then the derived membership notices from /support (paused/renewal).
  const now = Date.now();
  const announcements = (Array.isArray(gymNotices) ? gymNotices : [])
    .filter((n) => !n.expiresAt || new Date(n.expiresAt).getTime() > now);
  const derived = Array.isArray(support?.notices) ? support.notices
    : Array.isArray(member.notices) ? member.notices : [];
  const notices = [...announcements, ...derived];
  const supportSheet = (title) => setSheet({
    icon: 'chat', tone: 'amber', title,
    body: <>Message or call <b>{ws.name || member.workspace?.name}</b> reception on <b>{rawPhone}</b> — mention your member ID <b>{member.memberId}</b> and they can help right away.</>,
    actions: [
      { label: 'WhatsApp gym', primary: true, onClick: () => { window.open(`https://wa.me/${waPhone}?text=${encodeURIComponent(`Hi, I am ${member.name} (${member.memberId}). ${title}: `)}`, '_blank', 'noreferrer'); } },
      { label: 'Call reception', onClick: () => { window.location.href = `tel:${telPhone}`; } },
      { label: 'Close' },
    ],
  });
  return (
    <section className="screen active" aria-label="Notices and support">
      <div className="screen-title">
        <h2>Notices &amp; support</h2>
        <p>Announcements from {ws.name || member.workspace?.name}</p>
      </div>

      <div className="stack">
        {notices.length === 0 ? (
          <div className="card notice-card">
            <span className="tile sky" style={{ width: 46, height: 46, borderRadius: 14, display: 'grid', placeItems: 'center' }}><Ic name="bell" /></span>
            <span className="grow">
              <h4>{dataErrors?.notices ? 'Notices could not load' : 'No new notices'}</h4>
              <p>{dataErrors?.notices ? 'Check your connection and try again.' : 'Announcements from your gym will appear here.'}</p>
              {dataErrors?.notices && <button type="button" className="btn-ghost retry-btn" onClick={reload}>Try again</button>}
              <p className="tiny" style={{ color: 'var(--faint)', marginTop: 7 }}>{ws.name || member.workspace?.name}</p>
            </span>
          </div>
        ) : notices.map((n, i) => (
          <div key={n._id || n.id || i} className="card notice-card">
            <span className="tile sky" style={{ width: 46, height: 46, borderRadius: 14, display: 'grid', placeItems: 'center' }}><Ic name="bell" /></span>
            <span className="grow">
              <h4>{n.title || 'Notice'}</h4>
              <p>{n.body || n.message || n.text || ''}</p>
              {(n.createdAt || n.date || n.expiresAt) && (
                <p className="tiny" style={{ color: 'var(--faint)', marginTop: 7 }}>
                  {(n.createdAt || n.date) ? fmtDate(n.createdAt || n.date) : ''}
                  {n.expiresAt ? `${(n.createdAt || n.date) ? ' · ' : ''}Valid till ${fmtDate(n.expiresAt)}` : ''}
                </p>
              )}
            </span>
          </div>
        ))}
        {member.daysLeft !== null && member.daysLeft <= 30 && (
          <button type="button" className="card notice-card" onClick={() => go('payments')}>
            <span className="tile amber" style={{ width: 46, height: 46, borderRadius: 14, display: 'grid', placeItems: 'center' }}><Ic name="spark" /></span>
            <span className="grow">
              <span className="row" style={{ justifyContent: 'space-between', gap: 8 }}>
                <h4>{member.expired ? 'Membership expired — renew now' : `Renewal due in ${dayCount(member.daysLeft)}`}</h4>
                <span className={`pill ${member.expired ? 'red' : 'amber'}`}>{member.expired ? 'Expired' : 'Renewal'}</span>
              </span>
              <p>Your {planLabel(member.plan)} plan {member.expired ? 'expired on' : 'runs till'} {fmtDate(member.subscriptionEnd)}. Renew at reception.</p>
              <p className="small" style={{ color: 'var(--amber)', fontWeight: 700, marginTop: 6 }}>View payments ›</p>
            </span>
            <span className="chev"><Ic name="chev" /></span>
          </button>
        )}
      </div>

      <div className="section-head"><h3>Talk to the gym</h3></div>
      {waPhone ? (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <a className="btn-ghost" href={`https://wa.me/${waPhone}`} target="_blank" rel="noreferrer">
              <span className="row" style={{ justifyContent: 'center', gap: 8 }}><Ic name="chat" style={{ color: 'var(--emerald)' }} />WhatsApp</span>
            </a>
            <a className="btn-ghost" href={`tel:${telPhone}`}>
              <span className="row" style={{ justifyContent: 'center', gap: 8 }}><Ic name="phone" style={{ color: 'var(--sky)' }} />Call gym</span>
            </a>
          </div>
          <p style={{ marginTop: 4 }}><a className="phone-link" href={`tel:${telPhone}`}>{rawPhone}</a></p>
        </>
      ) : (
        <div className="card">
          <p className="empty-note">{dataErrors?.support ? 'Gym contact could not load. Check your connection and reopen the app.' : 'Gym contact number has not been added yet. Please ask at reception in person — they can update it so it appears here.'}</p>
        </div>
      )}
      {ws.address && <p className="small muted" style={{ marginTop: 14, lineHeight: 1.55 }}>{ws.address}</p>}

      {waPhone && (
        <>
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
        </>
      )}
    </section>
  );
}

function ProfileTab({ member, support, tokenRef, go, logout, setSheet, toast, reload, theme, setTheme }) {
  const canDiet = hasMemberFeature(member, 'diet');
  const canNotices = hasMemberFeature(member, 'notices');
  const st = statusOf(member);
  const ws = support?.workspace || member.workspace || {};
  const pref = (key, fallback) => {
    try { const v = localStorage.getItem(key); return v === null ? fallback : v === '1'; }
    catch { return fallback; }
  };
  const [reminders, setReminders] = useState(() => pref('feasy_member_notify_reminders', true));
  const [offers, setOffers] = useState(() => pref('feasy_member_notify_offers', false));
  const savePref = (key, value, setter) => {
    setter(value);
    try { localStorage.setItem(key, value ? '1' : '0'); } catch { /* ignore */ }
    toast(value
      ? 'Preference saved on this phone. Push notifications are not enabled yet.'
      : 'Preference saved on this phone.', 'info');
  };
  const rememberedId = (() => { try { return localStorage.getItem(REMEMBER_ID_KEY) || ''; } catch { return ''; } })();

  function changePinSheet() {
    setSheet({
      icon: 'lock', tone: 'amber', title: 'Change PIN',
      body: <>Enter your current PIN, then choose and confirm a new 4-digit PIN.</>,
      extra: <ChangePinForm tokenRef={tokenRef} setSheet={setSheet} toast={toast} reload={reload} />,
      actions: [],
    });
  }

  return (
    <section className="screen active profile-screen" aria-label="Profile">
      <div className="profile-head">
        <div className="avatar-ring avatar-ring-lg"><div className="avatar" aria-hidden="true">{initials(member.name)}</div></div>
        <h2>{member.name}</h2>
        <p>{member.joinedAt || member.createdAt
          ? `Member since ${fmtDate(member.joinedAt || member.createdAt)}`
          : `Current plan since ${fmtDate(member.subscriptionStart)}`} · {planLabel(member.plan)}</p>
        <span className={`pill ${st.pill}`} style={{ marginTop: 12 }}>
          <span className="dot" />{st.label} · expires {fmtDate(member.subscriptionEnd)}
        </span>
      </div>

      <div className="digital-id v3-id">
        <span className="id-holo" aria-hidden="true" />
        <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <div>
            <p className="tiny id-gym">{(member.workspace?.name || '').toUpperCase()}</p>
            <p className="id-name">{member.name}</p>
            <p className="small id-mid">{member.memberId}</p>
            <span className="chip-holo" aria-hidden="true" />
            <span className={`pill ${st.pill}`} style={{ marginTop: 13 }}>
              {member.expired ? 'Expired member' : member.status === 'active' ? 'Valid member' : `${planLabel(member.status)} member`}
            </span>
          </div>
          <div className="digital-id-side">
            <p className="lab">Plan</p><p className="val">{planLabel(member.plan)}</p>
            <p className="lab" style={{ marginTop: 12 }}>Expires</p><p className="val">{fmtDate(member.subscriptionEnd)}</p>
            {member.shiftTiming && <><p className="lab" style={{ marginTop: 12 }}>Shift</p><p className="val">{member.shiftTiming}</p></>}
          </div>
        </div>
        <div className="barcode-real">
          <Barcode value={member.memberId} height={44} />
          <p className="barcode-id">{member.memberId}</p>
        </div>
      </div>

      <div className="section-head">
        <h3>My details</h3>
        {canNotices && <button type="button" onClick={() => go('notices')}>Request change</button>}
      </div>
      <div className="card" style={{ paddingTop: 8, paddingBottom: 8 }}>
        <div className="kv"><span className="k">Mobile</span><span className="v">{member.phone || '—'}</span></div>
        <div className="kv"><span className="k">Member ID</span><span className="v">{member.memberId}</span></div>
        <div className="kv"><span className="k">Plan / class</span><span className="v">{planLabel(member.plan)}{member.classPlan ? ` · ${member.classPlan}` : ''}</span></div>
        <div className="kv"><span className="k">Shift timing</span><span className="v">{member.shiftTiming || '—'}</span></div>
        <div className="kv"><span className="k">{member.joinedAt || member.createdAt ? 'Joined' : 'Plan started'}</span><span className="v">{fmtDate(member.joinedAt || member.createdAt || member.subscriptionStart)}</span></div>
        {member.bloodGroup && <div className="kv"><span className="k">Blood group</span><span className="v">{member.bloodGroup}</span></div>}
      </div>

      <div className="section-head"><h3>My gym</h3></div>
      <div className="card" style={{ paddingTop: 6, paddingBottom: 6 }}>
        <button type="button" className="list-row" onClick={canNotices ? () => go('notices') : undefined}>
          <span className="tile sky"><Ic name="pin" /></span>
          <span className="grow"><b style={{ fontSize: 15 }}>{member.workspace?.name}</b><span className="small muted" style={{ display: 'block', marginTop: 2 }}>{ws.address || (canNotices ? 'Tap for contact details' : '')}</span></span>
          {canNotices && <span className="chev"><Ic name="chev" /></span>}
        </button>
        {canNotices && (
        <button type="button" className="list-row" onClick={() => go('notices')}>
          <span className="tile violet"><Ic name="bell" /></span>
          <span className="grow"><b style={{ fontSize: 15 }}>Notices &amp; support</b><span className="small muted" style={{ display: 'block', marginTop: 2 }}>Announcements, offers, requests</span></span>
          <span className="chev"><Ic name="chev" /></span>
        </button>
        )}
        {canDiet && (
        <button type="button" className="list-row" onClick={() => go('diet')}>
          <span className="tile green"><Ic name="food" /></span>
          <span className="grow"><b style={{ fontSize: 15 }}>Diet plan</b><span className="small muted" style={{ display: 'block', marginTop: 2 }}>{member.dietPlan?.title || 'Ask your trainer'}</span></span>
          <span className="chev"><Ic name="chev" /></span>
        </button>
        )}
      </div>


      <div className="section-head"><h3>Settings</h3></div>
      <div className="card appearance-card">
        <p className="appearance-label">Appearance</p>
        <div className="appearance-seg" role="group" aria-label="Appearance theme">
          <button type="button" className={theme === 'dark' ? 'on' : ''} aria-pressed={theme === 'dark'}
            onClick={() => setTheme && setTheme('dark')}>Linear Dark</button>
          <button type="button" className={theme === 'light' ? 'on' : ''} aria-pressed={theme === 'light'}
            onClick={() => setTheme && setTheme('light')}>Apple Light</button>
        </div>
        <p className="small muted" style={{ marginTop: 8 }}>Applies across the whole member app on this phone.</p>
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
            body: <><b>Session auto-logs out in 10 minutes</b> after PIN login (max 2 phones).<br /><br />Lost your phone? Log out here and ask reception to reset your PIN — any already-issued session can last up to its 10-minute expiry. This phone remembers your ID{rememberedId ? <> (<b>{rememberedId}</b>)</> : ''} for faster login; your PIN is never stored.</>,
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
          <span className="grow"><b style={{ fontSize: 15 }}>Expiry &amp; due reminders</b><span className="small muted" style={{ display: 'block', marginTop: 2 }}>On this phone only</span></span>
          <button type="button" className="switch" role="switch" aria-checked={reminders} aria-label="Expiry and due reminders preference on this phone"
            onClick={() => savePref('feasy_member_notify_reminders', !reminders, setReminders)} />
        </div>
        <div className="list-row">
          <span className="tile violet"><Ic name="spark" /></span>
          <span className="grow"><b style={{ fontSize: 15 }}>Offers &amp; events</b><span className="small muted" style={{ display: 'block', marginTop: 2 }}>On this phone only</span></span>
          <button type="button" className="switch" role="switch" aria-checked={offers} aria-label="Offers and events preference on this phone"
            onClick={() => savePref('feasy_member_notify_offers', !offers, setOffers)} />
        </div>
      </div>

      <button
        type="button" className="logout-btn"
        onClick={() => setSheet({
          icon: 'logout', tone: 'red', title: 'Log out of Feasy?',
          body: <>You will need your <b>PIN</b> again next time{rememberedId ? <> (your ID stays prefilled on this phone)</> : ''} — your membership and attendance stay safe.</>,
          actions: [
            { label: 'Log out', primary: true, onClick: () => { setSheet(null); logout(); } },
            { label: 'Stay logged in' },
          ],
        })}
      >
        <span className="row" style={{ justifyContent: 'center', gap: 9 }}><Ic name="logout" />Log out</span>
      </button>
      <p className="tiny muted" style={{ textAlign: 'center', marginTop: 16 }}>TIC Members</p>
    </section>
  );
}

function ChangePinForm({ tokenRef, setSheet, toast, reload }) {
  const [stage, setStage] = useState('current'); // current -> new -> confirm
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [shake, setShake] = useState(false);
  const cancelledRef = useRef(false);
  const pins = { current: [currentPin, setCurrentPin], new: [newPin, setNewPin], confirm: [confirmPin, setConfirmPin] };
  const [pin, setPin] = pins[stage];

  const fail = (msg, resetTo = 'current') => {
    setError(msg);
    setStage(resetTo);
    if (resetTo === 'current') { setCurrentPin(''); setNewPin(''); }
    setConfirmPin('');
    setShake(true); setTimeout(() => setShake(false), 450);
  };

  async function submit() {
    if (busy) return;
    if (stage === 'current') { setStage('new'); setError(''); return; }
    if (stage === 'new') {
      if (newPin === currentPin) { fail('New PIN must be different from your current PIN.', 'new'); setNewPin(''); return; }
      setStage('confirm'); setConfirmPin(''); setError(''); return;
    }
    if (confirmPin !== newPin) { fail('New PINs do not match. Choose your new PIN again.', 'new'); setNewPin(''); return; }
    setBusy(true); setError('');
    try {
      const d = await memberFetch('/pin/change', {
        method: 'POST', token: tokenRef.current, body: { currentPin, newPin },
      });
      if (d.token) { tokenRef.current = d.token; setMemberToken(d.token); }
      // Even if the sheet was cancelled mid-submit, report the real result.
      if (!cancelledRef.current) setSheet(null);
      toast(d.message || 'PIN changed. Use your new PIN next login.');
      reload();
    } catch (err) {
      if (!cancelledRef.current) fail(err.message || 'Could not change PIN.');
      else toast(err.message || 'PIN change failed — your PIN is unchanged.', 'error');
    } finally { setBusy(false); }
  }

  // 4th digit auto-advances each stage and auto-submits after confirm.
  useEffect(() => {
    if (busy || pin.length !== 4) return undefined;
    const t = setTimeout(() => submit(), 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pin, stage]);

  const label = stage === 'current' ? 'Enter your current PIN'
    : stage === 'new' ? 'Choose a new 4-digit PIN' : 'Re-enter your new PIN';

  return (
    <div>
      <p className="pin-label" style={{ marginTop: 6 }}>{label}</p>
      <PinDots pin={pin} shake={shake} />
      <PinPad pin={pin} setPin={setPin} busy={busy} onSubmit={submit} />
      {error && <div className="form-error" role="alert" aria-live="assertive"><Ic name="alert" /><p>{error}</p></div>}
      <div className="sheet-actions" style={{ marginTop: 14 }}>
        <button
          type="button" className="btn-ghost"
          onClick={() => {
            // Cancel never orphans a request: if one is in flight it still
            // completes and its real result is toasted.
            cancelledRef.current = true;
            setCurrentPin(''); setNewPin(''); setConfirmPin('');
            setSheet(null);
            if (busy) toast('PIN change already sent — we will confirm the result.', 'info');
          }}
        >Cancel</button>
      </div>
    </div>
  );
}
