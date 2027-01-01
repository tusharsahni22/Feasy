import { lazy, Suspense, useEffect, useState } from 'react';
import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import AppLayout from './components/layout/AppLayout.jsx';
const AdminMobile = lazy(() => import('./pages/AdminMobile.jsx'));
const SuperAdmin = lazy(() => import('./pages/SuperAdmin.jsx'));
const Dashboard = lazy(() => import('./pages/Dashboard.jsx'));
import Sidebar from './components/layout/Sidebar.jsx';
import Topbar from './components/layout/Topbar.jsx';
const Students = lazy(() => import('./pages/Students.jsx'));
const StudentForm = lazy(() => import('./pages/StudentForm.jsx'));
const StudentDetail = lazy(() => import('./pages/StudentDetail.jsx'));
const FeesPlans = lazy(() => import('./pages/FeesPlans.jsx'));
const Payments = lazy(() => import('./pages/Payments.jsx'));
const Reminders = lazy(() => import('./pages/Reminders.jsx'));
const Settings = lazy(() => import('./pages/Settings.jsx'));
const Workspaces = lazy(() => import('./pages/Workspaces.jsx'));
const Team = lazy(() => import('./pages/Team.jsx'));
const AuditLogs = lazy(() => import('./pages/AuditLogs.jsx'));
const Attendance = lazy(() => import('./pages/Attendance.jsx'));
const Discounts = lazy(() => import('./pages/Discounts.jsx'));
const DietPlans = lazy(() => import('./pages/DietPlans.jsx'));
const MyPlan = lazy(() => import('./pages/MyPlan.jsx'));
const GatePass = lazy(() => import('./pages/GatePass.jsx'));
const Enquiries = lazy(() => import('./pages/Enquiries.jsx'));
const Notices = lazy(() => import('./pages/Notices.jsx'));
const Reports = lazy(() => import('./pages/Reports.jsx'));
const StudentSelfCheckIn = lazy(() => import('./pages/StudentSelfCheckIn.jsx'));
import NotFound from './pages/NotFound.jsx';
const Landing = lazy(() => import('./pages/Landing.jsx'));
const Register = lazy(() => import('./pages/Register.jsx'));
const MemberLogin = lazy(() => import('./pages/Member.jsx').then(m => ({ default: m.MemberLogin })));
const MemberHome = lazy(() => import('./pages/Member.jsx').then(m => ({ default: m.MemberHome })));
import { isAdminHost, isSuperHost, ADMIN_ORIGIN, MAIN_ORIGIN } from './lib/host.js';
import { useAuth } from './context/AuthContext.jsx';
import { Loading } from './components/ui/Loader.jsx';
import { FeatureRoute } from './components/layout/FeatureGate.jsx';
import ErrorBoundary from './components/ErrorBoundary.jsx';

const RETURN_KEY = 'feasy_staff_return_to';
export const ADMIN_THEME_KEY = 'feasy-admin-theme';
export const ADMIN_THEME_EVENT = 'feasy-admin-theme-change';

/** Admin appearance: html[data-admin-theme] from localStorage
 *  ('feasy-admin-theme', default Linear Dark). The only place the user
 *  changes it is Settings → Appearance; this keeps the attribute in
 *  sync on load, across tabs (storage) and within the tab (event). */
export function applyAdminTheme(theme) {
  const value = theme === 'light' ? 'light' : 'dark';
  document.documentElement.dataset.adminTheme = value;
  return value;
}

export function storedAdminTheme() {
  try {
    return localStorage.getItem(ADMIN_THEME_KEY) === 'light' ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
}

function useAdminTheme() {
  useEffect(() => {
    if (!isAdminHost) return undefined;
    applyAdminTheme(storedAdminTheme());
    const onStorage = (e) => {
      if (e.key === ADMIN_THEME_KEY) applyAdminTheme(e.newValue);
    };
    const onChange = (e) => applyAdminTheme(e.detail || storedAdminTheme());
    window.addEventListener('storage', onStorage);
    window.addEventListener(ADMIN_THEME_EVENT, onChange);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener(ADMIN_THEME_EVENT, onChange);
    };
  }, []);
}

