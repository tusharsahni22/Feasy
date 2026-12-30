import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import './Member.css';

const TOKEN_KEY = 'feasy_member_token';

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

export function MemberLogin() {
  const navigate = useNavigate();
  const { slug } = useParams();
  const [identifier, setIdentifier] = useState('');
  const [pin, setPin] = useState('');
  const [setupMode, setSetupMode] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // Remembered device: skip PIN if this phone was remembered.
  useEffect(() => {
    memberFetch('/session', { method: 'POST' })
      .then((d) => {
        localStorage.setItem(TOKEN_KEY, d.token);
        navigate('/member', { replace: true });
      })
      .catch(() => {});
  }, [navigate]);

  async function submit(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const path = setupMode ? '/pin/setup' : '/login';
      const d = await memberFetch(path, {
        method: 'POST',
        body: { identifier: identifier.trim(), pin, slug: slug || 'team-iron-champs' },
      });
      localStorage.setItem(TOKEN_KEY, d.token);
      navigate('/member', { replace: true });
    } catch (err) {
      if (err.code === 'PIN_NOT_SET') {
        setSetupMode(true);
        setPin('');
        setError('First time here — create a 4–6 digit PIN for your account.');
      } else {
        setError(err.message);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="member-shell">
      <div className="member-card member-login">
        <a className="member-back" href="/">← Back to gym page</a>
        <div className="member-logo">F</div>
        <h1>{setupMode ? 'Create your PIN' : 'Member Login'}</h1>
        <p className="member-sub">
          {setupMode
            ? 'Set a PIN you will use every time you login on this phone.'
            : 'Login with your mobile number or member ID and PIN.'}
        </p>
        <form onSubmit={submit}>
          <label>
            Mobile number / Member ID
            <input
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder="e.g. 98XXXXXXXX or TIC10"
              autoComplete="username"
              required
            />
          </label>
          <label>
            {setupMode ? 'New PIN (4–6 digits)' : 'PIN'}
            <input
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="••••"
              inputMode="numeric"
              type="password"
              autoComplete={setupMode ? 'new-password' : 'current-password'}
              required
            />
          </label>
          {error && <div className="member-error">{error}</div>}
          <button className="member-btn" disabled={busy || pin.length < 4}>
            {busy ? 'Please wait…' : setupMode ? 'Set PIN & Login' : 'Login'}
          </button>
        </form>
        <p className="member-note">
          Forgot PIN? Ask the front desk to reset it. This phone will be remembered
          after login, so next time you open the app directly.
        </p>
      </div>
    </div>
  );
}

export function MemberHome() {
  const navigate = useNavigate();
  const [member, setMember] = useState(null);
  const [tab, setTab] = useState('home');
  const [attendance, setAttendance] = useState([]);
  const [payments, setPayments] = useState([]);
  const [error, setError] = useState('');

  useEffect(() => {
    const token = localStorage.getItem(TOKEN_KEY);
    const load = async (t) => {
      const me = await memberFetch('/me', { token: t });
      setMember(me.member);
      const [a, p] = await Promise.all([
        memberFetch('/attendance', { token: t }),
        memberFetch('/payments', { token: t }),
      ]);
      setAttendance(a.attendance || []);
      setPayments(p.payments || []);
    };
    if (token) {
      load(token).catch(() => {
        localStorage.removeItem(TOKEN_KEY);
        memberFetch('/session', { method: 'POST' })
          .then((d) => { localStorage.setItem(TOKEN_KEY, d.token); return load(d.token); })
          .catch(() => navigate('/member/login', { replace: true }));
      });
    } else {
      memberFetch('/session', { method: 'POST' })
        .then((d) => { localStorage.setItem(TOKEN_KEY, d.token); return load(d.token); })
        .catch(() => navigate('/member/login', { replace: true }));
    }
  }, [navigate]);

  async function logout() {
    await memberFetch('/logout', { method: 'POST' }).catch(() => {});
    localStorage.removeItem(TOKEN_KEY);
    navigate('/member/login', { replace: true });
  }

  if (!member) return <div className="member-shell"><div className="member-card">Loading your membership…</div></div>;

  return (
    <div className="member-shell">
      <div className="member-card">
        <div className="member-head">
          <div>
            <div className="member-gym">{member.workspace?.name}</div>
            <h1>Hi, {member.name?.split(' ')[0]}</h1>
            <div className="member-sub">Member ID: {member.memberId}</div>
          </div>
          <button className="member-btn ghost" onClick={logout}>Logout</button>
        </div>

        <div className={`member-status ${member.expired ? 'expired' : ''}`}>
          <b>{member.expired ? 'Membership expired' : 'Membership active'}</b>
          <span>
            {member.plan} plan · valid till {fmtDate(member.subscriptionEnd)}
            {member.daysLeft !== null && !member.expired ? ` · ${member.daysLeft} days left` : ''}
          </span>
        </div>

        <div className="member-tabs">
          {['home', 'attendance', 'payments', 'diet', 'profile'].map((t) => (
            <button key={t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>
              {t[0].toUpperCase() + t.slice(1)}
            </button>
          ))}
        </div>

        {error && <div className="member-error">{error}</div>}

        {tab === 'home' && (
          <div className="member-grid">
            <div><span>Plan</span><b>{member.plan}</b></div>
            <div><span>Started</span><b>{fmtDate(member.subscriptionStart)}</b></div>
            <div><span>Expires</span><b>{fmtDate(member.subscriptionEnd)}</b></div>
            <div><span>Timings</span><b>{member.shiftTiming || '—'}</b></div>
            <a className="member-btn" href={`/checkin/${member.workspace?.slug || 'team-iron-champs'}`}>
              QR Check-in at gym
            </a>
          </div>
        )}

        {tab === 'attendance' && (
          <ul className="member-list">
            {attendance.length === 0 && <li>No attendance yet.</li>}
            {attendance.map((a) => (
              <li key={a._id}><b>{fmtDate(a.date)}</b><span>{a.status} · {a.method}</span></li>
            ))}
          </ul>
        )}

        {tab === 'payments' && (
          <ul className="member-list">
            {payments.length === 0 && <li>No payments recorded yet.</li>}
            {payments.map((p) => (
              <li key={p._id}>
                <b>₹{p.amount}</b>
                <span>{fmtDate(p.paidAt)} · {p.method}{p.forMonth ? ` · ${p.forMonth}` : ''}</span>
              </li>
            ))}
          </ul>
        )}

        {tab === 'diet' && (
          <div className="member-diet">
            {member.dietPlan?.details || member.dietPlan?.title ? (
              <>
                <h3>{member.dietPlan.title || 'Your diet plan'}</h3>
                {member.dietPlan.caloriesTarget > 0 && <p>Target: {member.dietPlan.caloriesTarget} kcal/day</p>}
                <pre>{member.dietPlan.details}</pre>
              </>
            ) : (
              <p>No diet plan assigned yet. Ask your trainer.</p>
            )}
          </div>
        )}

        {tab === 'profile' && (
          <div className="member-grid">
            <div><span>Name</span><b>{member.name}</b></div>
            <div><span>Member ID</span><b>{member.memberId}</b></div>
            <div><span>Mobile</span><b>{member.phone}</b></div>
            <div><span>Status</span><b>{member.status}</b></div>
          </div>
        )}
      </div>
    </div>
  );
}
