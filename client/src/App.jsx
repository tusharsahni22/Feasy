import { lazy, Suspense } from 'react';
import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import AppLayout from './components/layout/AppLayout.jsx';
const Dashboard = lazy(() => import('./pages/Dashboard.jsx'));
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
const StudentSelfCheckIn = lazy(() => import('./pages/StudentSelfCheckIn.jsx'));
import NotFound from './pages/NotFound.jsx';
import Login from './pages/Login.jsx';
import Landing from './pages/Landing.jsx';
const Register = lazy(() => import('./pages/Register.jsx'));
const MemberLogin = lazy(() => import('./pages/Member.jsx').then(m => ({ default: m.MemberLogin })));
const MemberHome = lazy(() => import('./pages/Member.jsx').then(m => ({ default: m.MemberHome })));
import { isAdminHost, ADMIN_ORIGIN, MAIN_ORIGIN } from './lib/host.js';
import { useAuth } from './context/AuthContext.jsx';
import { Loading } from './components/ui/Loader.jsx';

const RETURN_KEY = 'feasy_staff_return_to';

function ExternalRedirect({ to }) {
  window.location.replace(to);
  return <Loading label="Redirecting…" />;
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

// After staff login, land back on the deep link that sent us to /login
// (Login.jsx itself navigates to '/', so honour the stored return here).
function StaffIndex() {
  let returnTo = '';
  try {
    returnTo = sessionStorage.getItem(RETURN_KEY) || '';
    if (returnTo) sessionStorage.removeItem(RETURN_KEY);
  } catch { /* ignore */ }
  if (returnTo && returnTo !== '/' && returnTo.startsWith('/') && !returnTo.startsWith('//')) {
    return <Navigate to={returnTo} replace />;
  }
  return <Dashboard />;
}

export default function App() {
  const { isAuthenticated, loading } = useAuth();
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
      <Route path="/diet-plans" element={<DietPlans />} />
      <Route path="/discounts" element={<Discounts />} />
      <Route path="/fees" element={<FeesPlans />} />
      <Route path="/payments" element={<Payments />} />
      <Route path="/reminders" element={<Reminders />} />
      <Route path="/team" element={<Team />} />
      <Route path="/audit-logs" element={<AuditLogs />} />
      <Route path="/settings" element={<Settings />} />
      <Route path="/workspaces" element={<Workspaces />} />
    </Route>
  );

  // ---- Admin host (dev-admin.*): staff login + dashboard only ----
  if (isAdminHost) {
    return (
      <Suspense fallback={<Loading label="Loading…" />}><Routes>
        <Route
          path="/login"
          element={!loading && isAuthenticated
            ? <Navigate to={stateFrom || '/'} replace /> : <Login />}
        />
        <Route
          path="/register"
          element={!loading && isAuthenticated ? <Navigate to="/" replace /> : <Register />}
        />
        <Route path="/member/*" element={<ExternalRedirect to={`${MAIN_ORIGIN}/member/login`} />} />
        <Route path="/w/:slug/member/login" element={<ExternalRedirect to={`${MAIN_ORIGIN}${location.pathname}`} />} />
        <Route path="/w/:slug/member" element={<ExternalRedirect to={`${MAIN_ORIGIN}${location.pathname}`} />} />
        <Route path="/w/:slug" element={<ExternalRedirect to={`${MAIN_ORIGIN}${location.pathname}`} />} />
        <Route
          path="/"
          element={
            loading ? <Loading label="Loading workspace…" />
            : isAuthenticated ? <AppLayout /> : <Login />
          }
        >
          <Route index element={<StaffIndex />} />
        </Route>
        {staffRoutes}
        <Route path="*" element={<NotFound />} />
      </Routes></Suspense>
    );
  }

  // ---- Main/customer host: landing + member login only, NO admin login ----
  const toAdmin = (path) => <ExternalRedirect to={`${ADMIN_ORIGIN}${path}`} />;
  return (
    <Suspense fallback={<Loading label="Loading…" />}><Routes>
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
      {/* Staff/dashboard paths live on the admin host (keep deep link) */}
      {['/students', '/students/*', '/attendance', '/diet-plans', '/discounts',
        '/fees', '/payments', '/reminders', '/team', '/audit-logs', '/settings',
        '/workspaces', '/dashboard'].map((path) => (
        <Route
          key={path}
          path={path}
          element={toAdmin(path === '/dashboard' ? '/' : `${location.pathname}${location.search}`)}
        />
      ))}
      {/* Unknown routes are a real 404 page, not a soft-404 homepage. */}
      <Route path="*" element={<NotFound />} />
    </Routes></Suspense>
  );
}
