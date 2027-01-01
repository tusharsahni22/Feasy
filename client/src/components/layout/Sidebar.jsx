import { useState } from 'react';
import { NavLink } from 'react-router-dom';
import {
  LayoutDashboard,
  Users,
  Layers,
  Wallet,
  BellRing,
  Settings as SettingsIcon,
  CreditCard,
  Building2,
  UserCheck,
  History,
  ScanLine,
  Utensils,
  Tag,
  Lock,
  Crown,
} from 'lucide-react';
import { useSettings } from '../../context/SettingsContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { lockedFeature } from '../../lib/featureGate.js';
import { UpgradeModal } from './FeatureGate.jsx';

export default function Sidebar({ open }) {
  const { settings, labels } = useSettings();
  const { user, tenant } = useAuth();
  const [upgrade, setUpgrade] = useState(null);

  const isOwnerOrAdmin = user?.isSuperAdmin || user?.role === 'owner' || user?.role === 'admin';
  const isSuper = Boolean(user?.isSuperAdmin);

  const navItems = [
    { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
    { to: '/students', label: labels.memberPlural || 'Members', icon: Users },
    { to: '/attendance', label: 'Attendance', icon: ScanLine },
    { to: '/diet-plans', label: 'Diet Plans', icon: Utensils, feature: 'diet' },
    { to: '/discounts', label: 'Discounts', icon: Tag, feature: 'discounts' },
    { to: '/fees', label: labels.plansPageTitle || 'Plans & Add-ons', icon: Layers },
    { to: '/payments', label: 'Payments', icon: Wallet },
    { to: '/reminders', label: 'Reminders', icon: BellRing, feature: 'reminders' },
    ...(isOwnerOrAdmin
      ? [
          { to: '/team', label: 'Team', icon: UserCheck },
          { to: '/audit-logs', label: 'Activity Log', icon: History, feature: 'audit' },
          ...(isSuper ? [{ to: '/workspaces', label: 'Workspaces', icon: Building2 }] : []),
        ]
      : []),
    ...(isOwnerOrAdmin ? [{ to: '/my-plan', label: 'My Plan', icon: Crown }] : []),
    { to: '/settings', label: 'Settings', icon: SettingsIcon },
  ];

  return (
    <aside className={`sidebar ${open ? 'open' : ''}`}>
      <div className="brand">
        <div className="brand-mark">
          <CreditCard size={22} />
        </div>
        <div>
          <div className="brand-name">{settings.instituteName || 'Feasy'}</div>
          <div className="brand-sub">Subscriptions &amp; Fees</div>
        </div>
      </div>

      <nav className="nav">
        <div className="nav-label">Menu</div>
        {navItems.map((n) => {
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
                <n.icon size={18} />
                <span style={{ flex: 1, textAlign: 'left' }}>{n.label}</span>
                <span className="nav-lock-badge"><Lock size={11} /> {locked.plan}</span>
              </button>
            );
          }
          return (
            <NavLink
              key={n.to}
              to={n.to}
              end={n.end}
              className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
            >
              <n.icon size={18} />
              {n.label}
            </NavLink>
          );
        })}
      </nav>

      <UpgradeModal locked={upgrade} onClose={() => setUpgrade(null)} />
      <div className="nav-spacer" />

      <div className="sidebar-foot">
        <div style={{ color: 'var(--text-dim)', fontWeight: 600, marginBottom: 2 }}>
          {settings.instituteName || 'Feasy Workspace'}
        </div>
        Smart Recurring &amp; Fee Management
        <div style={{ marginTop: 8, opacity: 0.6 }}>Feasy SaaS Platform</div>
      </div>
    </aside>
  );
}
