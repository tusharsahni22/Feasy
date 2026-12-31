import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import './SuperAdmin.css';
import { ADMIN_ORIGIN } from '../lib/host.js';

/* Feasy Super Admin — real-data port of the approved prototype.
   Talks to /api/super/* (see task contract). Uses fetch directly (not
   api/client.js) so its 401-redirect interceptor can't bounce a
   super-admin login/denied state to the staff login. Token key is the
   shared 'feasy_token' so staff + super sessions are the same JWT. */
const BASE = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');
async function req(path, opts = {}) {
  const token = localStorage.getItem('feasy_token');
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

/* ---------- defensive normalisers (backend built in parallel) ---------- */
const arr = (d, ...keys) => Array.isArray(d) ? d : (keys.map((k) => d?.[k]).find(Array.isArray) || []);
const idOf = (x) => x?.id || x?._id || '';
const planKeyOf = (w) => String(typeof w?.plan === 'object' ? (w.plan.key || w.plan.id || w.plan.name || '') : (w?.plan || '')).toLowerCase();
const planName = (k) => k ? k.charAt(0).toUpperCase() + k.slice(1) : '—';
const num = (v, d = 0) => { const n = Number(v); return Number.isFinite(n) ? n : d; };
const inr = (v) => `₹${num(v).toLocaleString('en-IN')}`;
const fmtDate = (v) => v ? new Date(v).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }) : '—';
const dateInput = (v) => v ? new Date(v).toISOString().slice(0, 10) : '';
const istToday = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
function addMonthsInput(dateStr, months) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const last = new Date(Date.UTC(y, m - 1 + months + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + months, Math.min(d, last))).toISOString().slice(0, 10);
}
const PAY_METHODS = [['upi', 'UPI'], ['cash', 'Cash'], ['card', 'Card'], ['bank', 'Bank transfer']];
const payMethodName = (m) => PAY_METHODS.find(([k]) => k === String(m || '').toLowerCase())?.[1] || planName(String(m || ''));
function statusOf(w) {
  const s = String(w?.planStatus || w?.status || '').toLowerCase();
  if (w?.suspended || s === 'suspended') return 'Suspended';
  if (s === 'expired') return 'Expired';
  if (s === 'trial' || s === 'trialing') return 'Trial';
  const exp = w?.planExpiresAt ? new Date(w.planExpiresAt).getTime() : 0;
  if (exp && exp < Date.now()) return 'Expired';
  if (exp && exp - Date.now() < 30 * 864e5) return 'Expiring';
  return 'Active';
}
const PILL = { Active: 'green', Trial: 'amber', Expiring: 'amber', Expired: 'red', Suspended: 'red' };
const DOT = { Active: '', Trial: 'amber', Expiring: 'amber', Expired: 'red', Suspended: 'grey' };
const domainsOf = (w) => arr(w?.domains).map((d) => typeof d === 'string' ? { host: d, type: 'main', verified: false } : d);
const primaryDomain = (w) => domainsOf(w)[0]?.host || (w?.slug ? `${w.slug}.feasy.in` : '—');
const membersOf = (w) => num(w?.members ?? w?.memberCount ?? w?.counts?.members);
const staffOf = (w) => num(w?.staff ?? w?.staffCount ?? w?.counts?.staff);
function normPlan(p) {
  const key = String(p.key || p.id || p._id || p.name || '').toLowerCase();
  return {
    key, name: p.name || planName(key),
    monthly: num(p.monthlyPrice ?? p.priceMonthly ?? p.monthly ?? p.price),
    yearly: num(p.yearlyPrice ?? p.priceYearly ?? p.yearly, num(p.monthlyPrice ?? p.price) * 10),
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
const humanize = (k) => k.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase());
const NAV = [
  ['dashboard', 'Dashboard', 'Home', 'grid'], ['workspaces', 'Workspaces', 'Spaces', 'building'],
  ['plans', 'Plans', 'Plans', 'card'], ['domains', 'Domains', 'Domains', 'globe'],
  ['settings', 'Settings', 'Settings', 'sliders'],
];
const ICONS = {
  grid: <><rect x="3" y="3" width="8" height="8" rx="2" /><rect x="13" y="3" width="8" height="8" rx="2" /><rect x="3" y="13" width="8" height="8" rx="2" /><rect x="13" y="13" width="8" height="8" rx="2" /></>,
  building: <><rect x="4" y="3" width="16" height="18" rx="2" /><path d="M9 21v-4h6v4M8 7h2m4 0h2M8 11h2m4 0h2" /></>,
  card: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M3 10h18" /></>,
  globe: <><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c3 3.5 3 14.5 0 18M12 3c-3 3.5-3 14.5 0 18" /></>,
  sliders: <><path d="M4 7h10M18 7h2M4 17h4M12 17h8" /><circle cx="16" cy="7" r="2" /><circle cx="10" cy="17" r="2" /></>,
  search: <><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
  chev: <path d="m9 5 7 7-7 7" />,
  back: <path d="M20 12H5m6-7-7 7 7 7" />,
  check: <path d="m4 12.5 5 5L20 6.5" />,
  copy: <><rect x="9" y="9" width="11" height="11" rx="2" /><path d="M5 15V6a2 2 0 0 1 2-2h9" /></>,
  ext: <path d="M14 4h6v6M20 4 11 13M19 13v6a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h6" />,
  shield: <><path d="M12 3 5 5.5V11c0 5 3 8 7 10 4-2 7-5 7-10V5.5Z" /><path d="m9 11.5 2 2 4-4.5" /></>,
  alert: <><path d="M12 4 2.5 20h19Z" /><path d="M12 10v4m0 3v.5" /></>,
  x: <path d="M6 6l12 12M18 6 6 18" />,
  sun: <><circle cx="12" cy="12" r="4" /><path d="M12 2v2m0 16v2M2 12h2m16 0h2M4.5 4.5l1.5 1.5m12 12 1.5 1.5m0-15L18 6M6 18l-1.5 1.5" /></>,
  moon: <path d="M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5Z" />,
  out: <path d="M15 4h3a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-3M10 8l-4 4 4 4m-4-4h11" />,
  key: <><circle cx="8" cy="14" r="4.5" /><path d="m11.5 10.5 8-8m-3 3 3 3m-6 0 2.5 2.5" /></>,
};
const Ic = ({ n, sm }) => <svg className={`sa-ic${sm ? ' sm' : ''}`} viewBox="0 0 24 24" aria-hidden="true">{ICONS[n]}</svg>;
const avatarCls = (name) => `a${(String(name || '?').charCodeAt(0) % 6) + 1}`;
const StatusPill = ({ w }) => { const s = statusOf(w); return <span className={`sa-pill ${PILL[s]}`}><span className={`sa-dot ${DOT[s]}`} />{s}</span>; };

export default function SuperAdmin() {
  const [theme, setTheme] = useState(() => localStorage.getItem('feasy-super-theme') || 'dark');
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
  const [showAdd, setShowAdd] = useState(false);
  const [toastMsg, setToastMsg] = useState('');
  const toastTimer = useRef(null);
  const searchRef = useRef(null);

  const toast = useCallback((m) => {
    setToastMsg(m); clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToastMsg(''), 4200);
  }, []);
  useEffect(() => { localStorage.setItem('feasy-super-theme', theme); }, [theme]);
  useEffect(() => { document.title = 'Feasy Super Admin'; }, []);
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
    if (!localStorage.getItem('feasy_token')) { setPhase('login'); return; }
    req('/auth/me').then((d) => enter(d.user || d))
      .catch((e) => { if (e.status === 401) localStorage.removeItem('feasy_token'); setPhase('login'); if (e.status !== 401) toast(e.message); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const logout = () => {
    localStorage.removeItem('feasy_token');
    setUser(null); setDetail(null); setScreen('dashboard'); setPhase('login');
  };
  const go = (s) => { setScreen(s); window.scrollTo({ top: 0 }); };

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
    const expiringRaw = arr(overview?.expiringSoon || overview?.expiring, 'workspaces');
    const expiring = expiringRaw.length
      ? expiringRaw.map((x) => workspaces.find((w) => idOf(w) === idOf(x)) || x)
      : workspaces.filter((w) => ['Expiring', 'Expired'].includes(statusOf(w)));
    const mixRaw = overview?.planMix || overview?.plans;
    let mix;
    if (Array.isArray(mixRaw)) mix = mixRaw.map((m) => ({ key: String(m.plan || m.key || m.name || '').toLowerCase(), count: num(m.count) }));
    else if (mixRaw && typeof mixRaw === 'object') mix = Object.entries(mixRaw).map(([key, count]) => ({ key: key.toLowerCase(), count: num(count?.count ?? count) }));
    else {
      const counts = {};
      workspaces.forEach((w) => { const k = planKeyOf(w) || 'unknown'; counts[k] = (counts[k] || 0) + 1; });
      mix = Object.entries(counts).map(([key, count]) => ({ key, count }));
    }
    return {
      mrr, expiring, mix: mix.filter((m) => m.count > 0),
      total: num(overview?.totalWorkspaces ?? overview?.workspaces ?? overview?.counts?.workspaces, workspaces.length),
      active: num(overview?.activeWorkspaces ?? overview?.active, byStatus('Active') + byStatus('Expiring')),
      trial: num(overview?.trialWorkspaces ?? overview?.trial, byStatus('Trial')),
      expired: num(overview?.expiredWorkspaces ?? overview?.expired, byStatus('Expired')),
      members: num(overview?.totalMembers ?? overview?.members, workspaces.reduce((s, w) => s + membersOf(w), 0)),
      trend: arr(overview?.mrrTrend || overview?.revenueTrend).map((x) => num(x?.value ?? x?.mrr ?? x)).filter((n) => n > 0),
    };
  }, [overview, workspaces, plans]);

  const filtered = workspaces.filter((w) =>
    (filter === 'all' || statusOf(w) === filter) &&
    (!query || `${w.name} ${primaryDomain(w)} ${planKeyOf(w)} ${w.owner?.email || ''}`.toLowerCase().includes(query.toLowerCase())));

  const shell = (children, loginFrame) => (
    <div className="sapp" data-theme={theme}>
      <div className="sa-ambient" />
      <div className={`sa-frame${loginFrame ? ' sa-login-frame' : ''}`}>{children}</div>
      <div className={`sa-toast sa-glass${toastMsg ? ' on' : ''}`} role="status" aria-live="polite">{toastMsg}</div>
    </div>
  );

  if (phase === 'checking') return shell(
    <main className="sa-main"><div className="sa-loginwrap"><div className="sa-row"><span className="sa-spin" /><span className="sa-muted">Checking your session…</span></div></div></main>, true);
  if (phase === 'login' || phase === 'denied') return shell(
    <main className="sa-main">
      <div className="sa-loginwrap">
        {phase === 'denied' ? (
          <div className="sa-login sa-glass">
            <div className="sa-stack8" style={{ alignItems: 'center', textAlign: 'center' }}>
              <div className="sa-logo big">F</div>
              <h2 className="sa-mt8">Access denied</h2>
              <p className="sa-t1 sa-muted">{user?.email || 'This account'} is not a Feasy super admin. Sign out and use the platform owner account.</p>
            </div>
            <button type="button" className="sa-btn primary" style={{ width: '100%' }} onClick={logout}>Log out</button>
          </div>
        ) : <LoginForm onLogin={enter} toast={toast} />}
      </div>
    </main>, true);

  const firstName = (user?.name || 'there').split(' ')[0];
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';

  return shell(<>
    <aside className="sa-side sa-glass">
      <div className="sa-brand">
        <div className="sa-logo">F</div>
        <div style={{ minWidth: 0 }}>
          <div className="sa-t2 sa-b sa-ellipsis">Feasy</div>
          <div className="sa-t1 sa-muted sa-ellipsis">Super Admin</div>
        </div>
      </div>
      <nav className="sa-nav" aria-label="Super admin">
        {NAV.map(([key, label, , icon]) => (
          <button key={key} type="button" className={screen === key || (key === 'workspaces' && screen === 'detail') ? 'on' : ''} onClick={() => go(key)}>
            <Ic n={icon} />{label}
            {key === 'workspaces' && <span className="sa-count">{workspaces.length}</span>}
          </button>
        ))}
      </nav>
      <div className="sa-user sa-inner">
        <div className="sa-avatar">{(user?.name || 'S').charAt(0).toUpperCase()}</div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="sa-t2 sa-b sa-ellipsis">{user?.name || 'Super admin'}</div>
          <div className="sa-t1 sa-muted sa-ellipsis">Platform owner</div>
        </div>
        <button type="button" className="sa-iconbtn" aria-label="Sign out" onClick={logout}><Ic n="out" sm /></button>
      </div>
    </aside>

    <main className="sa-main">
      <div className="sa-topbar">
        <label className="sa-search">
          <Ic n="search" sm />
          <input ref={searchRef} type="search" placeholder="Search workspaces, domains, admins…" aria-label="Search workspaces"
            value={query} onChange={(e) => { setQuery(e.target.value); if (screen !== 'workspaces') setScreen('workspaces'); }} />
          <span className="sa-kbd">⌘K</span>
        </label>
        <button type="button" className="sa-iconbtn" style={{ width: 48, height: 48 }} aria-label="Toggle theme"
          onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>
          <Ic n={theme === 'dark' ? 'sun' : 'moon'} sm />
        </button>
        <button type="button" className="sa-btn primary" onClick={() => setShowAdd(true)}><Ic n="plus" sm />Add workspace</button>
      </div>

      {loadError && (
        <div className="sa-banner"><Ic n="alert" sm /><span style={{ flex: 1 }}>{loadError}</span>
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
          <div className="sa-head"><div className="sa-grow">
            <h1>Workspaces</h1>
            <p className="sa-sub">Every client gym, plan and domain — managed by you</p>
          </div></div>
          <div className="sa-chips" role="group" aria-label="Filter by status">
            {['all', 'Active', 'Trial', 'Expiring', 'Expired', 'Suspended'].map((f) => (
              <button key={f} type="button" className={`sa-chip${filter === f ? ' on' : ''}`} onClick={() => setFilter(f)}>
                {f === 'all' ? `All · ${workspaces.length}` : f}
              </button>
            ))}
          </div>
          <div className="sa-card">
            <div className="sa-list">
              {filtered.map((w) => <WsRow key={idOf(w)} w={w} onClick={() => openDetail(w)} />)}
            </div>
            {!filtered.length && <p className="sa-empty">{loading ? 'Loading…' : 'No workspaces match this filter.'}</p>}
          </div>
        </section>
      )}
      {screen === 'detail' && detail && (
        <Detail key={`${idOf(detail)}-${detailLoading ? 'l' : 'r'}`} w={detail} admins={admins} setAdmins={setAdmins}
          plans={plans} loading={detailLoading} go={go} toast={toast} patchWorkspace={patchWorkspace}
          reload={loadAll} setDetail={setDetail} setWorkspaces={setWorkspaces} />
      )}
      {screen === 'plans' && <Plans plans={plans} loading={loading} onCreate={() => setShowAdd(true)} />}
      {screen === 'domains' && (
        <Domains workspaces={workspaces} toast={toast} reload={loadAll} openDetail={openDetail} />
      )}
      {screen === 'settings' && (
        <Settings user={user} theme={theme} setTheme={setTheme} toast={toast} logout={logout} />
      )}

      <nav className="sa-bottomnav sa-glass" aria-label="Super admin mobile">
        {NAV.map(([key, , short, icon]) => (
          <button key={key} type="button" className={screen === key || (key === 'workspaces' && screen === 'detail') ? 'on' : ''} onClick={() => go(key)}>
            <Ic n={icon} />{short}
          </button>
        ))}
      </nav>
    </main>

    {showAdd && (
      <AddWorkspace plans={plans} close={() => setShowAdd(false)} toast={toast}
        done={(w) => { setShowAdd(false); loadAll(); if (w && idOf(w)) openDetail(w); else go('workspaces'); }} />
    )}
  </>);
}

