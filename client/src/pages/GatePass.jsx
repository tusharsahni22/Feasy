import { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { UsersAPI } from '../api/endpoints.js';
import Card from '../components/ui/Card.jsx';
import Button from '../components/ui/Button.jsx';

export default function GatePass() {
  const [g, setG] = useState(null);
  const [qr, setQr] = useState('');
  const load = useCallback(async () => {
    try { setG(await UsersAPI.myGatePass()); }
    catch (e) { toast.error(e.message || 'Could not load gate pass'); }
  }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (!g?.qrPayload) { setQr(''); return undefined; }
    let alive = true;
    import('qrcode').then((m) => m.default.toDataURL(g.qrPayload, { width: 220, margin: 1 }))
      .then((url) => { if (alive) setQr(url); }).catch(() => {});
    return () => { alive = false; };
  }, [g?.qrPayload]);
  if (!g) return <Card><p>Loading gate pass…</p></Card>;
  return (
    <Card>
      <div style={{ textAlign: 'center', padding: 20, display: 'grid', gap: 12, justifyItems: 'center' }}>
        <div>Staff gate ID</div>
        <div style={{ fontSize: 28, fontWeight: 800, letterSpacing: 1 }}>{g.gateId || '—'}</div>
        <p>{g.name} · {g.role || ''} · {g.pinSet ? (g.gateEnabled ? 'Gate PIN set · enabled' : 'PIN set · gate disabled by owner') : 'No gate PIN yet'}</p>
        {qr && <img src={qr} alt="Staff gate QR" width={220} height={220} style={{ background: '#fff', borderRadius: 16, padding: 8 }} />}
        <p>Show this QR at the gate and enter your 4-digit PIN, or use the button below. Door bridge: {g.bridge || 'offline'}{g.doorUnlockFeature ? '' : ' · door unlock not in plan'}</p>
        <p>{g.today?.inside ? 'You are checked in (inside)' : 'You are not checked in'}</p>
        <Button onClick={async () => {
          const pin = window.prompt('Set your 4-digit gate PIN');
          if (!pin) return;
          try { await UsersAPI.setMyGatePin(pin); toast.success('Gate PIN set'); load(); }
          catch (e) { toast.error(e.message || 'Could not set gate PIN'); }
        }}>{g.pinSet ? 'Reset gate PIN' : 'Set gate PIN'}</Button>
        <Button onClick={async () => {
          try {
            const r = await UsersAPI.myGateUnlock();
            toast.success(r.action === 'out' ? 'Checked out' : r.action === 'already' ? 'Already checked in' : 'Checked in');
            if (r.unlock?.message) toast(r.unlock.message);
            load();
          } catch (e) { toast.error(e.message || 'Gate action failed'); }
        }}>{g.today?.inside ? 'Exit — check out' : 'Entry — check in / unlock'}</Button>
      </div>
    </Card>
  );
}
