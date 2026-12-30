import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import './Member.css';

const TOKEN_KEY = 'feasy_member_token';
const REMEMBER_ID_KEY = 'feasy_member_remembered_id';
const REMEMBER_NAME_KEY = 'feasy_member_remembered_name';
const INSTALL_DISMISS_KEY = 'feasy_member_install_dismissed';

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

function InstallPrompt() {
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
  const dismiss = () => {
    try { localStorage.setItem(INSTALL_DISMISS_KEY, '1'); } catch { /* ignore */ }
    setHidden(true);
  };
  return (
    <div className="m-card m-install">
      <div>
        <b>Install Feasy app</b>
        <span>{promptEvent
          ? 'Add it to your home screen — opens like an app, no app store needed.'
          : 'On iPhone: tap Share, then "Add to Home Screen".'}</span>
      </div>
      {promptEvent && (
        <button className="m-btn small" onClick={async () => {
          promptEvent.prompt();
          await promptEvent.userChoice.catch(() => {});
          setHidden(true);
        }}>Install app</button>
      )}
      <button className="m-link" onClick={dismiss}>Later</button>
    </div>
  );
}

/* ---------------- Login (PIN + Remember ID) ---------------- */

export function MemberLogin() {
  const navigate = useNavigate();
  const { slug } = useParams();
  const rememberedId = (() => { try { return localStorage.getItem(REMEMBER_ID_KEY) || ''; } catch { return ''; } })();
  const rememberedName = (() => { try { return localStorage.getItem(REMEMBER_NAME_KEY) || ''; } catch { return ''; } })();
  const [identifier, setIdentifier] = useState(rememberedId);
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [setupMode, setSetupMode] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [checking, setChecking] = useState(true);

  // Remembered device: skip PIN entirely if this phone was remembered.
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
    setIdentifier('');
    setPin('');
    setSetupMode(false);
    setError('');
  }

  async function submit(e) {
    e?.preventDefault();
    if (busy) return;
    if (setupMode && pin !== confirmPin) { setError('PINs do not match. Try again.'); return; }
    setError('');
    setBusy(true);
    try {
      const path = setupMode ? '/pin/setup' : '/login';
      const d = await memberFetch(path, {
        method: 'POST',
        body: { identifier: identifier.trim(), pin, slug: slug || 'team-iron-champs' },
      });
      localStorage.setItem(TOKEN_KEY, d.token);
      rememberId(identifier.trim(), d.member?.name);
      navigate('/member', { replace: true });
    } catch (err) {
      if (err.code === 'PIN_NOT_SET') {
        setSetupMode(true);
        setPin('');
        setConfirmPin('');
        setError('First time here — create a 4–6 digit PIN for your account.');
      } else {
        setError(err.message);
        setPin('');
      }
    } finally {
      setBusy(false);
    }
  }

  const keypad = (value, setValue) => (
    <div className="m-keypad" aria-label="PIN keypad">
      {[1, 2, 3, 4, 5, 6, 7, 8, 9, '', 0, '⌫'].map((k, i) => (
        <button
          key={i} type="button" className={k === '' ? 'm-key blank' : 'm-key'}
          disabled={k === ''}
          onClick={() => {
            if (k === '⌫') setValue(value.slice(0, -1));
            else if (value.length < 6) setValue(value + String(k));
          }}
        >{k}</button>
      ))}
    </div>
  );

  if (checking) {
    return <div className="m-shell"><div className="m-login-card m-center">Opening your membership…</div></div>;
  }

  return (
    <div className="m-shell">
      <div className="m-login-card">
        <a className="m-back" href="/">← Back to gym page</a>
        <div className="m-logo">F</div>
        {setupMode ? (
          <>
            <h1>Create your PIN</h1>
            <p className="m-sub">Set a PIN you will use every time you login. It is never stored on this phone.</p>
          </>
        ) : rememberedId && identifier === rememberedId ? (
          <>
            <h1>Welcome back{rememberedName ? `, ${rememberedName}` : ''} 👋</h1>
            <p className="m-sub">Enter your PIN to continue as <b>{rememberedId}</b>.</p>
          </>
        ) : (
          <>
            <h1>Member Login</h1>
            <p className="m-sub">Login with your mobile number or member ID and PIN. No OTP, ever.</p>
          </>
        )}
        <form onSubmit={submit}>
          <label className="m-label">
            Mobile number / Member ID
            <input
              className="m-input" value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder="e.g. 98XXXXXXXX or TIC10"
              autoComplete="username" required
            />
          </label>
          {rememberedId && identifier === rememberedId && !setupMode && (
            <button type="button" className="m-link" onClick={useDifferentId}>Use a different ID</button>
          )}
          <label className="m-label">
            {setupMode ? 'New PIN (4–6 digits)' : 'PIN'}
            <input
              className="m-input m-pin-input" value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="••••" inputMode="numeric" type="password"
              autoComplete={setupMode ? 'new-password' : 'current-password'} required
            />
          </label>
          <div className="m-pin-dots" aria-hidden="true">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <span key={i} className={i < pin.length ? 'dot on' : 'dot'} />
            ))}
          </div>
          {setupMode && (
            <label className="m-label">
              Confirm PIN
              <input
                className="m-input m-pin-input" value={confirmPin}
                onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="••••" inputMode="numeric" type="password"
                autoComplete="new-password" required
              />
            </label>
          )}
          {!setupMode && keypad(pin, setPin)}
          {error && <div className="m-error">{error}</div>}
          <button className="m-btn" disabled={busy || pin.length < 4 || !identifier.trim()}>
            {busy ? 'Please wait…' : setupMode ? 'Set PIN & Login' : 'Login'}
          </button>
        </form>
        <p className="m-note">
          This phone will be remembered after login, so next time the app opens
          directly. Forgot PIN? Ask the front desk to reset it.
        </p>
        <InstallPrompt />
      </div>
    </div>
  );
}

