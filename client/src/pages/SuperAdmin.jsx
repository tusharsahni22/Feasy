import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { safeStorage } from '../lib/safeStorage.js';
import PlanCompareTable, { differentiators } from '../components/PlanCompare.jsx';
import './SuperAdmin.css';
import { ADMIN_ORIGIN } from '../lib/host.js';

/* Feasy Super Admin — real-data port of approved prototype v2
   (feasy-super-admin-mobile-v2.html). Talks to /api/super/* via fetch
   directly (not api/client.js) so its 401-redirect interceptor can't
   bounce a super-admin login/denied state to the staff login. Token key
   is the shared 'feasy_token' so staff + super sessions are one JWT. */
const BASE = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');
async function req(path, opts = {}) {
  const token = safeStorage.get('feasy_token');
  let res;
  try {
    res = await fetch(`${BASE}/api${path}`, {
      method: opts.method || 'GET',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });
  } catch { throw new Error('Network error — check your connection and retry.'); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const e = new Error(data.message || data.error || `Request failed (${res.status})`);
    e.status = res.status; throw e;
  }
  return data;
}

/* ---------- defensive normalisers ---------- */
const arr = (d, ...keys) => Array.isArray(d) ? d : (keys.map((k) => d?.[k]).find(Array.isArray) || []);
const idOf = (x) => x?.id || x?._id || '';
const planKeyOf = (w) => String(typeof w?.plan === 'object' ? (w.plan.key || w.plan.id || w.plan.name || '') : (w?.plan || '')).toLowerCase();
const planName = (k) => k ? k.charAt(0).toUpperCase() + k.slice(1) : '—';
const num = (v, d = 0) => { const n = Number(v); return Number.isFinite(n) ? n : d; };
const inr = (v) => `₹${num(v).toLocaleString('en-IN')}`;
const fmtDate = (v) => v ? new Date(v).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }) : '—';
const fmtDateTime = (v) => v ? new Date(v).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' }) : 'Never';
const ROLE_NAMES = { owner: 'Owner', admin: 'Admin', staff: 'Staff', accountant: 'Accountant', readonly: 'Read-only' };
const roleName = (r) => ROLE_NAMES[String(r || 'admin').toLowerCase()] || planName(String(r || 'admin'));
const adminDisabled = (a) => Boolean(a?.disabled || a?.isActive === false || a?.active === false || (a?.status && a.status !== 'active'));
const dateInput = (v) => v ? new Date(v).toISOString().slice(0, 10) : '';
const istToday = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
function addMonthsInput(dateStr, months) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const last = new Date(Date.UTC(y, m - 1 + months + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + months, Math.min(d, last))).toISOString().slice(0, 10);
}
const daysLeftOf = (w) => w?.planExpiresAt
  ? Math.ceil((new Date(w.planExpiresAt).getTime() - Date.now()) / 864e5) : null;
const PAY_METHODS = [['upi', 'UPI'], ['cash', 'Cash'], ['card', 'Card'], ['bank', 'Bank transfer']];
const payMethodName = (m) => PAY_METHODS.find(([k]) => k === String(m || '').toLowerCase())?.[1] || planName(String(m || ''));
function statusOf(w) {
  const s = String(w?.planStatus || w?.status || '').toLowerCase();
  if (w?.suspended || s === 'suspended') return 'Suspended';
  if (s === 'expired') return 'Expired';
  const days = daysLeftOf(w);
  if (days !== null && days < 0) return 'Expired';
  if (s === 'trial' || s === 'trialing') return 'Trial';
  if (days !== null && days <= 30) return 'Expiring';
  return 'Active';
}
const PILL = { Active: 'green', Trial: 'violet', Expiring: 'amber', Expired: 'red', Suspended: 'red' };
function statusText(w) {
  const s = statusOf(w); const days = daysLeftOf(w);
  if (s === 'Trial') return days !== null ? `Trial · ${Math.max(days, 0)}d left` : 'Trial';
  if (s === 'Expiring') return `Expiring · ${Math.max(days ?? 0, 0)}d`;
  return s;
}
const StatusPill = ({ w }) => <span className={`sa-pill ${PILL[statusOf(w)]}`}><i />{statusText(w)}</span>;
const domainsOf = (w) => arr(w?.domains).map((d) => typeof d === 'string' ? { host: d, type: 'main', verified: false } : d);
const primaryDomain = (w) => domainsOf(w).find((d) => d.type !== 'admin')?.host
  || domainsOf(w)[0]?.host || (w?.slug ? `${w.slug}.feasy.in` : '—');
const membersOf = (w) => num(w?.members ?? w?.memberCount ?? w?.counts?.members);
const staffOf = (w) => num(w?.staff ?? w?.staffCount ?? w?.counts?.staff);
const initials = (n) => String(n || '?').split(' ').filter(Boolean).slice(0, 2).map((x) => x[0]).join('').toUpperCase() || '?';
const avatarCls = (name) => `a${(String(name || '?').charCodeAt(0) % 6) + 1}`;
function normPlan(p) {
  const key = String(p.key || p.id || p._id || p.name || '').toLowerCase();
  const monthly = num(p.monthlyPrice ?? p.priceMonthly ?? p.monthly ?? p.price);
  return {
    key, name: p.name || planName(key), monthly,
    yearly: num(p.yearlyPrice ?? p.priceYearly ?? p.yearly, monthly * 10),
    hot: Boolean(p.hot || p.popular || p.recommended || key === 'growth'),
    limits: p.limits || {}, features: p.features, raw: p,
  };
}
const FEATURES = [
  ['landing', 'Landing page'], ['memberApp', 'Member app'], ['qrAttendance', 'QR attendance'],
  ['gpsCheckin', 'GPS check-in'], ['notices', 'Notices'], ['enquiries', 'Enquiries'],
  ['diet', 'Diet plans'], ['discounts', 'Discounts'], ['reminders', 'Reminders'],
  ['whatsapp', 'WhatsApp templates'], ['reports', 'Reports'], ['audit', 'Audit logs'],
  ['customDomain', 'Custom domain'], ['doorUnlock', 'QR door unlock'], ['multiBranch', 'Multi-branch'],
  ['whiteLabel', 'White-label'],
];
const FEATURE_DESC = { whiteLabel: 'White-label — remove Feasy branding, use your own logo/name/colours in member & admin apps' };
const humanize = (k) => String(k).replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase());
const SIDE_NAV = [
  ['dashboard', 'Dashboard', 'home'], ['workspaces', 'Workspaces', 'building'],
  ['plans', 'Plans', 'layers'], ['domains', 'Domains', 'globe'], ['settings', 'Settings', 'gear'],
];
const TITLES = {
  dashboard: ['Feasy', 'Super Admin'], workspaces: ['Workspaces', 'All client gyms'],
  detail: ['Workspace', 'Plan, billing & domains'], add: ['Add Workspace', 'Onboard a new gym'],
  plans: ['Plans', 'Pricing & features'], domains: ['Domains', 'Routing & SSL'],
  settings: ['Settings', 'Platform & account'],
};
const ICONS = {
  home: <><path d="M3 10.5 12 3l9 7.5" /><path d="M5 9.5V21h14V9.5" /><path d="M9.5 21v-6h5v6" /></>,
  building: <><rect x="5" y="3" width="14" height="18" rx="2" /><path d="M9 7h2M13 7h2M9 11h2M13 11h2M9 15h2M13 15h2" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
  layers: <><path d="m12 3 9 5-9 5-9-5 9-5Z" /><path d="m3 13 9 5 9-5" /></>,
  gear: <><circle cx="12" cy="12" r="3.2" /><path d="M12 2.8v3M12 18.2v3M2.8 12h3M18.2 12h3M5.5 5.5l2.1 2.1M16.4 16.4l2.1 2.1M18.5 5.5l-2.1 2.1M7.6 16.4l-2.1 2.1" /></>,
  sun: <><circle cx="12" cy="12" r="4" /><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.6 4.6l1.8 1.8M17.6 17.6l1.8 1.8M19.4 4.6l-1.8 1.8M6.4 17.6l-1.8 1.8" /></>,
  moon: <path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5Z" />,
  bell: <><path d="M6 9a6 6 0 0 1 12 0c0 5 2 6 2 6H4s2-1 2-6" /><path d="M10 20a2.2 2.2 0 0 0 4 0" /></>,
  search: <><circle cx="11" cy="11" r="7" /><path d="m20.5 20.5-4.6-4.6" /></>,
  chevR: <path d="m9 5 7 7-7 7" />, chevL: <path d="m15 5-7 7 7 7" />,
  users: <><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c.8-3.4 3.4-5 6.5-5s5.7 1.6 6.5 5" /><path d="M16 5.2a3.5 3.5 0 0 1 0 5.9M17.8 15.4c2 .7 3.3 2.2 3.8 4.6" /></>,
  globe: <><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c2.7 2.6 4 5.6 4 9s-1.3 6.4-4 9c-2.7-2.6-4-5.6-4-9s1.3-6.4 4-9Z" /></>,
  card: <><rect x="3" y="6" width="18" height="13" rx="2.5" /><path d="M3 10.5h18M7 15.5h4" /></>,
  calendar: <><rect x="3.5" y="5" width="17" height="16" rx="2.5" /><path d="M3.5 10h17M8 3v4M16 3v4" /></>,
  shield: <><path d="M12 3l7 2.5V11c0 4.8-3 8.4-7 10-4-1.6-7-5.2-7-10V5.5L12 3Z" /><path d="m9 11.5 2.2 2.2L15.5 9.5" /></>,
  check: <path d="m4.5 12.5 5 5 10-11" />,
  x: <path d="M6 6l12 12M18 6L6 18" />,
  trend: <><path d="m3.5 16.5 5.5-5.5 4 4L20.5 7" /><path d="M14.5 7h6v6" /></>,
  phone: <path d="M5 4h4l1.5 4.5L8 10a13 13 0 0 0 6 6l1.5-2.5L20 15v4a2 2 0 0 1-2.2 2A17.5 17.5 0 0 1 3 6.2 2 2 0 0 1 5 4Z" />,
  chat: <path d="M21 12a8 8 0 0 1-8 8H4l2.3-2.9A8 8 0 1 1 21 12Z" />,
  copy: <><rect x="9" y="9" width="12" height="12" rx="2.5" /><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" /></>,
  eye: <><path d="M2.5 12S6 5 12 5s9.5 7 9.5 7-3.5 7-9.5 7-9.5-7-9.5-7Z" /><circle cx="12" cy="12" r="3" /></>,
  eyeOff: <><path d="M4 4l16 16" /><path d="M9.9 5.2A9.6 9.6 0 0 1 12 5c6 0 9.5 7 9.5 7a17.6 17.6 0 0 1-3 3.9M6 7.5A16.8 16.8 0 0 0 2.5 12S6 19 12 19c1.4 0 2.7-.4 3.8-1" /></>,
  mail: <><rect x="3" y="5.5" width="18" height="13" rx="2.5" /><path d="m3.5 7 8.5 6 8.5-6" /></>,
  lock: <><rect x="5" y="10.5" width="14" height="10" rx="2.5" /><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" /></>,
  zap: <path d="M13 2.5 4.5 13.5H11L9.5 21.5 19 10h-6.5L13 2.5Z" />,
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3.5 2" /></>,
  logout: <><path d="M9 21H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3" /><path d="m16 16 5-4-5-4M21 12H9" /></>,
  wifi: <><path d="M2.5 9.5a15 15 0 0 1 19 0M5.5 13a10.5 10.5 0 0 1 13 0M8.6 16.4a6 6 0 0 1 6.8 0" /><path d="M12 20h.01" /></>,
  alert: <><path d="M12 4 2.5 20h19Z" /><path d="M12 10v4m0 3v.5" /></>,
  ext: <path d="M14 4h6v6M20 4 11 13M19 13v6a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h6" />,
  key: <><circle cx="8" cy="14" r="4.5" /><path d="m11.5 10.5 8-8m-3 3 3 3m-6 0 2.5 2.5" /></>,
  edit: <><path d="M16.5 4.5a2.1 2.1 0 0 1 3 3L8 19l-4 1 1-4Z" /><path d="m14.5 6.5 3 3" /></>,
};
const Ic = ({ n, sm }) => <svg className={`sa-ic${sm ? ' sm' : ''}`} viewBox="0 0 24 24" aria-hidden="true">{ICONS[n]}</svg>;

