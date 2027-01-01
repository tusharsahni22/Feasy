import { useEffect, useState } from 'react';
import { Link, NavLink } from 'react-router-dom';
import {
  LayoutDashboard,
  Users,
  Layers,
  Wallet,
  Inbox,
  Bell,
  ScanLine,
  Utensils,
  Percent,
  MessageCircle,
  BarChart3,
  UserCheck,
  ShieldCheck,
  Building2,
  Settings as SettingsIcon,
  Crown,
  Lock,
} from 'lucide-react';
import api from '../../api/client.js';
import { useSettings } from '../../context/SettingsContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { FEATURE_META, lockedFeature, planLabel } from '../../lib/featureGate.js';
import { UpgradeModal } from './FeatureGate.jsx';

const fmtDate = (d) => {
  if (!d) return null;
  const date = new Date(d);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString('en-IN', {
    day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata',
  });
};

export default function Sidebar({ open, onClose }) {
  const { settings, labels } = useSettings();
  const { user, tenant } = useAuth();
  const [upgrade, setUpgrade] = useState(null);
  const [planInfo, setPlanInfo] = useState(null);

  const isOwnerOrAdmin = user?.isSuperAdmin || user?.role === 'owner' || user?.role === 'admin';
  const isSuper = Boolean(user?.isSuperAdmin);

  // Real plan price / usage / renewal from /tenant/plan (owner+admin only
  // on the server); staff fall back to the tenant fields from auth.
  useEffect(() => {
    if (!isOwnerOrAdmin) return undefined;
    let alive = true;
    api.get('/tenant/plan')
      .then((r) => { if (alive) setPlanInfo(r.data); })
      .catch(() => { /* tenant fields below still render the card */ });
    return () => { alive = false; };
  }, [isOwnerOrAdmin]);

  const workspaceName = tenant?.name || settings.instituteName || 'Feasy Workspace';
  const domain =
    tenant?.domains?.find((d) => d?.verified)?.host ||
    tenant?.domains?.[0]?.host ||
    planInfo?.domains?.find((d) => d?.verified)?.host ||
    planInfo?.domains?.[0]?.host ||
    (typeof window !== 'undefined' ? window.location.hostname : '');
  const roleLabel = user?.isSuperAdmin
    ? 'Super admin'
    : user?.role
      ? user.role.charAt(0).toUpperCase() + user.role.slice(1)
      : 'Workspace';
  const currentPlan = planInfo?.planName || planLabel(tenant?.plan);
  const overrideFeatures = Object.keys(FEATURE_META).filter(
    (key) => tenant?.featureSources?.[key] === 'override' || tenant?.featureOverrides?.[key] === true
  );

  const navGroups = [
    {
      label: 'Main',
      items: [
        { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
        { to: '/students', label: labels.memberPlural || 'Members', icon: Users },
        { to: '/payments', label: 'Payments', icon: Wallet },
        { to: '/attendance', label: 'Attendance', icon: ScanLine },
        { to: '/enquiries', label: 'Enquiries', icon: Inbox, feature: 'enquiries' },
        { to: '/notices', label: 'Notices', icon: Bell, feature: 'notices' },
      ],
    },
    {
      label: 'Grow',
      items: [
        { to: '/diet-plans', label: 'Diet Plans', icon: Utensils, feature: 'diet' },
        { to: '/discounts', label: 'Discounts', icon: Percent, feature: 'discounts' },
        { to: '/fees', label: labels.plansPageTitle || 'Fees & Plans', icon: Layers },
        { to: '/reminders', label: 'Reminders', icon: MessageCircle, feature: 'reminders' },
        { to: '/reports', label: 'Reports', icon: BarChart3, feature: 'reports' },
      ],
    },
    {
      label: 'Manage',
      items: [
        ...(isOwnerOrAdmin
          ? [
              { to: '/team', label: 'Team', icon: UserCheck },
              { to: '/audit-logs', label: 'Audit Logs', icon: ShieldCheck, feature: 'audit' },
              ...(isSuper ? [{ to: '/workspaces', label: 'Workspaces', icon: Building2 }] : []),
            ]
          : []),
        { to: '/settings', label: 'Settings', icon: SettingsIcon },
        ...(isOwnerOrAdmin
          ? [{ to: '/my-plan', label: 'My Plan', icon: Crown, badge: currentPlan, badgeClass: 'plan' }]
          : []),
      ],
    },
  ];

  const price = planInfo?.priceMonthly ?? planInfo?.price;
  const renews = fmtDate(planInfo?.planExpiresAt || tenant?.planExpiresAt);
  const usage = planInfo?.usage;
  const maxMembers = planInfo?.limits?.maxMembers;

  return (
    <aside className={`sidebar ${open ? 'open' : ''}`}>
      <div className="brand">
        <div className="brand-mark" aria-hidden="true">F</div>
        <div>
          <div className="brand-name">Feasy Admin</div>
          <div className="brand-sub">{workspaceName} · {currentPlan} plan</div>
        </div>
      </div>

      <div className="ws-card">
        <b>{workspaceName}</b>
        <span className="ws-card-sub">
          {domain ? `${domain} · ` : ''}{roleLabel} workspace
        </span>
        <div className="ws-card-badges">
          <span className="shell-badge plan">{currentPlan} plan</span>
          {overrideFeatures.map((key) => (
            <span key={key} className="shell-badge override">
              {FEATURE_META[key][0]} override on
            </span>
          ))}
        </div>
      </div>

      <nav className="nav" aria-label="Admin sections">
        {navGroups.map((group) => (
          <div key={group.label} className="nav-group">
            <div className="nav-label">{group.label}</div>
            {group.items.map((n) => {
              const locked = n.feature ? lockedFeature(tenant, user, n.feature) : null;
              if (locked) {
                return (
                  <button
                    key={n.to}
                    type="button"
                    className="nav-item nav-item-locked"
                    onClick={() => setUpgrade(locked)}
                    title={`${locked.label} is available on the ${locked.plan} plan`}
                  >
                    <n.icon size={20} />
                    <span className="nav-item-label">{n.label}</span>
                    <span className="nav-lock-badge"><Lock size={11} /> {locked.plan}</span>
                  </button>
                );
              }
              const isOverride = n.feature && overrideFeatures.includes(n.feature);
              return (
                <NavLink
                  key={n.to}
                  to={n.to}
                  end={n.end}
                  onClick={onClose}
                  className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
                >
                  <n.icon size={20} />
                  <span className="nav-item-label">{n.label}</span>
                  {isOverride && <span className="shell-badge override">Override</span>}
                  {n.badge && <span className={`shell-badge ${n.badgeClass || ''}`}>{n.badge}</span>}
                </NavLink>
              );
            })}
          </div>
        ))}
      </nav>

      <UpgradeModal locked={upgrade} onClose={() => setUpgrade(null)} />
      <div className="nav-spacer" />

      <div className="plan-card">
        <span className="shell-badge plan">Current plan</span>
        <div className="plan-card-price">
          {currentPlan}
          {price != null && (
            <>
              {' · ₹'}{Number(price).toLocaleString('en-IN')}
              <span className="plan-card-per">/month</span>
            </>
          )}
        </div>
        <p className="plan-card-sub">
          {renews ? `Renews ${renews}` : 'No renewal date set'}
          {usage && (
            <>
              {' · '}{Number(usage.members || 0).toLocaleString('en-IN')}
              {maxMembers == null
                ? ' members used'
                : ` of ${Number(maxMembers).toLocaleString('en-IN')} members used`}
            </>
          )}
        </p>
        {isOwnerOrAdmin && (
          <Link to="/my-plan" className="btn btn-primary btn-sm plan-card-btn" onClick={onClose}>
            View My Plan
          </Link>
        )}
      </div>
    </aside>
  );
}