function ExternalRedirect({ to }) {
  const location = useLocation();
  // Keep the query string / hash when crossing hosts (deep links, filters).
  const suffix = to.includes('?') ? location.hash : `${location.search}${location.hash}`;
  useEffect(() => { window.location.replace(`${to}${suffix}`); }, [to, suffix]);
  return <Loading label="Redirecting…" />;
}

function useIsDesktop() {
  const [desktop, setDesktop] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(min-width: 1024px)').matches
  );
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)');
    const onChange = (e) => setDesktop(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  return desktop;
}

// Desktop (>=1024px) home: the full dashboard inside the staff shell, so
// the sidebar Dashboard link stays in-shell. Below that, the mobile admin.
function DesktopDashboard() {
  const [open, setOpen] = useState(false);
  return (
    <div className="shell">
      <Sidebar open={open} onClose={() => setOpen(false)} />
      <div className={`scrim ${open ? 'show' : ''}`} onClick={() => setOpen(false)} />
      <div className="main">
        <Topbar onMenu={() => setOpen((v) => !v)} />
        <main className="content">
          <Dashboard />
        </main>
      </div>
    </div>
  );
}

function ProtectedRoute({ children }) {
  const { isAuthenticated, loading } = useAuth();
  const location = useLocation();
  if (loading) return <Loading label="Loading workspace…" />;
  if (!isAuthenticated) {
    // Remember the deep link (path + query) so login returns here.
    const returnTo = `${location.pathname}${location.search}`;
    try { sessionStorage.setItem(RETURN_KEY, returnTo); } catch { /* ignore */ }
    return <Navigate to="/login" replace state={{ from: returnTo }} />;
  }
  return children;
}

// Admin host index: the mobile admin UI (login when logged out, panel
// when logged in). After staff login, land back on the deep link that
// sent us to /login if one was stored.
function StaffIndex() {
  const { isAuthenticated, loading } = useAuth();
  const isDesktop = useIsDesktop();
  let returnTo = '';
  if (!loading && isAuthenticated) {
    try {
      returnTo = sessionStorage.getItem(RETURN_KEY) || '';
      if (returnTo) sessionStorage.removeItem(RETURN_KEY);
    } catch { /* ignore */ }
  }
  if (returnTo && returnTo !== '/' && returnTo.startsWith('/') && !returnTo.startsWith('//')) {
    return <Navigate to={returnTo} replace />;
  }
  if (!loading && isAuthenticated && isDesktop) return <DesktopDashboard />;
  return <AdminMobile />;
}