export default function SuperAdmin() {
  const [theme, setTheme] = useState(() => safeStorage.get('feasy-super-theme') || 'dark');
  const [phase, setPhase] = useState('checking'); // checking | login | denied | ready
  const [user, setUser] = useState(null);
  const [screen, setScreen] = useState('dashboard');
  const [overview, setOverview] = useState(null);
  const [workspaces, setWorkspaces] = useState([]);
  const [plans, setPlans] = useState([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [detail, setDetail] = useState(null);
  const [admins, setAdmins] = useState([]);
  const [detailLoading, setDetailLoading] = useState(false);
  const [showBell, setShowBell] = useState(false);
  const [toastMsg, setToastMsg] = useState('');
  const toastTimer = useRef(null);
  const searchRef = useRef(null);

  const toast = useCallback((m) => {
    setToastMsg(m); clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToastMsg(''), 4200);
  }, []);
  useEffect(() => { safeStorage.set('feasy-super-theme', theme); }, [theme]);
  useEffect(() => {
    document.title = 'Feasy Super Admin';
    for (const [rel, href] of [['icon', '/icons/super-s1.svg'], ['apple-touch-icon', '/icons/super-s1-180.png']]) {
      let link = document.querySelector(`link[rel="${rel}"]`);
      if (!link) { link = document.createElement('link'); link.rel = rel; document.head.appendChild(link); }
      link.type = 'image/svg+xml'; link.href = href;
    }
    let meta = document.querySelector('meta[name="theme-color"]');
    if (!meta) { meta = document.createElement('meta'); meta.name = 'theme-color'; document.head.appendChild(meta); }
    meta.setAttribute('content', '#0a0d1c');
  }, []);
  useEffect(() => {
    const onKey = (e) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); searchRef.current?.focus(); } };
    window.addEventListener('keydown', onKey); return () => window.removeEventListener('keydown', onKey);
  }, []);

  const loadAll = useCallback(async () => {
    setLoading(true); setLoadError('');
    const [ov, ws, pl] = await Promise.allSettled([
      req('/super/overview'), req('/super/workspaces'), req('/super/plans'),
    ]);
    if (ov.status === 'fulfilled') setOverview(ov.value.overview || ov.value);
    if (pl.status === 'fulfilled') setPlans(arr(pl.value, 'plans').map(normPlan));
    if (ws.status === 'fulfilled') setWorkspaces(arr(ws.value, 'workspaces', 'tenants'));
    else setLoadError(ws.reason.message || 'Could not load workspaces.');
    setLoading(false);
  }, []);

  const enter = useCallback(async (u) => {
    setUser(u);
    if (!u?.isSuperAdmin) { setPhase('denied'); return; }
    setPhase('ready'); loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (!safeStorage.get('feasy_token')) { setPhase('login'); return; }
    req('/auth/me').then((d) => enter(d.user || d))
      .catch((e) => { if (e.status === 401) safeStorage.remove('feasy_token'); setPhase('login'); if (e.status !== 401) toast(e.message); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const logout = () => {
    safeStorage.remove('feasy_token');
    setUser(null); setDetail(null); setScreen('dashboard'); setPhase('login');
  };
  const go = (s) => { setScreen(s); setShowBell(false); window.scrollTo({ top: 0 }); };

  const patchWorkspace = async (id, body, okMsg) => {
    const d = await req(`/super/workspaces/${id}`, { method: 'PATCH', body });
    const updated = d.workspace || d.tenant || d;
    if (idOf(updated)) {
      setWorkspaces((list) => list.map((w) => idOf(w) === id ? { ...w, ...updated } : w));
      setDetail((cur) => cur && idOf(cur) === id ? { ...cur, ...updated } : cur);
    } else loadAll();
    if (okMsg) toast(okMsg);
    return updated;
  };

  const openDetail = async (w) => {
    if (!w || !idOf(w)) return;
    setDetail(w); setAdmins(arr(w.admins)); go('detail'); setDetailLoading(true);
    const [d, a] = await Promise.allSettled([
      req(`/super/workspaces/${idOf(w)}`), req(`/super/workspaces/${idOf(w)}/admins`),
    ]);
    if (d.status === 'fulfilled') {
      const full = d.value.workspace || d.value.tenant || d.value;
      if (idOf(full)) { setDetail({ ...w, ...full }); if (full.admins) setAdmins(arr(full.admins)); }
    } else toast(d.reason.message);
    if (a.status === 'fulfilled') setAdmins(arr(a.value, 'admins', 'users'));
    setDetailLoading(false);
  };

  /* derived dashboard data: overview first, workspaces as fallback */
  const derived = useMemo(() => {
    const byStatus = (s) => workspaces.filter((w) => statusOf(w) === s).length;
    const planPrice = Object.fromEntries(plans.map((p) => [p.key, p.monthly]));
    const mrr = overview?.mrr ?? overview?.monthlyRecurringRevenue ??
      workspaces.filter((w) => ['Active', 'Expiring'].includes(statusOf(w)))
        .reduce((sum, w) => sum + (planPrice[planKeyOf(w)] || 0), 0);
    const byId = (x) => workspaces.find((w) => idOf(w) === idOf(x)) || x;
    const attentionRaw = arr(overview?.needsAttention);
    const needsAttention = attentionRaw.length
      ? attentionRaw.map(byId)
      : workspaces.filter((w) => ['Expiring', 'Expired', 'Suspended', 'Trial'].includes(statusOf(w))
          && (statusOf(w) !== 'Trial' || (daysLeftOf(w) ?? 99) <= 30));
    const allDomains = workspaces.flatMap((w) => domainsOf(w));
    return {
      mrr, needsAttention,
      recentPayments: arr(overview?.recentPayments),
      revenueBars: arr(overview?.revenueBars),
      collectedThisMonth: num(overview?.collectedThisMonth),
      cnameTarget: overview?.cnameTarget || 'teamironchamps.in',
      total: num(overview?.totalWorkspaces ?? overview?.counts?.workspaces, workspaces.length),
      active: num(overview?.activeWorkspaces, byStatus('Active') + byStatus('Expiring')),
      trial: num(overview?.trialWorkspaces, byStatus('Trial')),
      expired: num(overview?.expiredWorkspaces, byStatus('Expired')),
      expiring: byStatus('Expiring'),
      members: num(overview?.totalMembers, workspaces.reduce((s, w) => s + membersOf(w), 0)),
      domainsLive: allDomains.filter((d) => d.verified).length,
      domainsTotal: allDomains.length,
    };
  }, [overview, workspaces, plans]);

  const filtered = workspaces.filter((w) =>
    (filter === 'all' || statusOf(w) === filter) &&
    (!query || `${w.name} ${primaryDomain(w)} ${w.slug || ''} ${planKeyOf(w)} ${w.owner?.email || ''}`.toLowerCase().includes(query.toLowerCase())));

  const shell = (children, loginFrame) => (
    <div className="sapp" data-theme={theme}>
      <div className="sa-ambient" />
      <div className={`sa-frame${loginFrame ? ' sa-login-frame' : ''}`}>{children}</div>
      <div className={`sa-toast${toastMsg ? ' show' : ''}`} role="status" aria-live="polite">
        <span className="sa-tick"><Ic n="check" sm /></span><span>{toastMsg}</span>
      </div>
    </div>
  );

  if (phase === 'checking') return shell(
    <div className="sa-loginwrap"><div className="sa-row"><span className="sa-spin" /><span className="sa-muted">Checking your session…</span></div></div>, true);
  if (phase === 'login' || phase === 'denied') return shell(
    <div className="sa-loginwrap">
      {phase === 'denied' ? (
        <div className="sa-stack">
          <div className="sa-row sa-between" style={{ alignItems: 'flex-start' }}>
            <div className="sa-logo big">F</div>
          </div>
          <p className="sa-label" style={{ color: 'var(--sa-accent)' }}>Feasy Super Admin</p>
          <h1 className="sa-display">Access denied</h1>
          <p className="sa-caption">{user?.email || 'This account'} is not a Feasy super admin. Sign out and use the platform owner account.</p>
          <button type="button" className="sa-btn primary full" onClick={logout}>Log out</button>
        </div>
      ) : <LoginForm theme={theme} setTheme={setTheme} onLogin={enter} toast={toast} />}
    </div>, true);

  const firstName = (user?.name || 'there').split(' ')[0];
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const [tbTitle, tbSub] = TITLES[screen] || TITLES.dashboard;
  const navActive = screen === 'detail' ? 'workspaces' : screen === 'domains' ? 'settings' : screen;

  return shell(<>
    <aside className="sa-side">
      <div className="sa-brand">
        <div className="sa-logo">F</div>
        <div className="sa-tt"><b>Feasy</b><span>Super Admin</span></div>
      </div>
      <nav className="sa-side-nav" aria-label="Super admin">
        {SIDE_NAV.map(([key, label, icon]) => (
          <button key={key} type="button" className={screen === key || (key === 'workspaces' && screen === 'detail') ? 'on' : ''} onClick={() => go(key)}>
            <Ic n={icon} />{label}
            {key === 'workspaces' && <span className="sa-count">{workspaces.length}</span>}
          </button>
        ))}
      </nav>
      <button type="button" className="sa-btn primary full" onClick={() => go('add')}><Ic n="plus" sm />Add workspace</button>
      <div className="sa-user sa-inner">
        <div className="sa-avatar">{initials(user?.name || 'S')}</div>
        <div className="sa-grow">
          <span className="sa-b sa-trunc sa-block">{user?.name || 'Super admin'}</span>
          <span className="sa-caption sa-trunc sa-block">Platform owner</span>
        </div>
        <button type="button" className="sa-iconbtn" aria-label="Sign out" onClick={logout}><Ic n="logout" sm /></button>
      </div>
    </aside>

    <div className="sa-col">
      <header className="sa-topbar">
        <div className="sa-logo">F</div>
        <div className="sa-tt"><b>{tbTitle}</b><span>{tbSub}</span></div>
        <label className="sa-search sa-top-search">
          <Ic n="search" sm />
          <input ref={searchRef} type="search" placeholder="Search workspaces, domains, admins…" aria-label="Search workspaces"
            value={query} onChange={(e) => { setQuery(e.target.value); if (screen !== 'workspaces') setScreen('workspaces'); }} />
          <span className="sa-kbd">⌘K</span>
        </label>
        <button type="button" className="sa-iconbtn" aria-label="Needs attention" onClick={() => setShowBell(true)}>
          {derived.needsAttention.length > 0 && <span className="sa-ndot" />}
          <Ic n="bell" />
        </button>
        <button type="button" className="sa-btn primary sa-top-add" onClick={() => go('add')}><Ic n="plus" sm />Add workspace</button>
      </header>

      <main className="sa-main">
        {loadError && (
          <div className="sa-banner"><Ic n="alert" sm /><span className="sa-grow">{loadError}</span>
            <button type="button" className="sa-btn ghost small" onClick={loadAll}>Retry</button></div>
        )}
        {loading && !workspaces.length && (
          <div className="sa-card sa-row"><span className="sa-spin" /><span className="sa-muted">Loading platform data…</span></div>
        )}

        {screen === 'dashboard' && (
          <Dashboard greeting={greeting} firstName={firstName} d={derived} plans={plans}
            workspaces={workspaces} openDetail={openDetail} go={go} />
        )}
        {screen === 'workspaces' && (
          <section className="sa-screen">
            <h1 className="sa-display" style={{ marginBottom: 8 }}>Workspaces</h1>
            <p className="sa-caption" style={{ marginBottom: 24 }}>
              {derived.total} gyms · {inr(derived.mrr)} MRR · {derived.members.toLocaleString('en-IN')} members
            </p>
            <div className="sa-search">
              <Ic n="search" />
              <input type="search" placeholder="Search gym, domain or owner" aria-label="Search workspaces"
                value={query} onChange={(e) => setQuery(e.target.value)} />
            </div>
            <div className="sa-chips" role="group" aria-label="Filter by status">
              {[['all', `All · ${workspaces.length}`], ['Active', 'Active'], ['Trial', 'Trial'],
                ['Expiring', 'Expiring'], ['Expired', 'Expired'], ['Suspended', 'Suspended']].map(([key, label]) => (
                <button key={key} type="button" className={`sa-chip${filter === key ? ' on' : ''}`} onClick={() => setFilter(key)}>{label}</button>
              ))}
            </div>
            <div className="sa-wsgrid">
              {filtered.map((w) => <WsCard key={idOf(w)} w={w} plans={plans} onClick={() => openDetail(w)} />)}
            </div>
            {!filtered.length && (
              <div className="sa-card sa-empty">
                <p className="sa-b" style={{ color: 'var(--sa-text)' }}>{loading ? 'Loading…' : 'No gyms match'}</p>
                {!loading && <p className="sa-caption sa-mt8">Try a different search or filter.</p>}
              </div>
            )}
            <button type="button" className="sa-btn primary full sa-only-m" style={{ marginTop: 8 }} onClick={() => go('add')}>
              <Ic n="plus" /> Add workspace
            </button>
          </section>
        )}
        {screen === 'detail' && detail && (
          <Detail key={`${idOf(detail)}-${detailLoading ? 'l' : 'r'}`} w={detail} admins={admins} setAdmins={setAdmins}
            plans={plans} loading={detailLoading} go={go} toast={toast} patchWorkspace={patchWorkspace}
            reload={loadAll} setDetail={setDetail} setWorkspaces={setWorkspaces} cnameTarget={derived.cnameTarget} />
        )}
        {screen === 'add' && (
          <AddWorkspace plans={plans} go={go} toast={toast}
            done={(w) => { loadAll(); if (w && idOf(w)) openDetail(w); else go('workspaces'); }} />
        )}
        {screen === 'plans' && (
          <Plans plans={plans} workspaces={workspaces} mrr={derived.mrr} loading={loading} onCreate={() => go('add')} />
        )}
        {screen === 'domains' && (
          <Domains workspaces={workspaces} toast={toast} reload={loadAll} openDetail={openDetail} cnameTarget={derived.cnameTarget} />
        )}
        {screen === 'settings' && (
          <Settings user={user} theme={theme} setTheme={setTheme} toast={toast} logout={logout}
            go={go} total={derived.total} mrr={derived.mrr} />
        )}
      </main>
    </div>

    <nav className="sa-bottomnav" aria-label="Super admin mobile">
      {[['dashboard', 'home', 'Home'], ['workspaces', 'building', 'Gyms']].map(([key, icon, label]) => (
        <button key={key} type="button" className={`sa-nav-item${navActive === key ? ' on' : ''}`} onClick={() => go(key)}>
          <Ic n={icon} /><span>{label}</span>
        </button>
      ))}
      <button type="button" className="sa-nav-add" aria-label="Add workspace" onClick={() => go('add')}><Ic n="plus" /></button>
      {[['plans', 'layers', 'Plans'], ['settings', 'gear', 'Settings']].map(([key, icon, label]) => (
        <button key={key} type="button" className={`sa-nav-item${navActive === key ? ' on' : ''}`} onClick={() => go(key)}>
          <Ic n={icon} /><span>{label}</span>
        </button>
      ))}
    </nav>

    <div className={`sa-scrim${showBell ? ' show' : ''}`} onClick={() => setShowBell(false)} />
    <div className={`sa-sheet${showBell ? ' show' : ''}`} role="dialog" aria-modal="true" aria-label="Needs attention">
      <div className="sa-grab" />
      <h2 className="sa-title" style={{ marginBottom: 16 }}>Needs attention</h2>
      {derived.needsAttention.length
        ? derived.needsAttention.map((w) => <AttentionRow key={idOf(w) || w.name} w={w} plans={plans} onClick={() => openDetail(w)} />)
        : <p className="sa-caption">Nothing needs attention right now.</p>}
      <button type="button" className="sa-btn ghost full" style={{ marginTop: 16 }} onClick={() => setShowBell(false)}>Done</button>
    </div>
  </>);
}

function LoginForm({ theme, setTheme, onLogin, toast }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setError('');
    try {
      const d = await req('/auth/login', { method: 'POST', body: { email: email.trim(), password } });
      if (d.token) safeStorage.set('feasy_token', d.token);
      toast(`Welcome back${d.user?.name ? `, ${d.user.name.split(' ')[0]}` : ''}`);
      onLogin(d.user || {});
    } catch (err) { setError(err.message); }
    setBusy(false);
  };
  return (
    <div>
      <div className="sa-row sa-between" style={{ alignItems: 'flex-start' }}>
        <div className="sa-logo big" style={{ marginBottom: 24 }}>F</div>
      </div>
      <p className="sa-label" style={{ color: 'var(--sa-accent)' }}>Feasy</p>
      <h1 className="sa-display" style={{ margin: '8px 0' }}>Super Admin</h1>
      <p className="sa-caption" style={{ marginBottom: 32 }}>Every gym, plan, domain and rupee —<br />in one quiet place.</p>
      <div className="sa-card">
        <form onSubmit={submit}>
          {error && <div className="sa-banner"><Ic n="alert" sm /><span>{error}</span></div>}
          <div className="sa-field"><label htmlFor="sa-login-id">Email</label>
            <input id="sa-login-id" type="email" required autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} /></div>
          <div className="sa-field"><label htmlFor="sa-login-pass">Password</label>
            <div className="sa-pw-wrap">
              <input id="sa-login-pass" type={showPw ? 'text' : 'password'} required autoComplete="current-password"
                value={password} onChange={(e) => setPassword(e.target.value)} />
              <button type="button" className="sa-pw-eye" aria-label={showPw ? 'Hide password' : 'Show password'}
                onClick={() => setShowPw(!showPw)}><Ic n={showPw ? 'eyeOff' : 'eye'} /></button>
            </div></div>
          <button className="sa-btn primary full" type="submit" disabled={busy}>
            {busy ? 'Signing in…' : <>Sign in <Ic n="chevR" sm /></>}
          </button>
        </form>
      </div>
      <p className="sa-caption" style={{ textAlign: 'center', marginTop: 24 }}>
        Platform owner sign-in · {theme === 'dark' ? 'Linear Dark' : 'Apple Light'}
      </p>
    </div>
  );
}

function WsCard({ w, plans, onClick }) {
  const plan = plans.find((p) => p.key === planKeyOf(w));
  const price = w.planPrice ?? plan?.monthly;
  const maxMembers = w.limits?.maxMembers ?? plan?.limits?.maxMembers;
  const pct = maxMembers ? Math.min(100, Math.round((membersOf(w) / maxMembers) * 100)) : 0;
  const days = daysLeftOf(w);
  return (
    <button type="button" className="sa-ws-card" onClick={onClick}>
      <span className="sa-row">
        <span className={`sa-avatar ${avatarCls(w.name)}`}>{initials(w.name)}</span>
        <span className="sa-grow">
          <b className="sa-trunc sa-block">{w.name}</b>
          <span className="sa-caption sa-trunc sa-block">{primaryDomain(w)}</span>
        </span>
        <StatusPill w={w} />
      </span>
      <span className="sa-ws-meta">
        <span><b>{planName(planKeyOf(w))}</b>{price ? `${inr(price)}/month` : '—'}</span>
        <span><b>{membersOf(w).toLocaleString('en-IN')}</b>Members{maxMembers ? ` · ${pct}%` : ''}</span>
        <span><b>{days === null ? '—' : days < 0 ? 'Expired' : `${days} days`}</b>{days === null ? 'No expiry set' : 'To renewal'}</span>
      </span>
      {maxMembers ? (
        <span className="sa-meter sa-block" style={{ marginTop: 16 }}>
          <i className={pct > 85 ? 'bad' : pct > 65 ? 'warn' : ''} style={{ width: `${pct}%` }} />
        </span>
      ) : null}
    </button>
  );
}

function AttentionRow({ w, plans, onClick }) {
  const s = statusOf(w); const days = daysLeftOf(w);
  const urgent = s === 'Expired' || s === 'Suspended' || (days !== null && days <= 4);
  const plan = plans.find((p) => p.key === planKeyOf(w));
  const text = s === 'Suspended' ? 'Workspace suspended'
    : s === 'Expired' ? 'Plan expired'
    : s === 'Trial' ? `Trial ends in ${Math.max(days ?? 0, 0)} days`
    : `Plan expires in ${Math.max(days ?? 0, 0)} days`;
  return (
    <button type="button" className="sa-list-row" onClick={onClick}>
      <span className="sa-ic-wrap" style={{ color: urgent ? 'var(--sa-red)' : 'var(--sa-amber)' }}>
        <Ic n={s === 'Trial' ? 'clock' : 'calendar'} />
      </span>
      <span className="sa-grow">
        <b className="sa-trunc sa-block">{w.name}</b>
        <span className="sa-caption sa-trunc sa-block">{text} · {plan?.name || planName(planKeyOf(w))}</span>
      </span>
      <Ic n="chevR" />
    </button>
  );
}

function Dashboard({ greeting, firstName, d, plans, workspaces, openDetail, go }) {
  const bars = d.revenueBars;
  const maxBar = Math.max(...bars.map((b) => num(b.amount)), 1);
  const thisMonth = num(bars[bars.length - 1]?.amount);
  const prevMonth = num(bars[bars.length - 2]?.amount);
  const deltaPct = prevMonth > 0 ? Math.round(((thisMonth - prevMonth) / prevMonth) * 1000) / 10 : null;
  const sparkVals = bars.map((b) => num(b.amount));
  const sparkPts = sparkVals.length > 1 && Math.max(...sparkVals) > 0
    ? sparkVals.map((v, i) => `${i ? 'L' : 'M'}${(i * (320 / (sparkVals.length - 1))).toFixed(1)} ${(72 - (v / Math.max(...sparkVals)) * 64).toFixed(1)}`).join(' ')
    : '';
  const top = [...workspaces].sort((a, b) => membersOf(b) - membersOf(a)).slice(0, 3);
  const kpi = (icon, bg, fg, val, cap) => (
    <div className="sa-card sa-kpi">
      <span className="sa-ic-wrap" style={{ background: bg, color: fg }}><Ic n={icon} /></span>
      <b>{val}</b><span className="sa-caption">{cap}</span>
    </div>
  );
  const scrollToPayments = () => document.getElementById('sa-recent-payments')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  return (
    <section className="sa-screen">
      <p className="sa-caption">{new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' })}</p>
      <h1 className="sa-display" style={{ margin: '8px 0 24px' }}>{greeting},<br />{firstName}</h1>

      <section className="sa-hero">
        <p className="sa-label">Monthly recurring revenue</p>
        <p className="sa-amount">{inr(d.mrr)}</p>
        {deltaPct !== null ? (
          <span className="sa-delta"><Ic n="trend" sm /> {deltaPct >= 0 ? '+' : ''}{deltaPct}% collected vs last month</span>
        ) : (
          <span className="sa-delta"><Ic n="trend" sm /> {inr(thisMonth)} collected this month</span>
        )}
        {sparkPts ? (
          <svg className="sa-spark" viewBox="0 0 320 72" preserveAspectRatio="none" aria-hidden="true">
            <defs><linearGradient id="sa-sg" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="rgba(255,255,255,.4)" /><stop offset="1" stopColor="rgba(255,255,255,0)" />
            </linearGradient></defs>
            <path d={`${sparkPts} L320 72 L0 72 Z`} fill="url(#sa-sg)" />
            <path d={sparkPts} fill="none" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" />
          </svg>
        ) : <p className="sa-caption sa-mt16" style={{ color: 'rgba(255,255,255,.68)', position: 'relative', zIndex: 1 }}>From active paid workspaces at current plan prices.</p>}
        <div className="sa-hero-stats">
          <div><b>{d.total}</b><span>Workspaces</span></div>
          <div><b>{d.members.toLocaleString('en-IN')}</b><span>Members</span></div>
          <div><b>{inr(d.mrr * 12)}</b><span>Annual run-rate</span></div>
        </div>
      </section>

      <div className="sa-qa-grid">
        {[['add', 'plus', 'Add gym'], ['domains', 'globe', 'Domains'], ['plans', 'layers', 'Plans']].map(([key, icon, label]) => (
          <button key={key} type="button" className="sa-qa" onClick={() => go(key)}>
            <span className="sa-ic-wrap"><Ic n={icon} /></span>{label}
          </button>
        ))}
        <button type="button" className="sa-qa" onClick={scrollToPayments}>
          <span className="sa-ic-wrap"><Ic n="card" /></span>Payments
        </button>
      </div>

      <div className="sa-sec-head"><h2 className="sa-title">At a glance</h2></div>
      <div className="sa-kpi-grid">
        {kpi('building', 'rgba(110,123,242,.15)', 'var(--sa-accent)', d.total, `Workspaces · ${d.trial} on trial`)}
        {kpi('users', 'rgba(45,212,191,.14)', 'var(--sa-teal)', d.members.toLocaleString('en-IN'), 'Members across all gyms')}
        {kpi('calendar', 'rgba(240,161,60,.15)', 'var(--sa-amber)', d.expiring + d.expired, 'Plans expiring or expired')}
        {kpi('globe', 'rgba(63,185,127,.14)', 'var(--sa-green)', `${d.domainsLive} / ${d.domainsTotal}`, 'Domains live')}
      </div>

      <div className="sa-cols">
        <div>
          <div className="sa-sec-head">
            <h2 className="sa-title">Needs attention</h2>
            <button type="button" className="sa-link" onClick={() => go('workspaces')}>All gyms <Ic n="chevR" sm /></button>
          </div>
          <div className="sa-card flush">
            {d.needsAttention.slice(0, 5).map((w) => (
              <AttentionRow key={idOf(w) || w.name} w={w} plans={plans} onClick={() => openDetail(w)} />
            ))}
            {!d.needsAttention.length && <p className="sa-empty">Nothing expiring in the next 30 days.</p>}
          </div>
        </div>
        <div>
          <div className="sa-sec-head">
            <h2 className="sa-title">Revenue growth</h2>
            {deltaPct !== null && <span className={`sa-pill ${deltaPct >= 0 ? 'green' : 'red'}`}><Ic n="trend" sm /> {deltaPct >= 0 ? '+' : ''}{deltaPct}%</span>}
          </div>
          <div className="sa-card">
            <div className="sa-row sa-between">
              <div><b>{inr(thisMonth)}</b> <span className="sa-caption">collected this month</span></div>
              <span className="sa-caption">Last 6 months</span>
            </div>
            <div className="sa-bars">
              {bars.map((b, i) => (
                <div className={`sa-bar${i === bars.length - 1 ? ' hot' : ''}`} key={`${b.year}-${b.month}`}
                  title={`${b.label} ${b.year}: ${inr(b.amount)}`}>
                  <span className="sa-bar-val">{num(b.amount) ? inr(b.amount) : '₹0'}</span>
                  <i style={{ height: `${Math.max(4, Math.round((num(b.amount) / maxBar) * 72))}%` }} />
                  <span>{b.label}</span>
                </div>
              ))}
              {!bars.length && <p className="sa-caption">No plan payments recorded yet.</p>}
            </div>
          </div>
        </div>
      </div>

      <div className="sa-cols">
        <div id="sa-recent-payments">
          <div className="sa-sec-head"><h2 className="sa-title">Recent payments</h2></div>
          <div className="sa-card flush">
            {d.recentPayments.slice(0, 5).map((p, i) => {
              const ws = workspaces.find((w) => idOf(w) === String(p.workspaceId || ''));
              return (
                <button type="button" className="sa-list-row" key={p.id || i} onClick={() => ws && openDetail(ws)}>
                  <span className="sa-ic-wrap" style={{ color: 'var(--sa-green)' }}><Ic n="card" /></span>
                  <span className="sa-grow">
                    <b className="sa-trunc sa-block">{p.workspaceName || ws?.name || 'Workspace'}</b>
                    <span className="sa-caption sa-trunc sa-block">{fmtDate(p.date)} · {payMethodName(p.method)}</span>
                  </span>
                  <b>{inr(p.amount)}</b>
                </button>
              );
            })}
            {!d.recentPayments.length && <p className="sa-empty">No plan payments recorded yet.</p>}
          </div>
        </div>
        <div>
          <div className="sa-sec-head">
            <h2 className="sa-title">Top workspaces</h2>
            <button type="button" className="sa-link" onClick={() => go('workspaces')}>See all <Ic n="chevR" sm /></button>
          </div>
          {top.map((w) => <WsCard key={idOf(w)} w={w} plans={plans} onClick={() => openDetail(w)} />)}
          {!top.length && <div className="sa-card"><p className="sa-empty">No workspaces yet — add your first client.</p></div>}
        </div>
      </div>
    </section>
  );
}

/* Full admin/owner details: stacked label/value rows, values wrap —
   never truncated (phone/email/joined were clipped in the old card). */
function AdminDetailRows({ a, workspaceName }) {
  const disabled = adminDisabled(a);
  const rows = [
    ['Name', a.name || '—'],
    ['Role', roleName(a.role)],
    ['Phone', a.phone || 'Not set'],
    ['Email (login ID)', a.email || '—'],
    ['Workspace', workspaceName || '—'],
    ['Joined', fmtDate(a.createdAt || a.joinedAt)],
    ['Last login', fmtDateTime(a.lastLoginAt)],
    ['Account status', disabled ? 'Disabled' : 'Active'],
  ];
  return (
    <div className="sa-detail-rows">
      {rows.map(([label, value]) => (
        <div className="sa-detail-row" key={label}>
          <span className="sa-caption">{label}</span>
          {label === 'Account status'
            ? <span className={`sa-pill ${disabled ? 'red' : 'green'}`}><i />{value}</span>
            : <b>{value}</b>}
        </div>
      ))}
    </div>
  );
}

function Detail({ w, admins, setAdmins, plans, loading, go, toast, patchWorkspace, reload, setDetail, setWorkspaces, cnameTarget }) {
  const id = idOf(w);
  const [tab, setTab] = useState('overview');
  const planOptions = plans.length ? plans : ['starter', 'growth', 'pro', 'enterprise'].map((k) => ({ key: k, name: planName(k), monthly: 0 }));
  const curPlan = planOptions.find((p) => p.key === planKeyOf(w));
  const [plan, setPlan] = useState(planKeyOf(w) || 'growth');
  const [planStatus, setPlanStatus] = useState(String(w.planStatus || w.status || 'active').toLowerCase());
  const [expiry, setExpiry] = useState(dateInput(w.planExpiresAt));
  const [maxMembers, setMaxMembers] = useState(w.limitOverrides?.maxMembers ?? w.limits?.maxMembers ?? '');
  const [maxStaff, setMaxStaff] = useState(w.limitOverrides?.maxStaff ?? w.limits?.maxStaff ?? '');
  const [busy, setBusy] = useState('');
  const run = async (key, fn) => { setBusy(key); try { await fn(); } catch (e) { toast(e.message); } setBusy(''); };
  const copy = (text) => { navigator.clipboard?.writeText(text).then(() => toast('Copied')).catch(() => toast(text)); };

  const savePlan = () => run('plan', () => patchWorkspace(id, {
    plan, planStatus, planExpiresAt: expiry ? new Date(`${expiry}T23:59:59+05:30`).toISOString() : null,
    limits: { maxMembers: maxMembers === '' ? null : num(maxMembers), maxStaff: maxStaff === '' ? null : num(maxStaff) },
  }, 'Plan & billing saved'));
  const extend = () => run('extend', async () => {
    const base = w.planExpiresAt && new Date(w.planExpiresAt) > new Date() ? new Date(w.planExpiresAt) : new Date();
    base.setDate(base.getDate() + 30);
    await patchWorkspace(id, { planExpiresAt: base.toISOString() }, 'Billing extended by 30 days');
    setExpiry(dateInput(base));
  });

  /* plan payments */
  const planPayments = arr(w.planPayments);
  const defaultPayForm = (src = w) => {
    const today = istToday();
    const price = src.planPrice ?? curPlan?.monthly;
    return { amount: price ? String(price) : '', date: today, method: 'upi', periodFrom: today, periodTo: addMonthsInput(today, 1), note: '' };
  };
  const [payForm, setPayForm] = useState(() => defaultPayForm());
  const recordPayment = (e) => {
    e.preventDefault();
    const amount = num(payForm.amount);
    if (!amount || amount <= 0) { toast('Enter a payment amount above ₹0'); return; }
    if (payForm.periodFrom && payForm.periodTo && payForm.periodTo < payForm.periodFrom) {
      toast('Period to must be on or after period from'); return;
    }
    run('pay', async () => {
      const d = await req(`/super/workspaces/${id}/plan-payments`, {
        method: 'POST',
        body: { amount, date: payForm.date, method: payForm.method, periodFrom: payForm.periodFrom, periodTo: payForm.periodTo, note: payForm.note.trim() },
      });
      let updated = d.workspace || d.tenant || d;
      if (!idOf(updated)) {
        const full = await req(`/super/workspaces/${id}`).catch(() => null);
        updated = full?.workspace || full?.tenant || full || {};
      }
      if (idOf(updated)) {
        setDetail((cur) => cur && idOf(cur) === id ? { ...cur, ...updated } : cur);
        setWorkspaces((list) => list.map((x) => idOf(x) === id ? { ...x, ...updated } : x));
        if (updated.planExpiresAt !== undefined) setExpiry(dateInput(updated.planExpiresAt));
        if (updated.planStatus) setPlanStatus(String(updated.planStatus).toLowerCase());
        setPayForm(defaultPayForm(updated));
      } else setPayForm(defaultPayForm());
      toast(`Payment of ${inr(amount)} recorded`);
      reload();
    });
  };

  /* admins */
  const [showAdminForm, setShowAdminForm] = useState(false);
  const [adminForm, setAdminForm] = useState({ name: '', email: '', password: '', role: 'admin' });
  const addAdmin = (e) => { e.preventDefault(); run('admin', async () => {
    const d = await req(`/super/workspaces/${id}/admins`, { method: 'POST', body: adminForm });
    const created = d.admin || d.user || d;
    if (idOf(created)) setAdmins((l) => [...l, created]);
    else { const a = await req(`/super/workspaces/${id}/admins`); setAdmins(arr(a, 'admins', 'users')); }
    setAdminForm({ name: '', email: '', password: '', role: 'admin' }); setShowAdminForm(false);
    toast('Admin added');
  }); };
  const resetAdmin = (a) => {
    const pw = window.prompt(`New password for ${a.name || a.email} (leave blank to auto-generate):`, '');
    if (pw === null) return;
    run(`reset-${idOf(a)}`, async () => {
      const d = await req(`/super/workspaces/${id}/admins/${idOf(a)}/reset-password`,
        { method: 'POST', body: pw ? { password: pw, newPassword: pw } : {} });
      const gen = d.password || d.tempPassword || d.newPassword;
      toast(gen ? `New password for ${a.email}: ${gen}` : `Password reset for ${a.name || a.email}`);
    });
  };
  const toggleAdmin = (a) => run(`dis-${idOf(a)}`, async () => {
    const disabled = !(a.disabled || a.isActive === false || a.active === false);
    const d = await req(`/super/workspaces/${id}/admins/${idOf(a)}`,
      { method: 'PATCH', body: { disabled, isActive: !disabled, active: !disabled } });
    const upd = d.admin || d.user || { ...a, disabled, isActive: !disabled };
    setAdmins((l) => l.map((x) => idOf(x) === idOf(a) ? { ...x, ...upd } : x));
    toast(disabled ? 'Admin disabled' : 'Admin enabled');
  });
  /* edit owner/admin sheet */
  const [editTarget, setEditTarget] = useState(null);
  const [editForm, setEditForm] = useState({ name: '', phone: '', email: '', role: 'admin', active: true });
  const openEdit = (a) => {
    setEditTarget(a);
    setEditForm({
      name: a.name || '', phone: a.phone || '', email: a.email || '',
      role: String(a.role || 'admin').toLowerCase(), active: !adminDisabled(a),
    });
  };
  const saveEdit = (e) => {
    e.preventDefault();
    if (!editTarget) return;
    run(`edit-${idOf(editTarget)}`, async () => {
      const d = await req(`/super/workspaces/${id}/admins/${idOf(editTarget)}`, {
        method: 'PATCH',
        body: {
          name: editForm.name.trim(), phone: editForm.phone.trim(),
          email: editForm.email.trim(), role: editForm.role,
          status: editForm.active ? 'active' : 'inactive',
        },
      });
      const upd = d.admin || d.user || {};
      const merged = { ...editTarget, ...upd };
      setAdmins((l) => l.map((x) => idOf(x) === idOf(editTarget) ? merged : x));
      // Keep the Owner card / workspace list in sync when the owner changed.
      if (merged.role === 'owner' || editTarget.role === 'owner') {
        setDetail((cur) => cur && idOf(cur) === id
          ? { ...cur, owner: { ...(cur.owner || {}), ...merged }, ownerName: merged.name, ownerEmail: merged.email }
          : cur);
        setWorkspaces((l) => l.map((x) => idOf(x) === id
          ? { ...x, owner: { ...(x.owner || {}), ...merged }, ownerName: merged.name, ownerEmail: merged.email }
          : x));
      }
      setEditTarget(null);
      toast(`${roleName(merged.role)} details saved`);
    });
  };

  /* domains */
  const [domForm, setDomForm] = useState({ host: '', type: 'main' });
  const refreshDomains = async (d) => {
    const upd = d?.workspace || d?.tenant;
    if (upd && idOf(upd)) { setDetail((c) => ({ ...c, ...upd })); setWorkspaces((l) => l.map((x) => idOf(x) === id ? { ...x, ...upd } : x)); }
    else {
      const full = await req(`/super/workspaces/${id}`).catch(() => null);
      const fw = full?.workspace || full?.tenant || full;
      if (fw && idOf(fw)) setDetail((c) => ({ ...c, ...fw }));
      reload();
    }
  };
  const addDomain = (e) => { e.preventDefault(); run('domain', async () => {
    const d = await req(`/super/workspaces/${id}/domains`, { method: 'POST', body: { host: domForm.host.trim().toLowerCase(), type: domForm.type } });
    setDomForm({ host: '', type: 'main' }); await refreshDomains(d);
    toast(`Domain added — client adds CNAME @ → ${d.cnameTarget || cnameTarget}`);
  }); };
  const domainAction = (host, action) => run(`${action}-${host}`, async () => {
    const d = action === 'verify'
      ? await req(`/super/workspaces/${id}/domains/${encodeURIComponent(host)}/verify`, { method: 'POST', body: {} })
      : await req(`/super/workspaces/${id}/domains/${encodeURIComponent(host)}`, { method: 'DELETE' });
    await refreshDomains(d);
    toast(action === 'verify' ? (d.verified === false ? 'DNS not verified yet — check the CNAME record' : 'Domain verified') : 'Domain removed');
  });

  /* Feature gating: source per feature from API featureSources[key]:
     'plan' = included in plan (toggle disabled/on), 'override' =
     unlocked by super admin (on, can turn off), 'locked' = not in plan
     (off, super admin can unlock). Toggling locked/override PATCHes
     {featuresOverride: {...overrides, [key]: bool}} plus the effective
     features map for backend compat. Plan changes preserve overrides
     (backend); local state re-syncs from the workspace payload. */
  const FEATURE_ALIASES = ['landingPage', 'gpsCheckIn', 'dietPlans', 'whatsappTemplates', 'auditLogs'];
  const serverFeatures = (w.features && typeof w.features === 'object' && !Array.isArray(w.features)) ? w.features : {};
  const featureKeys = [...FEATURES, ...Object.keys(serverFeatures)
    .filter((k) => !FEATURES.some(([f]) => f === k) && !FEATURE_ALIASES.includes(k))
    .map((k) => [k, humanize(k)])];
  const planFeatureKeys = Array.isArray(curPlan?.features)
    ? curPlan.features.map((x) => typeof x === 'string' ? x : (x.key || x.name))
    : (curPlan?.features && typeof curPlan.features === 'object'
      ? Object.entries(curPlan.features).filter(([, v]) => v).map(([k]) => k) : []);
  const deriveSource = (key, effective, sources) => {
    if (['plan', 'override', 'locked'].includes(sources?.[key])) return sources[key];
    if (planFeatureKeys.includes(key)) return 'plan';
    return effective[key] ? 'override' : 'locked';
  };
  const readFeatureState = (src) => {
    const eff = (src.features && typeof src.features === 'object' && !Array.isArray(src.features)) ? src.features : {};
    const effective = Object.fromEntries(featureKeys.map(([k]) => [k, Boolean(eff[k])]));
    const rawOverrides = src.featuresOverride || src.featureOverrides || {};
    const overrides = Object.fromEntries(
      Object.entries(rawOverrides).filter(([, v]) => typeof v === 'boolean'));
    const sources = Object.fromEntries(featureKeys.map(([k]) => [k, deriveSource(k, effective, src.featureSources)]));
    // Plan-included features are always on, whatever a stale override says.
    featureKeys.forEach(([k]) => { if (sources[k] === 'plan') effective[k] = true; });
    return { effective, overrides, sources };
  };
  const [featureState, setFeatureState] = useState(() => readFeatureState(w));
  const syncedFeatureRef = useRef('');
  useEffect(() => {
    const stamp = JSON.stringify([w.features, w.featureSources, w.featuresOverride, w.featureOverrides, planKeyOf(w), planFeatureKeys]);
    if (stamp === syncedFeatureRef.current) return;
    syncedFeatureRef.current = stamp;
    setFeatureState(readFeatureState(w));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [w]);
  const toggleFeature = (key, label) => {
    const source = featureState.sources[key];
    if (source === 'plan') return; // included in plan — cannot turn off
    const turnOn = source === 'locked';
    const next = {
      effective: { ...featureState.effective, [key]: turnOn },
      overrides: { ...featureState.overrides, [key]: turnOn },
      sources: { ...featureState.sources, [key]: turnOn ? 'override' : 'locked' },
    };
    const prev = featureState;
    setFeatureState(next);
    patchWorkspace(id, { featuresOverride: next.overrides, features: next.effective })
      .then((updated) => {
        if (updated && (updated.featureSources || updated.featuresOverride || updated.featureOverrides)) {
          setFeatureState(readFeatureState({ ...w, ...updated }));
        }
        toast(turnOn ? `${label} unlocked for this workspace` : `${label} locked again`);
      })
      .catch((e) => { setFeatureState(prev); toast(e.message); });
  };
  const SOURCE_PILL = {
    plan: ['green', 'Included in plan'],
    override: ['violet', 'Unlocked by super admin'],
    locked: ['', 'Locked — not in plan'],
  };

  /* branding / homepage */
  const b = w.branding || {};
  const [brand, setBrand] = useState({
    name: b.name || b.businessName || w.name || '',
    color: b.primaryColor || b.color || b.themeColor || '#6e7bf2',
    phone: b.phone || b.contactPhone || '', email: b.email || b.contactEmail || '', address: b.address || '',
  });
  const saveBrand = () => run('brand', () => patchWorkspace(id, {
    branding: { ...b, name: brand.name, businessName: brand.name, primaryColor: brand.color, color: brand.color,
      phone: brand.phone, contactPhone: brand.phone, email: brand.email, contactEmail: brand.email, address: brand.address },
  }, 'Branding saved'));

  const suspended = statusOf(w) === 'Suspended';
  const toggleSuspend = () => {
    if (!window.confirm(suspended ? `Activate ${w.name}?` : `Suspend ${w.name}? Admin login and the member app will be blocked.`)) return;
    run('suspend', async () => {
      const d = await req(`/super/workspaces/${id}/${suspended ? 'activate' : 'suspend'}`, { method: 'POST', body: {} });
      const upd = d.workspace || d.tenant || d;
      const merged = idOf(upd) ? { ...w, ...upd } : { ...w, planStatus: suspended ? 'active' : 'suspended', suspended: !suspended };
      setDetail(merged); setWorkspaces((l) => l.map((x) => idOf(x) === id ? merged : x));
      toast(suspended ? 'Workspace activated' : 'Workspace suspended');
    });
  };
  const adminDomain = domainsOf(w).find((d) => d.type === 'admin' && d.verified);
  const openAsAdmin = adminDomain ? `https://${adminDomain.host}/` : `${ADMIN_ORIGIN}/`;
  const days = daysLeftOf(w);
  const ownerAdmin = admins.find((a) => String(a.role || '').toLowerCase() === 'owner');
  const owner = ownerAdmin || w.owner
    || (w.ownerName || w.ownerEmail ? { name: w.ownerName, email: w.ownerEmail, phone: '', role: 'owner' } : null);
  const usageRow = (label, used, max) => {
    const pct = max ? Math.min(100, Math.round((used / max) * 100)) : 0;
    return (
      <div className="sa-mt16">
        <div className="sa-row sa-between">
          <span>{label}</span>
          <span className="sa-caption"><b style={{ color: 'var(--sa-text)' }}>{used.toLocaleString('en-IN')}</b> / {max ? max.toLocaleString('en-IN') : '∞'}{max ? ` · ${pct}%` : ''}</span>
        </div>
        <div className="sa-meter sa-mt8"><i className={pct > 85 ? 'bad' : pct > 65 ? 'warn' : ''} style={{ width: `${pct}%` }} /></div>
      </div>
    );
  };
  const memberPct = w.limits?.maxMembers ? Math.round((membersOf(w) / w.limits.maxMembers) * 100) : 0;

  return (
    <section className="sa-screen">
      <button type="button" className="sa-back" onClick={() => go('workspaces')}><Ic n="chevL" /> Workspaces</button>
      <div className="sa-card">
        <div className="sa-row">
          <div className={`sa-avatar big ${avatarCls(w.name)}`}>{initials(w.name)}</div>
          <div className="sa-grow">
            <h1 className="sa-title">{w.name}</h1>
            <p className="sa-caption sa-trunc">{primaryDomain(w)}{w.businessType ? ` · ${humanize(String(w.businessType))}` : ''}</p>
          </div>
          {loading && <span className="sa-spin" />}
        </div>
        <div className="sa-row sa-wrap sa-mt16" style={{ gap: 8 }}>
          <StatusPill w={w} />
          <span className="sa-pill">{curPlan?.name || planName(planKeyOf(w))}{curPlan?.monthly ? ` · ${inr(curPlan.monthly)}/mo` : ''}</span>
          <span className="sa-pill">{membersOf(w).toLocaleString('en-IN')} members</span>
          <a className="sa-btn ghost small" href={openAsAdmin} target="_blank" rel="noreferrer"><Ic n="ext" sm />Open as admin</a>
        </div>
      </div>

      <div className="sa-seg" style={{ margin: '24px 0' }} role="tablist" aria-label="Workspace sections">
        {[['overview', 'Overview'], ['billing', 'Billing'], ['domains', 'Domains']].map(([key, label]) => (
          <button key={key} type="button" role="tab" aria-selected={tab === key}
            className={tab === key ? 'on' : ''} onClick={() => setTab(key)}>{label}</button>
        ))}
      </div>

      {tab === 'overview' && (<>
        <div className="sa-grid2">
          <div className="sa-card">
            <p className="sa-label">Usage on {curPlan?.name || planName(planKeyOf(w))}</p>
            {usageRow('Members', membersOf(w), w.limits?.maxMembers)}
            {usageRow('Staff seats', staffOf(w), w.limits?.maxStaff)}
            {memberPct > 80 && (
              <p className="sa-caption sa-mt16" style={{ color: 'var(--sa-amber)' }}>
                Close to the member limit — a good moment to suggest an upgrade.
              </p>
            )}
          </div>
          <div className="sa-card">
            <div className="sa-row sa-between" style={{ marginBottom: 16 }}>
              <p className="sa-label">Owner</p>
              {owner && idOf(owner) && (
                <button type="button" className="sa-btn ghost small" onClick={() => openEdit(owner)}>
                  <Ic n="edit" sm />Edit
                </button>
              )}
            </div>
            {owner ? (<>
              <div className="sa-row">
                <div className="sa-avatar" style={{ background: 'linear-gradient(140deg,#64748b,#334155)' }}>{initials(owner.name || owner.email)}</div>
                <div className="sa-grow">
                  <b className="sa-block" style={{ overflowWrap: 'anywhere' }}>{owner.name || owner.email}</b>
                  <span className="sa-row sa-wrap sa-mt8" style={{ gap: 8 }}>
                    <span className="sa-pill violet">{roleName(owner.role || 'owner')}</span>
                    <span className={`sa-pill ${adminDisabled(owner) ? 'red' : 'green'}`}><i />{adminDisabled(owner) ? 'Disabled' : 'Active'}</span>
                  </span>
                </div>
              </div>
              <AdminDetailRows a={owner} workspaceName={w.name} />
              <div className="sa-contact-actions">
                {owner.phone && <a className="sa-btn ghost" href={`tel:${owner.phone.replace(/[^+\d]/g, '')}`}><Ic n="phone" sm />Call</a>}
                {owner.phone && (
                  <a className="sa-btn ghost" target="_blank" rel="noreferrer"
                    href={`https://wa.me/${owner.phone.replace(/\D/g, '')}`}><Ic n="chat" sm />WhatsApp</a>
                )}
                {!owner.phone && owner.email && (
                  <button type="button" className="sa-btn ghost sa-action-full" onClick={() => copy(owner.email)}><Ic n="mail" sm />Copy email</button>
                )}
                {idOf(owner) && (
                  <button type="button" className="sa-btn ghost sa-action-full" disabled={busy === `reset-${idOf(owner)}`} onClick={() => resetAdmin(owner)}>
                    <Ic n="key" sm />Reset password
                  </button>
                )}
              </div>
            </>) : <p className="sa-caption">No owner account returned for this workspace.</p>}
          </div>
        </div>

        <div className="sa-sec-head">
          <h2 className="sa-title">Admin accounts</h2>
          <button type="button" className="sa-link" onClick={() => setShowAdminForm(!showAdminForm)}><Ic n="plus" sm /> Add admin</button>
        </div>
        <div className="sa-card">
          {showAdminForm && (
            <form onSubmit={addAdmin}>
              <div className="sa-grid2" style={{ gap: 16 }}>
                <div className="sa-field"><label>Name</label>
                  <input required value={adminForm.name} onChange={(e) => setAdminForm({ ...adminForm, name: e.target.value })} /></div>
                <div className="sa-field"><label>Email (admin ID)</label>
                  <input required type="email" value={adminForm.email} onChange={(e) => setAdminForm({ ...adminForm, email: e.target.value })} /></div>
                <div className="sa-field"><label>Password</label>
                  <input required type="text" autoComplete="off" value={adminForm.password} onChange={(e) => setAdminForm({ ...adminForm, password: e.target.value })} /></div>
                <div className="sa-field"><label>Role</label>
                  <select value={adminForm.role} onChange={(e) => setAdminForm({ ...adminForm, role: e.target.value })}>
                    <option value="admin">Admin</option><option value="owner">Owner</option><option value="staff">Staff</option>
                    <option value="accountant">Accountant</option><option value="readonly">Read-only</option>
                  </select></div>
              </div>
              <button type="submit" className="sa-btn primary full" disabled={busy === 'admin'}>{busy === 'admin' ? 'Adding…' : 'Add admin'}</button>
              <div className="sa-divider" />
            </form>
          )}
          {admins.map((a) => {
            const disabled = adminDisabled(a);
            return (
              <div className="sa-admin-item" key={idOf(a) || a.email}>
                <div className="sa-row">
                  <span className={`sa-avatar ${avatarCls(a.name || a.email)}`}>{initials(a.name || a.email)}</span>
                  <span className="sa-grow">
                    <b className="sa-block" style={{ overflowWrap: 'anywhere' }}>{a.name || a.email}</b>
                    <span className="sa-row sa-wrap sa-mt8" style={{ gap: 8 }}>
                      <span className={`sa-pill ${String(a.role).toLowerCase() === 'owner' ? 'violet' : ''}`}>{roleName(a.role)}</span>
                      <span className={`sa-pill ${disabled ? 'red' : 'green'}`}><i />{disabled ? 'Disabled' : 'Active'}</span>
                    </span>
                  </span>
                  <button type="button" className="sa-btn ghost small" onClick={() => openEdit(a)}>
                    <Ic n="edit" sm />Edit
                  </button>
                </div>
                <AdminDetailRows a={a} workspaceName={w.name} />
                <div className="sa-contact-actions">
                  {a.phone && <a className="sa-btn ghost" href={`tel:${a.phone.replace(/[^+\d]/g, '')}`}><Ic n="phone" sm />Call</a>}
                  {a.phone && (
                    <a className="sa-btn ghost" target="_blank" rel="noreferrer"
                      href={`https://wa.me/${a.phone.replace(/\D/g, '')}`}><Ic n="chat" sm />WhatsApp</a>
                  )}
                  <button type="button" className="sa-btn ghost sa-action-full" disabled={busy === `reset-${idOf(a)}`} onClick={() => resetAdmin(a)}>
                    <Ic n="key" sm />Reset password
                  </button>
                  <button type="button" className={`sa-btn sa-action-full ${disabled ? 'ghost' : 'danger'}`} disabled={busy === `dis-${idOf(a)}`} onClick={() => toggleAdmin(a)}>
                    {disabled ? 'Enable' : 'Disable'}
                  </button>
                </div>
              </div>
            );
          })}
          {!admins.length && <p className="sa-empty">{loading ? 'Loading admins…' : 'No admin accounts returned for this workspace.'}</p>}
          <p className="sa-caption sa-mt16">You control every admin ID and password from here. Reset sets a new password for the admin.</p>
        </div>

        <div className="sa-sec-head">
          <h2 className="sa-title">Features</h2>
          <span className="sa-pill violet">{curPlan?.name || planName(planKeyOf(w))} defaults</span>
        </div>
        <div className="sa-card">
          <p className="sa-caption" style={{ marginBottom: 8 }}>
            Plan features stay on. Locked features can be unlocked per workspace — the unlock survives plan changes.
          </p>
          <div className="sa-feat-grid">
            {featureKeys.map(([key, label]) => {
              const source = featureState.sources[key];
              const [pillCls, pillText] = SOURCE_PILL[source] || SOURCE_PILL.locked;
              const on = source !== 'locked';
              return (
                <div className="sa-feat" key={key}>
                  <span className="sa-grow">
                    <span className="sa-row sa-wrap" style={{ gap: 8 }}>
                      <b>{label}</b>
                      <span className={`sa-pill ${pillCls}`}>{pillText}</span>
                    </span>
                    {FEATURE_DESC[key] && <span className="sa-caption sa-block sa-mt8">{FEATURE_DESC[key]}</span>}
                    <span className="sa-caption sa-block sa-mt8">
                      {source === 'plan' ? 'Always on with this plan'
                        : source === 'override' ? 'On for this workspace only — switch off to lock again'
                        : 'Off — switch on to unlock for this workspace'}
                    </span>
                  </span>
                  <button type="button" className={`sa-switch${on ? ' on' : ''}`}
                    aria-label={`${label}: ${pillText}`} aria-pressed={on}
                    disabled={source === 'plan'} onClick={() => toggleFeature(key, label)}><i /></button>
                </div>
              );
            })}
          </div>
        </div>

        <div className="sa-sec-head">
          <h2 className="sa-title">Homepage &amp; branding</h2>
          <span className="sa-pill">Live preview</span>
        </div>
        <div className="sa-card">
          <div className="sa-preview" style={{ background: `linear-gradient(135deg, ${brand.color}, ${brand.color}cc)` }}>
            <span className="sa-label" style={{ color: 'rgba(255,255,255,.8)' }}>{brand.name || w.name}</span>
            <span className="sa-title">Train hard. Stay consistent.</span>
            <span className="sa-caption" style={{ color: 'rgba(255,255,255,.85)' }}>
              {[brand.phone, brand.email, brand.address].filter(Boolean).join(' · ') || 'Contact details not set'}
            </span>
          </div>
          <div className="sa-row sa-between sa-wrap sa-mt16">
            <span className="sa-caption">Brand colour</span>
            <div className="sa-swatches">
              {['#6e7bf2', '#2dd4bf', '#3fb97f', '#f0a13c', '#f26d6d'].map((c) => (
                <button key={c} type="button" className={brand.color === c ? 'on' : ''} style={{ background: c }}
                  aria-label={c} onClick={() => setBrand({ ...brand, color: c })} />
              ))}
              <input type="color" aria-label="Custom brand colour"
                value={/^#[0-9a-f]{6}$/i.test(brand.color) ? brand.color : '#6e7bf2'}
                onChange={(e) => setBrand({ ...brand, color: e.target.value })} />
            </div>
          </div>
          <div className="sa-grid2 sa-mt16" style={{ gap: 16 }}>
            <div className="sa-field"><label>Display name</label>
              <input value={brand.name} onChange={(e) => setBrand({ ...brand, name: e.target.value })} /></div>
            <div className="sa-field"><label>Phone</label>
              <input value={brand.phone} onChange={(e) => setBrand({ ...brand, phone: e.target.value })} /></div>
            <div className="sa-field"><label>Email</label>
              <input type="email" value={brand.email} onChange={(e) => setBrand({ ...brand, email: e.target.value })} /></div>
            <div className="sa-field"><label>Address</label>
              <input value={brand.address} onChange={(e) => setBrand({ ...brand, address: e.target.value })} /></div>
          </div>
          <button type="button" className="sa-btn primary full" disabled={busy === 'brand'} onClick={saveBrand}>
            {busy === 'brand' ? 'Saving…' : 'Save branding'}
          </button>
        </div>

        <button type="button" className={`sa-btn full ${suspended ? 'primary' : 'danger'}`}
          style={{ marginTop: 24 }} disabled={busy === 'suspend'} onClick={toggleSuspend}>
          <Ic n="shield" /> {suspended ? 'Activate workspace' : 'Suspend workspace'}
        </button>
        <p className="sa-caption sa-mt8" style={{ textAlign: 'center' }}>
          Suspended or expired workspaces block admin login and pause the member app until you reactivate.
        </p>
      </>)}

      {tab === 'billing' && (<>
        <div className="sa-card">
          <div className="sa-row sa-between sa-wrap">
            <div>
              <p className="sa-label">Current plan</p>
              <p className="sa-title sa-mt8">{curPlan?.name || planName(planKeyOf(w))} · {curPlan?.monthly ? inr(curPlan.monthly) : '—'} <span className="sa-caption">/ month</span></p>
            </div>
            <StatusPill w={w} />
          </div>
          <div className="sa-divider" />
          <div className="sa-kv"><span className="sa-caption">Next renewal</span><b>{fmtDate(w.planExpiresAt)}</b></div>
          <div className="sa-kv"><span className="sa-caption">Days remaining</span><b>{days === null ? '—' : `${days} days`}</b></div>
          <div className="sa-kv"><span className="sa-caption">Billing cycle</span><b>Monthly{w.planYearlyPrice ? ` · ${inr(w.planYearlyPrice)}/year` : ''}</b></div>
          {owner?.email && <div className="sa-kv"><span className="sa-caption">Owner</span><b className="sa-trunc">{owner.email}</b></div>}
          <div className="sa-meter sa-mt16">
            <i className={days !== null && days <= 4 ? 'bad' : days !== null && days <= 7 ? 'warn' : ''}
              style={{ width: `${days === null ? 100 : Math.max(6, Math.min(100, Math.round((days / 30) * 100)))}%` }} />
          </div>
        </div>

        <div className="sa-sec-head"><h2 className="sa-title">Change plan &amp; limits</h2></div>
        <div className="sa-card">
          <div className="sa-grid2" style={{ gap: 16 }}>
            <div className="sa-field"><label htmlFor="sa-d-plan">Plan</label>
              <select id="sa-d-plan" value={plan} onChange={(e) => setPlan(e.target.value)}>
                {planOptions.map((p) => <option key={p.key} value={p.key}>{p.name}{p.monthly ? ` · ${inr(p.monthly)}/mo` : ''}</option>)}
              </select></div>
            <div className="sa-field"><label htmlFor="sa-d-status">Status</label>
              <select id="sa-d-status" value={planStatus} onChange={(e) => setPlanStatus(e.target.value)}>
                {['active', 'trial', 'expired', 'suspended'].map((s) => <option key={s} value={s}>{planName(s)}</option>)}
              </select></div>
            <div className="sa-field"><label htmlFor="sa-d-expiry">Plan expiry</label>
              <input id="sa-d-expiry" type="date" value={expiry} onChange={(e) => setExpiry(e.target.value)} /></div>
            <div className="sa-field"><label htmlFor="sa-d-maxm">Max members</label>
              <input id="sa-d-maxm" type="number" min="0" placeholder="Plan limit" value={maxMembers} onChange={(e) => setMaxMembers(e.target.value)} /></div>
            <div className="sa-field"><label htmlFor="sa-d-maxs">Max staff</label>
              <input id="sa-d-maxs" type="number" min="0" placeholder="Plan limit" value={maxStaff} onChange={(e) => setMaxStaff(e.target.value)} /></div>
          </div>
          <div className="sa-row sa-wrap">
            <button type="button" className="sa-btn primary sa-grow" disabled={busy === 'plan'} onClick={savePlan}>
              {busy === 'plan' ? 'Saving…' : 'Save plan'}
            </button>
            <button type="button" className="sa-btn ghost" onClick={() => go('plans')}>View plans</button>
            <button type="button" className="sa-btn ghost" disabled={busy === 'extend'} onClick={extend}>Extend 30 days</button>
          </div>
        </div>

        <div className="sa-sec-head"><h2 className="sa-title">Record payment</h2></div>
        <form className="sa-card" onSubmit={recordPayment}>
          <div className="sa-grid2" style={{ gap: 16 }}>
            <div className="sa-field"><label htmlFor="sa-d-pay-amount">Amount (₹)</label>
              <input id="sa-d-pay-amount" type="number" min="1" step="any" required placeholder="0" inputMode="numeric"
                value={payForm.amount} onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })} /></div>
            <div className="sa-field"><label htmlFor="sa-d-pay-method">Method</label>
              <select id="sa-d-pay-method" value={payForm.method} onChange={(e) => setPayForm({ ...payForm, method: e.target.value })}>
                {PAY_METHODS.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
              </select></div>
            <div className="sa-field"><label htmlFor="sa-d-pay-date">Date</label>
              <input id="sa-d-pay-date" type="date" required value={payForm.date} onChange={(e) => setPayForm({ ...payForm, date: e.target.value })} /></div>
            <div className="sa-field"><label htmlFor="sa-d-pay-from">Period from</label>
              <input id="sa-d-pay-from" type="date" required value={payForm.periodFrom} onChange={(e) => setPayForm({ ...payForm, periodFrom: e.target.value })} /></div>
            <div className="sa-field"><label htmlFor="sa-d-pay-to">Period to</label>
              <input id="sa-d-pay-to" type="date" required value={payForm.periodTo} onChange={(e) => setPayForm({ ...payForm, periodTo: e.target.value })} /></div>
            <div className="sa-field"><label htmlFor="sa-d-pay-note">Note</label>
              <input id="sa-d-pay-note" placeholder="Optional" autoComplete="off" value={payForm.note} onChange={(e) => setPayForm({ ...payForm, note: e.target.value })} /></div>
          </div>
          <p className="sa-caption" style={{ marginBottom: 16 }}>Recording extends the plan expiry to the period-to date.</p>
          <button type="submit" className="sa-btn primary full" disabled={busy === 'pay'}>
            <Ic n="card" /> {busy === 'pay' ? 'Recording…' : 'Record payment'}
          </button>
        </form>

        <div className="sa-sec-head">
          <h2 className="sa-title">Payment history</h2>
          {planPayments.length > 0 && <span className="sa-pill">{planPayments.length}</span>}
        </div>
        <div className="sa-card flush">
          {planPayments.map((p, i) => (
            <div className="sa-list-row" key={p.id || p._id || `${p.date || p.createdAt}-${i}`}>
              <span className="sa-ic-wrap" style={{ color: 'var(--sa-green)' }}><Ic n="check" /></span>
              <span className="sa-grow">
                <b className="sa-block">{inr(p.amount)} · {payMethodName(p.method)}</b>
                <span className="sa-caption">
                  {fmtDate(p.date || p.createdAt)}
                  {(p.periodFrom || p.periodTo) && ` · ${fmtDate(p.periodFrom)} – ${fmtDate(p.periodTo)}`}
                  {p.note ? ` · ${p.note}` : ''}
                </span>
              </span>
              <span className="sa-pill green">Paid</span>
            </div>
          ))}
          {!planPayments.length && <p className="sa-empty">No plan payments recorded yet.</p>}
        </div>
      </>)}

      {tab === 'domains' && (<>
        <div className="sa-card flush">
          {domainsOf(w).map((d) => (
            <div className="sa-list-row sa-wrap" key={d.host}>
              <span className="sa-ic-wrap"><Ic n="globe" /></span>
              <span className="sa-grow" style={{ minWidth: 160 }}>
                <b className="sa-block" style={{ wordBreak: 'break-all' }}>{d.host}</b>
                <span className="sa-caption">{d.type === 'admin' ? 'Admin panel' : 'Landing + Member app'}</span>
              </span>
              <span className={`sa-pill ${d.verified ? 'green' : 'amber'}`}><i />{d.verified ? 'SSL live' : 'Pending'}</span>
              {!d.verified && (
                <button type="button" className="sa-btn ghost small" disabled={busy === `verify-${d.host}`}
                  onClick={() => domainAction(d.host, 'verify')}>Verify DNS</button>
              )}
              <button type="button" className="sa-btn danger small" disabled={busy === `remove-${d.host}`}
                onClick={() => domainAction(d.host, 'remove')}>Remove</button>
            </div>
          ))}
          {!domainsOf(w).length && <p className="sa-empty">No domains yet — connect the client domain below.</p>}
        </div>

        <div className="sa-card sa-mt16">
          <div className="sa-row">
            <span className="sa-ic-wrap" style={{ background: 'rgba(63,185,127,.14)', color: 'var(--sa-green)', border: 0 }}><Ic n="wifi" /></span>
            <div className="sa-grow">
              <b className="sa-block">Client tunnel onboarding</b>
              <span className="sa-caption">
                The client authorises their Cloudflare once; Feasy routes the tunnel and DNS from here.
                Until then, one CNAME record points their domain at Feasy and SSL is automatic once verified.
              </span>
            </div>
          </div>
          <div className="sa-inner sa-row sa-mt16">
            <span className="sa-code sa-grow">CNAME&nbsp; @&nbsp; →&nbsp; {cnameTarget}</span>
            <button type="button" className="sa-iconbtn" aria-label="Copy CNAME record" onClick={() => copy(`CNAME @ ${cnameTarget}`)}>
              <Ic n="copy" sm />
            </button>
          </div>
        </div>

        <div className="sa-sec-head"><h2 className="sa-title">Connect a domain</h2></div>
        <form className="sa-card" onSubmit={addDomain}>
          <div className="sa-grid2" style={{ gap: 16 }}>
            <div className="sa-field"><label>Domain</label>
              <input required placeholder="clientgym.com" autoComplete="off" autoCapitalize="none" value={domForm.host}
                onChange={(e) => setDomForm({ ...domForm, host: e.target.value })} /></div>
            <div className="sa-field"><label>Serves</label>
              <select value={domForm.type} onChange={(e) => setDomForm({ ...domForm, type: e.target.value })}>
                <option value="main">Landing + Member app</option><option value="admin">Admin panel</option>
              </select></div>
          </div>
          <button type="submit" className="sa-btn primary full" disabled={busy === 'domain'}>
            <Ic n="globe" /> {busy === 'domain' ? 'Adding…' : 'Add domain'}
          </button>
        </form>
        <button type="button" className="sa-btn ghost full sa-mt16" onClick={() => go('domains')}>
          <Ic n="globe" /> Manage all domains
        </button>
      </>)}

      <div className={`sa-scrim${editTarget ? ' show' : ''}`} onClick={() => setEditTarget(null)} />
      <div className={`sa-sheet${editTarget ? ' show' : ''}`} role="dialog" aria-modal="true"
        aria-label={editTarget ? `Edit ${roleName(editTarget.role)}` : 'Edit admin'}>
        <div className="sa-grab" />
        {editTarget && (
          <form onSubmit={saveEdit}>
            <h2 className="sa-title" style={{ marginBottom: 8 }}>
              Edit {roleName(editTarget.role).toLowerCase()} — {editTarget.name || editTarget.email}
            </h2>
            <p className="sa-caption" style={{ marginBottom: 16 }}>
              {w.name} · joined {fmtDate(editTarget.createdAt || editTarget.joinedAt)} · last login {fmtDateTime(editTarget.lastLoginAt)}
            </p>
            <div className="sa-field"><label htmlFor="sa-edit-name">Name</label>
              <input id="sa-edit-name" required maxLength={120} value={editForm.name}
                onChange={(e) => setEditForm({ ...editForm, name: e.target.value })} /></div>
            <div className="sa-field"><label htmlFor="sa-edit-phone">Phone (WhatsApp)</label>
              <input id="sa-edit-phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="+91 98765 43210"
                value={editForm.phone} onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })} /></div>
            <div className="sa-field"><label htmlFor="sa-edit-email">Email (login ID)</label>
              <input id="sa-edit-email" required type="email" autoComplete="off" autoCapitalize="none"
                value={editForm.email} onChange={(e) => setEditForm({ ...editForm, email: e.target.value })} />
              <p className="sa-hint">Changing the login ID signs this account out everywhere.</p></div>
            <div className="sa-field"><label htmlFor="sa-edit-role">Role</label>
              <select id="sa-edit-role" value={editForm.role}
                onChange={(e) => setEditForm({ ...editForm, role: e.target.value })}>
                <option value="owner">Owner</option><option value="admin">Admin</option>
                <option value="staff">Staff</option><option value="accountant">Accountant</option>
                <option value="readonly">Read-only</option>
              </select></div>
            <div className="sa-row sa-between" style={{ marginBottom: 16 }}>
              <span>
                <b className="sa-block">Account active</b>
                <span className="sa-caption">{editForm.active ? 'Can sign in to the admin panel' : 'Disabled — sign-in blocked'}</span>
              </span>
              <button type="button" className={`sa-switch${editForm.active ? ' on' : ''}`}
                aria-label="Account active" aria-pressed={editForm.active}
                onClick={() => setEditForm({ ...editForm, active: !editForm.active })}><i /></button>
            </div>
            <button type="submit" className="sa-btn primary full" disabled={busy === `edit-${idOf(editTarget)}`}>
              {busy === `edit-${idOf(editTarget)}` ? 'Saving…' : 'Save changes'}
            </button>
            <button type="button" className="sa-btn ghost full sa-mt8" onClick={() => setEditTarget(null)}>Cancel</button>
            <p className="sa-caption sa-mt16">Password is separate — use Reset password on the card.</p>
          </form>
        )}
      </div>
    </section>
  );
}

