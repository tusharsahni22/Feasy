import { useState, useEffect, useRef, useCallback } from 'react';
import { useParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import './Member.css';

/* Desk check-in (/checkin/:slug) — styled with the member PWA design
   system (.mapp in Member.css: same bg, fonts, cards, saffron buttons).
   - Staff display: when a staff session exists on this device (or staff
     log in below), shows the rotating desk QR as a real scannable QR
     image. Members scan it in the member app -> Scan. The token rotates
     every minute and is never served publicly, so a screenshot from
     home cannot mark attendance.
   - Member fallback: identifier + PIN check-in/out, minimal result
     only (no phone/blood group/diet/shift). Check-in only — this does
     not unlock any door. */

async function apiFetch(path, { method = 'GET', body, token } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(path, {
      method,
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
      err.status = res.status;
      err.code = data.code;
      throw err;
    }
    return data;
  } catch (err) {
    if (err.name === 'AbortError') throw new Error('Request timed out — check the connection and try again.');
    if (err instanceof TypeError) throw new Error('You appear to be offline — check the connection and try again.');
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

const ScanIcon = () => (
  <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
    <path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2M4 12h16" />
  </svg>
);
const CheckIcon = () => (
  <svg className="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12.5l5 5L20 6.5" /></svg>
);
const AlertIcon = () => (
  <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
    <path d="M12 4L2.5 20h19L12 4z" /><path d="M12 10v4M12 17.5v.01" />
  </svg>
);

export default function StudentSelfCheckIn() {
  const { slug } = useParams();
  const [tenant, setTenant] = useState(null);
  const [notFound, setNotFound] = useState(false);
  const [identifier, setIdentifier] = useState(() => {
    try { return localStorage.getItem('feasy_student_id') || ''; } catch { return ''; }
  });
  const [pin, setPin] = useState('');
  const [loadingTenant, setLoadingTenant] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [staffToken, setStaffToken] = useState(() => {
    try { return localStorage.getItem('feasy_token') || ''; } catch { return ''; }
  });
  const [staffEmail, setStaffEmail] = useState('');
  const [staffPassword, setStaffPassword] = useState('');
  const [staffBusy, setStaffBusy] = useState(false);
  const [staffError, setStaffError] = useState('');
  const [showStaffLogin, setShowStaffLogin] = useState(false);
  const [desk, setDesk] = useState(null);
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [deskError, setDeskError] = useState('');
  const [deskBusy, setDeskBusy] = useState(false);
  const [nowTick, setNowTick] = useState(Date.now());
  const deskTimer = useRef(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const data = await apiFetch(`/api/attendance/public/info/${encodeURIComponent(slug)}`);
        if (!cancelled) setTenant(data.workspace || data.tenant || data);
      } catch (err) {
        if (cancelled) return;
        if (err.status === 404) setNotFound(true);
        else setErrorMsg(err.message || 'Could not load this check-in page.');
      } finally {
        if (!cancelled) setLoadingTenant(false);
      }
    })();
    return () => { cancelled = true; };
  }, [slug]);

  const loadDeskToken = useCallback(async () => {
    if (!staffToken) return;
    setDeskBusy(true);
    try {
      const data = await apiFetch('/api/attendance/desk-token', { token: staffToken });
      setDesk({ payload: data.payload, expiresInSec: data.expiresInSec || 60, fetchedAt: Date.now() });
      setDeskError('');
      clearTimeout(deskTimer.current);
      const refreshIn = Math.max(5000, ((data.expiresInSec || 60) - 5) * 1000);
      deskTimer.current = setTimeout(loadDeskToken, refreshIn);
    } catch (err) {
      setDesk(null);
      setQrDataUrl('');
      if (err.status === 401 || err.status === 403) {
        setDeskError('Staff session expired — log in below to show the desk QR again.');
        setShowStaffLogin(true);
        setStaffToken('');
        try { localStorage.removeItem('feasy_token'); } catch { /* ignore */ }
      } else {
        setDeskError(err.message || 'Could not load the desk QR.');
      }
    } finally {
      setDeskBusy(false);
    }
  }, [staffToken]);

  useEffect(() => {
    loadDeskToken();
    const tick = setInterval(() => setNowTick(Date.now()), 1000);
    return () => { clearInterval(tick); clearTimeout(deskTimer.current); };
  }, [loadDeskToken]);

  useEffect(() => {
    if (!desk?.payload) { setQrDataUrl(''); return undefined; }
    let cancelled = false;
    (async () => {
      try {
        const QRCode = (await import('qrcode')).default;
        const url = await QRCode.toDataURL(desk.payload, {
          width: 640, margin: 2, errorCorrectionLevel: 'M',
          color: { dark: '#141a2c', light: '#f4f6fc' },
        });
        if (!cancelled) setQrDataUrl(url);
      } catch {
        if (!cancelled) setQrDataUrl('');
      }
    })();
    return () => { cancelled = true; };
  }, [desk?.payload]);

  const deskSecondsLeft = desk
    ? Math.max(0, desk.expiresInSec - Math.floor((nowTick - desk.fetchedAt) / 1000))
    : 0;

  async function handleStaffLogin(e) {
    e?.preventDefault();
    if (staffBusy) return;
    setStaffBusy(true);
    setStaffError('');
    try {
      const data = await apiFetch('/api/auth/login', {
        method: 'POST',
        body: { email: staffEmail.trim(), password: staffPassword },
      });
      if (!data.token) throw new Error('Login failed — please try again.');
      try { localStorage.setItem('feasy_token', data.token); } catch { /* ignore */ }
      setStaffToken(data.token);
      setStaffPassword('');
      setShowStaffLogin(false);
      toast.success('Desk QR display is on.');
    } catch (err) {
      setStaffError(err.message || 'Staff login failed.');
    } finally {
      setStaffBusy(false);
    }
  }

  async function handleCheckIn(e) {
    e?.preventDefault();
    if (submitting) return;
    if (!identifier.trim()) { setErrorMsg('Enter your mobile number or Member ID.'); return; }
    if (!/^\d{4}$/.test(pin)) { setErrorMsg('Enter your 4-digit member PIN.'); return; }
    setSubmitting(true);
    setErrorMsg('');
    try {
      const res = await apiFetch(`/api/attendance/public/checkin/${encodeURIComponent(slug)}`, {
        method: 'POST',
        body: { identifier: identifier.trim(), pin },
      });
      setResult(res);
      setPin('');
      try { localStorage.setItem('feasy_student_id', identifier.trim()); } catch { /* ignore */ }
      toast.success(res.action === 'checked_out' ? 'Check-out recorded.' : 'Check-in recorded.');
    } catch (err) {
      setPin('');
      const msg = err.message || 'Check-in failed';
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  }

  if (loadingTenant) {
    return (
      <div style={{ background: '#0a0e1a', minHeight: '100dvh' }}>
        <div className="mapp"><div className="screens">
          <section className="screen no-nav active">
            <div className="login-hero">
              <div className="logo-mark" aria-hidden="true"><ScanIcon /></div>
              <h2>Loading…</h2>
              <p>Opening the desk check-in page.</p>
            </div>
          </section>
        </div></div>
      </div>
    );
  }

  const firstName = result?.student?.name?.split(' ')[0] || result?.name?.split(' ')[0] || '';
  const remainingDays = result?.remainingDays ?? result?.student?.remainingDays;
  const isExpired = result?.isExpired ?? result?.expired;

  return (
    <div style={{ background: '#0a0e1a', minHeight: '100dvh' }}>
      <div className="mapp">
        <div className="screens">
          <section className="screen no-nav active" aria-label="Desk check-in">
            <div className="login-hero">
              <div className="logo-mark" aria-hidden="true"><ScanIcon /></div>
              <h2>{notFound ? 'Check-in not found' : (tenant?.name || 'Self Check-In')}</h2>
              <p>
                {notFound
                  ? 'This check-in link is invalid. Please ask reception for the correct one.'
                  : 'Scan the desk QR in the member app, or check in below with your Member ID and PIN.'}
              </p>
            </div>

            {!notFound && staffToken && (
              <div className="card" style={{ marginTop: 20, textAlign: 'center' }}>
                <div className="door-status" style={{ marginTop: 0, textAlign: 'left' }}>
                  <span className="pulse" aria-hidden="true" />
                  <span className="grow"><b>Desk QR</b> <span className="muted">· {tenant?.name}</span></span>
                  <span className="pill green">{desk ? `${deskSecondsLeft}s` : '…'}</span>
                </div>
                {qrDataUrl ? (
                  <img
                    src={qrDataUrl}
                    alt="Desk check-in QR code — scan with the member app"
                    style={{
                      width: 'min(78vw, 320px)', height: 'auto', display: 'block',
                      margin: '18px auto 6px', borderRadius: 18, background: '#f4f6fc', padding: 10,
                      boxSizing: 'border-box',
                    }}
                  />
                ) : (
                  <p className="empty-note" role={deskError ? 'alert' : undefined}>
                    {deskBusy ? 'Loading desk QR…' : (deskError || 'Preparing desk QR…')}
                  </p>
                )}
                <p className="small muted" style={{ lineHeight: 1.55, marginTop: 8 }}>
                  Members: open the Feasy member app → <b style={{ color: 'var(--text)' }}>Scan</b> and point
                  the camera here. The QR refreshes every minute.
                </p>
                {desk && (
                  <p className="tiny muted" style={{ marginTop: 10, wordBreak: 'break-all', fontFamily: 'ui-monospace, monospace' }} aria-label="Desk code for manual entry">
                    {desk.payload}
                  </p>
                )}
                <div style={{ display: 'grid', gap: 11, marginTop: 16 }}>
                  <button type="button" className="btn-ghost" disabled={deskBusy} onClick={loadDeskToken}>
                    {deskBusy ? 'Refreshing…' : 'Refresh QR now'}
                  </button>
                </div>
              </div>
            )}

            {!notFound && !staffToken && (
              <div className="card" style={{ marginTop: 20 }}>
                <h3 style={{ fontSize: 17 }}>Desk QR display</h3>
                <p className="small muted" style={{ lineHeight: 1.55, marginTop: 6 }}>
                  Staff: log in on this desk device once to show the scannable desk QR
                  members scan in the app. It stays on this device only.
                </p>
                {showStaffLogin ? (
                  <form onSubmit={handleStaffLogin}>
                    <div className="field">
                      <label htmlFor="staff-email">Staff email</label>
                      <input
                        id="staff-email" type="email" autoComplete="username" inputMode="email"
                        placeholder="Staff email" value={staffEmail}
                        onChange={(e) => setStaffEmail(e.target.value)}
                      />
                    </div>
                    <div className="field">
                      <label htmlFor="staff-password">Staff password</label>
                      <input
                        id="staff-password" type="password" autoComplete="current-password"
                        placeholder="Staff password" value={staffPassword}
                        onChange={(e) => setStaffPassword(e.target.value)}
                      />
                    </div>
                    {staffError && (
                      <div className="form-error" role="alert" aria-live="assertive">
                        <AlertIcon /><p>{staffError}</p>
                      </div>
                    )}
                    <div style={{ display: 'grid', gap: 11, marginTop: 18 }}>
                      <button type="submit" className="btn-primary" disabled={staffBusy || !staffEmail.trim() || !staffPassword}>
                        {staffBusy ? 'Logging in…' : 'Log in & show desk QR'}
                      </button>
                    </div>
                  </form>
                ) : (
                  <div style={{ display: 'grid', gap: 11, marginTop: 16 }}>
                    <button type="button" className="btn-primary" onClick={() => setShowStaffLogin(true)}>
                      <span className="row" style={{ justifyContent: 'center', gap: 9 }}>
                        <ScanIcon />Show desk QR (staff)
                      </span>
                    </button>
                  </div>
                )}
              </div>
            )}

            {!notFound && (
              <div className="card" style={{ marginTop: 16 }}>
                {!result ? (
                  <form onSubmit={handleCheckIn}>
                    <h3 style={{ fontSize: 17 }}>Check in with Member ID</h3>
                    <div className="field">
                      <label htmlFor="desk-id">Mobile number or Member ID</label>
                      <input
                        id="desk-id" type="text" inputMode="text" autoCapitalize="characters"
                        autoComplete="username" placeholder="Mobile number or Member ID (e.g. TIC57)"
                        value={identifier} onChange={(e) => setIdentifier(e.target.value)}
                      />
                    </div>
                    <div className="field">
                      <label htmlFor="desk-pin">Member PIN</label>
                      <input
                        id="desk-pin" type="password" inputMode="numeric" autoComplete="current-password"
                        placeholder="4-digit PIN" maxLength={4}
                        value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
                      />
                      <p className="tiny muted" style={{ marginTop: 8, lineHeight: 1.5 }}>
                        Your PIN proves it is you — nobody can check in with just your number.
                      </p>
                    </div>
                    {errorMsg && (
                      <div className="form-error" role="alert" aria-live="assertive">
                        <AlertIcon /><p>{errorMsg}</p>
                      </div>
                    )}
                    <div style={{ display: 'grid', gap: 11, marginTop: 18 }}>
                      <button
                        type="submit" className="btn-primary"
                        disabled={submitting || !identifier.trim() || pin.length < 4}
                      >
                        <span className="row" style={{ justifyContent: 'center', gap: 9 }}>
                          <ScanIcon />{submitting ? 'Confirming…' : 'Check In / Out'}
                        </span>
                      </button>
                    </div>
                  </form>
                ) : (
                  <div style={{ textAlign: 'center' }} role="status" aria-live="polite">
                    <div
                      className={`tile ${result.action === 'checked_out' ? 'sky' : 'green'}`}
                      style={{ width: 64, height: 64, borderRadius: '50%', display: 'grid', placeItems: 'center', margin: '0 auto 16px' }}
                    >
                      <CheckIcon />
                    </div>
                    <h3 style={{ fontSize: 22 }}>
                      {result.action === 'checked_out'
                        ? `Checked out${firstName ? `, ${firstName}` : ''}`
                        : result.action === 'already_checked_in'
                          ? `Already checked in${firstName ? `, ${firstName}` : ''}`
                          : `Welcome${firstName ? `, ${firstName}` : ''}`}
                    </h3>
                    <p className="small muted" style={{ lineHeight: 1.55, marginTop: 8 }}>
                      {result.message || (result.action === 'checked_out'
                        ? 'Check-out recorded. Have a great day!'
                        : 'Check-in recorded. Have a great workout!')}
                      {' · '}
                      {new Date().toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' })}
                    </p>
                    {(isExpired || remainingDays !== undefined) && (
                      <div
                        className="denied-note"
                        style={isExpired ? { marginTop: 16, textAlign: 'left' } : {
                          marginTop: 16, textAlign: 'left',
                          background: 'rgba(52,211,154,.08)', borderColor: 'rgba(52,211,154,.28)',
                        }}
                      >
                        <CheckIcon />
                        <p>
                          {isExpired
                            ? 'Membership expired — please visit reception to renew.'
                            : `Membership active · ${remainingDays} day${remainingDays === 1 ? '' : 's'} remaining.`}
                        </p>
                      </div>
                    )}
                    <div style={{ display: 'grid', gap: 11, marginTop: 18 }}>
                      <button
                        type="button" className="btn-ghost"
                        onClick={() => { setResult(null); setErrorMsg(''); }}
                      >
                        Done / Check in another member
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            <p className="tiny muted" style={{ textAlign: 'center', marginTop: 24 }}>
              Powered by Feasy · Check-in records attendance only
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
