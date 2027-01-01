import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Menu, Search, Plus, Bell, LogOut, QrCode } from 'lucide-react';
import api from '../../api/client.js';
import { useSettings } from '../../context/SettingsContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { lockedFeature } from '../../lib/featureGate.js';

function titleFor(path, labels, orgName) {
  const mSingular = labels.memberSingular || 'Member';
  const mPlural = labels.memberPlural || 'Members';
  const subLabel = labels.subscriptionLabel || 'Subscription';

  if (path === '/') {
    const today = new Date().toLocaleDateString('en-IN', {
      weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata',
    });
    return ['Dashboard', `${today} · ${orgName} at a glance`];
  }
  if (path === '/students/new') return [`Add ${mSingular.toLowerCase()}`, `Register a new ${mSingular.toLowerCase()}`];
  if (path.startsWith('/students/') && path.endsWith('/edit'))
    return [`Edit ${mSingular.toLowerCase()}`, 'Update profile and plan details'];
  if (path.startsWith('/students/')) return [`${mSingular} profile`, `${subLabel}, fee schedule & payment history`];
  if (path === '/students') return [mPlural, `Manage all active and registered ${mPlural.toLowerCase()}`];
  if (path === '/payments') return ['Payments', `Fees, dues and collections for ${orgName}`];
  if (path === '/attendance') return ['Attendance', 'QR poster check-in with GPS location check'];
  if (path === '/enquiries') return ['Enquiries', 'Free-trial and membership enquiries'];
  if (path === '/notices') return ['Notices', 'Announcements shown in the member app'];
  if (path === '/diet-plans') return ['Diet Plans', 'Custom nutrition plans, macros and meal builders'];
  if (path === '/discounts') return ['Discounts', 'Offers and discount codes'];
  if (path === '/fees') return [labels.plansPageTitle || 'Fees & Plans', labels.plansPageSubtitle || 'Base fees and add-ons'];
  if (path === '/reminders') return ['Reminders', `Send upcoming ${subLabel.toLowerCase()} renewal notifications`];
  if (path === '/reports') return ['Reports', 'Collection, growth and dues ageing'];
  if (path === '/team') return ['Team', 'Staff logins for this workspace'];
  if (path === '/audit-logs') return ['Audit Logs', 'Who changed what'];
  if (path === '/workspaces') return ['Workspaces', 'Platform administration and isolated instances'];
  if (path === '/gate-pass') return ['My Gate Pass', 'Staff ID, PIN & door entry'];
  if (path === '/my-plan') return ['My Plan', 'Current plan, usage, available plans and plan-wise features'];
  if (path === '/settings') return ['Settings', 'Workspace, branding, hours and appearance'];
  return [orgName || 'Workspace', ''];
}

function initials(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] || '') + (parts[1]?.[0] || '')).toUpperCase() || 'F';
}

export default function Topbar({ onMenu }) {
  const location = useLocation();
  const navigate = useNavigate();
  const { settings, labels } = useSettings();
  const { user, tenant, logout } = useAuth();
  const displayName = tenant?.name || settings.instituteName || 'Feasy Workspace';
  const [title, sub] = titleFor(location.pathname, labels, displayName);
  const [query, setQuery] = useState('');
  const [newEnquiries, setNewEnquiries] = useState(0);

  // Keep the box in sync when arriving on /students?q=… from elsewhere.
  useEffect(() => {
    if (location.pathname === '/students') {
      setQuery(new URLSearchParams(location.search).get('q') || '');
    }
  }, [location.pathname, location.search]);

  const canEnquiries =
    ['owner', 'admin', 'staff'].includes(user?.role) || user?.isSuperAdmin;
  const enquiriesLocked = Boolean(lockedFeature(tenant, user, 'enquiries'));

  // Bell count: new enquiries, only when the API would permit the read
  // (role + plan feature); any failure just leaves the count at zero.
  useEffect(() => {
    if (!canEnquiries || enquiriesLocked) {
      setNewEnquiries(0);
      return undefined;
    }
    let alive = true;
    api.get('/enquiries')
      .then((r) => {
        if (!alive) return;
        const list = r.data?.enquiries || [];
        setNewEnquiries(list.filter((e) => e.status === 'new').length);
      })
      .catch(() => { if (alive) setNewEnquiries(0); });
    return () => { alive = false; };
  }, [canEnquiries, enquiriesLocked, location.pathname]);

  function submitSearch(e) {
    e.preventDefault();
    const q = query.trim();
    navigate(q ? `/students?q=${encodeURIComponent(q)}` : '/students');
  }

  const roleLabel = user?.isSuperAdmin
    ? 'Super admin'
    : user?.role
      ? user.role.charAt(0).toUpperCase() + user.role.slice(1)
      : '';

  return (
    <header className="topbar">
      <button type="button" className="hamburger" onClick={onMenu} aria-label="Toggle menu">
        <Menu size={20} />
      </button>
      <div className="topbar-title-box">
        <h1>{title}</h1>
        {sub && <p className="topbar-sub">{sub}</p>}
      </div>
      <form className="topbar-search" onSubmit={submitSearch} role="search">
        <Search size={18} aria-hidden="true" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={`Search ${(labels.memberSingular || 'member').toLowerCase()}`}
          aria-label={`Search ${labels.memberPlural || 'members'}`}
        />
      </form>
      <button
        type="button"
        className="btn btn-primary topbar-record"
        onClick={() => navigate('/payments?record=1')}
      >
        <Plus size={17} /> Record fee
      </button>
      <Link to="/gate-pass" className="icon-btn" aria-label="My Gate Pass" title="My Gate Pass">
        <QrCode size={20} />
      </Link>
      <Link
        to="/enquiries"
        className="icon-btn"
        aria-label={newEnquiries ? `Enquiries, ${newEnquiries} new` : 'Enquiries'}
        title="Enquiries"
      >
        <Bell size={20} />
        {newEnquiries > 0 && <span className="icon-btn-count">{newEnquiries}</span>}
      </Link>
      {user && (
        <div className="who">
          <div className="avatar topbar-avatar" aria-hidden="true">{initials(user.name)}</div>
          <div className="who-text">
            <b>{user.name}</b>
            {roleLabel && <span>{roleLabel}</span>}
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={logout}
            aria-label="Log out"
            title="Log out"
          >
            <LogOut size={19} />
          </button>
        </div>
      )}
    </header>
  );
}