function LoginForm({ onLogin, toast }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setError('');
    try {
      const d = await req('/auth/login', { method: 'POST', body: { email: email.trim(), password } });
      if (d.token) localStorage.setItem('feasy_token', d.token);
      toast(`Welcome back${d.user?.name ? `, ${d.user.name.split(' ')[0]}` : ''}`);
      onLogin(d.user || {});
    } catch (err) { setError(err.message); }
    setBusy(false);
  };
  return (
    <form className="sa-login sa-glass" onSubmit={submit}>
      <div className="sa-stack8" style={{ alignItems: 'center', textAlign: 'center' }}>
        <div className="sa-logo big">F</div>
        <h2 className="sa-mt8">Feasy Super Admin</h2>
        <p className="sa-t1 sa-muted">Platform owner sign-in</p>
      </div>
      {error && <div className="sa-banner"><Ic n="alert" sm /><span>{error}</span></div>}
      <div className="sa-field"><label className="sa-label" htmlFor="sa-login-id">Email</label>
        <input id="sa-login-id" type="email" required autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} /></div>
      <div className="sa-field"><label className="sa-label" htmlFor="sa-login-pass">Password</label>
        <input id="sa-login-pass" type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></div>
      <button className="sa-btn primary" type="submit" style={{ width: '100%' }} disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
    </form>
  );
}

