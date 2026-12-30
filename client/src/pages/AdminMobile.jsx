/* Feasy admin mobile UI — pixel-perfect port of the approved prototype
   (feasy-admin-mobile-ui.html), wired to the real staff APIs. Styles live
   in AdminMobile.css, scoped under .aapp like the member app's .mapp. */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../api/client.js';
import {
  StudentsAPI, ClassesAPI, SubjectsAPI, PaymentsAPI, DashboardAPI,
  RemindersAPI, SettingsAPI, WorkspacesAPI, UsersAPI, AuditLogsAPI,
  AttendanceAPI, DiscountsAPI, DietAPI, MemberPinAPI,
} from '../api/endpoints.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useSettings } from '../context/SettingsContext.jsx';
import { MAIN_ORIGIN } from '../lib/host.js';
import { PLAN_LABELS, PLAN_OPTIONS } from '../lib/constants.js';
import { money as moneyFmt, moneyShort, formatDate, toDateInput, initials } from '../lib/format.js';
import './AdminMobile.css';

/* Prototype icon set, verbatim paths (24x24, stroke 1.9). */
const ICONS = {
  home: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/><path d="M9.5 21v-6h5v6"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.4 3.4-5 6.5-5s5.7 1.6 6.5 5"/><path d="M16 5.2a3.5 3.5 0 0 1 0 5.9M18.5 15.4c1.6.7 2.7 2.2 3 4.6"/>',
  card: '<rect x="2.5" y="5" width="19" height="14" rx="3"/><path d="M2.5 10h19"/>',
  grid: '<rect x="3.5" y="3.5" width="7" height="7" rx="2"/><rect x="13.5" y="3.5" width="7" height="7" rx="2"/><rect x="3.5" y="13.5" width="7" height="7" rx="2"/><rect x="13.5" y="13.5" width="7" height="7" rx="2"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  bell: '<path d="M6 16v-5a6 6 0 1 1 12 0v5l1.5 3h-15Z"/><path d="M10 21a2.2 2.2 0 0 0 4 0"/>',
  check: '<circle cx="12" cy="12" r="9"/><path d="m8.5 12.2 2.4 2.4 4.6-5"/>',
  alert: '<path d="M12 3.5 22 20H2Z"/><path d="M12 10v4.5M12 17.4v.1"/>',
  userplus: '<circle cx="10" cy="8" r="3.5"/><path d="M3.5 20c.8-3.4 3.4-5 6.5-5 1.8 0 3.4.6 4.6 1.7"/><path d="M18.5 14v6M15.5 17h6"/>',
  wallet: '<rect x="3" y="6" width="18" height="13" rx="3"/><path d="M3 10h18M16.5 15h.1"/>',
  scan: '<path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3"/><path d="M4 12h16"/>',
  inbox: '<path d="M3.5 13.5 6 4h12l2.5 9.5V19a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 19Z"/><path d="M3.5 13.5H9l1.2 2h3.6l1.2-2h5.5"/>',
  qr: '<rect x="3.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.5"/><path d="M13.5 13.5h3v3h-3zM20.5 17.5v3h-3M17 20.5h.1"/>',
  chev: '<path d="m9 5 7 7-7 7"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20.5 20.5-4.8-4.8"/>',
  eye: '<path d="M2.5 12S6 5 12 5s9.5 7 9.5 7-3.5 7-9.5 7-9.5-7-9.5-7Z"/><circle cx="12" cy="12" r="3"/>',
  eyeoff: '<path d="M4 4l16 16"/><path d="M9.9 5.2A9.6 9.6 0 0 1 12 5c6 0 9.5 7 9.5 7a17 17 0 0 1-3.2 3.9M6 8A16.4 16.4 0 0 0 2.5 12S6 19 12 19c1.4 0 2.7-.4 3.8-1"/>',
  phone: '<path d="M5 3.5h4l1.5 5L8 10.5a12.5 12.5 0 0 0 5.5 5.5l2-2.5 5 1.5v4a2 2 0 0 1-2.2 2A17.5 17.5 0 0 1 3 5.7 2 2 0 0 1 5 3.5Z"/>',
  msg: '<path d="M21 12a8.5 8.5 0 1 1-4.2-7.3L21 3.5l-1 4A8.4 8.4 0 0 1 21 12Z"/><path d="M8.5 10.5c.5 2.5 2.5 4.5 5 5l1.5-1.5 2.5 1"/>',
  lock: '<rect x="5" y="10.5" width="14" height="9.5" rx="2.5"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/><circle cx="12" cy="15.2" r="1.4"/>',
  tag: '<path d="M3.5 3.5H12L20.5 12a2 2 0 0 1 0 2.8l-5.7 5.7a2 2 0 0 1-2.8 0L3.5 12Z"/><circle cx="8" cy="8" r="1.6"/>',
  bowl: '<path d="M3.5 12h17a8.5 8.5 0 0 1-17 0Z"/><path d="M8 8.5c0-1.8 1.5-2 1.5-3.7M13 8.5c0-1.8 1.5-2 1.5-3.7"/>',
  send: '<path d="M21 3 10.5 13.5M21 3l-6.8 18-3.7-7.5L3 9.8Z"/>',
  shield: '<path d="M12 3 5 5.5v5.7c0 4.6 3 7.7 7 9.3 4-1.6 7-4.7 7-9.3V5.5Z"/><path d="m9 11.8 2.2 2.2 4-4.3"/>',
  building: '<rect x="5" y="3.5" width="14" height="17" rx="2"/><path d="M9 8h2M13 8h2M9 12h2M13 12h2M10 20.5v-3.5h4v3.5"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.7 2.6 4 5.6 4 9s-1.3 6.4-4 9c-2.7-2.6-4-5.6-4-9s1.3-6.4 4-9Z"/>',
  list: '<path d="M9 6h11M9 12h11M9 18h11"/><path d="M4 6h.1M4 12h.1M4 18h.1"/>',
  gear: '<circle cx="12" cy="12" r="3.2"/><path d="M12 2.8v3M12 18.2v3M2.8 12h3M18.2 12h3M5.5 5.5l2.1 2.1M16.4 16.4l2.1 2.1M18.5 5.5l-2.1 2.1M7.6 16.4l-2.1 2.1"/>',
  cal: '<rect x="3.5" y="5" width="17" height="16" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  chart: '<path d="M4 20.5h16.5"/><path d="M7 20v-6M12 20V7M17 20v-9"/>',
  pin: '<path d="M12 21.5S5 15.8 5 10a7 7 0 0 1 14 0c0 5.8-7 11.5-7 11.5Z"/><circle cx="12" cy="10" r="2.6"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>',
  trash: '<path d="M4 7h16M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13"/><path d="M10 11v5M14 11v5"/>',
  back: '<path d="m14.5 5-7 7 7 7"/>',
  refresh: '<path d="M20 12a8 8 0 1 1-2.3-5.6M20 3.5v4h-4"/>',
  device: '<rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M11 18.5h2"/>',
};
function Ic({ n, s = 22 }) {
  return (
    <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: ICONS[n] || '' }} />
  );
}

const ACCENTS = ['a-amber', 'a-violet', 'a-sky', 'a-green', 'a-coral'];
const accentFor = (i) => ACCENTS[Math.abs(i || 0) % 5];
const digits = (v) => String(v || '').replace(/\D/g, '');
const waNumber = (phone) => {
  const d = digits(phone);
  return d.length === 10 ? `91${d}` : d;
};
const memberIdOf = (s) => s?.barcode || (s?._id ? `#${String(s._id).slice(-6).toUpperCase()}` : '—');
const planNameOf = (s) => s?.classPlan?.name || PLAN_LABELS[s?.plan] || s?.plan || '—';
function statusOf(s) {
  if (!s) return 'Active';
  if (s.subscriptionStatus === 'expired' || (s.remainingDays != null && s.remainingDays < 0)) return 'Expired';
  if (s.subscriptionStatus === 'paused') return 'Paused';
  if (s.subscriptionStatus === 'inactive' || s.status === 'inactive') return 'Inactive';
  if (s.subscriptionStatus === 'expiring') return 'Expiring';
  return 'Active';
}
function pillClass(label) {
  if (label === 'Active' || label === 'Live' || label === 'Cleared' || label === 'Done' || label === 'Joined' || label === 'Current' || label === 'Converted') return 'p-green';
  if (label === 'Expired' || label === 'Inactive') return 'p-coral';
  if (label === 'Dues' || label === 'Expiring' || label === 'New' || label === 'Due' || label === 'Trial' || label === 'Owner') return 'p-amber';
  if (label === 'Paused' || label === 'Called' || label === 'Contacted' || label === 'Scheduled' || label === 'In gym' || label === 'Admin') return 'p-sky';
  return 'p-violet';
}
const Pill = ({ children }) => <span className={`pill ${pillClass(children)}`}>{children}</span>;
const fmtDT = (ts) => ts ? `${formatDate(ts)}, ${new Date(ts).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}` : '—';
const fmtD = (ts) => (ts ? formatDate(ts) : '—');
const timeOf = (ts) => (ts ? new Date(ts).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }) : '—');
function relDay(ts) {
  if (!ts) return '—';
  const d = new Date(ts); const now = new Date();
  const same = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  if (same(d, now)) return `Today, ${timeOf(ts)}`;
  const y = new Date(now); y.setDate(y.getDate() - 1);
  if (same(d, y)) return 'Yesterday';
  return formatDate(ts);
}
function countdown(ts) {
  const diff = new Date(ts).getTime() - Date.now();
  if (diff <= 0) return 'Expired';
  if (diff < 36e5) return `Auto-deletes in ${Math.max(1, Math.round(diff / 6e4))} min`;
  if (diff < 864e5) return `Auto-deletes in ${Math.round(diff / 36e5)} hrs`;
  const d = Math.floor(diff / 864e5);
  return `Auto-deletes in ${d}${d === 1 ? ' day' : ' days'}`;
}
const todayStr = () => toDateInput(new Date());
const monthKeyOf = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
const cap = (v) => (v ? v.charAt(0).toUpperCase() + v.slice(1) : '—');
const errMsg = (e, fallback) => e?.message || fallback;

/* ---------------- PWA: manifest, SW, install prompt (admin host only) ---------------- */
const ADMIN_INSTALL_DISMISS_KEY = 'feasy_admin_install_dismissed';
let adminSwRegistered = false;
function isAdminPwaHost() {
  const h = window.location.hostname;
  return h.split('.')[0].endsWith('-admin') || h === 'localhost';
}
function setupAdminPwa() {
  if (!isAdminPwaHost()) return;
  // Manifest + iOS standalone meta, injected here so landing/member
  // pages never become installable as the admin app.
  if (!document.querySelector('link[rel="manifest"]')) {
    const link = document.createElement('link');
    link.rel = 'manifest';
    link.href = '/admin-manifest.webmanifest';
    document.head.appendChild(link);
  }
  const metas = [
    ['apple-mobile-web-app-capable', 'yes'],
    ['mobile-web-app-capable', 'yes'],
    ['apple-mobile-web-app-title', 'Feasy Admin'],
    ['apple-mobile-web-app-status-bar-style', 'black-translucent'],
    ['theme-color', '#0e1220'],
  ];
  for (const [name, content] of metas) {
    let meta = document.querySelector(`meta[name="${name}"]`);
    if (!meta) { meta = document.createElement('meta'); meta.name = name; document.head.appendChild(meta); }
    meta.setAttribute('content', content);
  }
  document.title = 'Feasy Admin';
  // Zoom lock like member PWA (restored never — admin host only).
  const vp = document.querySelector('meta[name="viewport"]');
  if (vp) vp.setAttribute('content', 'width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover');
  const prevent = (e) => e.preventDefault();
  document.addEventListener('gesturestart', prevent);
  document.addEventListener('gesturechange', prevent);
  if (adminSwRegistered || !('serviceWorker' in navigator)) return;
  adminSwRegistered = true;
  navigator.serviceWorker.register('/admin-sw.js', { scope: '/' }).then((reg) => {
    reg.addEventListener('updatefound', () => {
      const worker = reg.installing;
      if (!worker) return;
      worker.addEventListener('statechange', () => {
        if (worker.state === 'installed' && navigator.serviceWorker.controller) {
          window.dispatchEvent(new CustomEvent('feasy-admin-sw-update', { detail: { worker } }));
        }
      });
    });
  }).catch(() => { /* PWA is progressive enhancement */ });
}
const isIOSDevice = () => /iphone|ipad|ipod/i.test(navigator.userAgent)
  || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isStandaloneApp = () => window.matchMedia('(display-mode: standalone)').matches
  || window.navigator.standalone;