/* ---------------- Member app shell ---------------- */

const TABS = [
  { id: 'home', label: 'Home', icon: '⌂' },
  { id: 'attendance', label: 'Attendance', icon: '▦' },
  { id: 'scan', label: 'Scan QR', icon: '◎', center: true },
  { id: 'payments', label: 'Payments', icon: '₹' },
  { id: 'profile', label: 'Profile', icon: '◉' },
];

export function MemberHome() {
  const navigate = useNavigate();
  const [member, setMember] = useState(null);
  const [summary, setSummary] = useState({});
  const [tab, setTab] = useState('home');
  const [attendance, setAttendance] = useState([]);
  const [payments, setPayments] = useState([]);
  const [support, setSupport] = useState(null);
  const [error, setError] = useState('');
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

  useEffect(() => {
    registerMemberSW();
    const goLogin = () => navigate('/member/login', { replace: true });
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
    } else {
      viaCookie();
    }
  }, [load, navigate]);

  async function logout() {
    await memberFetch('/logout', { method: 'POST' }).catch(() => {});
    localStorage.removeItem(TOKEN_KEY);
    // Remembered ID stays prefilled for the next login.
    navigate('/member/login', { replace: true });
  }

  if (!member) {
    return <div className="m-shell"><div className="m-login-card m-center">Loading your membership…</div></div>;
  }

  const statusLabel = member.expired ? 'Expired'
    : member.status === 'paused' ? 'Paused'
    : member.status === 'active' ? 'Active' : planLabel(member.status);
  const statusClass = member.expired || member.status === 'inactive' ? 'bad'
    : member.status === 'paused' ? 'warn' : 'good';

  return (
    <div className="m-shell m-app">
      <header className="m-top">
        <div className="m-avatar">{initials(member.name)}</div>
        <div className="m-top-text">
          <div className="m-gym">{member.workspace?.name}</div>
          <div className="m-hello">Namaste, {member.name?.split(' ')[0]}</div>
        </div>
        <span className={`m-pill ${statusClass}`}>{statusLabel}</span>
      </header>

      <main className="m-main">
        {error && <div className="m-error">{error}</div>}
        {tab === 'home' && (
          <HomeTab member={member} summary={summary} statusLabel={statusLabel} statusClass={statusClass} go={setTab} />
        )}
        {tab === 'attendance' && <AttendanceTab attendance={attendance} summary={summary} />}
        {tab === 'scan' && (
          <ScanTab member={member} summary={summary} tokenRef={tokenRef} statusLabel={statusLabel}
            onDone={() => load(tokenRef.current).catch(() => {})} />
        )}
        {tab === 'payments' && <PaymentsTab member={member} summary={summary} payments={payments} />}
        {tab === 'diet' && <DietTab member={member} />}
        {tab === 'support' && <SupportTab member={member} support={support} />}
        {tab === 'profile' && (
          <ProfileTab member={member} tokenRef={tokenRef} go={setTab} logout={logout} setError={setError} />
        )}
      </main>

      <nav className="m-bottomnav">
        {TABS.map((t) => (
          <button
            key={t.id}
            className={`m-navbtn${t.center ? ' center' : ''}${tab === t.id ? ' on' : ''}`}
            onClick={() => setTab(t.id)}
          >
            <span className="m-navicon">{t.icon}</span>
            <span>{t.label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}

function HomeTab({ member, summary, statusLabel, statusClass, go }) {
  const start = member.subscriptionStart ? new Date(member.subscriptionStart) : null;
  const end = member.subscriptionEnd ? new Date(member.subscriptionEnd) : null;
  const usedPct = start && end && end > start
    ? Math.min(100, Math.max(0, Math.round(((Date.now() - start) / (end - start)) * 100)))
    : null;
  const today = summary.todayAttendance;
  return (
    <>
      <section className={`m-hero ${statusClass}`}>
        <div className="m-hero-row">
          <span>{statusLabel} membership</span>
          <b>{member.expired ? 'Renew to continue' : member.daysLeft !== null ? `${member.daysLeft} days left` : ''}</b>
        </div>
        <h2>{planLabel(member.plan)} plan{member.classPlan ? ` · ${member.classPlan}` : ''}</h2>
        <div className="m-hero-sub">Member ID · {member.memberId}</div>
        <div className="m-hero-grid">
          <div><span>Started</span><b>{fmtDate(member.subscriptionStart)}</b></div>
          <div><span>Expires</span><b>{fmtDate(member.subscriptionEnd)}</b></div>
          <div><span>Timings</span><b>{member.shiftTiming || '—'}</b></div>
        </div>
        {usedPct !== null && (
          <>
            <div className="m-progress"><i style={{ width: `${usedPct}%` }} /></div>
            <div className="m-hero-sub">Membership used {usedPct}%</div>
          </>
        )}
      </section>

      <div className="m-statgrid">
        <button className="m-stat" onClick={() => go('scan')}>
          <span>Today</span>
          <b>{today ? (today.checkOut ? 'Checked out' : 'Checked in') : 'Not in yet'}</b>
          <small>{today ? `In ${fmtTime(today.checkIn)}${today.checkOut ? ` · Out ${fmtTime(today.checkOut)}` : ''}` : 'Tap Scan at the door'}</small>
        </button>
        <button className="m-stat" onClick={() => go('attendance')}>
          <span>Visits</span>
          <b>{summary.monthVisits ?? 0}</b>
          <small>this month</small>
        </button>
        <button className="m-stat" onClick={() => go('payments')}>
          <span>Amount due</span>
          <b>{summary.amountDue > 0 ? `₹${summary.amountDue.toLocaleString('en-IN')}` : '₹0'}</b>
          <small>{summary.amountDue > 0 ? 'pay at reception' : 'all clear'}</small>
        </button>
        <button className="m-stat" onClick={() => go('diet')}>
          <span>Diet plan</span>
          <b>{member.dietPlan?.caloriesTarget > 0 ? `${member.dietPlan.caloriesTarget.toLocaleString('en-IN')} kcal` : '—'}</b>
          <small>{member.dietPlan?.title || 'ask your trainer'}</small>
        </button>
      </div>

      <h3 className="m-h3">Quick actions</h3>
      <div className="m-actions">
        <button onClick={() => go('scan')}>◎<span>Scan QR</span></button>
        <button onClick={() => go('diet')}>🥗<span>Diet plan</span></button>
        <button onClick={() => go('profile')}>▣<span>My ID card</span></button>
        <button onClick={() => go('support')}>☎<span>Contact gym</span></button>
      </div>

      <InstallPrompt />
    </>
  );
}

function AttendanceTab({ attendance, summary }) {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const firstDow = new Date(year, month, 1).getDay();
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

  const streak = useMemo(() => {
    const present = new Set(attendance.filter((a) => a.status !== 'absent').map((a) => a.date));
    let count = 0;
    const cursor = new Date();
    const key = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    if (!present.has(key(cursor))) cursor.setDate(cursor.getDate() - 1);
    while (present.has(key(cursor))) { count += 1; cursor.setDate(cursor.getDate() - 1); }
    return count;
  }, [attendance]);

  return (
    <>
      <h2 className="m-h2">Attendance</h2>
      <p className="m-sub">{now.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}</p>
      <div className="m-statgrid three">
        <div className="m-stat"><span>Visits</span><b>{summary.monthVisits ?? presentDays.size}</b><small>this month</small></div>
        <div className="m-stat"><span>Streak</span><b>{streak} days</b><small>keep going</small></div>
        <div className="m-stat"><span>Total shown</span><b>{attendance.length}</b><small>recent visits</small></div>
      </div>
      <div className="m-card">
        <div className="m-cal-head">{['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, i) => <span key={i}>{d}</span>)}</div>
        <div className="m-cal">
          {Array.from({ length: firstDow }).map((_, i) => <span key={`x${i}`} />)}
          {Array.from({ length: daysInMonth }).map((_, i) => {
            const day = i + 1;
            const cls = [
              presentDays.has(day) ? 'present' : '',
              day === now.getDate() ? 'today' : '',
            ].join(' ');
            return <span key={day} className={cls}>{day}</span>;
          })}
        </div>
        <div className="m-legend"><i className="present" /> Present <i className="today" /> Today</div>
      </div>
      <h3 className="m-h3">Recent visits</h3>
      <ul className="m-list">
        {attendance.length === 0 && <li className="m-empty">No attendance yet. Scan at the gym door to check in.</li>}
        {attendance.map((a) => (
          <li key={a._id}>
            <div>
              <b>{fmtDate(a.date)}</b>
              <span>{a.checkIn ? `In ${fmtTime(a.checkIn)}` : ''}{a.checkOut ? ` · Out ${fmtTime(a.checkOut)}` : ''}</span>
            </div>
            <em className={a.status === 'absent' ? 'bad' : 'good'}>
              {a.durationMinutes ? `${Math.floor(a.durationMinutes / 60)}h ${a.durationMinutes % 60}m` : planLabel(a.status)}
            </em>
          </li>
        ))}
      </ul>
    </>
  );
}

function ScanTab({ member, summary, tokenRef, statusLabel, onDone }) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [scanError, setScanError] = useState('');
  const today = summary.todayAttendance;
  const denied = member.expired || member.status !== 'active';

  async function checkIn() {
    setBusy(true);
    setScanError('');
    setResult(null);
    try {
      const d = await memberFetch('/checkin', { method: 'POST', token: tokenRef.current });
      setResult(d);
      onDone();
    } catch (err) {
      setScanError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <h2 className="m-h2">Scan to enter</h2>
      <p className="m-sub">You are logged in as {member.name} ({member.memberId}). Check-in is recorded for your account only.</p>
      <div className={`m-card m-scan ${denied ? 'denied' : ''}`}>
        <div className="m-scan-ring">{denied ? '✕' : '◎'}</div>
        <b>{member.workspace?.name} · Main Entrance</b>
        <span className={`m-pill ${denied ? 'bad' : 'good'}`}>{statusLabel} membership</span>
        {denied ? (
          <p className="m-scan-msg">
            {member.expired
              ? 'Membership expired — entry check-in is denied. Please renew at reception.'
              : `Membership is ${member.status} — please see reception.`}
          </p>
        ) : (
          <>
            <p className="m-scan-msg">
              {today && !today.checkOut
                ? `Checked in today at ${fmtTime(today.checkIn)}. Tap below when you leave.`
                : 'At the gym? Tap below to check in. You can also scan the desk QR.'}
            </p>
            <button className="m-btn" disabled={busy} onClick={checkIn}>
              {busy ? 'Please wait…' : today && !today.checkOut ? 'Check out' : 'Check in now'}
            </button>
            <a className="m-btn ghost-btn" href={`/checkin/${member.workspace?.slug || 'team-iron-champs'}`}>
              Open desk QR check-in page
            </a>
          </>
        )}
        {result && <div className="m-success">{result.message}</div>}
        {scanError && <div className="m-error">{scanError}</div>}
      </div>
      <div className="m-card m-idcard">
        <span>Digital member ID</span>
        <b>{member.memberId}</b>
        <small>Show this at reception if needed — staff can check you in.</small>
      </div>
    </>
  );
}

function PaymentsTab({ member, summary, payments }) {
  return (
    <>
      <h2 className="m-h2">Payments</h2>
      <p className="m-sub">{planLabel(member.plan)} plan · {member.memberId}</p>
      {summary.amountDue > 0 ? (
        <div className="m-card m-due">
          <span>Amount due</span>
          <b>₹{summary.amountDue.toLocaleString('en-IN')}</b>
          <small>Monthly fee for this month — pay at reception.</small>
        </div>
      ) : (
        <div className="m-card m-due clear">
          <span>Amount due</span><b>₹0</b><small>Nothing pending. Thank you!</small>
        </div>
      )}
      <div className="m-statgrid">
        <div className="m-stat"><span>Total paid</span><b>₹{(summary.totalPaid || 0).toLocaleString('en-IN')}</b><small>on record</small></div>
        <div className="m-stat"><span>Renewal</span><b>{fmtDate(member.subscriptionEnd)}</b><small>{member.daysLeft !== null && !member.expired ? `${member.daysLeft} days remaining` : 'expired'}</small></div>
      </div>
      <h3 className="m-h3">Payment history</h3>
      <ul className="m-list">
        {payments.length === 0 && <li className="m-empty">No payments recorded yet.</li>}
        {payments.map((p) => (
          <li key={p._id}>
            <div>
              <b>₹{(p.amount || 0).toLocaleString('en-IN')}{p.note ? ` · ${p.note}` : ''}</b>
              <span>{fmtDate(p.paidAt)} · {planLabel(p.method)}{p.forMonth ? ` · covers ${p.forMonth}` : ''}{p.discountAmount > 0 ? ` · ₹${p.discountAmount} discount` : ''}</span>
            </div>
            <em className="good">Paid</em>
          </li>
        ))}
      </ul>
    </>
  );
}

function DietTab({ member }) {
  const diet = member.dietPlan;
  return (
    <>
      <h2 className="m-h2">Diet plan</h2>
      {diet?.details || diet?.title ? (
        <div className="m-card">
          <b className="m-diet-title">{diet.title || 'Your diet plan'}</b>
          {diet.updatedAt && <p className="m-sub">Updated {fmtDate(diet.updatedAt)}</p>}
          {diet.caloriesTarget > 0 && (
            <div className="m-statgrid">
              <div className="m-stat"><span>Calories</span><b>{diet.caloriesTarget.toLocaleString('en-IN')} kcal</b><small>daily target</small></div>
            </div>
          )}
          {diet.details && <pre className="m-diet">{diet.details}</pre>}
          {diet.pdfUrl && <a className="m-btn ghost-btn" href={diet.pdfUrl} target="_blank" rel="noreferrer">Open diet plan PDF</a>}
        </div>
      ) : (
        <div className="m-card m-empty">No diet plan assigned yet. Ask your trainer to add one.</div>
      )}
    </>
  );
}

function SupportTab({ member, support }) {
  const ws = support?.workspace || member.workspace || {};
  const phone = (ws.contactPhone || '').replace(/[^\d+]/g, '');
  return (
    <>
      <h2 className="m-h2">Notices &amp; Support</h2>
      <p className="m-sub">{ws.name || member.workspace?.name}</p>
      <div className="m-card">
        <b className="m-diet-title">Notices</b>
        <p className="m-sub">No new notices right now.</p>
      </div>
      <div className="m-card">
        <b className="m-diet-title">Contact the gym</b>
        {ws.address && <p className="m-sub">{ws.address}</p>}
        {phone ? (
          <div className="m-actions two">
            <a className="m-action-link" href={`tel:${phone}`}>☎<span>Call gym</span></a>
            <a className="m-action-link" href={`https://wa.me/${phone.replace('+', '')}`} target="_blank" rel="noreferrer">💬<span>WhatsApp</span></a>
          </div>
        ) : (
          <p className="m-sub">Gym contact number is not added yet. Please ask at reception.</p>
        )}
      </div>
    </>
  );
}

function ProfileTab({ member, tokenRef, go, logout, setError }) {
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const rememberedId = (() => { try { return localStorage.getItem(REMEMBER_ID_KEY) || ''; } catch { return ''; } })();
  const [forgot, setForgot] = useState(false);

  async function changePin(e) {
    e.preventDefault();
    setBusy(true);
    setMsg('');
    setError('');
    try {
      const d = await memberFetch('/pin/change', {
        method: 'POST', token: tokenRef.current, body: { currentPin, newPin },
      });
      setMsg(d.message);
      setCurrentPin('');
      setNewPin('');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <h2 className="m-h2">Profile</h2>
      <div className="m-card m-idcard">
        <div className="m-avatar big">{initials(member.name)}</div>
        <b>{member.name}</b>
        <span>{member.workspace?.name} · {member.memberId}</span>
        <small>{planLabel(member.plan)} plan · valid till {fmtDate(member.subscriptionEnd)}</small>
      </div>
      <div className="m-grid2">
        <div><span>Mobile</span><b>{member.phone}</b></div>
        <div><span>Status</span><b>{planLabel(member.status)}{member.expired ? ' · Expired' : ''}</b></div>
        <div><span>Started</span><b>{fmtDate(member.subscriptionStart)}</b></div>
        <div><span>Timings</span><b>{member.shiftTiming || '—'}</b></div>
        {member.classPlan && <div><span>Program</span><b>{member.classPlan}</b></div>}
        <div><span>Remembered phones</span><b>{member.rememberedDevices ?? '—'}</b></div>
      </div>

      <div className="m-actions two">
        <button onClick={() => go('diet')}>🥗<span>Diet plan</span></button>
        <button onClick={() => go('support')}>☎<span>Notices &amp; Support</span></button>
      </div>

      <form className="m-card" onSubmit={changePin}>
        <b className="m-diet-title">Change PIN</b>
        <label className="m-label">Current PIN
          <input className="m-input" value={currentPin} inputMode="numeric" type="password"
            onChange={(e) => setCurrentPin(e.target.value.replace(/\D/g, '').slice(0, 6))} required />
        </label>
        <label className="m-label">New PIN (4–6 digits)
          <input className="m-input" value={newPin} inputMode="numeric" type="password"
            onChange={(e) => setNewPin(e.target.value.replace(/\D/g, '').slice(0, 6))} required />
        </label>
        {msg && <div className="m-success">{msg}</div>}
        <button className="m-btn" disabled={busy || currentPin.length < 4 || newPin.length < 4}>
          {busy ? 'Please wait…' : 'Change PIN'}
        </button>
      </form>

      <div className="m-card">
        <b className="m-diet-title">Remembered ID</b>
        <p className="m-sub">
          {forgot || !rememberedId
            ? 'No ID remembered on this phone.'
            : `This phone remembers your ID (${rememberedId}) for faster login. Your PIN is never stored.`}
        </p>
        {rememberedId && !forgot && (
          <button className="m-btn ghost-btn" onClick={() => {
            try {
              localStorage.removeItem(REMEMBER_ID_KEY);
              localStorage.removeItem(REMEMBER_NAME_KEY);
            } catch { /* ignore */ }
            setForgot(true);
          }}>Forget remembered ID</button>
        )}
        <button className="m-btn danger" onClick={logout}>Logout this phone</button>
      </div>
    </>
  );
}