function WsRow({ w, onClick, simple }) {
  return (
    <button type="button" className="sa-wsrow" style={simple ? { gridTemplateColumns: 'minmax(0,1fr) auto' } : undefined} onClick={onClick}>
      <span className="sa-who">
        <span className={`sa-avatar ${avatarCls(w.name)}`}>{(w.name || '?').charAt(0).toUpperCase()}</span>
        <span style={{ minWidth: 0 }}>
          <span className="sa-t2 sa-b sa-ellipsis sa-block">{w.name}</span>
          <span className="sa-t1 sa-muted sa-ellipsis sa-block">{primaryDomain(w)}</span>
        </span>
      </span>
      {!simple && <span className="sa-hide-m"><span className="sa-pill accent">{planName(planKeyOf(w))}</span></span>}
      {!simple && <span className="sa-t1 sa-muted sa-hide-m">{membersOf(w).toLocaleString('en-IN')} members</span>}
      <StatusPill w={w} />
      {!simple && <span className="sa-chev"><Ic n="chev" sm /></span>}
    </button>
  );
}

const MIX_COLORS = ['#ff7a1a', '#bf5af2', '#409cff', '#30d158', '#ffb340', '#64d2ff'];
function Dashboard({ greeting, firstName, d, plans, workspaces, openDetail, go }) {
  const totalMix = d.mix.reduce((s, m) => s + m.count, 0) || 1;
  let offset = 0;
  const priceOf = (k) => plans.find((p) => p.key === k)?.monthly;
  const recent = [...workspaces].sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0)).slice(0, 4);
  const trendPts = d.trend.length > 1
    ? d.trend.map((v, i) => `${(i / (d.trend.length - 1)) * 320},${56 - (v / Math.max(...d.trend)) * 48}`).join(' L')
    : '';
  return (
    <section className="sa-screen">
      <div className="sa-head">
        <div className="sa-grow">
          <h1>{greeting}, {firstName}</h1>
          <p className="sa-sub">{d.total} workspaces · {d.expiring.length} need attention</p>
        </div>
        <span className="sa-pill green"><span className="sa-dot" />Platform live</span>
      </div>
      <div className="sa-bento">
        <div className="sa-card sa-span2">
          <div className="sa-row sa-between sa-wrap"><span className="sa-label">Monthly recurring revenue</span></div>
          <div className="sa-hero-num sa-mt8">{inr(d.mrr)}</div>
          {trendPts ? (
            <svg className="sa-spark" viewBox="0 0 320 64" preserveAspectRatio="none" aria-hidden="true">
              <defs><linearGradient id="sa-sg" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#ff7a1a" stopOpacity=".35" /><stop offset="1" stopColor="#ff7a1a" stopOpacity="0" />
              </linearGradient></defs>
              <path d={`M${trendPts} L320 64 L0 64 Z`} fill="url(#sa-sg)" />
              <path d={`M${trendPts}`} fill="none" stroke="#ff7a1a" strokeWidth="3" strokeLinecap="round" />
            </svg>
          ) : <p className="sa-t1 sa-muted sa-mt16">From active paid workspaces at current plan prices.</p>}
        </div>
        <div className="sa-card sa-stat">
          <span className="sa-label">Workspaces</span>
          <div className="sa-num">{d.total}</div>
          <p className="sa-t1 sa-muted sa-mt8">{d.active} active · {d.trial} trial · {d.expired} expired</p>
        </div>
        <div className="sa-card sa-stat">
          <span className="sa-label">Total members</span>
          <div className="sa-num">{d.members.toLocaleString('en-IN')}</div>
          <p className="sa-t1 sa-muted sa-mt8">Across all workspaces</p>
        </div>
        <div className="sa-card sa-span2">
          <span className="sa-label">Plan mix</span>
          <div className="sa-ringwrap sa-mt16">
            <div className="sa-ring">
              <svg viewBox="0 0 160 160" aria-hidden="true">
                <circle cx="80" cy="80" r="64" fill="none" stroke="var(--sa-track)" strokeWidth="16" />
                {d.mix.map((m, i) => {
                  const len = (m.count / totalMix) * 402.1; const off = -offset; offset += len;
                  return <circle key={m.key} cx="80" cy="80" r="64" fill="none" stroke={MIX_COLORS[i % 6]}
                    strokeWidth="16" strokeDasharray={`${len} 402.1`} strokeDashoffset={off} />;
                })}
              </svg>
              <div className="sa-center"><span className="sa-t3 sa-b">{d.total}</span><span className="sa-t1 sa-muted">workspaces</span></div>
            </div>
            <div className="sa-legend">
              {d.mix.length ? d.mix.map((m, i) => (
                <div className="sa-row" key={m.key}>
                  <span className="sa-swatch" style={{ background: MIX_COLORS[i % 6] }} />
                  <span className="sa-t2" style={{ flex: 1 }}>{planName(m.key)}{priceOf(m.key) ? ` · ${inr(priceOf(m.key))}` : ''}</span>
                  <span className="sa-t2 sa-b">{m.count}</span>
                </div>
              )) : <p className="sa-t1 sa-muted">No workspaces yet.</p>}
            </div>
          </div>
        </div>
        <div className="sa-card sa-span2">
          <div className="sa-row sa-between">
            <span className="sa-label">Needs attention</span>
            <span className="sa-pill amber"><Ic n="alert" sm />{d.expiring.length} expiring</span>
          </div>
          <div className="sa-list sa-mt16">
            {d.expiring.slice(0, 4).map((w) => <WsRow key={idOf(w) || w.name} w={w} simple onClick={() => idOf(w) && openDetail(w)} />)}
            {!d.expiring.length && <p className="sa-empty">Nothing expiring in the next 30 days.</p>}
          </div>
        </div>
        <div className="sa-card sa-span4">
          <div className="sa-row sa-between sa-wrap">
            <h2>Recent workspaces</h2>
            <button type="button" className="sa-btn ghost small" onClick={() => go('workspaces')}>View all<Ic n="chev" sm /></button>
          </div>
          <div className="sa-list sa-mt16">
            {recent.map((w) => <WsRow key={idOf(w)} w={w} onClick={() => openDetail(w)} />)}
            {!recent.length && <p className="sa-empty">No workspaces yet — add your first client.</p>}
          </div>
        </div>
      </div>
    </section>
  );
}