export default function App() {
  const { isAuthenticated, loading } = useAuth();
  useAdminTheme();
  useEffect(() => {
    if (isSuperHost) document.title = 'Feasy Super Admin';
    else if (isAdminHost) document.title = 'Feasy Admin';
  }, []);
  const location = useLocation();
  const stateFrom = location.state?.from;

  const staffRoutes = (
    <Route
      element={
        <ProtectedRoute>
          <AppLayout />
        </ProtectedRoute>
      }
    >
      <Route path="/students" element={<Students />} />
      <Route path="/students/new" element={<StudentForm />} />
      <Route path="/students/:id" element={<StudentDetail />} />
      <Route path="/students/:id/edit" element={<StudentForm />} />
      <Route path="/attendance" element={<Attendance />} />
      <Route path="/enquiries" element={<FeatureRoute feature="enquiries"><Enquiries /></FeatureRoute>} />
      <Route path="/notices" element={<FeatureRoute feature="notices"><Notices /></FeatureRoute>} />
      <Route path="/reports" element={<FeatureRoute feature="reports"><Reports /></FeatureRoute>} />
      <Route path="/diet-plans" element={<FeatureRoute feature="diet"><DietPlans /></FeatureRoute>} />
      <Route path="/discounts" element={<FeatureRoute feature="discounts"><Discounts /></FeatureRoute>} />
      <Route path="/fees" element={<FeesPlans />} />
      <Route path="/payments" element={<Payments />} />
      <Route path="/reminders" element={<FeatureRoute feature="reminders"><Reminders /></FeatureRoute>} />
      <Route path="/team" element={<Team />} />
      <Route path="/audit-logs" element={<FeatureRoute feature="audit"><AuditLogs /></FeatureRoute>} />
      <Route path="/my-plan" element={<MyPlan />} />
      <Route path="/gate-pass" element={<GatePass />} />
      <Route path="/settings" element={<Settings />} />
      <Route path="/workspaces" element={<Workspaces />} />
    </Route>
  );

  // ---- Super host (superadmin.* / dev-superadmin.*): Super Admin only ----
  if (isSuperHost) {
    return (
      <ErrorBoundary key={`${location.pathname}${location.search}${location.hash}`}><Suspense fallback={<Loading label="Loading…" />}><Routes>
        <Route path="/" element={<SuperAdmin />} />
        <Route path="/super-admin" element={<Navigate to="/" replace />} />
        <Route path="/login" element={<Navigate to="/" replace />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes></Suspense></ErrorBoundary>
    );
  }

  // ---- Admin host (dev-admin.*): staff login + dashboard only ----
  if (isAdminHost) {
    return (
      <ErrorBoundary key={`${location.pathname}${location.search}${location.hash}`}><Suspense fallback={<Loading label="Loading…" />}><Routes>
        <Route
          path="/login"
          element={!loading && isAuthenticated
            ? <Navigate to={stateFrom || '/'} replace /> : <AdminMobile />}
        />
        <Route
          path="/register"
          element={!loading && isAuthenticated ? <Navigate to="/" replace /> : <Register />}
        />
        <Route path="/member/*" element={<ExternalRedirect to={`${MAIN_ORIGIN}/member/login`} />} />
        <Route path="/w/:slug/member/login" element={<ExternalRedirect to={`${MAIN_ORIGIN}${location.pathname}`} />} />
        <Route path="/w/:slug/member" element={<ExternalRedirect to={`${MAIN_ORIGIN}${location.pathname}`} />} />
        <Route path="/w/:slug" element={<ExternalRedirect to={`${MAIN_ORIGIN}${location.pathname}`} />} />
        <Route path="/" element={<StaffIndex />} />
        <Route path="/dashboard" element={<Navigate to="/" replace />} />
        <Route path="/super-admin" element={<SuperAdmin />} />
        {staffRoutes}
        <Route path="*" element={<NotFound />} />
      </Routes></Suspense></ErrorBoundary>
    );
  }

  // ---- Main/customer host: landing + member login only, NO admin login ----
  const toAdmin = (path) => <ExternalRedirect to={`${ADMIN_ORIGIN}${path}`} />;
  return (
    <ErrorBoundary key={`${location.pathname}${location.search}${location.hash}`}><Suspense fallback={<Loading label="Loading…" />}><Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/w/:slug" element={<Landing />} />
      <Route path="/landing" element={<Landing />} />
      <Route path="/login" element={<Navigate to="/member/login" replace />} />
      <Route path="/register" element={toAdmin('/register')} />
      {/* Member app: default workspace + per-workspace scoped routes.
          Unknown slug is rejected inside MemberLogin via the public
          info API (404 -> not-found), never a fallback tenant. */}
      <Route path="/member/login" element={<MemberLogin />} />
      <Route path="/member" element={<MemberHome />} />
      <Route path="/w/:slug/member/login" element={<MemberLogin />} />
      <Route path="/w/:slug/member" element={<MemberHome />} />
      <Route path="/checkin/:slug" element={<StudentSelfCheckIn />} />
      <Route path="/super-admin" element={<SuperAdmin />} />
      {/* Staff/dashboard paths live on the admin host (keep deep link) */}
      {['/students', '/students/*', '/attendance', '/enquiries', '/notices', '/reports',
        '/diet-plans', '/discounts',
        '/fees', '/payments', '/reminders', '/team', '/audit-logs', '/settings', '/my-plan',
        '/workspaces', '/dashboard', '/gate-pass'].map((path) => (
        <Route
          key={path}
          path={path}
          element={toAdmin(path === '/dashboard' ? `/${location.search}` : `${location.pathname}${location.search}`)}
        />
      ))}
      {/* Unknown routes are a real 404 page, not a soft-404 homepage. */}
      <Route path="*" element={<NotFound />} />
    </Routes></Suspense></ErrorBoundary>
  );
}