function AddWorkspace({ plans, go, toast, done }) {
  const planOptions = plans.length ? plans : ['starter', 'growth', 'pro', 'enterprise'].map((k) => ({ key: k, name: planName(k), monthly: 0, limits: {} }));
  const [f, setF] = useState({ name: '', businessType: 'gym', plan: 'growth', slug: '', domain: '',
    ownerName: '', ownerEmail: '', ownerPassword: '', ownerPhone: '', trial: true });
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const slugPreview = (f.slug || f.name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const submit = async (e) => {
    e.preventDefault(); setBusy(true);
    try {
      const d = await req('/super/workspaces', { method: 'POST', body: {
        name: f.name.trim(), businessType: f.businessType, type: f.businessType, plan: f.plan, slug: slugPreview,
        domain: f.domain.trim().toLowerCase() || undefined,
        planStatus: f.trial ? 'trial' : 'active', trial: f.trial,
        phone: f.ownerPhone.trim() || undefined,
        owner: { name: f.ownerName.trim(), email: f.ownerEmail.trim(), password: f.ownerPassword },
        ownerName: f.ownerName.trim(), ownerEmail: f.ownerEmail.trim(), ownerPassword: f.ownerPassword,
      } });
      const w = d.workspace || d.tenant || d;
      if (f.domain.trim() && idOf(w) && !domainsOf(w).some((x) => x.host === f.domain.trim().toLowerCase())) {
        await req(`/super/workspaces/${idOf(w)}/domains`,
          { method: 'POST', body: { host: f.domain.trim().toLowerCase(), type: 'main' } }).catch(() => {});
      }
      toast(`${f.name.trim()} created${f.trial ? ' · trial started' : ''} · owner login ready`);
      done(w);
    } catch (err) { toast(err.message); setBusy(false); }
  };
  return (
    <section className="sa-screen">
      <button type="button" className="sa-back" onClick={() => go('workspaces')}><Ic n="chevL" /> Workspaces</button>
      <h1 className="sa-display" style={{ marginBottom: 8 }}>Add workspace</h1>
      <p className="sa-caption" style={{ marginBottom: 24 }}>Onboard a gym in about a minute. Domains can be connected right after.</p>
      <form onSubmit={submit}>
        <div className="sa-card">
          <div className="sa-field"><label htmlFor="sa-nw-name">Gym name</label>
            <input id="sa-nw-name" placeholder="e.g. Sunrise Fitness Club" required autoComplete="off" value={f.name} onChange={set('name')} />
            <p className="sa-hint">{slugPreview ? `Workspace slug: ${slugPreview} · ${slugPreview}.feasy.in` : 'Workspace slug appears here'}</p></div>
          <div className="sa-grid2" style={{ gap: 16 }}>
            <div className="sa-field"><label htmlFor="sa-nw-owner">Owner name</label>
              <input id="sa-nw-owner" placeholder="Full name" required value={f.ownerName} onChange={set('ownerName')} /></div>
            <div className="sa-field"><label htmlFor="sa-nw-phone">Owner mobile (WhatsApp)</label>
              <input id="sa-nw-phone" inputMode="tel" placeholder="+91 " value={f.ownerPhone} onChange={set('ownerPhone')} /></div>
            <div className="sa-field"><label htmlFor="sa-nw-email">Owner email (admin ID)</label>
              <input id="sa-nw-email" type="email" placeholder="owner@gym.com" required value={f.ownerEmail} onChange={set('ownerEmail')} /></div>
            <div className="sa-field"><label htmlFor="sa-nw-pass">Owner password</label>
              <input id="sa-nw-pass" placeholder="Set the owner admin password" autoComplete="off" required value={f.ownerPassword} onChange={set('ownerPassword')} /></div>
            <div className="sa-field"><label htmlFor="sa-nw-type">Business type</label>
              <select id="sa-nw-type" value={f.businessType} onChange={set('businessType')}>
                <option value="gym">Gym</option><option value="education">Education</option>
                <option value="library">Library</option><option value="general">General</option>
              </select></div>
            <div className="sa-field"><label htmlFor="sa-nw-slug">Workspace address</label>
              <div className="sa-suffix">
                <input id="sa-nw-slug" placeholder="ironparadise" autoComplete="off" autoCapitalize="none" value={f.slug} onChange={set('slug')} />
                <span>.feasy.in</span>
              </div></div>
            <div className="sa-field" style={{ marginBottom: 0 }}><label htmlFor="sa-nw-domain">Client domain (optional)</label>
              <input id="sa-nw-domain" placeholder="theirgym.com" autoComplete="off" autoCapitalize="none" value={f.domain} onChange={set('domain')} />
              <p className="sa-hint">Landing + member app on the root, admin on admin.theirgym.com</p></div>
          </div>
        </div>

        <div className="sa-sec-head"><h2 className="sa-title">Plan</h2></div>
        {planOptions.map((p) => (
          <button key={p.key} type="button" className={`sa-plan-opt${f.plan === p.key ? ' on' : ''}`}
            aria-pressed={f.plan === p.key} onClick={() => setF({ ...f, plan: p.key })}>
            <span className="sa-radio" />
            <span className="sa-grow">
              <b className="sa-block">{p.name}{p.hot ? ' · Most popular' : ''}</b>
              <span className="sa-caption">
                {p.limits?.maxMembers ? `Up to ${num(p.limits.maxMembers).toLocaleString('en-IN')} members` : 'Unlimited members'}
                {p.limits?.maxStaff ? ` · ${p.limits.maxStaff} staff` : ' · unlimited staff'}
              </span>
            </span>
            <b>{p.monthly ? inr(p.monthly) : '—'}<span className="sa-caption">/mo</span></b>
          </button>
        ))}

        <div className="sa-card sa-mt16">
          <div className="sa-row">
            <div className="sa-grow">
              <b className="sa-block">Start with 14-day free trial</b>
              <span className="sa-caption">No payment needed today. Reminder before it ends.</span>
            </div>
            <button type="button" className={`sa-switch${f.trial ? ' on' : ''}`} aria-label="Start free trial"
              aria-pressed={f.trial} onClick={() => setF({ ...f, trial: !f.trial })}><i /></button>
          </div>
        </div>
        <button type="submit" className="sa-btn primary full" style={{ marginTop: 24 }} disabled={busy}>
          <Ic n="zap" /> {busy ? 'Creating…' : 'Create workspace'}
        </button>
        <p className="sa-caption sa-mt16" style={{ textAlign: 'center' }}>
          Features, limits and starter fee plans are seeded automatically from the plan.
        </p>
      </form>
    </section>
  );
}

const PLAN_TAGS = {
  starter: 'For new gyms finding their feet', growth: 'For gyms that are filling up',
  pro: 'For multi-branch brands', enterprise: 'Unlimited, white-label, everything on',
};
function Plans({ plans, workspaces, mrr, loading, onCreate }) {
  const [billing, setBilling] = useState('monthly');
  const annual = billing === 'annual';
  const featList = (p) => {
    if (Array.isArray(p.features)) return p.features.map((x) => typeof x === 'string'
      ? (FEATURES.find(([k]) => k === x)?.[1] || humanize(x)) : humanize(x.key || x.name || ''));
    if (p.features && typeof p.features === 'object') {
      return Object.entries(p.features).filter(([, v]) => v)
        .map(([k]) => FEATURES.find(([f]) => f === k)?.[1] || humanize(k));
    }
    return [];
  };
  const savePct = (p) => p.monthly && p.yearly
    ? Math.max(0, Math.round((1 - p.yearly / (p.monthly * 12)) * 100)) : 17;
  return (
    <section className="sa-screen">
      <h1 className="sa-display" style={{ marginBottom: 8 }}>Plans</h1>
      <p className="sa-caption" style={{ marginBottom: 24 }}>What gyms pay Feasy. Shown in each admin’s “My Plan” screen.</p>
      <div className="sa-seg" style={{ marginBottom: 24 }} role="group" aria-label="Billing period">
        <button type="button" className={!annual ? 'on' : ''} onClick={() => setBilling('monthly')}>Monthly</button>
        <button type="button" className={annual ? 'on' : ''} onClick={() => setBilling('annual')}>
          Annual{plans[0] ? ` · save ${savePct(plans.find((p) => p.hot) || plans[0])}%` : ''}
        </button>
      </div>
      <div className="sa-plans">
        {plans.map((p, pIdx) => {
          const count = workspaces.filter((w) => planKeyOf(w) === p.key).length;
          const price = annual ? p.yearly : p.monthly;
          return (
            <div className={`sa-card sa-plan-card${p.hot ? ' hot' : ''}`} key={p.key}>
              <div className="sa-row sa-between">
                <div className="sa-grow">
                  <p className="sa-label" style={p.hot ? { color: 'var(--sa-accent)' } : undefined}>
                    {p.name}{p.hot ? ' · Most popular' : ''}
                  </p>
                  <p className="sa-caption sa-mt8">{PLAN_TAGS[p.key] || 'Feasy plan'}</p>
                </div>
                <span className="sa-pill">{count} gyms</span>
              </div>
              <p style={{ margin: '16px 0' }}>
                <span className="sa-display">{inr(price)}</span>{' '}
                <span className="sa-caption">/ {annual ? 'year' : 'month'}{annual && price ? ` · ${inr(Math.round(price / 12))}/mo effective` : ''}</span>
              </p>
              <div>
                <div className="sa-feat">
                  <span className="sa-tick yes"><Ic n="check" sm /></span>
                  <span>{p.limits?.maxMembers ? `${num(p.limits.maxMembers).toLocaleString('en-IN')} members` : 'Unlimited members'}
                    {' · '}{p.limits?.maxStaff ? `${p.limits.maxStaff} staff` : 'unlimited staff'}</span>
                </div>
                <div className="sa-caption" style={{ margin: '8px 0' }}>
                  {pIdx === 0 ? 'Includes' : `Everything in ${plans[pIdx - 1].name}, plus`}:
                </div>
                {differentiators(plans, pIdx).map((feat) => (
                  <div className="sa-feat" key={feat}>
                    <span className="sa-tick yes"><Ic n="check" sm /></span><span>{feat}</span>
                  </div>
                ))}
              </div>
              <button type="button" className={`sa-btn full ${p.hot ? 'primary' : 'ghost'}`}
                style={{ marginTop: 16 }} onClick={onCreate}>Create on {p.name}</button>
            </div>
          );
        })}
      </div>
      {!!plans.length && <div className="sa-card sa-mt16"><PlanCompareTable plans={plans} currentId={null} /></div>}
      {!plans.length && <div className="sa-card"><p className="sa-empty">{loading ? 'Loading plans…' : 'No plans returned by the server yet.'}</p></div>}
      <div className="sa-card sa-mt16">
        <div className="sa-row">
          <span className="sa-ic-wrap" style={{ background: 'rgba(110,123,242,.15)', color: 'var(--sa-accent)', border: 0 }}><Ic n="trend" /></span>
          <div className="sa-grow">
            <b className="sa-block">{inr(mrr)} MRR today</b>
            <span className="sa-caption">Every new workspace can start on a 14-day free trial, no card needed.</span>
          </div>
          <button type="button" className="sa-btn primary small" onClick={onCreate}>Create trial</button>
        </div>
      </div>
    </section>
  );
}

function Domains({ workspaces, toast, reload, openDetail, cnameTarget }) {
  const [wsId, setWsId] = useState('');
  const [host, setHost] = useState('');
  const [type, setType] = useState('main');
  const [busy, setBusy] = useState('');
  const all = workspaces.flatMap((w) => domainsOf(w).map((d) => ({ ...d, ws: w })));
  const assign = async () => {
    const target = wsId || idOf(workspaces[0]);
    if (!target || !host.trim()) { toast('Pick a workspace and enter a domain'); return; }
    setBusy('assign');
    try {
      const d = await req(`/super/workspaces/${target}/domains`, { method: 'POST', body: { host: host.trim().toLowerCase(), type } });
      toast(`${host.trim().toLowerCase()} assigned — client adds CNAME @ → ${d.cnameTarget || cnameTarget}`);
      setHost(''); reload();
    } catch (e) { toast(e.message); }
    setBusy('');
  };
  const act = async (w, d, action) => {
    setBusy(`${action}-${d.host}`);
    try {
      const r = action === 'verify'
        ? await req(`/super/workspaces/${idOf(w)}/domains/${encodeURIComponent(d.host)}/verify`, { method: 'POST', body: {} })
        : await req(`/super/workspaces/${idOf(w)}/domains/${encodeURIComponent(d.host)}`, { method: 'DELETE' });
      toast(action === 'verify' ? (r.verified === false ? 'DNS not verified yet' : 'Domain verified') : 'Domain removed');
      reload();
    } catch (e) { toast(e.message); }
    setBusy('');
  };
  const step = (n, title, desc) => (
    <div className="sa-step" key={n}>
      <span className="sa-stepnum">{n}</span>
      <div className="sa-grow"><b className="sa-block">{title}</b><span className="sa-caption">{desc}</span></div>
    </div>
  );
  return (
    <section className="sa-screen">
      <h1 className="sa-display" style={{ marginBottom: 8 }}>Domains</h1>
      <p className="sa-caption" style={{ marginBottom: 24 }}>
        Each client domain routes through a tunnel in the client’s Cloudflare, controlled from Feasy. SSL is automatic.
      </p>
      <div className="sa-card flush">
        {all.map((d) => (
          <div className="sa-list-row sa-wrap" key={`${idOf(d.ws)}-${d.host}`}>
            <span className="sa-ic-wrap"><Ic n="globe" /></span>
            <span className="sa-grow" style={{ minWidth: 160 }}>
              <b className="sa-trunc sa-block">{d.host}</b>
              <span className="sa-caption sa-trunc sa-block">{d.ws.name} · {d.type === 'admin' ? 'Admin panel' : 'Landing + Member app'}</span>
            </span>
            <span className={`sa-pill ${d.verified ? 'green' : 'amber'}`}><i />{d.verified ? 'Live' : 'Pending'}</span>
            {!d.verified && (
              <button type="button" className="sa-btn ghost small" disabled={busy === `verify-${d.host}`}
                onClick={() => act(d.ws, d, 'verify')}>Verify</button>
            )}
            <button type="button" className="sa-btn danger small" disabled={busy === `remove-${d.host}`}
              onClick={() => act(d.ws, d, 'remove')}>Remove</button>
            <button type="button" className="sa-btn ghost small" onClick={() => openDetail(d.ws)}>Workspace</button>
          </div>
        ))}
        {!all.length && <p className="sa-empty">No domains assigned yet.</p>}
      </div>

      <div className="sa-sec-head"><h2 className="sa-title">Connect a domain</h2></div>
      <div className="sa-card">
        <div className="sa-grid2" style={{ gap: 16 }}>
          <div className="sa-field"><label htmlFor="sa-dom-name">Domain</label>
            <input id="sa-dom-name" placeholder="theirgym.com" autoComplete="off" autoCapitalize="none"
              value={host} onChange={(e) => setHost(e.target.value)} /></div>
          <div className="sa-field"><label htmlFor="sa-dom-ws">Workspace</label>
            <select id="sa-dom-ws" value={wsId} onChange={(e) => setWsId(e.target.value)}>
              {workspaces.map((w) => <option key={idOf(w)} value={idOf(w)}>{w.name}</option>)}
            </select></div>
          <div className="sa-field"><label htmlFor="sa-dom-type">Serves</label>
            <select id="sa-dom-type" value={type} onChange={(e) => setType(e.target.value)}>
              <option value="main">Landing + Member app</option><option value="admin">Admin panel</option>
            </select></div>
        </div>
        <button type="button" className="sa-btn primary full" disabled={busy === 'assign' || !workspaces.length} onClick={assign}>
          <Ic n="plus" /> {busy === 'assign' ? 'Connecting…' : 'Connect domain'}
        </button>
        <p className="sa-caption sa-mt16">
          The client then adds one DNS record — <span className="sa-code">CNAME @ → {cnameTarget}</span> — and you verify it here.
          No domain yet? Every workspace also gets <b>name.feasy.in</b> automatically.
        </p>
      </div>

      <div className="sa-sec-head"><h2 className="sa-title">How onboarding works</h2></div>
      <div className="sa-card">
        {step(1, 'Client authorises once', 'A Cloudflare login link — they pick their domain and approve. No password shared.')}
        {step(2, 'Feasy creates the tunnel', 'Tunnel + DNS routes are created and controlled from here.')}
        {step(3, 'Assign & go live', 'Domain is assigned to the workspace. Landing, member app and admin resolve instantly.')}
      </div>
    </section>
  );
}

function Settings({ user, theme, setTheme, toast, logout, go, total, mrr }) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [busy, setBusy] = useState(false);
  const [alerts, setAlerts] = useState(() => {
    try { return { renew: true, trialEnd: true, domain: false, weekly: true, ...JSON.parse(safeStorage.get('feasy-super-alerts') || '{}') }; }
    catch { return { renew: true, trialEnd: true, domain: false, weekly: true }; }
  });
  const toggleAlert = (key, label) => {
    const updated = { ...alerts, [key]: !alerts[key] };
    setAlerts(updated);
    safeStorage.set('feasy-super-alerts', JSON.stringify(updated));
    toast(`${label} ${updated[key] ? 'on' : 'off'}`);
  };
  const change = async (e) => {
    e.preventDefault(); setBusy(true);
    try {
      await req('/auth/change-password', { method: 'POST', body: { currentPassword: current, newPassword: next, password: next } });
      setCurrent(''); setNext(''); toast('Super admin password updated');
    } catch (err) { toast(err.message); }
    setBusy(false);
  };
  const alertRow = (key, label, cap) => (
    <div className="sa-list-row" key={key}>
      <div className="sa-grow"><b className="sa-block">{label}</b><span className="sa-caption">{cap}</span></div>
      <button type="button" className={`sa-switch${alerts[key] ? ' on' : ''}`} aria-label={label}
        aria-pressed={Boolean(alerts[key])} onClick={() => toggleAlert(key, label)}><i /></button>
    </div>
  );
  const setRow = (icon, title, cap, onClick) => (
    <button type="button" className="sa-list-row" onClick={onClick}>
      <span className="sa-ic-wrap"><Ic n={icon} /></span>
      <span className="sa-grow">
        <b className="sa-trunc sa-block">{title}</b>
        <span className="sa-caption sa-trunc sa-block">{cap}</span>
      </span>
      <Ic n="chevR" />
    </button>
  );
  return (
    <section className="sa-screen">
      <h1 className="sa-display" style={{ marginBottom: 24 }}>Settings</h1>
      <div className="sa-card">
        <div className="sa-row">
          <div className="sa-avatar big">{initials(user?.name || 'S')}</div>
          <div className="sa-grow">
            <b className="sa-trunc sa-block">{user?.name || 'Super admin'}</b>
            <span className="sa-caption sa-trunc sa-block">Super Admin · {user?.email || 'Platform owner'}</span>
          </div>
          <span className="sa-pill violet">Owner</span>
        </div>
      </div>

      <div className="sa-sec-head"><h2 className="sa-title">Appearance</h2></div>
      <div className="sa-seg" role="group" aria-label="Theme">
        <button type="button" className={theme === 'dark' ? 'on' : ''} onClick={() => setTheme('dark')}>Linear Dark</button>
        <button type="button" className={theme === 'light' ? 'on' : ''} onClick={() => setTheme('light')}>Apple Light</button>
      </div>

      <div className="sa-sec-head"><h2 className="sa-title">Alerts to you</h2></div>
      <div className="sa-card flush">
        {alertRow('renew', 'Renewal due', 'When a gym’s plan expires within 3 days')}
        {alertRow('trialEnd', 'Trial ending', 'When a free trial has 2 days left')}
        {alertRow('domain', 'Domain issues', 'Tunnel offline or SSL problem')}
        {alertRow('weekly', 'Weekly summary', 'MRR, new gyms and churn, every Monday')}
      </div>

      <div className="sa-sec-head"><h2 className="sa-title">Platform</h2></div>
      <div className="sa-card flush">
        {setRow('globe', 'Domains', 'Client tunnels, DNS & SSL', () => go('domains'))}
        {setRow('layers', 'Plans', 'Pricing & features', () => go('plans'))}
        {setRow('card', 'Payment methods', 'UPI, bank transfer, cash, card', () => toast('Plan payments are recorded per workspace, in Billing'))}
        {setRow('building', 'Workspaces', `${total} gyms · ${inr(mrr)} MRR`, () => go('workspaces'))}
      </div>

      <div className="sa-sec-head"><h2 className="sa-title">Security</h2></div>
      <form className="sa-card" onSubmit={change}>
        <div className="sa-grid2" style={{ gap: 16 }}>
          <div className="sa-field"><label htmlFor="sa-cur-pass">Current password</label>
            <input id="sa-cur-pass" type="password" required autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} /></div>
          <div className="sa-field"><label htmlFor="sa-new-pass">New password</label>
            <input id="sa-new-pass" type="password" required autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} /></div>
        </div>
        <button type="submit" className="sa-btn primary full" disabled={busy}>{busy ? 'Updating…' : 'Update password'}</button>
      </form>

      <button type="button" className="sa-btn danger full" style={{ marginTop: 24 }} onClick={logout}>
        <Ic n="logout" /> Sign out
      </button>
      <p className="sa-caption sa-mt16" style={{ textAlign: 'center' }}>Feasy Super Admin</p>
    </section>
  );
}