function Detail({ w, admins, setAdmins, plans, loading, go, toast, patchWorkspace, reload, setDetail, setWorkspaces }) {
  const id = idOf(w);
  const planOptions = plans.length ? plans : ['starter', 'growth', 'pro', 'enterprise'].map((k) => ({ key: k, name: planName(k), monthly: 0 }));
  const curPlan = planOptions.find((p) => p.key === planKeyOf(w));
  const [plan, setPlan] = useState(planKeyOf(w) || 'growth');
  const [planStatus, setPlanStatus] = useState(String(w.planStatus || w.status || 'active').toLowerCase());
  const [expiry, setExpiry] = useState(dateInput(w.planExpiresAt));
  const [maxMembers, setMaxMembers] = useState(w.limits?.maxMembers ?? '');
  const [maxStaff, setMaxStaff] = useState(w.limits?.maxStaff ?? '');
  const [busy, setBusy] = useState('');
  const run = async (key, fn) => { setBusy(key); try { await fn(); } catch (e) { toast(e.message); } setBusy(''); };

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
    return {
      amount: price ? String(price) : '', date: today, method: 'upi',
      periodFrom: today, periodTo: addMonthsInput(today, 1), note: '',
    };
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
        body: {
          amount, date: payForm.date, method: payForm.method,
          periodFrom: payForm.periodFrom, periodTo: payForm.periodTo,
          note: payForm.note.trim(),
        },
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
    setDomForm({ host: '', type: 'main' }); await refreshDomains(d); toast('Domain added — ask the client to add the CNAME record');
  }); };
  const domainAction = (host, action) => run(`${action}-${host}`, async () => {
    const d = action === 'verify'
      ? await req(`/super/workspaces/${id}/domains/${encodeURIComponent(host)}/verify`, { method: 'POST', body: {} })
      : await req(`/super/workspaces/${id}/domains/${encodeURIComponent(host)}`, { method: 'DELETE' });
    await refreshDomains(d);
    toast(action === 'verify' ? (d.verified === false ? 'DNS not verified yet — check the CNAME record' : 'Domain verified') : 'Domain removed');
  });

  /* features: 16 defaults merged with whatever the server returns */
  const serverFeatures = (w.features && typeof w.features === 'object' && !Array.isArray(w.features)) ? w.features : {};
  const featureKeys = [...FEATURES, ...Object.keys(serverFeatures).filter((k) => !FEATURES.some(([f]) => f === k)).map((k) => [k, humanize(k)])];
  const [features, setFeatures] = useState(() => Object.fromEntries(featureKeys.map(([k]) => [k, Boolean(serverFeatures[k])])));
  const toggleFeature = (key, label) => {
    const next = { ...features, [key]: !features[key] };
    setFeatures(next);
    patchWorkspace(id, { features: next }).then(() => toast(`${label} ${next[key] ? 'enabled' : 'disabled'}`))
      .catch((e) => { setFeatures(features); toast(e.message); });
  };

  /* branding */
  const b = w.branding || {};
  const [brand, setBrand] = useState({
    name: b.name || b.businessName || w.name || '',
    color: b.primaryColor || b.color || b.themeColor || '#ff7a1a',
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
  const copy = (text) => { navigator.clipboard?.writeText(text).then(() => toast('Copied')).catch(() => toast(text)); };
  const usage = (used, max) => max ? Math.min(100, Math.round((used / max) * 100)) : 0;

  return (
    <section className="sa-screen">
      <div><button type="button" className="sa-btn ghost small" onClick={() => go('workspaces')}><Ic n="back" sm />All workspaces</button></div>
      <div className="sa-head">
        <div className="sa-row sa-grow">
          <div className={`sa-avatar big ${avatarCls(w.name)}`}>{(w.name || '?').charAt(0).toUpperCase()}</div>
          <div style={{ minWidth: 0 }}>
            <h1>{w.name}</h1>
            <p className="sa-sub sa-ellipsis">{primaryDomain(w)}{w.businessType ? ` · ${humanize(String(w.businessType))}` : ''}</p>
          </div>
        </div>
        {loading && <span className="sa-spin" />}
        <StatusPill w={w} />
        <a className="sa-btn ghost" href={openAsAdmin} target="_blank" rel="noreferrer"><Ic n="ext" sm />Open as admin</a>
      </div>

      <div className="sa-grid2">
        <div className="sa-card sa-stack">
          <div className="sa-row sa-between"><h2>Plan &amp; billing</h2><span className="sa-pill accent">{planName(planKeyOf(w))}</span></div>
          <div>
            <span className="sa-hero-num">{curPlan?.monthly ? inr(curPlan.monthly) : '—'}</span><span className="sa-muted"> /month</span>
            <p className="sa-t1 sa-muted sa-mt8">Expires {fmtDate(w.planExpiresAt)}{w.planYearlyPrice ? ` · ${inr(w.planYearlyPrice)}/year` : ''}{w.owner?.email ? ` · owner ${w.owner.email}` : ''}</p>
          </div>
          <div className="sa-stack8">
            <div className="sa-row sa-between sa-t1"><span className="sa-muted">Members</span><span className="sa-b">{membersOf(w)} / {w.limits?.maxMembers ?? '∞'}</span></div>
            <div className="sa-bar"><i style={{ width: `${usage(membersOf(w), w.limits?.maxMembers)}%` }} /></div>
            <div className="sa-row sa-between sa-t1"><span className="sa-muted">Staff accounts</span><span className="sa-b">{staffOf(w)} / {w.limits?.maxStaff ?? '∞'}</span></div>
            <div className="sa-bar"><i style={{ width: `${usage(staffOf(w), w.limits?.maxStaff)}%` }} /></div>
          </div>
          <div className="sa-grid2" style={{ gap: 16 }}>
            <div className="sa-field"><label className="sa-label" htmlFor="sa-d-plan">Plan</label>
              <select id="sa-d-plan" value={plan} onChange={(e) => setPlan(e.target.value)}>
                {planOptions.map((p) => <option key={p.key} value={p.key}>{p.name}{p.monthly ? ` · ${inr(p.monthly)}/mo` : ''}</option>)}
              </select></div>
            <div className="sa-field"><label className="sa-label" htmlFor="sa-d-status">Status</label>
              <select id="sa-d-status" value={planStatus} onChange={(e) => setPlanStatus(e.target.value)}>
                {['active', 'trial', 'expired', 'suspended'].map((s) => <option key={s} value={s}>{planName(s)}</option>)}
              </select></div>
            <div className="sa-field"><label className="sa-label" htmlFor="sa-d-expiry">Plan expiry</label>
              <input id="sa-d-expiry" type="date" value={expiry} onChange={(e) => setExpiry(e.target.value)} /></div>
            <div className="sa-field"><label className="sa-label" htmlFor="sa-d-maxm">Max members</label>
              <input id="sa-d-maxm" type="number" min="0" placeholder="Unlimited" value={maxMembers} onChange={(e) => setMaxMembers(e.target.value)} /></div>
            <div className="sa-field"><label className="sa-label" htmlFor="sa-d-maxs">Max staff</label>
              <input id="sa-d-maxs" type="number" min="0" placeholder="Unlimited" value={maxStaff} onChange={(e) => setMaxStaff(e.target.value)} /></div>
          </div>
          <div className="sa-row sa-wrap">
            <button type="button" className="sa-btn primary small" disabled={busy === 'plan'} onClick={savePlan}>{busy === 'plan' ? 'Saving…' : 'Save plan'}</button>
            <button type="button" className="sa-btn ghost small" onClick={() => go('plans')}>Change plan</button>
            <button type="button" className="sa-btn ghost small" disabled={busy === 'extend'} onClick={extend}>Extend 30 days</button>
          </div>

          <div className="sa-divider" />
          <div className="sa-row sa-between">
            <span className="sa-label">Payment history</span>
            {planPayments.length > 0 && <span className="sa-pill">{planPayments.length}</span>}
          </div>
          <div className="sa-list">
            {planPayments.map((p, i) => (
              <div className="sa-inner" key={p.id || p._id || `${p.date || p.createdAt}-${i}`}>
                <div className="sa-row sa-between sa-wrap">
                  <span className="sa-t2 sa-b">{inr(p.amount)}</span>
                  <span className="sa-pill accent">{payMethodName(p.method)}</span>
                </div>
                <p className="sa-t1 sa-muted sa-mt8">
                  {fmtDate(p.date || p.createdAt)}
                  {(p.periodFrom || p.periodTo) && ` · ${fmtDate(p.periodFrom)} – ${fmtDate(p.periodTo)}`}
                </p>
                {p.note && <p className="sa-t1 sa-mt8" style={{ overflowWrap: 'anywhere' }}>{p.note}</p>}
              </div>
            ))}
            {!planPayments.length && <p className="sa-empty">No plan payments recorded yet.</p>}
          </div>

          <form className="sa-stack" onSubmit={recordPayment}>
            <span className="sa-label">Record payment</span>
            <div className="sa-grid2" style={{ gap: 16 }}>
              <div className="sa-field"><label className="sa-label" htmlFor="sa-d-pay-amount">Amount (₹)</label>
                <input id="sa-d-pay-amount" type="number" min="1" step="any" required placeholder="0"
                  value={payForm.amount} onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })} /></div>
              <div className="sa-field"><label className="sa-label" htmlFor="sa-d-pay-date">Date</label>
                <input id="sa-d-pay-date" type="date" required
                  value={payForm.date} onChange={(e) => setPayForm({ ...payForm, date: e.target.value })} /></div>
              <div className="sa-field"><label className="sa-label" htmlFor="sa-d-pay-method">Method</label>
                <select id="sa-d-pay-method" value={payForm.method}
                  onChange={(e) => setPayForm({ ...payForm, method: e.target.value })}>
                  {PAY_METHODS.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
                </select></div>
              <div className="sa-field"><label className="sa-label" htmlFor="sa-d-pay-from">Period from</label>
                <input id="sa-d-pay-from" type="date" required
                  value={payForm.periodFrom} onChange={(e) => setPayForm({ ...payForm, periodFrom: e.target.value })} /></div>
              <div className="sa-field"><label className="sa-label" htmlFor="sa-d-pay-to">Period to</label>
                <input id="sa-d-pay-to" type="date" required
                  value={payForm.periodTo} onChange={(e) => setPayForm({ ...payForm, periodTo: e.target.value })} /></div>
              <div className="sa-field"><label className="sa-label" htmlFor="sa-d-pay-note">Note</label>
                <input id="sa-d-pay-note" placeholder="Optional" autoComplete="off"
                  value={payForm.note} onChange={(e) => setPayForm({ ...payForm, note: e.target.value })} /></div>
            </div>
            <p className="sa-t1 sa-muted">Recording extends the plan expiry to the period-to date.</p>
            <div className="sa-row sa-wrap">
              <button type="submit" className="sa-btn primary small" disabled={busy === 'pay'}>
                {busy === 'pay' ? 'Recording…' : 'Record payment'}
              </button>
            </div>
          </form>
        </div>

        <div className="sa-card sa-stack">
          <div className="sa-row sa-between">
            <h2>Admin accounts</h2>
            <button type="button" className="sa-btn ghost small" onClick={() => setShowAdminForm(!showAdminForm)}><Ic n="plus" sm />Add admin</button>
          </div>
          {showAdminForm && (
            <form className="sa-stack" onSubmit={addAdmin}>
              <div className="sa-grid2" style={{ gap: 16 }}>
                <div className="sa-field"><label className="sa-label">Name</label>
                  <input required value={adminForm.name} onChange={(e) => setAdminForm({ ...adminForm, name: e.target.value })} /></div>
                <div className="sa-field"><label className="sa-label">Email (admin ID)</label>
                  <input required type="email" value={adminForm.email} onChange={(e) => setAdminForm({ ...adminForm, email: e.target.value })} /></div>
                <div className="sa-field"><label className="sa-label">Password</label>
                  <input required type="text" autoComplete="off" value={adminForm.password} onChange={(e) => setAdminForm({ ...adminForm, password: e.target.value })} /></div>
                <div className="sa-field"><label className="sa-label">Role</label>
                  <select value={adminForm.role} onChange={(e) => setAdminForm({ ...adminForm, role: e.target.value })}>
                    <option value="admin">Admin</option><option value="owner">Owner</option><option value="staff">Staff</option>
                  </select></div>
              </div>
              <button type="submit" className="sa-btn primary small" disabled={busy === 'admin'}>{busy === 'admin' ? 'Adding…' : 'Add admin'}</button>
            </form>
          )}
          <div className="sa-list">
            {admins.map((a) => {
              const disabled = a.disabled || a.isActive === false || a.active === false;
              return (
                <div className="sa-inner sa-row sa-wrap" key={idOf(a) || a.email}>
                  <span className={`sa-avatar ${avatarCls(a.name || a.email)}`}>{(a.name || a.email || '?').charAt(0).toUpperCase()}</span>
                  <span style={{ flex: 1, minWidth: 160 }}>
                    <span className="sa-t2 sa-b sa-ellipsis sa-block">{a.name || a.email}</span>
                    <span className="sa-t1 sa-muted sa-ellipsis sa-block">{planName(String(a.role || 'admin'))} · {a.email}{disabled ? ' · disabled' : ''}</span>
                  </span>
                  <button type="button" className="sa-btn ghost small" disabled={busy === `reset-${idOf(a)}`} onClick={() => resetAdmin(a)}><Ic n="key" sm />Reset password</button>
                  <button type="button" className={`sa-btn small ${disabled ? 'ghost' : 'danger'}`} disabled={busy === `dis-${idOf(a)}`} onClick={() => toggleAdmin(a)}>
                    {disabled ? 'Enable' : 'Disable'}
                  </button>
                </div>
              );
            })}
            {!admins.length && <p className="sa-empty">{loading ? 'Loading admins…' : 'No admin accounts returned for this workspace.'}</p>}
          </div>
          <p className="sa-t1 sa-muted">You control every admin ID and password from here. Reset sets a new password for the admin.</p>
        </div>

        <div className="sa-card sa-stack">
          <div className="sa-row sa-between"><h2>Domains</h2>
            <button type="button" className="sa-btn ghost small" onClick={() => go('domains')}>Manage</button></div>
          <div className="sa-list">
            {domainsOf(w).map((d) => (
              <div className="sa-inner" key={d.host}>
                <div className="sa-row sa-between sa-wrap">
                  <span className="sa-t2 sa-b" style={{ wordBreak: 'break-all' }}>{d.host}</span>
                  <span className={`sa-pill ${d.verified ? 'green' : 'amber'}`}><span className={`sa-dot ${d.verified ? '' : 'amber'}`} />{d.verified ? 'Live' : 'DNS pending'}</span>
                </div>
                <p className="sa-t1 sa-muted sa-mt8">{d.type === 'admin' ? 'Admin panel' : 'Client homepage + member app'} · {d.verified ? 'DNS verified' : 'waiting for DNS'}</p>
                <div className="sa-row sa-wrap sa-mt8">
                  {!d.verified && <button type="button" className="sa-btn ghost small" disabled={busy === `verify-${d.host}`} onClick={() => domainAction(d.host, 'verify')}>Verify DNS</button>}
                  <button type="button" className="sa-btn danger small" disabled={busy === `remove-${d.host}`} onClick={() => domainAction(d.host, 'remove')}>Remove</button>
                </div>
              </div>
            ))}
            {!domainsOf(w).length && <p className="sa-empty">No domains yet — add the client domain below.</p>}
            <div className="sa-inner sa-row">
              <span className="sa-code" style={{ flex: 1 }}>CNAME&nbsp; @&nbsp; →&nbsp; connect.feasy.in</span>
              <button type="button" className="sa-iconbtn" aria-label="Copy CNAME record" onClick={() => copy('CNAME @ connect.feasy.in')}><Ic n="copy" sm /></button>
            </div>
          </div>
          <form className="sa-stack" onSubmit={addDomain}>
            <div className="sa-grid2" style={{ gap: 16 }}>
              <div className="sa-field"><label className="sa-label">Domain</label>
                <input required placeholder="clientgym.com" autoComplete="off" value={domForm.host}
                  onChange={(e) => setDomForm({ ...domForm, host: e.target.value })} /></div>
              <div className="sa-field"><label className="sa-label">Type</label>
                <select value={domForm.type} onChange={(e) => setDomForm({ ...domForm, type: e.target.value })}>
                  <option value="main">Homepage + member app</option><option value="admin">Admin panel</option>
                </select></div>
            </div>
            <button type="submit" className="sa-btn primary small" disabled={busy === 'domain'}>{busy === 'domain' ? 'Adding…' : 'Add domain'}</button>
          </form>
        </div>

        <div className="sa-card sa-stack">
          <div className="sa-row sa-between"><h2>Homepage &amp; branding</h2><span className="sa-pill">Live preview</span></div>
          <div className="sa-preview" style={{ background: `linear-gradient(135deg, ${brand.color}, ${brand.color}cc)` }}>
            <span className="sa-t1 sa-b" style={{ letterSpacing: '.08em', textTransform: 'uppercase' }}>{brand.name || w.name}</span>
            <span className="sa-t3 sa-b">Train hard. Stay consistent.</span>
            <span className="sa-t1">{[brand.phone, brand.email, brand.address].filter(Boolean).join(' · ') || 'Contact details not set'}</span>
          </div>
          <div className="sa-row sa-between sa-wrap">
            <span className="sa-t1 sa-muted">Brand colour</span>
            <div className="sa-swatches">
              {['#ff7a1a', '#409cff', '#30d158', '#bf5af2'].map((c) => (
                <button key={c} type="button" className={brand.color === c ? 'on' : ''} style={{ background: c }}
                  aria-label={c} onClick={() => setBrand({ ...brand, color: c })} />
              ))}
              <input type="color" aria-label="Custom brand colour" value={/^#[0-9a-f]{6}$/i.test(brand.color) ? brand.color : '#ff7a1a'}
                onChange={(e) => setBrand({ ...brand, color: e.target.value })}
                style={{ width: 40, height: 40, border: 0, background: 'none', padding: 0 }} />
            </div>
          </div>
          <div className="sa-grid2" style={{ gap: 16 }}>
            <div className="sa-field"><label className="sa-label">Display name</label>
              <input value={brand.name} onChange={(e) => setBrand({ ...brand, name: e.target.value })} /></div>
            <div className="sa-field"><label className="sa-label">Phone</label>
              <input value={brand.phone} onChange={(e) => setBrand({ ...brand, phone: e.target.value })} /></div>
            <div className="sa-field"><label className="sa-label">Email</label>
              <input type="email" value={brand.email} onChange={(e) => setBrand({ ...brand, email: e.target.value })} /></div>
            <div className="sa-field"><label className="sa-label">Address</label>
              <input value={brand.address} onChange={(e) => setBrand({ ...brand, address: e.target.value })} /></div>
          </div>
          <button type="button" className="sa-btn primary small" disabled={busy === 'brand'} onClick={saveBrand}>{busy === 'brand' ? 'Saving…' : 'Save branding'}</button>
        </div>
      </div>

      <div className="sa-card sa-stack">
        <div className="sa-row sa-between sa-wrap">
          <div><h2>Features</h2><p className="sa-sub">Plan sets the defaults — override anything per workspace</p></div>
          <span className="sa-pill accent">{planName(planKeyOf(w))} defaults</span>
        </div>
        <div className="sa-feat">
          {featureKeys.map(([key, label]) => (
            <div className="sa-inner" key={key}>
              <span style={{ flex: 1, minWidth: 0 }}>
                <span className="sa-t2 sa-b sa-ellipsis sa-block">{label}</span>
                <span className="sa-t1 sa-muted">{features[key] ? 'Enabled for this workspace' : 'Off — enable to unlock'}</span>
              </span>
              <button type="button" className={`sa-switch${features[key] ? ' on' : ''}`} aria-label={label}
                aria-pressed={Boolean(features[key])} onClick={() => toggleFeature(key, label)}><i /></button>
            </div>
          ))}
        </div>
      </div>

      <div className="sa-card sa-stack">
        <h2>Danger zone</h2>
        <div className="sa-row sa-wrap">
          <button type="button" className={`sa-btn ${suspended ? 'primary' : 'danger'}`} disabled={busy === 'suspend'} onClick={toggleSuspend}>
            {suspended ? 'Activate workspace' : 'Suspend workspace'}
          </button>
        </div>
        <p className="sa-t1 sa-muted">Suspended or expired workspaces block admin login and pause the member app until you reactivate.</p>
      </div>
    </section>
  );
}

