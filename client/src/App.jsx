import { Routes, Route, Navigate } from 'react-router-dom';
import AppLayout from './components/layout/AppLayout.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Students from './pages/Students.jsx';
import StudentForm from './pages/StudentForm.jsx';
import StudentDetail from './pages/StudentDetail.jsx';
import FeesPlans from './pages/FeesPlans.jsx';
import Payments from './pages/Payments.jsx';
import Reminders from './pages/Reminders.jsx';
import Settings from './pages/Settings.jsx';
import Workspaces from './pages/Workspaces.jsx';
import Team from './pages/Team.jsx';
import AuditLogs from './pages/AuditLogs.jsx';
import Attendance from './pages/Attendance.jsx';
import Discounts from './pages/Discounts.jsx';
import DietPlans from './pages/DietPlans.jsx';
import StudentSelfCheckIn from './pages/StudentSelfCheckIn.jsx';
import NotFound from './pages/NotFound.jsx';
import Login from './pages/Login.jsx';
import Landing from './pages/Landing.jsx';
import Register from './pages/Register.jsx';
import { MemberLogin, MemberHome } from './pages/Member.jsx';
import { isAdminHost, ADMIN_ORIGIN, MAIN_ORIGIN } from './lib/host.js';
import { useAuth } from './context/AuthContext.jsx';
import { Loading } from './components/ui/Loader.jsx';

function ExternalRedirect({ to }) {
  window.location.replace(to);
  return <Loading label="Redirecting…" />;
}

function ProtectedRoute({ children }) {
  const { isAuthenticated, loading } = useAuth();
  if (loading) return <Loading label="Loading workspace…" />;
  if (!isAuthenticated) return <Navigate to="/login" replace />;
  return children;
}

export default function App() {
  const { isAuthenticated, loading } = useAuth();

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
      <Routes>
        <Route
          path="/login"
          element={!loading && isAuthenticated ? <Navigate to="/" replace /> : <Login />}
        />
        <Route
          path="/register"
          element={!loading && isAuthenticated ? <Navigate to="/" replace /> : <Register />}
        />
        <Route path="/member/*" element={<ExternalRedirect to={`${MAIN_ORIGIN}/member/login`} />} />
        <Route path="/w/:slug" element={<ExternalRedirect to={`${MAIN_ORIGIN}/`} />} />
        <Route
          path="/"
          element={
            loading ? <Loading label="Loading workspace…" />
            : isAuthenticated ? <AppLayout /> : <Login />
          }
        >
          <Route index element={<Dashboard />} />
        </Route>
        {staffRoutes}
        <Route path="*" element={<NotFound />} />
      </Routes>
    );
  }

  // ---- Main/customer host: landing + member login only, NO admin login ----
  const toAdmin = (path) => <ExternalRedirect to={`${ADMIN_ORIGIN}${path}`} />;
  return (
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/w/:slug" element={<Landing />} />
      <Route path="/landing" element={<Landing />} />
      <Route path="/login" element={<Navigate to="/member/login" replace />} />
      <Route path="/register" element={toAdmin('/register')} />
      <Route path="/member/login" element={<MemberLogin />} />
      <Route path="/member" element={<MemberHome />} />
      <Route path="/checkin/:slug" element={<StudentSelfCheckIn />} />
      {/* Staff/dashboard paths live on the admin host */}
      {['/students', '/students/*', '/attendance', '/diet-plans', '/discounts',
        '/fees', '/payments', '/reminders', '/team', '/audit-logs', '/settings',
        '/workspaces', '/dashboard'].map((path) => (
        <Route key={path} path={path} element={toAdmin(path.replace('/*', ''))} />
      ))}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