function AdminInstallHint() {
  const [promptEvent, setPromptEvent] = useState(null);
  const [hidden, setHidden] = useState(() => {
    try { return !!localStorage.getItem(ADMIN_INSTALL_DISMISS_KEY) || isStandaloneApp(); }
    catch { return true; }
  });
  useEffect(() => {
    const handler = (e) => { e.preventDefault(); setPromptEvent(e); };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);
  if (hidden || (!promptEvent && !isIOSDevice())) return null;
  return (
    <button type="button" className="install-hint"
      onClick={async () => {
        if (promptEvent) {
          promptEvent.prompt();
          await promptEvent.userChoice.catch(() => {});
        }
        try { localStorage.setItem(ADMIN_INSTALL_DISMISS_KEY, '1'); } catch { /* ignore */ }
        setHidden(true);
      }}>
      <span className="ini a-amber"><Ic n="device" /></span>
      <span className="grow">
        <b>Install Feasy Admin on your home screen</b>
        <span>{promptEvent
          ? 'Opens like an app — members, fees and attendance one tap away.'
          : 'On iPhone: tap Share, then "Add to Home Screen". Opens like an app, no app store needed.'}</span>
      </span>
      <Ic n="chev" s={18} />
    </button>
  );
}

export default function AdminMobile() {
  const navigate = useNavigate();
  const { user, tenant, loading: authLoading, isAuthenticated, login, logout } = useAuth();
  const { settings, refresh: refreshSettings, currency } = useSettings();
  const money = useCallback((a) => moneyFmt(a, currency), [currency]);
  const gymName = tenant?.name || settings?.instituteName || 'Feasy workspace';
  const isSuperAdmin = Boolean(user?.isSuperAdmin);

  const [tab, setTab] = useState('home');
  const [sub, setSub] = useState(null);
  const [sheet, setSheet] = useState(null);
  const [toastMsg, setToastMsg] = useState('');
  const toastTimer = useRef(null);
  const toast = useCallback((msg) => {
    setToastMsg(msg);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToastMsg(''), 2800);
  }, []);
  const scrollTop = () => window.scrollTo({ top: 0, behavior: 'auto' });
  const go = (name) => { setSub(null); setTab(name); scrollTop(); };
  const openSub = (key) => { setSub(key); scrollTop(); };
  const closeSheet = () => setSheet(null);
  const [updateWorker, setUpdateWorker] = useState(null);
  useEffect(() => {
    setupAdminPwa();
    const onUpdate = (e) => setUpdateWorker(e.detail.worker);
    window.addEventListener('feasy-admin-sw-update', onUpdate);
    return () => window.removeEventListener('feasy-admin-sw-update', onUpdate);
  }, []);
  const updateBar = updateWorker && (
    <div className="updatebar" role="status">
      <span className="grow"><b>Update available</b>
        <span>A new version of Feasy Admin is ready.</span></span>
      <button type="button" className="later" onClick={() => setUpdateWorker(null)}>Later</button>
      <button type="button" className="now"
        onClick={() => { updateWorker.postMessage('SKIP_WAITING'); setTimeout(() => window.location.reload(), 300); }}>
        Update now
      </button>
    </div>
  );

  /* ---------- login ---------- */
  const [loginForm, setLoginForm] = useState(() => {
    let email = '';
    try { email = localStorage.getItem('feasy_admin_email') || ''; } catch { /* ignore */ }
    return { email, password: '', show: false, remember: true, busy: false };
  });
  async function doLogin(e) {
    e.preventDefault();
    if (!loginForm.email.trim() || !loginForm.password) { toast('Enter both email and password'); return; }
    setLoginForm((f) => ({ ...f, busy: true }));
    try {
      const res = await login(loginForm.email.trim(), loginForm.password);
      try {
        if (loginForm.remember) localStorage.setItem('feasy_admin_email', loginForm.email.trim());
        else localStorage.removeItem('feasy_admin_email');
      } catch { /* ignore */ }
      setTab('home'); setSub(null); scrollTop();
      toast(`Welcome back — ${res?.tenant?.name || gymName} admin`);
    } catch (err) {
      toast(errMsg(err, 'Login failed'));
    } finally {
      setLoginForm((f) => ({ ...f, busy: false }));
    }
  }

  /* ---------- core data ---------- */
  const [core, setCore] = useState({
    summary: null, students: [], payments: [], expiring: [], enquiries: [],
    notices: [], classes: [], loading: true, error: '',
  });
  const refreshCore = useCallback(async () => {
    const [summary, students, payments, expiring, enquiries, notices, classes] =
      await Promise.allSettled([
        DashboardAPI.summary(),
        StudentsAPI.list({ sort: 'name' }),
        PaymentsAPI.list({ limit: 500 }),
        DashboardAPI.expiring({ limit: 50 }),
        api.get('/enquiries').then((r) => r.data),
        api.get('/notices').then((r) => r.data),
        ClassesAPI.list(),
      ]);
    const val = (r, fallback) => (r.status === 'fulfilled' ? r.value : fallback);
    setCore((c) => ({
      summary: val(summary, c.summary),
      students: val(students, c.students) || [],
      payments: val(payments, c.payments) || [],
      expiring: val(expiring, c.expiring) || [],
      enquiries: val(enquiries, { enquiries: c.enquiries })?.enquiries || [],
      notices: val(notices, { notices: c.notices })?.notices || [],
      classes: val(classes, c.classes) || [],
      loading: false,
      error: summary.status === 'rejected' ? errMsg(summary.reason, 'Could not load dashboard') : '',
    }));
  }, []);
  useEffect(() => { if (isAuthenticated) refreshCore(); }, [isAuthenticated, refreshCore]);

  const { summary, students, payments, enquiries, notices, classes } = core;
  const curMonth = monthKeyOf(new Date());
  const paidThisMonth = useMemo(() => {
    const map = new Map();
    for (const p of payments) {
      const forMonth = p.forMonth || (p.paidAt ? monthKeyOf(new Date(p.paidAt)) : '');
      if (forMonth !== curMonth) continue;
      const id = String(p.student?._id || p.student || '');
      if (id) map.set(id, (map.get(id) || 0) + (p.amount || 0));
    }
    return map;
  }, [payments, curMonth]);
  const dueFor = useCallback(
    (s) => Math.max(0, (s?.monthlyFee || 0) - (paidThisMonth.get(String(s?._id)) || 0)),
    [paidThisMonth]
  );
  const duesList = useMemo(
    () => students.filter((s) => s.status === 'active' && dueFor(s) > 0)
      .sort((a, b) => dueFor(b) - dueFor(a)),
    [students, dueFor]
  );
  const expiringSoon = useMemo(() => {
    const list = (core.expiring || []).length ? core.expiring
      : students.filter((s) => s.remainingDays != null && s.remainingDays <= 7)
        .sort((a, b) => a.remainingDays - b.remainingDays);
    return list.slice(0, 50);
  }, [core.expiring, students]);
  const newEnquiries = enquiries.filter((e) => e.status === 'new').length;
  const activeNotices = notices.filter((n) => new Date(n.expiresAt || n.expiry).getTime() > Date.now());
  const monthName = new Date().toLocaleDateString('en-IN', { month: 'long' });
  const monthPayments = payments.filter((p) => p.paidAt && monthKeyOf(new Date(p.paidAt)) === curMonth);
  const methodTotals = useMemo(() => {
    const t = { upi: 0, cash: 0, card: 0, other: 0 };
    for (const p of monthPayments) {
      const m = String(p.method || '').toLowerCase();
      if (t[m] != null) t[m] += p.amount || 0; else t.other += p.amount || 0;
    }
    return t;
  }, [monthPayments]);
  const todayPayments = payments.filter((p) => p.paidAt && toDateInput(p.paidAt) === todayStr());

  /* ---------- members search (server q param, case-insensitive) ---------- */
  const [memberQ, setMemberQ] = useState('');
  const [memberChip, setMemberChip] = useState('All');
  const [memberResults, setMemberResults] = useState(null);
  useEffect(() => {
    const q = memberQ.trim();
    if (!q) { setMemberResults(null); return undefined; }
    const t = setTimeout(() => {
      StudentsAPI.list({ q, sort: 'name' })
        .then((rows) => setMemberResults(rows || []))
        .catch(() => setMemberResults([]));
    }, 300);
    return () => clearTimeout(t);
  }, [memberQ]);
  const memberRows = (memberResults ?? students).filter((s) => {
    if (memberChip === 'All') return true;
    if (memberChip === 'Dues') return dueFor(s) > 0;
    if (memberChip === 'Expired') return statusOf(s) === 'Expired';
    return statusOf(s) === 'Active' || statusOf(s) === 'Expiring';
  });

  /* ---------- record fee sheet ---------- */
  const [collect, setCollect] = useState({ q: '', selId: '', amount: '', method: 'upi', busy: false });
  const openCollect = (student) => {
    setCollect({
      q: '', selId: student?._id || '',
      amount: student ? (dueFor(student) || student.monthlyFee || '') : '',
      method: 'upi', busy: false,
    });
    setSheet({ kind: 'collect' });
  };
  const collectSel = students.find((s) => String(s._id) === String(collect.selId)) || null;
  const collectResults = useMemo(() => {
    const q = collect.q.trim().toLowerCase();
    const d = digits(q);
    return students
      .filter((s) => !q
        || s.name?.toLowerCase().includes(q)
        || memberIdOf(s).toLowerCase().includes(q)
        || (s.barcode || '').toLowerCase().includes(q)
        || (d && digits(s.parentPhone).includes(d)))
      .sort((a, b) => dueFor(b) - dueFor(a) || a.name.localeCompare(b.name))
      .slice(0, 30);
  }, [students, collect.q, dueFor]);
  async function recordPayment() {
    if (!collectSel) { toast('Search and select a student first'); return; }
    const amount = Number(String(collect.amount).replace(/[^\d.]/g, ''));
    if (!amount || amount <= 0) { toast('Enter the fee amount'); return; }
    setCollect((c) => ({ ...c, busy: true }));
    try {
      await PaymentsAPI.create({
        student: collectSel._id, amount, method: collect.method,
        forMonth: curMonth, paidAt: todayStr(),
        originalAmount: collectSel.monthlyFee || amount,
      });
      closeSheet();
      toast(`Fee recorded for ${collectSel.name} — ${money(amount)} via ${cap(collect.method)}`);
      refreshCore();
    } catch (e) {
      toast(errMsg(e, 'Could not record payment'));
      setCollect((c) => ({ ...c, busy: false }));
    }
  }

  /* ---------- member detail / PIN ---------- */
  const [pinForm, setPinForm] = useState({ pin: '', busy: false });
  async function savePin(student) {
    if (pinForm.pin.length !== 4) { toast('Enter a 4-digit PIN'); return; }
    setPinForm((f) => ({ ...f, busy: true }));
    try {
      await MemberPinAPI.setPin(student._id, pinForm.pin);
      closeSheet();
      toast(`PIN updated for ${student.name.split(' ')[0]} — remembered phones signed out`);
    } catch (e) {
      toast(errMsg(e, 'Could not set PIN'));
      setPinForm((f) => ({ ...f, busy: false }));
    }
  }

  /* ---------- add member / enquiry / register sheets ---------- */
  const [addForm, setAddForm] = useState({
    name: '', mobile: '', emergency: '', classPlan: '', plan: 'quarterly',
    start: todayStr(), busy: false,
  });
  async function addMember() {
    if (!addForm.name.trim() || !addForm.mobile.trim()) { toast('Name and mobile number are required'); return; }
    const classPlan = addForm.classPlan || classes[0]?._id;
    if (!classPlan) { toast('Create a plan first in Fees & Plans'); return; }
    setAddForm((f) => ({ ...f, busy: true }));
    try {
      const saved = await StudentsAPI.create({
        name: addForm.name.trim(),
        parentName: addForm.emergency.trim() || addForm.name.trim(),
        parentPhone: addForm.mobile.trim(),
        classPlan, plan: addForm.plan, subjects: [],
        subscriptionStart: addForm.start || todayStr(), status: 'active',
      });
      closeSheet();
      toast(`Member added — ${saved.name} (${memberIdOf(saved)})`);
      setAddForm({ name: '', mobile: '', emergency: '', classPlan: '', plan: 'quarterly', start: todayStr(), busy: false });
      refreshCore();
    } catch (e) {
      toast(errMsg(e, 'Could not add member'));
      setAddForm((f) => ({ ...f, busy: false }));
    }
  }
  /* ---------- edit member (in-app mobile sheet) ---------- */
  const [editForm, setEditForm] = useState(null);
  function openEdit(student) {
    setEditForm({
      id: student._id,
      name: student.name || '',
      mobile: student.parentPhone || '',
      emergency: student.parentName || '',
      classPlan: student.classPlan?._id || student.classPlan || '',
      plan: student.plan || 'monthly',
      start: toDateInput(student.subscriptionStart),
      renews: toDateInput(student.subscriptionEnd),
      notes: student.notes || '',
      subjects: (student.subjects || []).map((x) => x?._id || x),
      status: student.status || 'active',
      monthlyFee: student.monthlyFee || 0,
      busy: false,
    });
    setSheet({ kind: 'editmember', student });
  }
  async function saveEdit() {
    if (!editForm) return;
    if (!editForm.name.trim() || !editForm.mobile.trim()) { toast('Name and mobile number are required'); return; }
    if (!editForm.classPlan) { toast('Select a plan'); return; }
    setEditForm((f) => ({ ...f, busy: true }));
    try {
      const saved = await StudentsAPI.update(editForm.id, {
        name: editForm.name.trim(),
        parentName: editForm.emergency.trim() || editForm.name.trim(),
        parentPhone: editForm.mobile.trim(),
        classPlan: editForm.classPlan,
        subjects: editForm.subjects,
        plan: editForm.plan,
        subscriptionStart: editForm.start || undefined,
        subscriptionEnd: editForm.renews || undefined,
        notes: editForm.notes.trim(),
        status: editForm.status,
      });
      closeSheet();
      toast(`Member updated — ${saved.name}`);
      refreshCore();
    } catch (e) {
      toast(errMsg(e, 'Could not update member'));
      setEditForm((f) => ({ ...f, busy: false }));
    }
  }
  const [enquiryForm, setEnquiryForm] = useState({
    name: '', mobile: '', goal: 'Free trial', date: todayStr(), time: '10:00 AM', busy: false,
  });
  async function addEnquiry() {
    if (!enquiryForm.name.trim() || !enquiryForm.mobile.trim()) { toast('Name and mobile number are required'); return; }
    if (!tenant?.slug) { toast('Workspace slug unavailable'); return; }
    setEnquiryForm((f) => ({ ...f, busy: true }));
    try {
      await api.post(`/public/enquiry/${encodeURIComponent(tenant.slug)}`, {
        name: enquiryForm.name.trim(), mobile: enquiryForm.mobile.trim(),
        goal: enquiryForm.goal, date: enquiryForm.date || todayStr(),
        time: enquiryForm.time || '10:00 AM', message: 'Logged at desk by staff',
      });
      closeSheet();
      toast('Enquiry saved to inbox');
      setEnquiryForm({ name: '', mobile: '', goal: 'Free trial', date: todayStr(), time: '10:00 AM', busy: false });
      refreshCore();
    } catch (e) {
      toast(errMsg(e, 'Could not save enquiry'));
      setEnquiryForm((f) => ({ ...f, busy: false }));
    }
  }
  const [registerForm, setRegisterForm] = useState({
    orgName: '', name: '', email: '', password: '', phone: '', businessType: 'gym', busy: false,
  });
  async function registerWorkspace() {
    if (!registerForm.orgName.trim() || !registerForm.name.trim()
      || !registerForm.email.trim() || !registerForm.password) {
      toast('Workspace, owner name, email and password are required'); return;
    }
    setRegisterForm((f) => ({ ...f, busy: true }));
    try {
      await WorkspacesAPI.create({ ...registerForm, busy: undefined });
      closeSheet();
      toast(`Workspace "${registerForm.orgName.trim()}" created`);
      setRegisterForm({ orgName: '', name: '', email: '', password: '', phone: '', businessType: 'gym', busy: false });
      if (sub === 'workspaces') loadSub('workspaces');
    } catch (e) {
      toast(errMsg(e, 'Could not create workspace'));
      setRegisterForm((f) => ({ ...f, busy: false }));
    }
  }

  /* ---------- notices ---------- */
  const [noticeForm, setNoticeForm] = useState({
    title: '', message: '', audience: 'all', expiryDays: null,
    custom: '', busy: false,
  });
  const noticeExpiryTs = () => {
    if (noticeForm.expiryDays === 'custom') {
      return noticeForm.custom ? new Date(noticeForm.custom).getTime() : 0;
    }
    return noticeForm.expiryDays ? Date.now() + noticeForm.expiryDays * 864e5 : 0;
  };
  const noticeValid = Boolean(noticeForm.title.trim() && noticeForm.message.trim()
    && noticeExpiryTs() > Date.now());
  async function publishNotice() {
    const ts = noticeExpiryTs();
    if (!ts || ts <= Date.now()) { toast('Choose a future expiry for the notice'); return; }
    setNoticeForm((f) => ({ ...f, busy: true }));
    try {
      await api.post('/notices', {
        title: noticeForm.title.trim(), message: noticeForm.message.trim(),
        audience: noticeForm.audience, expiresAt: new Date(ts).toISOString(),
      });
      closeSheet();
      setNoticeForm({ title: '', message: '', audience: 'all', expiryDays: null, custom: '', busy: false });
      toast(`Notice published — auto-deletes ${fmtD(ts)}`);
      await refreshCore();
      openSub('notices');
    } catch (e) {
      toast(errMsg(e, 'Could not publish notice'));
      setNoticeForm((f) => ({ ...f, busy: false }));
    }
  }
  async function deleteNotice(n) {
    try {
      await api.delete(`/notices/${n._id}`);
      toast(`Notice deleted — "${n.title}"`);
      refreshCore();
    } catch (e) { toast(errMsg(e, 'Could not delete notice')); }
  }

  /* ---------- sub-screen data ---------- */
  const [subData, setSubData] = useState({ loading: false, error: '' });
  const loadSub = useCallback(async (key) => {
    if (!key) return;
    setSubData((d) => ({ ...d, loading: true, error: '' }));
    try {
      let patch = {};
      if (key === 'attendance') {
        const res = await AttendanceAPI.list({ date: todayStr() });
        patch = { attendance: res.records || res || [] };
      } else if (key === 'plans') {
        const [cls, subs] = await Promise.all([ClassesAPI.list(), SubjectsAPI.list()]);
        patch = { planClasses: cls || [], planSubjects: subs || [] };
      } else if (key === 'discounts') {
        patch = { discounts: (await DiscountsAPI.list()) || [] };
      } else if (key === 'reminders') {
        const [exp, logs] = await Promise.all([
          DashboardAPI.expiring({ within: 7 }), RemindersAPI.list({ limit: 40 }),
        ]);
        patch = { reminderList: exp || [], reminderLogs: logs || [] };
      } else if (key === 'team') {
        patch = { team: (await UsersAPI.list()) || [] };
      } else if (key === 'workspaces') {
        patch = { workspaces: (await WorkspacesAPI.list()) || [] };
      } else if (key === 'audit') {
        patch = { audit: (await AuditLogsAPI.list({})) || [] };
      } else if (key === 'settings') {
        const s = await SettingsAPI.get();
        patch = { settingsData: s };
        setSettingsForm({
          instituteName: s.instituteName || '', contactPhone: s.branding?.contactPhone || '',
          contactEmail: s.branding?.contactEmail || '', address: s.branding?.address || '',
          currency: s.currency || 'INR', reminderLeadDays: s.reminderLeadDays ?? 7,
          reminderTemplate: s.reminderTemplate || '', busy: false,
        });
      } else if (key === 'reports') {
        patch = { charts: await DashboardAPI.charts().catch(() => null) };
      }
      setSubData((d) => ({ ...d, ...patch, loading: false }));
    } catch (e) {
      setSubData((d) => ({ ...d, loading: false, error: errMsg(e, 'Could not load this module') }));
    }
  }, []);
  useEffect(() => { if (isAuthenticated && sub) loadSub(sub); }, [sub, isAuthenticated, loadSub]);

  const [settingsForm, setSettingsForm] = useState({
    instituteName: '', contactPhone: '', contactEmail: '', address: '',
    currency: 'INR', reminderLeadDays: 7, reminderTemplate: '', busy: false,
  });
  const [attForm, setAttForm] = useState({ q: '', busy: false });
  const [planForm, setPlanForm] = useState({ name: '', baseMonthlyFee: '', order: 0, busy: false });
  const [discountForm, setDiscountForm] = useState({
    code: '', description: '', discountType: 'percentage', value: 10, busy: false,
  });
  const [teamForm, setTeamForm] = useState({
    name: '', email: '', phone: '', password: '', role: 'staff', busy: false,
  });
  const [reminderForm, setReminderForm] = useState({ channel: 'whatsapp', busy: false });
  const [dietForm, setDietForm] = useState({
    q: '', studentId: '', title: '', caloriesTarget: '', details: '', busy: false,
  });

  /* ---------- desk QR (rotating staff token) ---------- */
  const [desk, setDesk] = useState({ payload: '', qr: '', secs: 0, error: '', busy: false });
  const deskTimer = useRef(null);
  const loadDesk = useCallback(async () => {
    setDesk((d) => ({ ...d, busy: true, error: '' }));
    try {
      const { data } = await api.get('/attendance/desk-token');
      const expiresInSec = data.expiresInSec || 60;
      let qr = '';
      try {
        const QRCode = (await import('qrcode')).default;
        qr = await QRCode.toDataURL(data.payload, { width: 440, margin: 1, color: { dark: '#11182b', light: '#ffffff' } });
      } catch { /* payload text still shown */ }
      setDesk({ payload: data.payload, qr, secs: expiresInSec, error: '', busy: false });
      clearTimeout(deskTimer.current);
      deskTimer.current = setTimeout(loadDesk, Math.max(5000, (expiresInSec - 5) * 1000));
    } catch (e) {
      setDesk((d) => ({ ...d, busy: false, error: errMsg(e, 'Could not load the desk QR') }));
    }
  }, []);
  /* ---------- gym QR (printed poster + GPS) ---------- */
  const [gym, setGym] = useState({
    payload: '', qr: '', gymName: '', locationSet: false, lat: null, lng: null,
    radiusM: 150, error: '', busy: false, locBusy: false,
  });
  const loadGym = useCallback(async () => {
    setGym((g) => ({ ...g, busy: true, error: '' }));
    try {
      const { data } = await api.get('/attendance/gym-qr');
      let qr = '';
      try {
        const QRCode = (await import('qrcode')).default;
        qr = await QRCode.toDataURL(data.payload, { width: 720, margin: 1, color: { dark: '#11182b', light: '#ffffff' } });
      } catch { /* payload text still shown */ }
      setGym((g) => ({ ...g, ...data, qr, busy: false, error: '' }));
    } catch (e) {
      setGym((g) => ({ ...g, busy: false, error: errMsg(e, 'Could not load the gym QR') }));
    }
  }, []);
  const saveGymLocation = useCallback(async (lat, lng, radiusM) => {
    const { data } = await api.put('/attendance/gym-location', { lat, lng, radiusM });
    setGym((g) => ({ ...g, locationSet: true, lat: data.lat, lng: data.lng, radiusM: data.radiusM }));
  }, []);
  const setLocationHere = useCallback(() => {
    if (!navigator.geolocation) { toast('Location is not available on this phone'); return; }
    setGym((g) => ({ ...g, locBusy: true, error: '' }));
    navigator.geolocation.getCurrentPosition(async (pos) => {
      try {
        await saveGymLocation(pos.coords.latitude, pos.coords.longitude, gym.radiusM || 150);
        toast('Gym location set');
      } catch (e) {
        setGym((g) => ({ ...g, error: errMsg(e, 'Could not save gym location') }));
      } finally {
        setGym((g) => ({ ...g, locBusy: false }));
      }
    }, (err) => {
      setGym((g) => ({ ...g, locBusy: false }));
      toast(err?.code === 1 ? 'Location permission denied — allow it and try again' : 'Could not get location — try near the entrance');
    }, { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 });
  }, [gym.radiusM, saveGymLocation]);
  const pickRadius = useCallback(async (radiusM) => {
    setGym((g) => ({ ...g, radiusM }));
    if (gym.locationSet && gym.lat !== null && gym.lng !== null) {
      try { await saveGymLocation(gym.lat, gym.lng, radiusM); toast(`Check-in radius ${radiusM} m`); }
      catch (e) { toast(errMsg(e, 'Could not save radius')); }
    }
  }, [gym.locationSet, gym.lat, gym.lng, saveGymLocation]);

  useEffect(() => {
    if (sub !== 'deskqr') { clearTimeout(deskTimer.current); return undefined; }
    loadGym();
    loadDesk();
    const tick = setInterval(
      () => setDesk((d) => ({ ...d, secs: Math.max(0, d.secs - 1) })), 1000
    );
    return () => { clearInterval(tick); clearTimeout(deskTimer.current); };
  }, [sub, loadDesk]);

  /* ---------- shared rows ---------- */
  const memberRow = (s, i, extra) => (
    <button key={s._id} type="button" className="listrow"
      onClick={() => setSheet({ kind: 'member', student: s })}>
      <span className={`ini ${accentFor(i)}`}>{initials(s.name)}</span>
      <span className="grow">
        <b>{s.name}</b>
        <span>{memberIdOf(s)} · {planNameOf(s)} · expires {fmtD(s.subscriptionEnd)}</span>
      </span>
      {extra || <Pill>{dueFor(s) > 0 && statusOf(s) === 'Active' ? 'Dues' : statusOf(s)}</Pill>}
    </button>
  );
  const payRow = (p, i) => (
    <div key={p._id || i} className="listrow">
      <span className={`ini ${accentFor(i)}`}>{initials(p.student?.name || '?')}</span>
      <span className="grow">
        <b>{p.student?.name || 'Deleted member'}</b>
        <span>{p.student?.classPlan?.name || PLAN_LABELS[p.student?.plan] || 'Fee'} · {cap(p.method)} · {relDay(p.paidAt)}</span>
      </span>
      <span className="amt" style={{ color: 'var(--green)' }}>+{money(p.amount)}</span>
    </div>
  );
  const genericRow = (title, subText, right, icon, i = 0) => (
    <div className="listrow" key={`${title}-${i}`}>
      <span className={`ini ${accentFor(i)}`}>{icon ? <Ic n={icon} /> : initials(title)}</span>
      <span className="grow"><b>{title}</b><span>{subText}</span></span>
      {right || null}
    </div>
  );
  const subHead = (title, subText) => (
    <div className="backrow">
      <button type="button" className="iconbtn" onClick={() => go('more')} aria-label="Back"><Ic n="back" /></button>
      <div><h2>{title}</h2><div className="gym muted small">{subText}</div></div>
    </div>
  );
  const emptyCard = (text) => <div className="card"><div className="empty">{text}</div></div>;
  const loadingCard = () => (
    <div className="card" aria-busy="true" aria-label="Loading">
      <div className="skl">{[0, 1, 2].map((i) => (
        <div className="skl-row" key={i}><span className="skl-tile" />
          <span className="skl-lines"><span className="skl-line" style={{ display: 'block', width: '62%' }} />
            <span className="skl-line" style={{ display: 'block', width: '42%' }} /></span></div>
      ))}</div>
    </div>
  );

  /* ---------- screens ---------- */
  function renderHome() {
    const hour = new Date().getHours();
    const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
    const firstName = (user?.name || 'Admin').split(' ')[0];
    const role = cap(user?.role || 'admin');
    return (
      <section className="screen on">
        <div className="head">
          <div className="avatar">{initials(user?.name || 'A')}</div>
          <div className="grow"><h2>{greeting}, {firstName}</h2><div className="gym">{gymName} · {role}</div></div>
          <button type="button" className="iconbtn" onClick={() => openSub('enquiries')} aria-label="Notifications">
            <Ic n="bell" />
            {newEnquiries > 0 && <span className="badge">{newEnquiries}</span>}
          </button>
        </div>
        {core.error && <div className="expnote"><b>Couldn’t refresh:</b> {core.error}</div>}
        <AdminInstallHint />
        <div className="stats">
          <button type="button" className="stat" onClick={() => go('members')}>
            <span className="ic a-amber"><Ic n="users" /></span>
            <b>{summary?.students?.active ?? '—'}</b><span>Active members</span>
            <em className="up">{summary?.students?.total ?? 0} total members</em>
          </button>
          <button type="button" className="stat" onClick={() => openSub('attendance')}>
            <span className="ic a-green"><Ic n="check" /></span>
            <b>{summary?.attendance?.daily ?? '—'}</b><span>Today&apos;s check-ins</span>
            <em className="up">{summary?.attendance?.insideNow ?? 0} in gym now</em>
          </button>
          <button type="button" className="stat" onClick={() => go('payments')}>
            <span className="ic a-sky"><Ic n="card" /></span>
            <b>{summary ? moneyShort(summary.money?.collectedThisMonth || 0, currency) : '—'}</b>
            <span>Collection · {monthName}</span>
            <em className="up">{summary?.money?.paymentsThisMonth ?? 0} payments</em>
          </button>
          <button type="button" className="stat" onClick={() => go('payments')}>
            <span className="ic a-coral"><Ic n="wallet" /></span>
            <b>{summary ? money(summary.money?.pendingThisMonth || 0) : '—'}</b>
            <span>Dues pending · {summary?.collection?.studentsDue ?? duesList.length} members</span>
            <em className="warn">Send reminders →</em>
          </button>
        </div>
        <div className="sec"><h3>Quick actions</h3></div>
        <div className="qa-grid">
          <button type="button" className="qa" onClick={() => setSheet({ kind: 'addmember' })}>
            <span className="ic a-amber"><Ic n="userplus" /></span>Add member
          </button>
          <button type="button" className="qa" onClick={() => openCollect(null)}>
            <span className="ic a-green"><Ic n="wallet" /></span>Collect fee
          </button>
          <button type="button" className="qa" onClick={() => openSub('attendance')}>
            <span className="ic a-sky"><Ic n="scan" /></span>Attendance
          </button>
          <button type="button" className="qa" onClick={() => openSub('enquiries')}>
            <span className="ic a-violet"><Ic n="inbox" /></span>Enquiries
            {newEnquiries > 0 && <span className="badge">{newEnquiries}</span>}
          </button>
        </div>
        <button type="button" className="qrbanner" onClick={() => openSub('deskqr')}>
          <span className="ic a-amber" style={{ width: 48, height: 48, borderRadius: 16, display: 'grid', placeItems: 'center' }}><Ic n="qr" /></span>
          <span className="grow"><b>Gym QR check-in</b>
            <span>Print the QR poster — members scan + location confirms they are at the gym.</span></span>
          <Ic n="chev" s={18} />
        </button>
        <div className="sec"><h3>Notices</h3>
          <button type="button" onClick={() => setSheet({ kind: 'notice' })}>+ Add notice</button></div>
        <div className="card">
          {activeNotices.length ? (
            <button type="button" className="listrow" onClick={() => openSub('notices')}>
              <span className="ini a-violet"><Ic n="bell" /></span>
              <span className="grow"><b>{activeNotices[0].title}</b>
                <span className="clamp">{activeNotices[0].message}</span></span>
              <span className="pill p-amber">{countdown(activeNotices[0].expiresAt).replace('Auto-deletes ', '')}</span>
            </button>
          ) : (
            <button type="button" className="listrow" onClick={() => setSheet({ kind: 'notice' })}>
              <span className="ini a-violet"><Ic n="bell" /></span>
              <span className="grow"><b>No active notices</b>
                <span>Tap to post an announcement for members</span></span>
              <Ic n="chev" s={18} />
            </button>
          )}
        </div>
        <div className="sec"><h3>Expiring soon</h3>
          <button type="button" onClick={() => go('members')}>View all</button></div>
        {core.loading ? loadingCard() : expiringSoon.length ? (
          <div className="card">
            {expiringSoon.slice(0, 3).map((s, i) => memberRow(s, i,
              <Pill>{statusOf(s) === 'Expired' ? 'Expired' : 'Expiring'}</Pill>))}
          </div>
        ) : emptyCard('Nothing expiring soon — every active member has a healthy runway.')}
        <div className="sec"><h3>Recent payments</h3>
          <button type="button" onClick={() => go('payments')}>View all</button></div>
        {core.loading ? loadingCard() : payments.length ? (
          <div className="card">{payments.slice(0, 3).map(payRow)}</div>
        ) : emptyCard('No payments recorded yet.')}
      </section>
    );
  }

  function renderMembers() {
    return (
      <section className="screen on">
        <div className="pagehead"><h2>Members</h2>
          <p>{summary?.students?.active ?? students.filter((s) => s.status === 'active').length} active · search by name, phone or member ID</p></div>
        <div className="search"><Ic n="search" />
          <input className="input" placeholder="Search name, phone or member ID…"
            value={memberQ} onChange={(e) => setMemberQ(e.target.value)} autoComplete="off" /></div>
        <div className="chips">
          {['All', 'Active', 'Expired', 'Dues'].map((c) => (
            <button key={c} type="button" className={`chip${memberChip === c ? ' on' : ''}`}
              onClick={() => setMemberChip(c)}>{c}</button>
          ))}
        </div>
        {core.loading && !students.length ? loadingCard() : memberRows.length ? (
          <div className="card">{memberRows.map((s, i) => memberRow(s, i))}</div>
        ) : (
          <div className="card"><div className="empty">
            No members match{memberQ ? ` “${memberQ}”` : ''}.<br />Try a name, phone or member ID.
          </div></div>
        )}
        <button type="button" className="btn" style={{ marginTop: 16 }}
          onClick={() => setSheet({ kind: 'addmember' })}>+ Add member</button>
      </section>
    );
  }

  function renderPayments() {
    const collected = summary?.money?.collectedThisMonth
      ?? monthPayments.reduce((sum, p) => sum + (p.amount || 0), 0);
    return (
      <section className="screen on">
        <div className="pagehead"><h2>Payments</h2>
          <p>Fees, dues and collections for {gymName}</p></div>
        <div className="summary">
          <span className="small muted">Collected in {monthName}</span>
          <div className="big">{money(collected)}</div>
          <span className="small muted">
            UPI {moneyShort(methodTotals.upi, currency)} · Cash {moneyShort(methodTotals.cash, currency)} · Card {moneyShort(methodTotals.card, currency)}
            {methodTotals.other > 0 ? ` · Other ${moneyShort(methodTotals.other, currency)}` : ''}
          </span>
        </div>
        <div className="mini">
          <div className="stat"><b>{money(summary?.money?.pendingThisMonth ?? duesList.reduce((s, x) => s + dueFor(x), 0))}</b>
            <span>Dues pending · {summary?.collection?.studentsDue ?? duesList.length} members</span></div>
          <div className="stat"><b>{money(todayPayments.reduce((s, p) => s + (p.amount || 0), 0))}</b>
            <span>Collected today · {todayPayments.length} payments</span></div>
        </div>
        <div className="sec"><h3>Dues to collect</h3>
          <button type="button" onClick={() => openSub('reminders')}>Remind all</button></div>
        {core.loading ? loadingCard() : duesList.length ? (
          <div className="card">
            {duesList.map((s, i) => (
              <div className="listrow" key={s._id}>
                <span className={`ini ${accentFor(i)}`}>{initials(s.name)}</span>
                <span className="grow"><b>{s.name}</b>
                  <span>{memberIdOf(s)} · {planNameOf(s)} · expires {fmtD(s.subscriptionEnd)}</span></span>
                <span style={{ textAlign: 'right' }}>
                  <span className="amt">{money(dueFor(s))}</span><br />
                  <button type="button" className="link" style={{ padding: '4px 0' }}
                    onClick={() => openCollect(s)}>Collect</button>
                </span>
              </div>
            ))}
          </div>
        ) : emptyCard('No dues pending this month. 🎉')}
        <div className="sec"><h3>Recent transactions</h3></div>
        {core.loading ? loadingCard() : payments.length ? (
          <div className="card">{payments.slice(0, 20).map(payRow)}</div>
        ) : emptyCard('No transactions yet.')}
        <button type="button" className="btn" style={{ marginTop: 16 }} onClick={() => openCollect(null)}>
          + Record fee
        </button>
      </section>
    );
  }

  function renderMore() {
    const modules = [
      ['enquiries', 'inbox', 'a-violet', 'Enquiries', 'Free-trial leads', newEnquiries || ''],
      ['notices', 'bell', 'a-violet', 'Notices', 'Announcements & offers', activeNotices.length || ''],
      ['deskqr', 'qr', 'a-amber', 'Gym QR (print)', 'Poster + GPS check-in', ''],
      ['attendance', 'check', 'a-green', 'Attendance', 'Today’s roster', ''],
      ['plans', 'card', 'a-sky', 'Fees & Plans', 'Plans + add-ons', ''],
      ['discounts', 'tag', 'a-coral', 'Discounts', 'Offers & coupons', ''],
      ['diet', 'bowl', 'a-green', 'Diet Plans', 'Member meal plans', ''],
      ['reminders', 'send', 'a-amber', 'Reminders', 'WhatsApp / SMS dues', ''],
      ['team', 'shield', 'a-violet', 'Team & Staff', 'Roles & access', ''],
      ...(isSuperAdmin ? [['workspaces', 'building', 'a-sky', 'Workspaces', 'Client gyms', '']] : []),
      ['landing', 'globe', 'a-green', 'Landing Page', 'Workspace website', ''],
      ['audit', 'list', 'a-coral', 'Audit Logs', 'Admin activity', ''],
      ['settings', 'gear', 'a-amber', 'Settings', 'Branding & timings', ''],
    ];
    return (
      <section className="screen on">
        <div className="pagehead"><h2>More</h2>
          <p>All Feasy admin modules for {gymName}</p></div>
        <div className="tiles">
          {modules.map(([key, icon, acc, title, subText, badge]) => (
            <button key={key} type="button" className="tile" onClick={() => openSub(key)}>
              {badge ? <span className="badge">{badge}</span> : null}
              <span className={`ic ${acc}`}><Ic n={icon} /></span>
              <b>{title}</b><span>{subText}</span>
            </button>
          ))}
          {isSuperAdmin && (
            <button type="button" className="tile" onClick={() => setSheet({ kind: 'register' })}>
              <span className="ic a-violet"><Ic n="building" /></span>
              <b>Register Workspace</b><span>Provision a new client gym</span>
            </button>
          )}
          <button type="button" className="tile" onClick={() => openSub('reports')}>
            <span className="ic a-sky"><Ic n="chart" /></span>
            <b>Reports</b><span>Collections &amp; growth</span>
          </button>
        </div>
        <button type="button" className="btn danger" style={{ marginTop: 20 }}
          onClick={() => { closeSheet(); logout(); setTab('home'); setSub(null); toast('Logged out of admin panel'); }}>
          Log out
        </button>
        <p className="small muted" style={{ textAlign: 'center', marginTop: 16 }}>
          Feasy Admin · {gymName} workspace
        </p>
      </section>
    );
  }

  /* ---------- sub screens ---------- */
  function renderSub() {
    const d = subData;
    if (sub === 'notices') {
      return (
        <section className="screen on">
          {subHead('Notices', 'Announcements shown in the member app')}
          <button type="button" className="btn" onClick={() => setSheet({ kind: 'notice' })}>+ Add notice</button>
          <p className="small muted" style={{ lineHeight: 1.6, margin: '14px 2px' }}>
            Every notice needs an expiry. It <b style={{ color: 'var(--amber2)' }}>auto-deletes</b> after
            expiry and disappears from the member app — no manual cleanup.
          </p>
          {activeNotices.length ? (
            <div className="card">
              {activeNotices.map((n) => (
                <div className="notice" key={n._id}>
                  <div className="row" style={{ alignItems: 'flex-start' }}>
                    <span className="ini a-violet"><Ic n="bell" /></span>
                    <div className="grow"><b>{n.title}</b>
                      <span className="meta">{!n.audience || n.audience === 'all' ? 'All members' : n.audience} · Posted {fmtD(n.createdAt)}</span></div>
                    <button type="button" className="delbtn" onClick={() => deleteNotice(n)} aria-label="Delete notice">
                      <Ic n="trash" s={19} />
                    </button>
                  </div>
                  <p>{n.message}</p>
                  <div className="pillrow">
                    <span className="pill p-amber">{countdown(n.expiresAt)}</span>
                    <span className="pill p-sky">Expires {fmtDT(n.expiresAt)}</span>
                  </div>
                </div>
              ))}
            </div>
          ) : emptyCard('No active notices. Post one — it will show in the member app until it expires.')}
        </section>
      );
    }
    if (sub === 'enquiries') {
      const statusLabel = { new: 'New', contacted: 'Contacted', converted: 'Joined', closed: 'Closed' };
      const first = enquiries[0];
      return (
        <section className="screen on">
          {subHead('Enquiries', 'Free-trial leads from your landing page')}
          {enquiries.length ? (
            <div className="card">
              {enquiries.map((e, i) => genericRow(
                e.name,
                `${e.goal || 'Enquiry'} · ${relDay(e.createdAt)} · ${e.date || ''} ${e.time || ''} · ${cap(e.source || 'landing')}`,
                <Pill>{statusLabel[e.status] || cap(e.status)}</Pill>, null, i
              ))}
            </div>
          ) : emptyCard('No enquiries yet — leads from your landing page will appear here.')}
          {first && (
            <div className="btnrow">
              <a className="btn" style={{ display: 'grid', placeItems: 'center' }}
                href={`tel:+${waNumber(first.mobile)}`}>Call lead</a>
              <a className="btn ghost" style={{ display: 'grid', placeItems: 'center' }}
                href={`https://wa.me/${waNumber(first.mobile)}?text=${encodeURIComponent(`Hi ${first.name.split(' ')[0]}, thanks for your enquiry at ${gymName}! When would you like to come for your free trial?`)}`}
                target="_blank" rel="noreferrer">WhatsApp</a>
            </div>
          )}
          <button type="button" className="btn ghost" style={{ marginTop: 10 }}
            onClick={() => setSheet({ kind: 'enquiry' })}>+ Log new enquiry</button>
        </section>
      );
    }
    if (sub === 'deskqr') {
      return (
        <section className="screen on">
          {subHead('Gym QR (print)', 'Print this poster at the entrance — no screen needed')}
          <div className="gym-poster">
            <div className="gym-poster-name">{gym.gymName || gymName}</div>
            {gym.qr
              ? <img src={gym.qr} alt="Gym check-in QR code" />
              : <div className="empty" style={{ color: '#7482a3' }}>{gym.busy ? 'Loading gym QR…' : 'QR unavailable'}</div>}
            <div className="gym-poster-title">Scan to check in</div>
            <div className="gym-poster-sub">Open the member app → Scan QR → point at this code</div>
          </div>
          {gym.error && <div className="expnote"><b>Gym QR:</b> {gym.error}</div>}
          <button type="button" className="btn" disabled={!gym.qr} onClick={() => window.print()}>
            Print poster
          </button>
          <div className="sec"><h3>Gym location</h3></div>
          <div className="card" style={{ padding: 16 }}>
            <p className="small muted" style={{ lineHeight: 1.6, marginBottom: 12 }}>
              {gym.locationSet
                ? <>Location set ✓ — members must be within <b>{gym.radiusM} m</b> of the gym to check in with the poster.</>
                : 'Not set yet. Stand at the gym entrance and tap below — until then poster check-in stays off.'}
            </p>
            <div className="chips" style={{ marginBottom: 12 }}>
              {[100, 150, 250].map((r) => (
                <button key={r} type="button" className={`chip ${gym.radiusM === r ? 'on' : ''}`}
                  onClick={() => pickRadius(r)}>{r} m</button>
              ))}
            </div>
            <button type="button" className="btn ghost" disabled={gym.locBusy} onClick={setLocationHere}>
              {gym.locBusy ? 'Getting location…' : gym.locationSet ? 'Update gym location (I am at the gym)' : 'Set gym location (I am at the gym)'}
            </button>
          </div>
          <div className="sec"><h3>Rotating desk QR</h3></div>
          <p className="small muted" style={{ lineHeight: 1.6, margin: '0 2px 12px' }}>
            Optional, if a screen is ever available at reception. Refreshes in <b>{desk.secs}s</b> — no GPS needed for this one.
          </p>
          <div className="qrbox" style={{ width: 190 }}>
            {desk.qr
              ? <img src={desk.qr} alt="Rotating desk QR code" />
              : <div className="empty" style={{ color: '#7482a3' }}>{desk.busy ? 'Loading…' : 'QR unavailable'}</div>}
          </div>
          {desk.error && <div className="expnote"><b>Desk QR:</b> {desk.error}</div>}
        </section>
      );
    }
    if (sub === 'attendance') {
      const records = d.attendance || [];
      const inside = records.filter((r) => !r.checkOut).length;
      const activeCount = summary?.students?.active ?? students.filter((s) => s.status === 'active').length;
      const markPresent = async () => {
        const q = attForm.q.trim();
        if (!q) { toast('Enter a member ID, phone or barcode first'); return; }
        setAttForm((f) => ({ ...f, busy: true }));
        try {
          const res = await AttendanceAPI.scan({ code: q, method: 'barcode' });
          toast(res.action === 'checked_out'
            ? `${res.student?.name || 'Member'} checked out`
            : `${res.student?.name || 'Member'} marked present`);
          setAttForm({ q: '', busy: false });
          loadSub('attendance'); refreshCore();
        } catch (e) {
          toast(errMsg(e, 'No member found for that ID / phone / barcode'));
          setAttForm((f) => ({ ...f, busy: false }));
        }
      };
      return (
        <section className="screen on">
          {subHead('Attendance', new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }))}
          <div className="mini">
            <div className="stat"><span className="ic a-green"><Ic n="check" /></span>
              <b>{records.length} present</b><span>{inside} in gym now</span></div>
            <div className="stat"><span className="ic a-coral"><Ic n="alert" /></span>
              <b>{Math.max(0, activeCount - records.length)} absent</b><span>Of {activeCount} active members</span></div>
          </div>
          <div className="sec"><h3>Mark attendance</h3></div>
          <div className="search"><Ic n="search" />
            <input className="input" placeholder="Member ID, phone or barcode…"
              value={attForm.q} onChange={(e) => setAttForm((f) => ({ ...f, q: e.target.value }))}
              autoComplete="off" /></div>
          <button type="button" className="btn" disabled={attForm.busy} onClick={markPresent}>
            {attForm.busy ? 'Marking…' : 'Mark present'}
          </button>
          <div className="sec"><h3>Live check-in feed</h3>
            <button type="button" onClick={() => { loadSub('attendance'); toast('Feed refreshed'); }}>Refresh</button></div>
          {d.loading && !records.length ? loadingCard() : records.length ? (
            <div className="card">
              {records.map((r, i) => genericRow(
                r.studentId?.name || r.student?.name || 'Member',
                `${memberIdOf(r.studentId || r.student || {})} · In ${timeOf(r.checkIn)}${r.checkOut ? ` · Out ${timeOf(r.checkOut)}` : ''}`,
                <Pill>{r.checkOut ? 'Done' : 'In gym'}</Pill>, null, i
              ))}
            </div>
          ) : emptyCard('No check-ins yet today.')}
          <button type="button" className="btn ghost" style={{ marginTop: 16 }}
            onClick={() => navigate('/attendance')}>Open full attendance station</button>
        </section>
      );
    }
    if (sub === 'plans') {
      const cls = d.planClasses || [];
      const subs = d.planSubjects || [];
      return (
        <section className="screen on">
          {subHead('Fees & Plans', 'Membership tiers and add-ons')}
          {d.loading && !cls.length ? loadingCard() : (
            <div className="card">
              {cls.map((c, i) => genericRow(c.name, `${money(c.baseMonthlyFee)} / month · base fee`,
                <Pill>Active</Pill>, 'card', i))}
              {subs.map((s, i) => genericRow(s.name,
                `${money(s.addOnFee)} / month${s.classPlan?.name ? ` · ${s.classPlan.name}` : ''}`,
                <span className="pill p-violet">Add-on</span>, 'plus', cls.length + i))}
              {!cls.length && !subs.length && <div className="empty">No plans yet — add your first plan below.</div>}
            </div>
          )}
          <button type="button" className="btn" style={{ marginTop: 16 }}
            onClick={() => setSheet({ kind: 'plan' })}>+ Add plan</button>
          <button type="button" className="btn ghost" style={{ marginTop: 10 }}
            onClick={() => navigate('/fees')}>Edit plans &amp; add-ons (full screen)</button>
        </section>
      );
    }
    if (sub === 'discounts') {
      const list = d.discounts || [];
      return (
        <section className="screen on">
          {subHead('Discounts', 'Offers applied at billing')}
          {d.loading && !list.length ? loadingCard() : list.length ? (
            <div className="card">
              {list.map((c, i) => (
                <div className="listrow" key={c._id}>
                  <span className={`ini ${accentFor(i)}`}><Ic n="tag" /></span>
                  <span className="grow"><b>{c.code}</b>
                    <span>{c.discountType === 'percentage' ? `${c.value}% off` : `${money(c.value)} off`}
                      {c.description ? ` · ${c.description}` : ''} · used {c.usageCount || 0}{c.usageLimit ? `/${c.usageLimit}` : ''}</span></span>
                  <button type="button" className={`pill ${c.isActive ? 'p-green' : 'p-coral'}`}
                    onClick={async () => {
                      try { await DiscountsAPI.toggle(c._id); loadSub('discounts'); }
                      catch (e) { toast(errMsg(e, 'Could not update discount')); }
                    }}>{c.isActive ? 'Live' : 'Off'}</button>
                </div>
              ))}
            </div>
          ) : emptyCard('No discount codes yet.')}
          <button type="button" className="btn" style={{ marginTop: 16 }}
            onClick={() => setSheet({ kind: 'discount' })}>+ Create discount</button>
        </section>
      );
    }
    if (sub === 'diet') {
      const withDiet = students.filter((s) => s.dietPlan?.details || s.dietPlan?.pdfUrl);
      const byTitle = {};
      withDiet.forEach((s) => {
        const t = s.dietPlan.title || 'Assigned diet plan';
        byTitle[t] = (byTitle[t] || 0) + 1;
      });
      const q = dietForm.q.trim().toLowerCase();
      const results = students.filter((s) => !q || s.name.toLowerCase().includes(q)
        || digits(s.parentPhone).includes(digits(q))).slice(0, 8);
      const sel = students.find((s) => String(s._id) === String(dietForm.studentId));
      return (
        <section className="screen on">
          {subHead('Diet Plans', 'Assigned to members in the member app')}
          <div className="card">
            {Object.entries(byTitle).map(([title, count], i) => genericRow(
              title, `${count} member${count === 1 ? '' : 's'}`, <Pill>Active</Pill>, 'bowl', i
            ))}
            {!withDiet.length && <div className="empty">No diet plans assigned yet.</div>}
          </div>
          <div className="sec"><h3>Assign to member</h3></div>
          <div className="search"><Ic n="search" />
            <input className="input" placeholder="Search member name or phone…"
              value={dietForm.q}
              onChange={(e) => setDietForm((f) => ({ ...f, q: e.target.value, studentId: '' }))}
              autoComplete="off" /></div>
          {!sel && q && (
            <div className="card" style={{ marginBottom: 14 }}>
              {results.length ? results.map((s, i) => (
                <button key={s._id} type="button" className="studentrow"
                  onClick={() => setDietForm((f) => ({
                    ...f, studentId: s._id, q: s.name,
                    title: s.dietPlan?.title || f.title,
                    caloriesTarget: s.dietPlan?.caloriesTarget || f.caloriesTarget,
                    details: s.dietPlan?.details || f.details,
                  }))}>
                  <span className={`ini ${accentFor(i)}`}>{initials(s.name)}</span>
                  <span className="grow"><b>{s.name}</b><span>{memberIdOf(s)} · {s.parentPhone}</span></span>
                  {s.dietPlan?.title ? <Pill>Active</Pill> : null}
                </button>
              )) : <div className="empty">No member matches “{dietForm.q}”.</div>}
            </div>
          )}
          <div className="field"><label htmlFor="diet-title">Plan title</label>
            <input id="diet-title" className="input" placeholder="e.g. Muscle Gain · 2,800 kcal"
              value={dietForm.title} onChange={(e) => setDietForm((f) => ({ ...f, title: e.target.value }))} /></div>
          <div className="field"><label htmlFor="diet-cal">Calories target</label>
            <input id="diet-cal" className="input" inputMode="numeric" placeholder="e.g. 2800"
              value={dietForm.caloriesTarget}
              onChange={(e) => setDietForm((f) => ({ ...f, caloriesTarget: e.target.value }))} /></div>
          <div className="field"><label htmlFor="diet-details">Meal plan</label>
            <textarea id="diet-details" className="input" placeholder="Breakfast, lunch, dinner…"
              value={dietForm.details}
              onChange={(e) => setDietForm((f) => ({ ...f, details: e.target.value }))} /></div>
          <button type="button" className="btn" disabled={!sel || dietForm.busy}
            onClick={async () => {
              setDietForm((f) => ({ ...f, busy: true }));
              try {
                await DietAPI.updateStudent(sel._id, {
                  title: dietForm.title.trim() || 'Diet Plan',
                  caloriesTarget: Number(dietForm.caloriesTarget) || 0,
                  details: dietForm.details,
                });
                toast(`Diet plan assigned to ${sel.name.split(' ')[0]}`);
                refreshCore();
              } catch (e) { toast(errMsg(e, 'Could not assign diet plan')); }
              setDietForm((f) => ({ ...f, busy: false }));
            }}>
            {sel ? `Assign plan to ${sel.name.split(' ')[0]}` : 'Select a member to assign'}
          </button>
          <button type="button" className="btn ghost" style={{ marginTop: 10 }}
            onClick={() => navigate('/diet-plans')}>Bulk upload &amp; templates (full screen)</button>
        </section>
      );
    }
    if (sub === 'reminders') {
      const list = d.reminderList || [];
      const logs = d.reminderLogs || [];
      const send = async (channel, targets) => {
        if (!targets.length) { toast('No members to remind right now'); return; }
        setReminderForm({ channel, busy: true });
        try {
          const res = await RemindersAPI.send({
            studentIds: targets.map((s) => s._id), channel,
            template: settings?.reminderTemplate || undefined,
          });
          const parts = Object.entries(res.summary || {}).map(([k, v]) => `${v} ${k}`);
          toast(`Reminders: ${parts.join(', ') || 'done'}`);
          loadSub('reminders');
        } catch (e) { toast(errMsg(e, 'Could not send reminders')); }
        setReminderForm((f) => ({ ...f, busy: false }));
      };
      return (
        <section className="screen on">
          {subHead('Reminders', 'Fee dues & expiry nudges')}
          <div className="card">
            {genericRow(`${duesList.length} members with dues`,
              `${money(duesList.reduce((s, x) => s + dueFor(x), 0))} pending · template ready`,
              <Pill>Due</Pill>, 'send', 0)}
            {genericRow(`${list.length} expiring in 7 days`, 'Renewal reminders ready to send',
              <span className="pill p-sky">Expiry</span>, 'clock', 1)}
            {logs[0] && genericRow('Last reminder',
              `${relDay(logs[0].sentAt)} · ${logs[0].student?.name || 'Member'} · ${logs[0].status}`,
              <Pill>Done</Pill>, 'check', 2)}
          </div>
          <div className="btnrow">
            <button type="button" className="btn" disabled={reminderForm.busy}
              onClick={() => send('whatsapp', [...duesList, ...list.filter((s) => !duesList.some((x) => x._id === s._id))])}>
              Send WhatsApp
            </button>
            <button type="button" className="btn ghost" disabled={reminderForm.busy}
              onClick={() => send('sms', [...duesList, ...list.filter((s) => !duesList.some((x) => x._id === s._id))])}>
              Send SMS
            </button>
          </div>
          <div className="sec"><h3>Expiring in 7 days</h3></div>
          {list.length ? <div className="card">{list.map((s, i) => memberRow(s, i))}</div>
            : emptyCard('Nobody expiring in the next 7 days.')}
          <div className="sec"><h3>Recent reminders</h3></div>
          {logs.length ? (
            <div className="card">
              {logs.slice(0, 10).map((l, i) => genericRow(
                l.student?.name || 'Member',
                `${cap(l.channel)} · ${relDay(l.sentAt)} · ${(l.message || '').slice(0, 60)}`,
                <Pill>{l.status === 'sent' ? 'Done' : cap(l.status)}</Pill>, 'send', i
              ))}
            </div>
          ) : emptyCard('No reminders sent yet.')}
        </section>
      );
    }
    return renderSub2();
  }

  function renderSub2() {
    const d = subData;
    if (sub === 'team') {
      const team = d.team || [];
      const canManage = user?.role === 'owner' || user?.role === 'admin' || isSuperAdmin;
      return (
        <section className="screen on">
          {subHead('Team & Staff', 'Who can access this workspace')}
          {d.loading && !team.length ? loadingCard() : team.length ? (
            <div className="card">
              {team.map((u, i) => genericRow(u.name,
                `${u.email}${u.phone ? ` · ${u.phone}` : ''} · ${u.status || 'active'}`,
                <Pill>{cap(u.role)}</Pill>, null, i))}
            </div>
          ) : emptyCard('No team members found.')}
          {canManage && (
            <button type="button" className="btn" style={{ marginTop: 16 }}
              onClick={() => setSheet({ kind: 'team' })}>+ Invite staff</button>
          )}
          <button type="button" className="btn ghost" style={{ marginTop: 10 }}
            onClick={() => navigate('/team')}>Manage roles (full screen)</button>
        </section>
      );
    }
    if (sub === 'workspaces') {
      const list = d.workspaces || [];
      return (
        <section className="screen on">
          {subHead('Workspaces', 'Client gyms on Feasy (superadmin)')}
          {d.loading && !list.length ? loadingCard() : list.length ? (
            <div className="card">
              {list.map((ws, i) => genericRow(ws.name,
                `${ws.slug} · ${cap(ws.businessType || 'gym')}${ws.owner?.email ? ` · ${ws.owner.email}` : ''}`,
                String(ws._id) === String(tenant?.id) ? <Pill>Current</Pill>
                  : <Pill>{cap(ws.status || 'Active')}</Pill>, 'building', i))}
            </div>
          ) : emptyCard('No workspaces found.')}
          <button type="button" className="btn" style={{ marginTop: 16 }}
            onClick={() => setSheet({ kind: 'register' })}>+ Register workspace</button>
          <button type="button" className="btn ghost" style={{ marginTop: 10 }}
            onClick={() => navigate('/workspaces')}>Manage workspaces (full screen)</button>
        </section>
      );
    }
    if (sub === 'landing') {
      const slug = tenant?.slug;
      const url = slug ? `${MAIN_ORIGIN}/w/${slug}` : MAIN_ORIGIN;
      const weekAgo = Date.now() - 7 * 864e5;
      const weekEnquiries = enquiries.filter((e) => new Date(e.createdAt).getTime() >= weekAgo).length;
      return (
        <section className="screen on">
          {subHead('Landing Page', 'Your public workspace website')}
          <div className="summary">
            <span className="small muted">Workspace website</span>
            <div style={{ fontFamily: "'Space Grotesk',Inter,sans-serif", fontSize: 19, fontWeight: 700, margin: '6px 0', overflowWrap: 'anywhere' }}>
              {url.replace(/^https?:\/\//, '')}
            </div>
            <span className="small muted">Free-trial form feeds the Enquiries inbox · Member Login button included</span>
          </div>
          <div className="card">
            {genericRow('Enquiries this week', `${weekEnquiries} leads · ${newEnquiries} new`,
              <Pill>Live</Pill>, 'inbox', 0)}
            {genericRow('Member app (PWA)', 'Installable · PIN login · QR check-in',
              <Pill>Live</Pill>, 'phone', 1)}
          </div>
          <div className="btnrow">
            <a className="btn" style={{ display: 'grid', placeItems: 'center' }}
              href={url} target="_blank" rel="noreferrer">Preview site</a>
            <button type="button" className="btn ghost" onClick={async () => {
              try { await navigator.clipboard.writeText(url); toast('Landing link copied'); }
              catch { toast(url); }
            }}>Copy link</button>
          </div>
        </section>
      );
    }
    if (sub === 'audit') {
      const logs = d.audit || [];
      return (
        <section className="screen on">
          {subHead('Audit Logs', 'Every admin action, recorded')}
          {d.loading && !logs.length ? loadingCard() : logs.length ? (
            <div className="card">
              {logs.slice(0, 30).map((l, i) => genericRow(
                l.description || l.action,
                `${l.userName || 'System'} · ${l.entityType || ''} · ${fmtDT(l.createdAt)}`,
                null, 'list', i
              ))}
            </div>
          ) : emptyCard('No audit records found.')}
          <button type="button" className="btn ghost" style={{ marginTop: 16 }}
            onClick={() => navigate('/audit-logs')}>Filter audit logs (full screen)</button>
        </section>
      );
    }
    if (sub === 'settings') {
      const set = (k) => (e) => setSettingsForm((f) => ({ ...f, [k]: e.target.value }));
      return (
        <section className="screen on">
          {subHead('Settings', 'Branding, contact & timings')}
          <div className="field"><label htmlFor="set-name">Gym name</label>
            <input id="set-name" className="input" value={settingsForm.instituteName} onChange={set('instituteName')} /></div>
          <div className="field"><label htmlFor="set-phone">Contact / WhatsApp</label>
            <input id="set-phone" className="input" inputMode="tel" placeholder="+91 …"
              value={settingsForm.contactPhone} onChange={set('contactPhone')} /></div>
          <div className="field"><label htmlFor="set-email">Contact email</label>
            <input id="set-email" className="input" type="email"
              value={settingsForm.contactEmail} onChange={set('contactEmail')} /></div>
          <div className="field"><label htmlFor="set-address">Address</label>
            <input id="set-address" className="input" value={settingsForm.address} onChange={set('address')} /></div>
          <div className="field"><label htmlFor="set-currency">Currency</label>
            <select id="set-currency" className="input" value={settingsForm.currency} onChange={set('currency')}>
              <option value="INR">₹ Indian Rupee</option><option value="USD">$ US Dollar</option>
              <option value="EUR">€ Euro</option><option value="GBP">£ British Pound</option>
              <option value="AED">AED Dirham</option>
            </select></div>
          <div className="field"><label htmlFor="set-lead">Reminder lead time (days)</label>
            <input id="set-lead" className="input" inputMode="numeric"
              value={settingsForm.reminderLeadDays} onChange={set('reminderLeadDays')} /></div>
          <div className="field"><label htmlFor="set-template">Reminder template</label>
            <textarea id="set-template" className="input"
              value={settingsForm.reminderTemplate} onChange={set('reminderTemplate')} /></div>
          <button type="button" className="btn" disabled={settingsForm.busy} onClick={async () => {
            if (!settingsForm.instituteName.trim()) { toast('Gym name is required'); return; }
            setSettingsForm((f) => ({ ...f, busy: true }));
            try {
              await SettingsAPI.update({
                instituteName: settingsForm.instituteName.trim(),
                currency: settingsForm.currency,
                reminderLeadDays: Number(settingsForm.reminderLeadDays) || 7,
                reminderTemplate: settingsForm.reminderTemplate,
                branding: {
                  contactPhone: settingsForm.contactPhone,
                  contactEmail: settingsForm.contactEmail,
                  address: settingsForm.address,
                },
              });
              await refreshSettings();
              toast('Settings saved — member app & landing updated');
            } catch (e) { toast(errMsg(e, 'Could not save settings')); }
            setSettingsForm((f) => ({ ...f, busy: false }));
          }}>{settingsForm.busy ? 'Saving…' : 'Save settings'}</button>
          <button type="button" className="btn ghost" style={{ marginTop: 10 }}
            onClick={() => navigate('/settings')}>Advanced settings (full screen)</button>
        </section>
      );
    }
    if (sub === 'reports') {
      const monthly = d.charts?.monthlyCollection || [];
      const subs = summary?.subscriptions || {};
      return (
        <section className="screen on">
          {subHead('Reports', 'Collections & growth — live from your data')}
          <div className="summary">
            <span className="small muted">Collected in {monthName}</span>
            <div className="big">{money(summary?.money?.collectedThisMonth || 0)}</div>
            <span className="small muted">
              Expected {money(summary?.money?.expectedMonthly || 0)} / month · dues {money(summary?.money?.pendingThisMonth || 0)}
            </span>
          </div>
          <div className="mini">
            <div className="stat"><b>{summary?.students?.active ?? '—'}</b><span>Active members</span></div>
            <div className="stat"><b>{subs.expired ?? '—'}</b><span>Expired memberships</span></div>
            <div className="stat"><b>{summary?.attendance?.monthly ?? '—'}</b><span>Check-ins this month</span></div>
            <div className="stat"><b>{moneyShort(summary?.money?.collectedAllTime || 0, currency)}</b><span>Collected all time</span></div>
          </div>
          <div className="sec"><h3>Monthly collection</h3></div>
          {monthly.length ? (
            <div className="card">
              {monthly.map((m, i) => genericRow(
                m.label || m.month || `Month ${i + 1}`,
                m.month || 'Collection',
                <span className="amt">{money(m.total ?? m.amount ?? m.value ?? 0)}</span>, 'chart', i
              ))}
            </div>
          ) : emptyCard('No collection history yet.')}
          <p className="small muted" style={{ lineHeight: 1.6, marginTop: 14 }}>
            Derived live from payments, members and attendance — no sample numbers.
          </p>
        </section>
      );
    }
    return (
      <section className="screen on">
        {subHead('Module', gymName)}
        {subData.error ? emptyCard(subData.error) : loadingCard()}
      </section>
    );
  }

  /* ---------- sheets ---------- */
  const actionRow = (icon, acc, title, subText, onClick) => (
    <button type="button" className="actionrow" onClick={onClick}>
      <span className={`ini ${acc}`}><Ic n={icon} /></span>
      <span className="grow"><b>{title}</b><span>{subText}</span></span>
      <Ic n="chev" s={18} />
    </button>
  );
  function renderSheet() {
    if (!sheet) return null;
    let body = null;
    if (sheet.kind === 'quickadd') {
      body = (
        <>
          <h3>Quick add</h3><p className="sub">The things you do most at the desk.</p>
          {actionRow('userplus', 'a-amber', 'Add member', 'New admission with plan & fees',
            () => setSheet({ kind: 'addmember' }))}
          {actionRow('wallet', 'a-green', 'Record fee', 'Search student & record UPI, cash or card',
            () => openCollect(null))}
          {actionRow('scan', 'a-sky', 'Mark attendance', 'Search by ID, phone or barcode',
            () => { closeSheet(); openSub('attendance'); })}
          {actionRow('inbox', 'a-violet', 'New enquiry', 'Log a walk-in or phone lead',
            () => setSheet({ kind: 'enquiry' }))}
          {actionRow('bell', 'a-violet', 'Post notice', 'Announcement with auto-delete expiry',
            () => setSheet({ kind: 'notice' }))}
        </>
      );
    } else if (sheet.kind === 'member') {
      const s = sheet.student;
      const due = dueFor(s);
      const devices = (s.memberDevices || []).filter((dv) => new Date(dv.expiresAt) > new Date()).length;
      body = (
        <>
          <div className="row">
            <span className="ini a-amber" style={{ width: 58, height: 58, borderRadius: 20, fontSize: 18 }}>
              {initials(s.name)}
            </span>
            <div className="grow"><h3>{s.name}</h3>
              <p className="sub" style={{ margin: '3px 0 0' }}>{memberIdOf(s)} · {planNameOf(s)} plan</p></div>
            <Pill>{due > 0 && statusOf(s) === 'Active' ? 'Dues' : statusOf(s)}</Pill>
          </div>
          <div style={{ marginTop: 14 }}>
            <div className="kv"><span>Mobile</span><b>{s.parentPhone || '—'}</b></div>
            <div className="kv"><span>Emergency contact</span><b>{s.parentName || 'On file'}</b></div>
            <div className="kv"><span>Plan expires</span><b>{fmtD(s.subscriptionEnd)}</b></div>
            <div className="kv"><span>Dues</span>
              <b style={{ color: due ? 'var(--amber2)' : 'var(--green)' }}>{due ? money(due) : 'Cleared'}</b></div>
            <div className="kv"><span>Monthly fee</span><b>{money(s.monthlyFee)}</b></div>
            <div className="kv"><span>Member app PIN</span><b>{s.memberPinSetAt ? 'Set' : 'Not set / unknown'}</b></div>
            <div className="kv"><span>Remembered phones</span><b>{devices ? `${devices} phone${devices === 1 ? '' : 's'}` : '—'}</b></div>
          </div>
          <div className="btnrow">
            <button type="button" className="btn" onClick={() => openCollect(s)}>Collect fee</button>
            <a className="btn ghost" style={{ display: 'grid', placeItems: 'center' }}
              href={`https://wa.me/${waNumber(s.parentPhone)}`} target="_blank" rel="noreferrer">WhatsApp</a>
          </div>
          <div className="btnrow">
            <button type="button" className="btn ghost"
              onClick={() => { setPinForm({ pin: '', busy: false }); setSheet({ kind: 'pin', student: s }); }}>
              Set / reset PIN
            </button>
            <button type="button" className="btn ghost"
              onClick={() => { setPinForm({ pin: '', busy: false }); setSheet({ kind: 'pin', student: s, revoke: true }); }}>
              Revoke phones
            </button>
          </div>
          <button type="button" className="btn ghost" style={{ marginTop: 10 }}
            onClick={() => openEdit(s)}>Edit member</button>
          <button type="button" className="btn ghost" style={{ marginTop: 10 }}
            onClick={() => navigate(`/students/${s._id}`)}>Full member profile</button>
        </>
      );
    } else if (sheet.kind === 'pin') {
      const s = sheet.student;
      body = (
        <>
          <h3>Member PIN</h3>
          <p className="sub">
            {sheet.revoke
              ? `Resetting the PIN signs out all remembered phones for ${s.name}. Set a new 4-digit PIN to revoke them.`
              : `Set a 4-digit PIN for ${s.name} to log in to the member app. Stored hashed on the server — never on the phone.`}
          </p>
          <div className="field"><label htmlFor="pin-input">New 4-digit PIN</label>
            <input id="pin-input" className="input" inputMode="numeric" maxLength={4}
              placeholder="••••" autoComplete="off"
              style={{ letterSpacing: '.5em', textAlign: 'center', fontSize: 22 }}
              value={pinForm.pin}
              onChange={(e) => setPinForm((f) => ({ ...f, pin: digits(e.target.value).slice(0, 4) }))} /></div>
          <button type="button" className="btn" disabled={pinForm.busy || pinForm.pin.length !== 4}
            onClick={() => savePin(s)}>
            {pinForm.busy ? 'Saving…' : sheet.revoke ? 'Reset PIN & revoke phones' : 'Save PIN'}
          </button>
        </>
      );
    } else if (sheet.kind === 'collect') {
      body = (
        <>
          <h3>Record fee</h3>
          <p className="sub">Search the student, confirm the amount, and record the payment.</p>
          {!collectSel && (
            <>
              <div className="field" style={{ marginBottom: 8 }}>
                <label htmlFor="collect-q">Search student</label>
                <div className="search" style={{ marginBottom: 0 }}><Ic n="search" />
                  <input id="collect-q" className="input" placeholder="Name, mobile or member ID…"
                    autoComplete="off" value={collect.q}
                    onChange={(e) => setCollect((c) => ({ ...c, q: e.target.value }))} /></div>
              </div>
              <div className="picklabel">
                {collect.q.trim()
                  ? (collectResults.length
                    ? `${collectResults.length} student${collectResults.length === 1 ? '' : 's'} found`
                    : `No student matches “${collect.q.trim()}”`)
                  : 'All students · dues first'}
              </div>
              <div style={{ marginBottom: 16 }}>
                {collectResults.length ? collectResults.map((s, i) => (
                  <button key={s._id} type="button" className="studentrow"
                    onClick={() => setCollect((c) => ({
                      ...c, selId: s._id, amount: dueFor(s) || s.monthlyFee || '',
                    }))}>
                    <span className={`ini ${accentFor(i)}`}>{initials(s.name)}</span>
                    <span className="grow"><b>{s.name}</b>
                      <span>{memberIdOf(s)} · {planNameOf(s)} · {s.parentPhone}</span></span>
                    {dueFor(s) > 0
                      ? <span className="pill p-amber">{money(dueFor(s))} due</span>
                      : <span className="pill p-green">Cleared</span>}
                  </button>
                )) : <div className="empty" style={{ padding: '18px 8px' }}>Try a name, mobile number or member ID.</div>}
              </div>
            </>
          )}
          {collectSel && (
            <div className="selectedcard">
              <span className="ini a-amber">{initials(collectSel.name)}</span>
              <span className="grow"><b>{collectSel.name}</b>
                <span>{memberIdOf(collectSel)} · {planNameOf(collectSel)} plan · {dueFor(collectSel) > 0 ? `${money(dueFor(collectSel))} due` : 'dues cleared'}</span></span>
              <button type="button" className="changebtn"
                onClick={() => setCollect((c) => ({ ...c, selId: '', amount: '' }))}>Change</button>
            </div>
          )}
          <div className="field"><label htmlFor="collect-amt">Amount (₹)</label>
            <input id="collect-amt" className="input" inputMode="numeric"
              placeholder="Select a student first" value={collect.amount}
              onChange={(e) => setCollect((c) => ({ ...c, amount: e.target.value }))} />
            {collectSel && (
              <span className="small muted" style={{ display: 'block', marginTop: 7 }}>
                {dueFor(collectSel) > 0
                  ? `Amount auto-filled from ${collectSel.name.split(' ')[0]}’s dues — edit if part-paying.`
                  : 'No dues pending — enter the renewal amount.'}
              </span>
            )}
          </div>
          <span className="small muted" style={{ fontWeight: 600 }}>Payment method</span>
          <div className="methods">
            {[['upi', 'UPI'], ['cash', 'Cash'], ['card', 'Card']].map(([value, label]) => (
              <button key={value} type="button"
                className={`method${collect.method === value ? ' on' : ''}`}
                onClick={() => setCollect((c) => ({ ...c, method: value }))}>{label}</button>
            ))}
          </div>
          <button type="button" className="btn" disabled={!collectSel || collect.busy} onClick={recordPayment}>
            {collect.busy ? 'Recording…'
              : collectSel ? `Record payment for ${collectSel.name.split(' ')[0]}`
                : 'Select a student to record fee'}
          </button>
        </>
      );
    } else if (sheet.kind === 'editmember' && editForm) {
      const cls = classes.find((c) => c._id === editForm.classPlan);
      const baseFee = cls?.baseMonthlyFee || 0;
      const addOns = Math.max(0, (editForm.monthlyFee || 0)
        - (classes.find((c) => c._id === (sheet.student.classPlan?._id || sheet.student.classPlan))?.baseMonthlyFee || 0));
      const setE = (k) => (e) => setEditForm((f) => ({ ...f, [k]: e.target.value }));
      body = (
        <>
          <h3>Edit member</h3>
          <p className="sub">{memberIdOf(sheet.student)} · updates plan, dates and fee summary.</p>
          <div className="field"><label htmlFor="edit-name">Full name</label>
            <input id="edit-name" className="input" value={editForm.name} onChange={setE('name')} /></div>
          <div className="field"><label htmlFor="edit-mobile">Mobile number</label>
            <input id="edit-mobile" className="input" inputMode="tel" value={editForm.mobile} onChange={setE('mobile')} /></div>
          <div className="field"><label htmlFor="edit-emergency">Emergency contact</label>
            <input id="edit-emergency" className="input" placeholder="Name · mobile"
              value={editForm.emergency} onChange={setE('emergency')} /></div>
          <div className="field"><label htmlFor="edit-plan">Plan</label>
            <select id="edit-plan" className="input" value={editForm.classPlan} onChange={setE('classPlan')}>
              {classes.length ? classes.map((c) => (
                <option key={c._id} value={c._id}>{c.name} — {money(c.baseMonthlyFee)}/month</option>
              )) : <option value="">No plans yet</option>}
            </select></div>
          <div className="field"><label htmlFor="edit-duration">Duration</label>
            <select id="edit-duration" className="input" value={editForm.plan} onChange={setE('plan')}>
              {PLAN_OPTIONS.map((pp) => <option key={pp.value} value={pp.value}>{pp.label}</option>)}
            </select></div>
          <div className="field"><label htmlFor="edit-start">Start date</label>
            <input id="edit-start" className="input" type="date" value={editForm.start} onChange={setE('start')} /></div>
          <div className="field"><label htmlFor="edit-renews">Renews on</label>
            <input id="edit-renews" className="input" type="date" value={editForm.renews} onChange={setE('renews')} />
            <span className="hint">Current renewal date (can be corrected)</span></div>
          <div className="field"><label htmlFor="edit-notes">Notes (optional)</label>
            <textarea id="edit-notes" className="input" placeholder="Anything worth remembering about this member…"
              value={editForm.notes} onChange={setE('notes')} /></div>
          <div className="feesummary">
            <b className="feesummary-title">Membership fee summary</b>
            <span className="hint">Updates as you choose</span>
            <div className="kv"><span>{cls?.name || 'Plan'} base membership fee</span><b>{money(baseFee)}</b></div>
            <div className="kv"><span>Add-ons / Training × {editForm.subjects.length}</span><b>{money(addOns)}</b></div>
            <div className="kv total"><span>Monthly membership fee</span><b>{money(baseFee + addOns)}</b></div>
          </div>
          <button type="button" className="btn" disabled={editForm.busy} onClick={saveEdit}>
            {editForm.busy ? 'Saving…' : 'Save changes'}
          </button>
          <button type="button" className="btn ghost" style={{ marginTop: 10 }}
            onClick={() => navigate(`/students/${editForm.id}/edit`)}>Full edit form</button>
        </>
      );
    } else if (sheet.kind === 'addmember') {
      body = (
        <>
          <h3>Add member</h3><p className="sub">Creates the member, plan and first fee entry.</p>
          <div className="field"><label htmlFor="add-name">Full name</label>
            <input id="add-name" className="input" placeholder="e.g. Rahul Khanna"
              value={addForm.name} onChange={(e) => setAddForm((f) => ({ ...f, name: e.target.value }))} /></div>
          <div className="field"><label htmlFor="add-mobile">Mobile number</label>
            <input id="add-mobile" className="input" inputMode="tel" placeholder="10-digit mobile"
              value={addForm.mobile} onChange={(e) => setAddForm((f) => ({ ...f, mobile: e.target.value }))} /></div>
          <div className="field"><label htmlFor="add-emergency">Emergency contact</label>
            <input id="add-emergency" className="input" placeholder="Name · mobile"
              value={addForm.emergency} onChange={(e) => setAddForm((f) => ({ ...f, emergency: e.target.value }))} /></div>
          <div className="field"><label htmlFor="add-plan">Plan</label>
            <select id="add-plan" className="input" value={addForm.classPlan || classes[0]?._id || ''}
              onChange={(e) => setAddForm((f) => ({ ...f, classPlan: e.target.value }))}>
              {classes.length ? classes.map((c) => (
                <option key={c._id} value={c._id}>{c.name} — {money(c.baseMonthlyFee)}/month</option>
              )) : <option value="">No plans yet — create one in Fees &amp; Plans</option>}
            </select></div>
          <div className="field"><label htmlFor="add-duration">Duration</label>
            <select id="add-duration" className="input" value={addForm.plan}
              onChange={(e) => setAddForm((f) => ({ ...f, plan: e.target.value }))}>
              {PLAN_OPTIONS.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
            </select></div>
          <div className="field"><label htmlFor="add-start">Joining date</label>
            <input id="add-start" className="input" type="date" value={addForm.start}
              onChange={(e) => setAddForm((f) => ({ ...f, start: e.target.value }))} /></div>
          <button type="button" className="btn" disabled={addForm.busy} onClick={addMember}>
            {addForm.busy ? 'Adding…' : 'Add member'}
          </button>
          <button type="button" className="btn ghost" style={{ marginTop: 10 }}
            onClick={() => navigate('/students/new')}>Full admission form</button>
        </>
      );
    } else if (sheet.kind === 'enquiry') {
      body = (
        <>
          <h3>New enquiry</h3><p className="sub">Log a walk-in, call or WhatsApp lead.</p>
          <div className="field"><label htmlFor="enq-name">Name</label>
            <input id="enq-name" className="input" placeholder="Lead name"
              value={enquiryForm.name} onChange={(e) => setEnquiryForm((f) => ({ ...f, name: e.target.value }))} /></div>
          <div className="field"><label htmlFor="enq-mobile">Mobile number</label>
            <input id="enq-mobile" className="input" inputMode="tel" placeholder="10-digit mobile"
              value={enquiryForm.mobile} onChange={(e) => setEnquiryForm((f) => ({ ...f, mobile: e.target.value }))} /></div>
          <div className="field"><label htmlFor="enq-goal">Interested in</label>
            <select id="enq-goal" className="input" value={enquiryForm.goal}
              onChange={(e) => setEnquiryForm((f) => ({ ...f, goal: e.target.value }))}>
              <option>Free trial</option><option>Monthly plan</option>
              <option>Personal training</option><option>Weight loss program</option>
            </select></div>
          <div className="field"><label htmlFor="enq-date">Preferred date</label>
            <input id="enq-date" className="input" type="date" value={enquiryForm.date}
              onChange={(e) => setEnquiryForm((f) => ({ ...f, date: e.target.value }))} /></div>
          <div className="field"><label htmlFor="enq-time">Preferred time</label>
            <input id="enq-time" className="input" placeholder="e.g. 10:00 AM"
              value={enquiryForm.time} onChange={(e) => setEnquiryForm((f) => ({ ...f, time: e.target.value }))} /></div>
          <button type="button" className="btn" disabled={enquiryForm.busy} onClick={addEnquiry}>
            {enquiryForm.busy ? 'Saving…' : 'Save enquiry'}
          </button>
        </>
      );
    } else if (sheet.kind === 'notice') {
      const ts = noticeExpiryTs();
      body = (
        <>
          <h3>Add notice</h3>
          <p className="sub">Shows in the member app under Notices &amp; support.</p>
          <div className="field"><label htmlFor="notice-title">Title</label>
            <input id="notice-title" className="input" placeholder="e.g. Gym closed on Sunday"
              value={noticeForm.title}
              onChange={(e) => setNoticeForm((f) => ({ ...f, title: e.target.value }))} /></div>
          <div className="field"><label htmlFor="notice-msg">Message</label>
            <textarea id="notice-msg" className="input" placeholder="What should members know?"
              value={noticeForm.message}
              onChange={(e) => setNoticeForm((f) => ({ ...f, message: e.target.value }))} /></div>
          <div className="field"><label htmlFor="notice-audience">Audience</label>
            <select id="notice-audience" className="input" value={noticeForm.audience}
              onChange={(e) => setNoticeForm((f) => ({ ...f, audience: e.target.value }))}>
              <option value="all">All members</option>
              <option value="active" disabled>Active members only (coming soon)</option>
              <option value="dues" disabled>Members with dues (coming soon)</option>
              <option value="expired" disabled>Expired members (coming soon)</option>
            </select></div>
          <div className="field"><span style={{ display: 'block', fontSize: 13.5, fontWeight: 600, color: '#c6d0ea', margin: '0 0 8px 2px' }}>
            Expiry — when should it auto-delete? *</span>
            <div className="chips" style={{ marginBottom: 4 }}>
              {[1, 3, 7, 30].map((days) => (
                <button key={days} type="button"
                  className={`chip${noticeForm.expiryDays === days ? ' on' : ''}`}
                  onClick={() => setNoticeForm((f) => ({ ...f, expiryDays: days }))}>
                  {days} day{days === 1 ? '' : 's'}
                </button>
              ))}
              <button type="button"
                className={`chip${noticeForm.expiryDays === 'custom' ? ' on' : ''}`}
                onClick={() => setNoticeForm((f) => {
                  let custom = f.custom;
                  if (!custom) {
                    const dt = new Date(Date.now() + 3 * 864e5);
                    dt.setMinutes(dt.getMinutes() - dt.getTimezoneOffset());
                    custom = dt.toISOString().slice(0, 16);
                  }
                  return { ...f, expiryDays: 'custom', custom };
                })}>Custom date &amp; time</button>
            </div></div>
          {noticeForm.expiryDays === 'custom' && (
            <div className="field"><label htmlFor="notice-expiry">Expiry date &amp; time</label>
              <input id="notice-expiry" className="input" type="datetime-local"
                value={noticeForm.custom}
                onChange={(e) => setNoticeForm((f) => ({ ...f, custom: e.target.value }))} /></div>
          )}
          <div className="expnote">
            {ts > Date.now()
              ? <>Expires <b>{fmtDT(ts)}</b> — auto-deletes after expiry and disappears from the member app.</>
              : noticeForm.expiryDays === 'custom' && ts
                ? <><b>Pick a future date &amp; time</b> for expiry.</>
                : <>Pick an expiry above — the notice <b>auto-deletes</b> at that time and disappears from the member app.</>}
          </div>
          <button type="button" className="btn" disabled={!noticeValid || noticeForm.busy} onClick={publishNotice}>
            {noticeForm.busy ? 'Publishing…' : 'Publish notice'}
          </button>
        </>
      );
    } else if (sheet.kind === 'register') {
      const set = (k) => (e) => setRegisterForm((f) => ({ ...f, [k]: e.target.value }));
      body = (
        <>
          <h3>Register workspace</h3>
          <p className="sub">Provision a new client gym on Feasy (superadmin).</p>
          <div className="field"><label htmlFor="reg-org">Gym / workspace name</label>
            <input id="reg-org" className="input" placeholder="e.g. Iron Paradise Fitness"
              value={registerForm.orgName} onChange={set('orgName')} /></div>
          <div className="field"><label htmlFor="reg-owner">Owner name</label>
            <input id="reg-owner" className="input" placeholder="Owner full name"
              value={registerForm.name} onChange={set('name')} /></div>
          <div className="field"><label htmlFor="reg-email">Owner email</label>
            <input id="reg-email" className="input" type="email" placeholder="owner@gym.in"
              value={registerForm.email} onChange={set('email')} /></div>
          <div className="field"><label htmlFor="reg-phone">Owner phone</label>
            <input id="reg-phone" className="input" inputMode="tel" placeholder="10-digit mobile"
              value={registerForm.phone} onChange={set('phone')} /></div>
          <div className="field"><label htmlFor="reg-pass">Initial password</label>
            <input id="reg-pass" className="input" type="password" placeholder="Minimum 6 characters"
              value={registerForm.password} onChange={set('password')} /></div>
          <div className="field"><label htmlFor="reg-type">Business type</label>
            <select id="reg-type" className="input" value={registerForm.businessType} onChange={set('businessType')}>
              <option value="gym">Fitness Centre / Gym / Yoga Studio</option>
              <option value="education">Education / Coaching / Tuition</option>
              <option value="library">Library / Co-working Space</option>
              <option value="general">Subscription / Membership Club</option>
            </select></div>
          <button type="button" className="btn" disabled={registerForm.busy} onClick={registerWorkspace}>
            {registerForm.busy ? 'Creating…' : 'Create workspace'}
          </button>
        </>
      );
    } else if (sheet.kind === 'plan') {
      body = (
        <>
          <h3>Add plan</h3><p className="sub">A membership tier with a base monthly fee.</p>
          <div className="field"><label htmlFor="plan-name">Plan name</label>
            <input id="plan-name" className="input" placeholder="e.g. Quarterly"
              value={planForm.name} onChange={(e) => setPlanForm((f) => ({ ...f, name: e.target.value }))} /></div>
          <div className="field"><label htmlFor="plan-fee">Base monthly fee (₹)</label>
            <input id="plan-fee" className="input" inputMode="numeric" placeholder="e.g. 1500"
              value={planForm.baseMonthlyFee}
              onChange={(e) => setPlanForm((f) => ({ ...f, baseMonthlyFee: e.target.value }))} /></div>
          <button type="button" className="btn" disabled={planForm.busy} onClick={async () => {
            if (!planForm.name.trim()) { toast('Plan name is required'); return; }
            setPlanForm((f) => ({ ...f, busy: true }));
            try {
              await ClassesAPI.create({
                name: planForm.name.trim(), order: Number(planForm.order) || 0,
                baseMonthlyFee: Number(planForm.baseMonthlyFee) || 0,
              });
              closeSheet(); toast('Plan added');
              setPlanForm({ name: '', baseMonthlyFee: '', order: 0, busy: false });
              loadSub('plans'); refreshCore();
            } catch (e) {
              toast(errMsg(e, 'Could not add plan'));
              setPlanForm((f) => ({ ...f, busy: false }));
            }
          }}>{planForm.busy ? 'Saving…' : 'Add plan'}</button>
        </>
      );
    } else if (sheet.kind === 'discount') {
      body = (
        <>
          <h3>Create discount</h3><p className="sub">A coupon code applied at billing.</p>
          <div className="field"><label htmlFor="disc-code">Code</label>
            <input id="disc-code" className="input" placeholder="e.g. NEWYEAR20"
              style={{ textTransform: 'uppercase' }} value={discountForm.code}
              onChange={(e) => setDiscountForm((f) => ({ ...f, code: e.target.value.toUpperCase() }))} /></div>
          <div className="field"><label htmlFor="disc-desc">Description</label>
            <input id="disc-desc" className="input" placeholder="e.g. 20% off Annual"
              value={discountForm.description}
              onChange={(e) => setDiscountForm((f) => ({ ...f, description: e.target.value }))} /></div>
          <div className="field"><label htmlFor="disc-type">Discount type</label>
            <select id="disc-type" className="input" value={discountForm.discountType}
              onChange={(e) => setDiscountForm((f) => ({ ...f, discountType: e.target.value }))}>
              <option value="percentage">Percentage (%)</option>
              <option value="flat">Flat amount (₹)</option>
            </select></div>
          <div className="field"><label htmlFor="disc-value">Value</label>
            <input id="disc-value" className="input" inputMode="numeric"
              value={discountForm.value}
              onChange={(e) => setDiscountForm((f) => ({ ...f, value: e.target.value }))} /></div>
          <button type="button" className="btn" disabled={discountForm.busy} onClick={async () => {
            if (!discountForm.code.trim()) { toast('Enter coupon code'); return; }
            setDiscountForm((f) => ({ ...f, busy: true }));
            try {
              await DiscountsAPI.create({
                code: discountForm.code.trim(), description: discountForm.description,
                discountType: discountForm.discountType, value: Number(discountForm.value) || 0,
                minOrderAmount: 0, maxDiscountAmount: 0, usageLimit: 0,
              });
              closeSheet(); toast('Discount coupon created!');
              setDiscountForm({ code: '', description: '', discountType: 'percentage', value: 10, busy: false });
              loadSub('discounts');
            } catch (e) {
              toast(errMsg(e, 'Could not create coupon'));
              setDiscountForm((f) => ({ ...f, busy: false }));
            }
          }}>{discountForm.busy ? 'Creating…' : 'Create discount'}</button>
        </>
      );
    } else if (sheet.kind === 'team') {
      const set = (k) => (e) => setTeamForm((f) => ({ ...f, [k]: e.target.value }));
      body = (
        <>
          <h3>Invite staff</h3><p className="sub">Add a team member to this workspace.</p>
          <div className="field"><label htmlFor="team-name">Full name</label>
            <input id="team-name" className="input" placeholder="e.g. Rahul Sharma"
              value={teamForm.name} onChange={set('name')} /></div>
          <div className="field"><label htmlFor="team-email">Email</label>
            <input id="team-email" className="input" type="email" placeholder="rahul@domain.com"
              value={teamForm.email} onChange={set('email')} /></div>
          <div className="field"><label htmlFor="team-phone">Mobile phone</label>
            <input id="team-phone" className="input" inputMode="tel" placeholder="10-digit number"
              value={teamForm.phone} onChange={set('phone')} /></div>
          <div className="field"><label htmlFor="team-role">Role</label>
            <select id="team-role" className="input" value={teamForm.role} onChange={set('role')}>
              <option value="admin">Admin (members, fees, settings &amp; team)</option>
              <option value="accountant">Accountant (payments &amp; receipts)</option>
              <option value="staff">Staff (members &amp; record fees)</option>
              <option value="readonly">Read-only (dashboards &amp; lists)</option>
            </select></div>
          <div className="field"><label htmlFor="team-pass">Initial password</label>
            <input id="team-pass" className="input" type="password" placeholder="Minimum 6 characters"
              value={teamForm.password} onChange={set('password')} /></div>
          <button type="button" className="btn" disabled={teamForm.busy} onClick={async () => {
            if (!teamForm.name.trim() || !teamForm.email.trim() || !teamForm.password) {
              toast('Name, email, and password are required'); return;
            }
            setTeamForm((f) => ({ ...f, busy: true }));
            try {
              await UsersAPI.create({ ...teamForm, busy: undefined });
              closeSheet(); toast(`Added ${teamForm.name} to workspace`);
              setTeamForm({ name: '', email: '', phone: '', password: '', role: 'staff', busy: false });
              loadSub('team');
            } catch (e) {
              toast(errMsg(e, 'Failed to add user'));
              setTeamForm((f) => ({ ...f, busy: false }));
            }
          }}>{teamForm.busy ? 'Adding…' : 'Invite staff'}</button>
        </>
      );
    }
    return (
      <div className="sheetwrap on" onClick={(e) => { if (e.target === e.currentTarget) closeSheet(); }}>
        <div className="sheet"><div className="grab" />{body}</div>
      </div>
    );
  }

  /* ---------- login screen ---------- */
  function renderLogin() {
    return (
      <section className="screen on">
        <form className="login" onSubmit={doLogin}>
          <div className="logo">F</div>
          <h1>Welcome back, Admin</h1>
          <p className="sub">{gymName} admin panel.<br />
            Manage members, fees, attendance &amp; enquiries from your phone.</p>
          <div className="field"><label htmlFor="admin-email">Email</label>
            <input id="admin-email" className="input" type="email" autoComplete="username"
              placeholder="owner@gym.in" value={loginForm.email}
              onChange={(e) => setLoginForm((f) => ({ ...f, email: e.target.value }))} /></div>
          <div className="field"><label htmlFor="admin-pw">Password</label>
            <div className="pwwrap">
              <input id="admin-pw" className="input"
                type={loginForm.show ? 'text' : 'password'} autoComplete="current-password"
                placeholder="••••••••" value={loginForm.password}
                onChange={(e) => setLoginForm((f) => ({ ...f, password: e.target.value }))} />
              <button type="button" className="eye"
                aria-label={loginForm.show ? 'Hide password' : 'Show password'}
                onClick={() => setLoginForm((f) => ({ ...f, show: !f.show }))}>
                <Ic n={loginForm.show ? 'eyeoff' : 'eye'} />
              </button>
            </div></div>
          <div className="row between">
            <label className="check">
              <input type="checkbox" checked={loginForm.remember}
                onChange={(e) => setLoginForm((f) => ({ ...f, remember: e.target.checked }))} />
              Remember me
            </label>
            <button type="button" className="link"
              onClick={() => toast('Ask your workspace owner to reset your password from Team & Staff')}>
              Forgot password?
            </button>
          </div>
          <button type="submit" className="btn" style={{ marginTop: 14 }} disabled={loginForm.busy}>
            {loginForm.busy ? 'Logging in…' : 'Log in'}
          </button>
          <p className="small muted" style={{ marginTop: 22, lineHeight: 1.6 }}>
            Staff access only · Session stays signed in on this phone<br />
            Members log in from the member app with their PIN.
          </p>
          <div style={{ marginTop: 18, textAlign: 'left' }}><AdminInstallHint /></div>
        </form>
      </section>
    );
  }

  if (authLoading) {
    return (
      <div className="aapp">
        <section className="screen on"><div className="login">
          <div className="logo">F</div><h1>Feasy Admin</h1>
          <p className="sub">Loading workspace…</p>
        </div></section>
      </div>
    );
  }
  if (!isAuthenticated) {
    return (
      <div className="aapp">
        {renderLogin()}
        {updateBar}
        {toastMsg && <div className="toast on"><i>✓</i><span>{toastMsg}</span></div>}
      </div>
    );
  }
  return (
    <div className="aapp">
      {sub ? renderSub()
        : tab === 'members' ? renderMembers()
          : tab === 'payments' ? renderPayments()
            : tab === 'more' ? renderMore()
              : renderHome()}
      <nav className="nav on">
        <button type="button" className={!sub && tab === 'home' ? 'on' : ''} onClick={() => go('home')}>
          <Ic n="home" />Home
        </button>
        <button type="button" className={!sub && tab === 'members' ? 'on' : ''} onClick={() => go('members')}>
          <Ic n="users" />Members
        </button>
        <button type="button" className="fab" aria-label="Quick add"
          onClick={() => setSheet({ kind: 'quickadd' })}>
          <Ic n="plus" />
        </button>
        <button type="button" className={!sub && tab === 'payments' ? 'on' : ''} onClick={() => go('payments')}>
          <Ic n="card" />Payments
        </button>
        <button type="button" className={(sub || tab === 'more') ? 'on' : ''} onClick={() => go('more')}>
          <Ic n="grid" />More
        </button>
      </nav>
      {renderSheet()}
      {updateBar}
      {toastMsg && <div className="toast on"><i>✓</i><span>{toastMsg}</span></div>}
    </div>
  );
}