function Plans({ plans, loading, onCreate }) {
  const [billing, setBilling] = useState('m');
  const featList = (p) => {
    if (Array.isArray(p.features)) return p.features.map((f) => typeof f === 'string' ? f : humanize(f.key || f.name || ''));
    if (p.features && typeof p.features === 'object') return Object.entries(p.features).filter(([, v]) => v).map(([k]) => humanize(k));
    return [];
  };
  return (
    <section className="sa-screen">
      <div className="sa-head">
        <div className="sa-grow"><h1>Plans</h1><p className="sa-sub">Market-standard India pricing for gym SaaS</p></div>
        <div className="sa-seg" role="group" aria-label="Billing period">
          <button type="button" className={billing === 'm' ? 'on' : ''} onClick={() => setBilling('m')}>Monthly</button>
          <button type="button" className={billing === 'y' ? 'on' : ''} onClick={() => setBilling('y')}>Yearly · save ~17%</button>
        </div>
      </div>
      <div className="sa-plans">
        {plans.map((p) => (
          <div className={`sa-card sa-plan${p.hot ? ' hot' : ''}`} key={p.key}>
            <div className="sa-row sa-between"><h2>{p.name}</h2>{p.hot && <span className="sa-pill accent">Most popular</span>}</div>
            <div><span className="sa-hero-num">{inr(billing === 'm' ? p.monthly : p.yearly)}</span>
              <span className="sa-muted"> /{billing === 'm' ? 'month' : 'year'}</span></div>
            <ul>
              {(p.limits?.maxMembers || p.limits?.maxStaff) && (
                <li><Ic n="check" sm /><span>{p.limits.maxMembers ?? 'Unlimited'} members · {p.limits.maxStaff ?? 'unlimited'} staff</span></li>
              )}
              {featList(p).map((f) => <li key={f}><Ic n="check" sm /><span>{f}</span></li>)}
            </ul>
            <button type="button" className={`sa-btn ${p.hot ? 'primary' : 'ghost'}`} onClick={onCreate}>Create on {p.name}</button>
          </div>
        ))}
      </div>
      {!plans.length && <div className="sa-card"><p className="sa-empty">{loading ? 'Loading plans…' : 'No plans returned by the server yet.'}</p></div>}
      <div className="sa-card sa-row sa-wrap sa-between">
        <div style={{ minWidth: 0 }}>
          <h2>14-day free trial</h2>
          <p className="sa-sub">Every new workspace starts on Growth features, no card needed</p>
        </div>
        <button type="button" className="sa-btn primary" onClick={onCreate}>Create trial workspace</button>
      </div>
    </section>
  );
}

