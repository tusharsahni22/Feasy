import { Link } from 'react-router-dom';
import { Lock, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { lockedFeature, planLabel, waNumber } from '../../lib/featureGate.js';

/** Upgrade actions shared by the modal and the locked page state. */
function UpgradeActions({ locked, onClose }) {
  const { tenant } = useAuth();
  const phone = waNumber(tenant?.branding?.contactPhone);
  const msg = `Hi, I want to upgrade ${tenant?.name || 'my workspace'} to the ${locked.plan} plan to unlock ${locked.label}.`;
  return (
    <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 16 }}>
      <Link to="/my-plan" className="btn btn-primary" onClick={onClose}>View plans</Link>
      {phone && (
        <a
          className="btn btn-ghost"
          href={`https://wa.me/${phone}?text=${encodeURIComponent(msg)}`}
          target="_blank"
          rel="noreferrer"
        >
          WhatsApp to upgrade
        </a>
      )}
    </div>
  );
}

function LockedText({ locked }) {
  const { tenant } = useAuth();
  return (
    <p style={{ color: 'var(--text-dim)', lineHeight: 1.6, margin: 0 }}>
      {locked.label} is available on the <b>{locked.plan}</b> plan and above.
      Your current plan is <b>{planLabel(tenant?.plan)}</b>.
    </p>
  );
}

/** Modal shown when a locked sidebar item is clicked. */
export function UpgradeModal({ locked, onClose }) {
  if (!locked) return null;
  return (
    <div className="overlay" onClick={onClose}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={`${locked.label} is locked`}
        onClick={(e) => e.stopPropagation()} style={{ maxWidth: 440 }}>
        <div className="modal-head">
          <h3 style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Lock size={17} /> {locked.label} is locked
          </h3>
          <button type="button" className="x-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>
        <div className="modal-body">
          <LockedText locked={locked} />
          <UpgradeActions locked={locked} onClose={onClose} />
        </div>
      </div>
    </div>
  );
}

/** Full-page locked state for direct routes to a locked feature. */
export function LockedPage({ locked }) {
  return (
    <div className="card" style={{ maxWidth: 560, margin: '48px auto', textAlign: 'center', padding: 36 }}>
      <div style={{
        width: 56, height: 56, margin: '0 auto 16px', borderRadius: 16,
        display: 'grid', placeItems: 'center',
        background: 'var(--surface-2)', color: 'var(--text-dim)',
      }}>
        <Lock size={26} />
      </div>
      <h2 style={{ margin: '0 0 10px' }}>{locked.label} is locked</h2>
      <LockedText locked={locked} />
      <div style={{ display: 'flex', justifyContent: 'center' }}>
        <UpgradeActions locked={locked} />
      </div>
    </div>
  );
}

/** Route wrapper: locked feature -> locked state, never a broken page. */
export function FeatureRoute({ feature, children }) {
  const { tenant, user } = useAuth();
  const locked = lockedFeature(tenant, user, feature);
  if (locked) return <LockedPage locked={locked} />;
  return children;
}
