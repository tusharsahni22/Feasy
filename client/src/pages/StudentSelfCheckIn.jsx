import { useState, useEffect, useRef, useCallback } from 'react';
import { useParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  ScanLine, CheckCircle2, AlertTriangle, ShieldCheck, Copy, RefreshCw, KeyRound,
} from 'lucide-react';

/* Desk self check-in (/checkin/:slug).
   - Member proves identity with identifier + PIN (PIN required); the API
     returns a minimal result only (no phone/blood group/diet/shift).
   - If a staff token is present on this device, this page also acts as
     the desk display: it fetches the rotating desk token and shows the
     code members scan / type into the member app. Check-in only —
     this does not unlock any door. */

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

const inputStyle = {
  width: '100%', padding: '14px 16px', fontSize: 17, borderRadius: 12,
  background: '#161b26', border: '1px solid #2d3748', color: '#fff', boxSizing: 'border-box',
};
const labelStyle = { display: 'block', fontSize: 13, fontWeight: 600, color: '#d1d5db', marginBottom: 8 };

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
  const staffToken = (() => {
    try { return localStorage.getItem('feasy_token') || ''; } catch { return ''; }
  })();
  const [desk, setDesk] = useState(null); // { payload, expiresInSec, fetchedAt }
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
      // Refresh just before expiry so the displayed code is always valid.
      const refreshIn = Math.max(5000, ((data.expiresInSec || 60) - 5) * 1000);
      deskTimer.current = setTimeout(loadDeskToken, refreshIn);
    } catch (err) {
      setDesk(null);
      setDeskError(err.status === 401 || err.status === 403
        ? 'Staff session expired — log in on the admin site, then reopen this page to show the desk code.'
        : (err.message || 'Could not load the desk code.'));
    } finally {
      setDeskBusy(false);
    }
  }, [staffToken]);

  useEffect(() => {
    loadDeskToken();
    const tick = setInterval(() => setNowTick(Date.now()), 1000);
    return () => { clearInterval(tick); clearTimeout(deskTimer.current); };
  }, [loadDeskToken]);

  const deskSecondsLeft = desk
    ? Math.max(0, desk.expiresInSec - Math.floor((nowTick - desk.fetchedAt) / 1000))
    : 0;

  async function handleCheckIn(e) {
    e?.preventDefault();
    if (submitting) return;
    if (!identifier.trim()) { setErrorMsg('Enter your mobile number or Member ID.'); return; }
    if (!/^\d{4,6}$/.test(pin)) { setErrorMsg('Enter your 4-digit member PIN.'); return; }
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
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#0a0d14' }}>
        <div className="spinner" />
      </div>
    );
  }

  const firstName = result?.student?.name?.split(' ')[0] || result?.name?.split(' ')[0] || '';
  const remainingDays = result?.remainingDays ?? result?.student?.remainingDays;
  const isExpired = result?.isExpired ?? result?.expired;

  return (
    <div style={{
      minHeight: '100vh', width: '100%', maxWidth: '100vw', overflowX: 'hidden',
      boxSizing: 'border-box', background: 'linear-gradient(180deg, #0d111a 0%, #06090e 100%)',
      color: '#f3f4f6', display: 'flex', flexDirection: 'column', alignItems: 'center',
      padding: '16px 12px', fontFamily: 'system-ui, -apple-system, sans-serif',
    }}>
      <div style={{ textAlign: 'center', maxWidth: 440, width: '100%', marginBottom: 18, marginTop: 6, boxSizing: 'border-box' }}>
        <div style={{
          display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
          width: 58, height: 58, borderRadius: 16,
          background: 'linear-gradient(135deg, var(--saffron, #f59e0b) 0%, #d97706 100%)',
          color: '#fff', boxShadow: '0 8px 24px rgba(245, 158, 11, 0.3)', marginBottom: 14,
        }}>
          <ScanLine size={32} />
        </div>
        <h1 style={{ fontSize: 24, fontWeight: 800, margin: '0 0 6px 0', letterSpacing: '-0.5px' }}>
          {notFound ? 'Check-in not found' : (tenant?.name || 'Self Check-In')}
        </h1>
        <p style={{ margin: 0, fontSize: 14, color: '#9ca3af' }}>
          {notFound
            ? 'This check-in link is invalid. Please ask reception for the correct one.'
            : 'Check in or out with your Member ID and PIN.'}
        </p>
      </div>

      {!notFound && (
        <div style={{
          maxWidth: 440, width: '100%', boxSizing: 'border-box',
          background: 'rgba(255, 255, 255, 0.04)', border: '1px solid rgba(255, 255, 255, 0.08)',
          borderRadius: 20, padding: '20px 16px', backdropFilter: 'blur(16px)',
          boxShadow: '0 20px 40px rgba(0, 0, 0, 0.4)',
        }}>
          {!result ? (
            <form onSubmit={handleCheckIn} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div>
                <label htmlFor="desk-id" style={labelStyle}>Mobile number or Member ID</label>
                <input
                  id="desk-id" type="text" inputMode="text" autoCapitalize="characters"
                  autoComplete="username" style={inputStyle}
                  placeholder="Mobile number or Member ID (e.g. TIC57)"
                  value={identifier} onChange={(e) => setIdentifier(e.target.value)} autoFocus
                />
              </div>
              <div>
                <label htmlFor="desk-pin" style={labelStyle}>Member PIN</label>
                <input
                  id="desk-pin" type="password" inputMode="numeric" autoComplete="current-password"
                  style={inputStyle} placeholder="4-digit PIN" maxLength={6}
                  value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
                />
                <div style={{ fontSize: 12, color: '#6b7280', marginTop: 6 }}>
                  Your PIN proves it is you — nobody can check in with just your number.
                </div>
              </div>

              {errorMsg && (
                <div role="alert" aria-live="assertive" style={{
                  background: 'rgba(239, 68, 68, 0.1)', border: '1px solid rgba(239, 68, 68, 0.3)',
                  borderRadius: 10, padding: '12px 14px', color: '#f87171', fontSize: 13,
                  display: 'flex', alignItems: 'center', gap: 8,
                }}>
                  <AlertTriangle size={18} /><span>{errorMsg}</span>
                </div>
              )}

              <button
                type="submit" disabled={submitting || !identifier.trim() || pin.length < 4}
                style={{
                  background: 'linear-gradient(135deg, #f59e0b 0%, #d97706 100%)', color: '#fff',
                  border: 'none', borderRadius: 12, padding: '14px 20px', fontSize: 16,
                  fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center',
                  justifyContent: 'center', gap: 8, minHeight: 52,
                  opacity: submitting || !identifier.trim() || pin.length < 4 ? 0.6 : 1,
                }}
              >
                <ScanLine size={18} />
                {submitting ? 'Confirming…' : 'Check In / Out'}
              </button>
            </form>
          ) : (
            <div style={{ textAlign: 'center' }} role="status" aria-live="polite">
              <div style={{
                width: 64, height: 64, borderRadius: '50%',
                background: result.action === 'checked_out' ? 'rgba(59,130,246,0.15)' : 'rgba(16,185,129,0.15)',
                color: result.action === 'checked_out' ? '#3b82f6' : '#10b981',
                display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px auto',
              }}>
                <CheckCircle2 size={36} />
              </div>
              <h2 style={{ fontSize: 22, fontWeight: 700, margin: '0 0 6px 0' }}>
                {result.action === 'checked_out'
                  ? `Checked out${firstName ? `, ${firstName}` : ''}`
                  : result.action === 'already_checked_in'
                    ? `Already checked in${firstName ? `, ${firstName}` : ''}`
                    : `Welcome${firstName ? `, ${firstName}` : ''}`}
              </h2>
              <p style={{ color: '#9ca3af', fontSize: 14, margin: '0 0 16px' }}>
                {result.message || (result.action === 'checked_out'
                  ? 'Check-out recorded. Have a great day!'
                  : 'Check-in recorded. Have a great workout!')}
                {' · '}
                {new Date().toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' })}
              </p>
              {(isExpired || remainingDays !== undefined) && (
                <div style={{
                  display: 'flex', alignItems: 'center', gap: 10, textAlign: 'left',
                  background: isExpired ? 'rgba(239,68,68,0.12)' : 'rgba(16,185,129,0.12)',
                  border: `1px solid ${isExpired ? 'rgba(239,68,68,0.35)' : 'rgba(16,185,129,0.35)'}`,
                  borderRadius: 14, padding: '14px 16px', marginBottom: 20,
                }}>
                  <ShieldCheck size={22} color={isExpired ? '#ef4444' : '#10b981'} />
                  <span style={{ fontSize: 14 }}>
                    {isExpired
                      ? 'Membership expired — please visit reception to renew.'
                      : `Membership active · ${remainingDays} day${remainingDays === 1 ? '' : 's'} remaining.`}
                  </span>
                </div>
              )}
              <button
                type="button" onClick={() => { setResult(null); setErrorMsg(''); }}
                style={{
                  background: 'transparent', border: '1px solid #374151', color: '#d1d5db',
                  borderRadius: 10, padding: '10px 18px', fontSize: 14, cursor: 'pointer', minHeight: 44,
                }}
              >
                Done / Check in another member
              </button>
            </div>
          )}
        </div>
      )}

      {/* Staff desk display: rotating code for the member app scanner.
          Shown only when a staff session exists on this device. The code
          is displayed as text (members can type it in Scan -> manual
          entry); we do not fake a QR image we cannot encode. */}
      {staffToken && !notFound && (
        <div style={{
          maxWidth: 440, width: '100%', boxSizing: 'border-box', marginTop: 16,
          background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)',
          borderRadius: 20, padding: '20px 16px',
        }}>
          <h2 style={{ fontSize: 16, fontWeight: 700, margin: '0 0 6px', display: 'flex', gap: 8, alignItems: 'center' }}>
            <KeyRound size={18} /> Desk check-in code (staff)
          </h2>
          <p style={{ fontSize: 13, color: '#9ca3af', margin: '0 0 12px', lineHeight: 1.55 }}>
            Members open the Feasy member app → Scan and enter this rotating code
            (or scan it where a printed QR of it is displayed). It proves they are
            at the desk. Check-in only — it does not unlock the door.
          </p>
          {desk ? (
            <>
              <div style={{
                background: '#f4f6fc', color: '#141a2c', borderRadius: 14, padding: '16px 12px',
                fontFamily: 'ui-monospace, monospace', fontSize: 15, fontWeight: 700,
                wordBreak: 'break-all', textAlign: 'center', letterSpacing: '0.04em',
              }} aria-label="Current desk check-in code">
                {desk.payload}
              </div>
              <p style={{ fontSize: 12, color: '#9ca3af', margin: '10px 0 0', textAlign: 'center' }} aria-live="off">
                Refreshes automatically · valid for {deskSecondsLeft}s more
              </p>
            </>
          ) : (
            <p role="alert" style={{ fontSize: 13, color: '#f87171', margin: 0 }}>
              {deskBusy ? 'Loading desk code…' : deskError}
            </p>
          )}
          <div style={{ display: 'flex', gap: 10, marginTop: 14 }}>
            <button
              type="button" disabled={!desk}
              onClick={async () => {
                try { await navigator.clipboard.writeText(desk.payload); toast.success('Desk code copied'); }
                catch { toast.error('Copy failed — long-press the code to copy it'); }
              }}
              style={{
                flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
                background: '#161b26', border: '1px solid #2d3748', color: '#e5e7eb',
                borderRadius: 12, padding: '12px', fontSize: 14, fontWeight: 600,
                cursor: 'pointer', minHeight: 48, opacity: desk ? 1 : 0.5,
              }}
            ><Copy size={16} /> Copy code</button>
            <button
              type="button" disabled={deskBusy} onClick={loadDeskToken}
              style={{
                flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
                background: '#161b26', border: '1px solid #2d3748', color: '#e5e7eb',
                borderRadius: 12, padding: '12px', fontSize: 14, fontWeight: 600,
                cursor: 'pointer', minHeight: 48, opacity: deskBusy ? 0.5 : 1,
              }}
            ><RefreshCw size={16} /> {deskBusy ? 'Refreshing…' : 'Refresh now'}</button>
          </div>
        </div>
      )}

      <div style={{ marginTop: 24, fontSize: 12, color: '#6b7280', textAlign: 'center' }}>
        Powered by Feasy · Check-in records attendance only
      </div>
    </div>
  );
}