function Domains({ workspaces, toast, reload, openDetail }) {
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
      await req(`/super/workspaces/${target}/domains`, { method: 'POST', body: { host: host.trim().toLowerCase(), type } });
      toast(`${host.trim().toLowerCase()} assigned — client adds CNAME @ → connect.feasy.in`);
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
  return (
    <section className="sa-screen">
      <div className="sa-head"><div className="sa-grow">
        <h1>Domains</h1>
        <p className="sa-sub">Clients use their own domain — you control everything behind it</p>
      </div></div>
      <div className="sa-grid2">
        <div className="sa-card sa-stack">
          <h2>Assign a domain</h2>
          <div className="sa-field"><label className="sa-label" htmlFor="sa-dom-ws">Workspace</label>
            <select id="sa-dom-ws" value={wsId} onChange={(e) => setWsId(e.target.value)}>
              {workspaces.map((w) => <option key={idOf(w)} value={idOf(w)}>{w.name}</option>)}
            </select></div>
          <div className="sa-field"><label className="sa-label" htmlFor="sa-dom-name">Client domain</label>
            <input id="sa-dom-name" placeholder="clientgym.com" autoComplete="off" value={host} onChange={(e) => setHost(e.target.value)} /></div>
          <div className="sa-field"><label className="sa-label" htmlFor="sa-dom-type">Type</label>
            <select id="sa-dom-type" value={type} onChange={(e) => setType(e.target.value)}>
              <option value="main">Homepage + member app</option><option value="admin">Admin panel</option>
            </select></div>
          <button type="button" className="sa-btn primary" disabled={busy === 'assign' || !workspaces.length} onClick={assign}>
            {busy === 'assign' ? 'Assigning…' : 'Assign domain'}
          </button>
          <p className="sa-t1 sa-muted">No domain yet? Every workspace also gets <span className="sa-b">name.feasy.in</span> automatically.</p>
        </div>
        <div className="sa-card sa-stack">
          <h2>How it goes live</h2>
          <div className="sa-steps">
            <div className="sa-step"><span className="sa-stepnum">1</span><div style={{ minWidth: 0 }}>
              <p className="sa-t2 sa-b">You assign the domain here</p>
              <p className="sa-t1 sa-muted">Homepage domain + admin subdomain, e.g. admin.clientgym.com</p></div></div>
            <div className="sa-step"><span className="sa-stepnum">2</span><div style={{ minWidth: 0 }}>
              <p className="sa-t2 sa-b">Client adds one DNS record</p>
              <p className="sa-code sa-mt8">CNAME&nbsp; @&nbsp; →&nbsp; connect.feasy.in</p></div></div>
            <div className="sa-step"><span className="sa-stepnum">3</span><div style={{ minWidth: 0 }}>
              <p className="sa-t2 sa-b">Verified + SSL automatically</p>
              <p className="sa-t1 sa-muted">Their domain serves their branded homepage, member app and admin</p></div></div>
          </div>
        </div>
      </div>
      <div className="sa-card sa-stack">
        <h2>All domains</h2>
        <div className="sa-list">
          {all.map((d) => (
            <div className="sa-inner sa-row sa-wrap" key={`${idOf(d.ws)}-${d.host}`}>
              <span style={{ flex: 1, minWidth: 160 }}>
                <span className="sa-t2 sa-b sa-block" style={{ wordBreak: 'break-all' }}>{d.host}</span>
                <span className="sa-t1 sa-muted">{d.ws.name} · {d.type === 'admin' ? 'Admin panel' : 'Homepage + member app'}</span>
              </span>
              <span className="sa-pill">DNS {d.verified ? 'verified' : 'pending'}</span>
              <span className={`sa-pill ${d.verified ? 'green' : 'amber'}`}>
                <span className={`sa-dot ${d.verified ? '' : 'amber'}`} />{d.verified ? 'Live' : 'DNS pending'}
              </span>
              {!d.verified && <button type="button" className="sa-btn ghost small" disabled={busy === `verify-${d.host}`} onClick={() => act(d.ws, d, 'verify')}>Verify</button>}
              <button type="button" className="sa-btn danger small" disabled={busy === `remove-${d.host}`} onClick={() => act(d.ws, d, 'remove')}>Remove</button>
              <button type="button" className="sa-btn ghost small" onClick={() => openDetail(d.ws)}>Workspace</button>
            </div>
          ))}
          {!all.length && <p className="sa-empty">No domains assigned yet.</p>}
        </div>
      </div>
    </section>
  );
}

