import { useState, useEffect, useRef, useCallback } from 'react';
import { useParams } from 'react-router-dom';
import './Member.css';

/* Desk check-in (/checkin/:slug) — styled with the member PWA v2 design
   system (.mapp in Member.css, no data-theme = v2 navy glass dark:
   same bg, fonts, glass cards and buttons).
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
const CheckIcon = ({ style } = {}) => (
  <svg className="ic" viewBox="0 0 24 24" aria-hidden="true" style={style}><path d="M4 12.5l5 5L20 6.5" /></svg>
);
const AlertIcon = () => (
  <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
    <path d="M12 4L2.5 20h19L12 4z" /><path d="M12 10v4M12 17.5v.01" />
  </svg>
);

// C2/M6/print: desk screen scrolls normally (it must not reuse the
// member-login `no-nav` viewport lock), widens on desktop, matches the
// member v2 background (#0a0d1c, no seam) and prints the QR/result.
const deskScreenStyle = {
  height: 'auto', minHeight: '100dvh', overflow: 'visible',
  paddingBottom: 'calc(28px + env(safe-area-inset-bottom, 0px))',
};
function DeskStyles() {
  return (
    <style>{`
      .desk-wrap .mapp{height:auto;min-height:100dvh;overflow:visible}
      .desk-wrap .screen.desk-screen{height:auto;overflow:visible;overscroll-behavior:auto}
      @media (min-width:768px){.desk-wrap .mapp{max-width:640px}}
      @media print{
        .desk-wrap,.desk-wrap *{visibility:visible!important}
        .desk-wrap{background:#fff!important}
        .desk-wrap .mapp{background:#fff;color:#111;max-width:none;box-shadow:none;border:none}
        .desk-wrap .card{background:#fff;border-color:#ccc}
        .desk-no-print{display:none!important}
      }
    `}</style>
  );
}

export default function StudentSelfCheckIn() {
  const { slug } = useParams();
  const [tenant, setTenant] = useState(null);
  const [notFound, setNotFound] = useState(false);
  const [tenantError, setTenantError] = useState('');
  // Shared desk device: the previous member's identifier is never
  // persisted or prefilled.
  const [identifier, setIdentifier] = useState('');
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
  const [qrVisible, setQrVisible] = useState(true);
  const [showPayload, setShowPayload] = useState(false);
  const [qrError, setQrError] = useState('');
  const [qrAttempt, setQrAttempt] = useState(0);
  const doneRef = useRef(null);
  const deskTimer = useRef(null);

  const loadTenant = useCallback(async () => {
    setLoadingTenant(true);
    setTenantError('');
    setNotFound(false);
    // Clear any identifier persisted by older builds on this device.
    try { localStorage.removeItem('feasy_student_id'); } catch { /* ignore */ }
    try {
      const data = await apiFetch(`/api/attendance/public/info/${encodeURIComponent(slug)}`);
      setTenant(data.workspace || data.tenant || data);
    } catch (err) {
      if (err.status === 404) setNotFound(true);
      else setTenantError(err.message || 'Could not load this check-in page.');
    } finally {
      setLoadingTenant(false);
    }
  }, [slug]);

  useEffect(() => { loadTenant(); }, [loadTenant]);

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
        clearTimeout(deskTimer.current);
        deskTimer.current = setTimeout(loadDeskToken, 10000);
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
    setShowPayload(false);
    if (!desk?.payload) { setQrDataUrl(''); return undefined; }
    let cancelled = false;
    (async () => {
      try {
        const QRCode = (await import('qrcode')).default;
        const url = await QRCode.toDataURL(desk.payload, {
          width: 840, margin: 2, errorCorrectionLevel: 'M',
          color: { dark: '#0a0d1c', light: '#ffffff' },
        });
        if (!cancelled) { setQrDataUrl(url); setQrError(''); }
      } catch {
        if (!cancelled) {
          setQrDataUrl('');
          setQrError('Could not draw the desk QR on this device — tap “Retry desk QR”.');
        }
      }
    })();
    return () => { cancelled = true; };
  }, [desk?.payload, qrAttempt]);

  // Manual code auto-hides so it is not left on a shared screen.
  useEffect(() => {
    if (!showPayload) return undefined;
    const timer = setTimeout(() => setShowPayload(false), 15000);
    return () => clearTimeout(timer);
  }, [showPayload]);

  // Move focus to Done so keyboard/AT users land on the result action.
  useEffect(() => {
    if (result) doneRef.current?.focus();
  }, [result]);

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
      setQrVisible(true);
    } catch (err) {
      setStaffError(err.message || 'Staff login failed.');
    } finally {
      setStaffBusy(false);
    }
  }

  function handleStaffSignOut() {
    clearTimeout(deskTimer.current);
    try { localStorage.removeItem('feasy_token'); } catch { /* ignore */ }
    setStaffToken('');
    setDesk(null);
    setQrDataUrl('');
    setDeskError('');
    setQrError('');
    setShowPayload(false);
    setShowStaffLogin(false);
    setStaffPassword('');
    setIdentifier('');
    setPin('');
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
      setIdentifier('');
    } catch (err) {
      setPin('');
      setErrorMsg(err.message || 'Check-in failed');
    } finally {
      setSubmitting(false);
    }
  }

  if (loadingTenant) {
    return (
      <div className="desk-wrap" style={{ background: '#0a0d1c', minHeight: '100dvh' }}>
        <DeskStyles />
        <div className="mapp mapp-login"><div className="screens">
          <section className="screen desk-screen active" style={deskScreenStyle}>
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
  const tenantFailed = Boolean(tenantError) && !notFound;

  const staffCard = !notFound && !tenantFailed && (staffToken ? (
    <div className="card" style={{ marginTop: 20, textAlign: 'center' }}>
      <div className="door-status" style={{ marginTop: 0, textAlign: 'left' }}>
        <span className="pulse" aria-hidden="true" />
        <span className="grow"><b>Desk QR</b> <span className="muted">· {tenant?.name}</span></span>
        <span className="pill green">{desk ? `${deskSecondsLeft}s` : '…'}</span>
      </div>
      {/* Reserved square so the form below never jumps when the QR loads. */}
      <div
        style={{
          width: 'min(82vw, 420px)', aspectRatio: '1 / 1', margin: '18px auto 6px',
          borderRadius: 18, background: '#ffffff', padding: 10, boxSizing: 'border-box',
          display: 'grid', placeItems: 'center',
        }}
      >
        {!qrVisible ? (
          <p className="empty-note" style={{ color: '#3c465e' }}>
            Desk QR hidden.<br />Tap “Show desk QR” when a member is ready to scan.
          </p>
        ) : qrDataUrl ? (
          <img
            src={qrDataUrl}
            alt="Desk check-in QR code — scan with the member app"
            style={{ width: '100%', height: '100%', display: 'block', objectFit: 'contain' }}
          />
        ) : (
          <p className="empty-note" style={{ color: '#3c465e' }} role={deskError || qrError ? 'alert' : undefined}>
            {deskBusy ? 'Loading desk QR…' : (qrError || deskError || 'Preparing desk QR…')}
          </p>
        )}
      </div>
      <p className="small muted" style={{ lineHeight: 1.55, marginTop: 8 }}>
        Members: open the Feasy member app → <b style={{ color: 'var(--text)' }}>Scan</b> and point
        the camera here. The desk QR refreshes every minute.
      </p>
      {/* Manual-entry code is gated behind a staff tap and auto-hides;
          it is never printed in plain text by default. */}
      {desk && qrVisible && showPayload && (
        <p
          className="tiny muted"
          style={{
            marginTop: 10, wordBreak: 'break-all', fontFamily: 'ui-monospace, monospace',
            userSelect: 'text', WebkitUserSelect: 'text',
          }}
          aria-label="Desk code for manual entry"
        >
          {desk.payload}
        </p>
      )}
      <div className="desk-no-print" style={{ display: 'grid', gap: 11, marginTop: 16 }}>
        <button type="button" className="btn-ghost" onClick={() => setQrVisible((v) => !v)}>
          {qrVisible ? 'Hide desk QR' : 'Show desk QR'}
        </button>
        {qrVisible && desk && (
          <button type="button" className="btn-ghost" onClick={() => setShowPayload((v) => !v)}>
            {showPayload ? 'Hide manual code' : 'Show manual code (staff)'}
          </button>
        )}
        <button
          type="button" className="btn-ghost" disabled={deskBusy}
          onClick={() => { setQrAttempt((n) => n + 1); loadDeskToken(); }}
        >
          {deskBusy ? 'Refreshing…' : (deskError || qrError ? 'Retry desk QR' : 'Refresh desk QR now')}
        </button>
        <button type="button" className="btn-ghost" onClick={handleStaffSignOut}>
          Staff sign out
        </button>
      </div>
    </div>
  ) : (
    <div className="card desk-no-print" style={{ marginTop: 20 }}>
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
            <button
              type="submit" className="btn-primary"
              disabled={staffBusy || !staffEmail.trim() || !staffPassword}
              aria-describedby="staff-login-hint"
            >
              {staffBusy ? 'Logging in…' : 'Log in & show desk QR'}
            </button>
            <button
              type="button" className="btn-ghost"
              onClick={() => { setShowStaffLogin(false); setStaffPassword(''); setStaffError(''); }}
            >
              Cancel
            </button>
          </div>
          {(!staffEmail.trim() || !staffPassword) && (
            <p id="staff-login-hint" className="tiny muted" style={{ marginTop: 10, textAlign: 'center' }}>
              Enter staff email and password to continue.
            </p>
          )}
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
  ));

  const memberCard = !notFound && !tenantFailed && (
    <div className="card" style={{ marginTop: 16 }}>
      {!result ? (
        <form onSubmit={handleCheckIn} className="desk-no-print">
          <h3 style={{ fontSize: 17 }}>Check in with Member ID</h3>
          <div className="field">
            <label htmlFor="desk-id">Mobile number or Member ID</label>
            <input
              id="desk-id" type="text" inputMode="text" autoCapitalize="characters"
              autoComplete="off" autoCorrect="off" spellCheck={false} enterKeyHint="next"
              placeholder="Mobile number or Member ID"
              value={identifier} onChange={(e) => setIdentifier(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="desk-pin">Member PIN</label>
            <input
              id="desk-pin" type="password" inputMode="numeric" pattern="[0-9]*"
              autoComplete="off" enterKeyHint="go"
              placeholder="4-digit PIN" maxLength={4}
              value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
            />
            <p className="tiny muted" style={{ marginTop: 8, lineHeight: 1.5 }}>
              Your PIN proves it is you — nobody can check in with just your number.
              Nothing you type here is saved on this shared device.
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
              aria-describedby="desk-checkin-hint"
            >
              <span className="row" style={{ justifyContent: 'center', gap: 9 }}>
                <ScanIcon />{submitting ? 'Confirming…' : 'Check In / Out'}
              </span>
            </button>
          </div>
          {(!identifier.trim() || pin.length < 4) && (
            <p id="desk-checkin-hint" className="tiny muted" style={{ marginTop: 10, textAlign: 'center' }}>
              Enter your mobile number or Member ID and 4-digit PIN to continue.
            </p>
          )}
        </form>
      ) : (
        <div style={{ textAlign: 'center' }} role="status" aria-live="polite">
          <div
            className={`tile ${isExpired ? 'red' : result.action === 'checked_out' ? 'sky' : 'green'}`}
            style={{ width: 64, height: 64, borderRadius: '50%', display: 'grid', placeItems: 'center', margin: '0 auto 16px' }}
          >
            {isExpired ? <AlertIcon /> : <CheckIcon />}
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
                background: 'rgba(63,185,127,.08)', borderColor: 'rgba(63,185,127,.28)',
              }}
            >
              {isExpired
                ? <AlertIcon />
                : <CheckIcon style={{ color: 'var(--emerald)' }} />}
              <p>
                {isExpired
                  ? 'Membership expired — please visit reception to renew.'
                  : `Membership active · ${remainingDays} day${remainingDays === 1 ? '' : 's'} remaining.`}
              </p>
            </div>
          )}
          <div className="desk-no-print" style={{ display: 'grid', gap: 11, marginTop: 18 }}>
            <button
              type="button" className="btn-ghost" ref={doneRef}
              onClick={() => { setResult(null); setErrorMsg(''); setIdentifier(''); setPin(''); }}
            >
              Done / Check in another member
            </button>
          </div>
        </div>
      )}
    </div>
  );

  return (
    <div className="desk-wrap" style={{ background: '#0a0d1c', minHeight: '100dvh' }}>
      <DeskStyles />
      <div className="mapp mapp-login">
        <div className="screens">
          <section className="screen desk-screen active" aria-label="Desk check-in" style={deskScreenStyle}>
            <div className="login-hero">
              <div className="logo-mark" aria-hidden="true"><ScanIcon /></div>
              <h2>{notFound ? 'Check-in not found' : tenantFailed ? 'Check-in unavailable' : (tenant?.name || 'Self Check-In')}</h2>
              <p>
                {notFound
                  ? 'This check-in link is invalid. Please ask reception for the correct one.'
                  : tenantFailed
                    ? 'We could not load this gym’s check-in page. Check the connection and try again.'
                    : staffToken && qrVisible
                      ? 'Scan the desk QR in the member app, or check in below with your Member ID and PIN.'
                      : 'Check in below with your Member ID and PIN.'}
              </p>
            </div>

            {notFound && (
              <div className="card desk-no-print" style={{ marginTop: 20, textAlign: 'center' }}>
                <p className="small muted" style={{ lineHeight: 1.55 }}>
                  Ask reception for the correct desk check-in link or QR code.
                </p>
                <div style={{ display: 'grid', gap: 11, marginTop: 16 }}>
                  <a href="/" className="btn-primary">Go to homepage</a>
                </div>
              </div>
            )}

            {tenantFailed && (
              <div className="card desk-no-print" style={{ marginTop: 20, textAlign: 'center' }}>
                <div className="form-error" role="alert" aria-live="assertive" style={{ marginTop: 0, textAlign: 'left' }}>
                  <AlertIcon /><p>{tenantError}</p>
                </div>
                <div style={{ display: 'grid', gap: 11, marginTop: 16 }}>
                  <button type="button" className="btn-primary" onClick={loadTenant}>
                    Try again
                  </button>
                  <a href="/" className="btn-ghost" style={{ display: 'grid', placeItems: 'center', textDecoration: 'none' }}>
                    Go to homepage
                  </a>
                </div>
              </div>
            )}

            {/* Hierarchy: staff QR display first when staff are signed in;
                otherwise the member form comes before the staff card. */}
            {staffToken ? <>{staffCard}{memberCard}</> : <>{memberCard}{staffCard}</>}

            <p className="tiny muted" style={{ textAlign: 'center', marginTop: 24 }}>
              Powered by Feasy · Check-in records attendance only
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