function Settings({ user, theme, setTheme, toast, logout }) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [busy, setBusy] = useState(false);
  const change = async (e) => {
    e.preventDefault(); setBusy(true);
    try {
      await req('/auth/change-password', { method: 'POST',
        body: { currentPassword: current, newPassword: next, password: next } });
      setCurrent(''); setNext(''); toast('Super admin password updated');
    } catch (err) { toast(err.message); }
    setBusy(false);
  };
  return (
    <section className="sa-screen">
      <div className="sa-head"><div className="sa-grow">
        <h1>Settings</h1><p className="sa-sub">Platform owner controls</p>
      </div></div>
      <div className="sa-grid2">
        <form className="sa-card sa-stack" onSubmit={change}>
          <h2>Super admin account</h2>
          <div className="sa-row sa-inner">
            <span className="sa-avatar">{(user?.name || 'S').charAt(0).toUpperCase()}</span>
            <span style={{ flex: 1, minWidth: 0 }}>
              <span className="sa-t2 sa-b sa-ellipsis sa-block">{user?.name || 'Super admin'}</span>
              <span className="sa-t1 sa-muted sa-ellipsis sa-block">{user?.email || 'Platform owner'}</span>
            </span>
            <span className="sa-pill accent"><Ic n="shield" sm />Super admin</span>
          </div>
          <div className="sa-field"><label className="sa-label" htmlFor="sa-cur-pass">Current password</label>
            <input id="sa-cur-pass" type="password" required autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} /></div>
          <div className="sa-field"><label className="sa-label" htmlFor="sa-new-pass">New password</label>
            <input id="sa-new-pass" type="password" required autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} /></div>
          <button type="submit" className="sa-btn primary" disabled={busy}>{busy ? 'Updating…' : 'Update password'}</button>
        </form>
        <div className="sa-card sa-stack">
          <h2>Appearance</h2>
          <div className="sa-inner sa-row sa-between sa-wrap">
            <span style={{ minWidth: 0 }}>
              <span className="sa-t2 sa-b sa-block">Theme</span>
              <span className="sa-t1 sa-muted">Linear Dark · Apple Light</span>
            </span>
            <div className="sa-seg" role="group" aria-label="Theme">
              <button type="button" className={theme === 'dark' ? 'on' : ''} onClick={() => setTheme('dark')}><Ic n="moon" sm />Dark</button>
              <button type="button" className={theme === 'light' ? 'on' : ''} onClick={() => setTheme('light')}><Ic n="sun" sm />Light</button>
            </div>
          </div>
          <button type="button" className="sa-btn ghost" onClick={logout}><Ic n="out" sm />Sign out</button>
        </div>
      </div>
    </section>
  );
}

function AddWorkspace({ plans, close, toast, done }) {
  const planOptions = plans.length ? plans : ['starter', 'growth', 'pro', 'enterprise'].map((k) => ({ key: k, name: planName(k), monthly: 0 }));
  const [f, setF] = useState({ name: '', businessType: 'gym', plan: 'growth', slug: '', domain: '',
    ownerName: '', ownerEmail: '', ownerPassword: '', trial: true });
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const submit = async (e) => {
    e.preventDefault(); setBusy(true);
    const slug = (f.slug || f.name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    try {
      const d = await req('/super/workspaces', { method: 'POST', body: {
        name: f.name.trim(), businessType: f.businessType, type: f.businessType, plan: f.plan, slug,
        domain: f.domain.trim().toLowerCase() || undefined,
        planStatus: f.trial ? 'trial' : 'active', trial: f.trial,
        owner: { name: f.ownerName.trim(), email: f.ownerEmail.trim(), password: f.ownerPassword },
        ownerName: f.ownerName.trim(), ownerEmail: f.ownerEmail.trim(), ownerPassword: f.ownerPassword,
      } });
      const w = d.workspace || d.tenant || d;
      if (f.domain.trim() && idOf(w) && !domainsOf(w).some((x) => x.host === f.domain.trim().toLowerCase())) {
        await req(`/super/workspaces/${idOf(w)}/domains`,
          { method: 'POST', body: { host: f.domain.trim().toLowerCase(), type: 'main' } }).catch(() => {});
      }
      toast(`${f.name.trim()} created · ${slug}.feasy.in · owner login ready`);
      done(w);
    } catch (err) { toast(err.message); setBusy(false); }
  };
  return (
    <div className="sa-overlay" role="dialog" aria-modal="true" aria-labelledby="sa-modal-title"
      onClick={(e) => { if (e.target === e.currentTarget) close(); }}>
      <form className="sa-modal sa-glass" onSubmit={submit}>
        <div className="sa-row sa-between">
          <div><h2 id="sa-modal-title">Add workspace</h2><p className="sa-t1 sa-muted sa-mt8">New client gym, ready in one step</p></div>
          <button type="button" className="sa-iconbtn" aria-label="Close" onClick={close}><Ic n="x" sm /></button>
        </div>
        <div className="sa-field"><label className="sa-label" htmlFor="sa-nw-name">Business name</label>
          <input id="sa-nw-name" placeholder="e.g. Iron Paradise Fitness" required value={f.name} onChange={set('name')} /></div>
        <div className="sa-grid2" style={{ gap: 16 }}>
          <div className="sa-field"><label className="sa-label" htmlFor="sa-nw-type">Business type</label>
            <select id="sa-nw-type" value={f.businessType} onChange={set('businessType')}>
              <option value="gym">Gym</option><option value="tuition">Tuition</option>
              <option value="yoga">Yoga studio</option><option value="dance">Dance studio</option><option value="other">Other</option>
            </select></div>
          <div className="sa-field"><label className="sa-label" htmlFor="sa-nw-plan">Plan</label>
            <select id="sa-nw-plan" value={f.plan} onChange={set('plan')}>
              {planOptions.map((p) => <option key={p.key} value={p.key}>{p.name}{p.monthly ? ` · ${inr(p.monthly)}/mo` : ''}</option>)}
            </select></div>
          <div className="sa-field"><label className="sa-label" htmlFor="sa-nw-owner">Owner name</label>
            <input id="sa-nw-owner" placeholder="Owner full name" required value={f.ownerName} onChange={set('ownerName')} /></div>
          <div className="sa-field"><label className="sa-label" htmlFor="sa-nw-email">Owner email (admin ID)</label>
            <input id="sa-nw-email" type="email" placeholder="owner@gym.com" required value={f.ownerEmail} onChange={set('ownerEmail')} /></div>
          <div className="sa-field"><label className="sa-label" htmlFor="sa-nw-slug">Workspace address</label>
            <div className="sa-suffix"><input id="sa-nw-slug" placeholder="ironparadise" autoComplete="off" value={f.slug} onChange={set('slug')} /><span>.feasy.in</span></div></div>
          <div className="sa-field"><label className="sa-label" htmlFor="sa-nw-domain">Custom domain (optional)</label>
            <input id="sa-nw-domain" placeholder="clientgym.com" autoComplete="off" value={f.domain} onChange={set('domain')} /></div>
        </div>
        <div className="sa-field"><label className="sa-label" htmlFor="sa-nw-pass">Owner password</label>
          <input id="sa-nw-pass" placeholder="Set the owner admin password" autoComplete="off" required value={f.ownerPassword} onChange={set('ownerPassword')} /></div>
        <div className="sa-inner sa-row sa-between">
          <span style={{ minWidth: 0 }}>
            <span className="sa-t2 sa-b sa-block">Start 14-day free trial</span>
            <span className="sa-t1 sa-muted">Growth features, no card needed</span>
          </span>
          <button type="button" className={`sa-switch${f.trial ? ' on' : ''}`} aria-label="Start free trial"
            aria-pressed={f.trial} onClick={() => setF({ ...f, trial: !f.trial })}><i /></button>
        </div>
        <div className="sa-row sa-wrap">
          <button type="submit" className="sa-btn primary" style={{ flex: 1 }} disabled={busy}>{busy ? 'Creating…' : 'Create workspace'}</button>
          <button type="button" className="sa-btn ghost" onClick={close}>Cancel</button>
        </div>
        <p className="sa-t1 sa-muted">Features, limits and starter fee plans are seeded automatically from the plan. Custom domain can be assigned any time.</p>
      </form>
    </div>
  );
}
