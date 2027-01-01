import { Link } from 'react-router-dom';
import {
  Wallet,
  TrendingUp,
  Clock3,
  CalendarClock,
  BellRing,
  UserPlus,
  ArrowRight,
  Users2,
  UserCheck,
  Calendar,
  ScanLine,
} from 'lucide-react';
import { useApi } from '../hooks/useApi.js';
import { DashboardAPI } from '../api/endpoints.js';
import { useSettings } from '../context/SettingsContext.jsx';
import StatCard from '../components/ui/StatCard.jsx';
import Card from '../components/ui/Card.jsx';
import Button from '../components/ui/Button.jsx';
import { Loading } from '../components/ui/Loader.jsx';
import EmptyState from '../components/ui/EmptyState.jsx';
import SubscriptionBar from '../components/ui/SubscriptionBar.jsx';
import CollectionTrend from '../components/charts/CollectionTrend.jsx';
import StudentsByClass from '../components/charts/StudentsByClass.jsx';
import SubscriptionDonut from '../components/charts/SubscriptionDonut.jsx';
import AttendanceBarChart from '../components/charts/AttendanceBarChart.jsx';
import { initials } from '../lib/format.js';
import ErrorState from './ErrorState.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { lockedFeature } from '../lib/featureGate.js';
import { LockedPage } from '../components/layout/FeatureGate.jsx';

function ExpiringRow({ s, money }) {
  const overdueDays = s.duesOverdueDays != null
    ? Math.max(0, s.duesOverdueDays)
    : s.nextDue?.daysUntil != null ? Math.max(0, -s.nextDue.daysUntil) : null;
  const amount = (s.amountDue || 0) > 0 ? s.amountDue : (s.nextDue?.amount || s.monthlyFee || 0);
  const isOverdue = (s.amountDue || 0) > 0 && overdueDays != null && overdueDays > 0;
  const dueIn = s.nextDue?.daysUntil ?? s.remainingDays;
  const pill = isOverdue
    ? `${overdueDays} ${overdueDays === 1 ? 'day' : 'days'} overdue`
    : dueIn === 0 ? 'Due today' : dueIn === 1 ? 'Due tomorrow'
      : dueIn != null && dueIn > 0 ? `Due in ${dueIn} days` : '';
  const expiry = s.subscriptionEnd || s.nextDue?.date;
  return (
    <div className="expiry-row">
      <Link to={`/students/${s._id}`} className="person" style={{ color: 'inherit', minWidth: 0 }}>
        <div className="avatar">{initials(s.name)}</div>
        <div className="who" style={{ minWidth: 0 }}>
          <span className="nm">{s.name}</span>
          <span className="sub">{isOverdue
            ? `${s.duesStatusLabel || 'Dues pending'}${expiry ? ` · expired ${String(expiry).slice(0, 10)}` : ''}`
            : s.nextDue?.date
              ? `Next due by ${s.nextDue.date}${s.lastFeeLabel ? ` · ${s.lastFeeLabel}` : ''}`
              : s.classPlan?.name || '—'}</span>
        </div>
      </Link>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, justifySelf: 'end', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
        {amount > 0 && <b className="num">{money ? money(amount) : `₹${amount}`}</b>}
        {pill && <span className={`badge ${isOverdue ? 'expired' : 'expiring'}`}>{pill}</span>}
        {!isOverdue && <SubscriptionBar days={s.remainingDays} showLabel={false} />}
        <Link to={`/payments?record=1&student=${s._id}`} style={{ color: 'var(--indigo-strong)', fontWeight: 700, fontSize: 13 }}>Collect</Link>
      </div>
    </div>
  );
}

export default function Dashboard() {
  const { money, labels } = useSettings();
  const { tenant, user } = useAuth();
  const reportsLocked = lockedFeature(tenant, user, 'reports');
  const { data: summary, loading, error, refetch } = useApi(() => DashboardAPI.summary(), []);
  const { data: charts, error: chartsError, refetch: refetchCharts } = useApi(() => DashboardAPI.charts(), [Boolean(reportsLocked)], { immediate: !reportsLocked });
  const { data: expiring, error: expiringError, refetch: refetchExpiring } = useApi(() => DashboardAPI.expiring({ within: 30, limit: 7 }), []);
  const retryAll = () => { refetch().catch(() => {}); refetchCharts().catch(() => {}); refetchExpiring().catch(() => {}); };

  if (error && !summary) return <ErrorState title="Dashboard couldn’t load" error={error} onRetry={retryAll} />;
  if (loading || !summary) return <Loading label="Loading your dashboard…" />;

  const m = summary.money || {};

  return (
    <>
      <div className="page-head">
        <div>
          <div className="eyebrow">Overview</div>
          <h2>Good to see you</h2>
          <p>
            Here’s how {summary.institute} is doing — collections, dues and whose subscription is
            about to lapse.
          </p>
        </div>
        <Link to="/students/new">
          <Button variant="primary" icon={UserPlus}>
            {labels.enrollAction}
          </Button>
        </Link>
      </div>

      {((chartsError && !reportsLocked) || expiringError) && (
        <div style={{ marginBottom: 18 }}>
          <ErrorState title="Some dashboard data couldn’t load" error={expiringError || chartsError} onRetry={retryAll} />
        </div>
      )}
      <div className="grid grid-kpi" style={{ marginBottom: 18 }}>
        <div className="rise rise-1">
          <StatCard
            label="Expected / month"
            value={money(m.expectedMonthly)}
            foot={
              <>
                from <b>{summary.students?.active ?? 0}</b> active {labels.memberPlural.toLowerCase()}
              </>
            }
            icon={Wallet}
            tone="amber"
          />
        </div>
        <div className="rise rise-2">
          <StatCard
            label="Collected this month"
            value={money(m.collectedThisMonth)}
            foot={
              <>
                <b>{m.paymentsThisMonth}</b> {m.paymentsThisMonth === 1 ? 'payment' : 'payments'} recorded
              </>
            }
            icon={TrendingUp}
            tone="emerald"
          />
        </div>
        <div className="rise rise-3">
          <StatCard
            label="Dues pending"
            value={money(m.pendingThisMonth)}
            foot={
              <>
                <b>{summary.collection?.studentsDue ?? 0}</b> {labels.memberPlural.toLowerCase()} with overdue fees
              </>
            }
            icon={Clock3}
            tone="coral"
          />
        </div>
        <div className="rise rise-4">
          <StatCard
            label="Projected yearly income"
            value={money(m.expectedAnnual)}
            foot={
              <>
                active fees × 12 · collected this year <b>{money(m.collectedThisYear || 0)}</b>
              </>
            }
            icon={CalendarClock}
            tone="violet"
          />
        </div>
      </div>

      {/* Attendance Analytics (Daily, Weekly, Monthly) */}
      <div style={{ marginBottom: 18 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
          <div style={{ fontWeight: 700, fontSize: 16, display: 'flex', alignItems: 'center', gap: 8 }}>
            <UserCheck size={18} color="#34d399" /> Attendance &amp; Footfall Analytics
          </div>
          <Link to="/attendance" className="link" style={{ fontSize: 13, display: 'flex', alignItems: 'center', gap: 4 }}>
            Open Attendance Station <ArrowRight size={14} />
          </Link>
        </div>

        <div className="grid grid-4" style={{ gap: 14 }}>
          <StatCard
            label="Today's Check-Ins"
            value={summary.attendance?.daily || 0}
            foot={
              <>
                <b>{summary.attendance?.insideNow || 0}</b> currently in facility
              </>
            }
            icon={ScanLine}
            tone="emerald"
          />
          <StatCard
            label="This Week (Last 7 Days)"
            value={summary.attendance?.weekly || 0}
            foot="Total facility visits"
            icon={Calendar}
            tone="sky"
          />
          <StatCard
            label="This Month"
            value={summary.attendance?.monthly || 0}
            foot="Month-to-date footfall"
            icon={UserCheck}
            tone="amber"
          />
          <StatCard
            label="Attendance Rate"
            value={
              summary.attendance?.rate !== undefined
                ? `${summary.attendance.rate}%`
                : summary.students.active > 0
                ? `${Math.min(100, Math.round(((summary.attendance?.uniqueToday || summary.attendance?.daily || 0) / summary.students.active) * 100))}%`
                : '0%'
            }
            foot={
              <>
                of <b>{summary.students.active}</b> active {labels.memberPlural.toLowerCase()}
              </>
            }
            icon={TrendingUp}
            tone="violet"
          />
        </div>
      </div>

      {reportsLocked ? (
        <LockedPage locked={reportsLocked} />
      ) : (<>
      <div className="grid dash-cols" style={{ marginBottom: 18 }}>
        <Card title="Attendance trend" subtitle="Daily student / member footfall over the last 7 days">
          <AttendanceBarChart data={charts?.attendanceTrend || []} />
        </Card>
        <Card title="Collection trend" subtitle={`${labels.feeLabel} collected over the last 6 months`}>
          <CollectionTrend data={charts?.monthlyCollection || []} />
        </Card>
      </div>

      <div className="grid dash-cols" style={{ marginBottom: 18 }}>
        <Card title="Subscriptions" subtitle={`Where every ${labels.memberSingular.toLowerCase()} stands today`}>
          <SubscriptionDonut data={charts?.subscriptionBreakdown || []} />
        </Card>
        <Card title={`${labels.memberPlural} by ${labels.categorySingular.toLowerCase()}`} subtitle="Active enrolment spread">
          {charts?.studentsByClass?.length ? (
            <StudentsByClass data={charts.studentsByClass} />
          ) : (
            <EmptyState icon={Users2} title={`No ${labels.memberPlural.toLowerCase()} yet`} hint={`Add your first ${labels.memberSingular.toLowerCase()} to see the spread.`} />
          )}
        </Card>
      </div>
      </>)}

      <div style={{ marginTop: 18 }}>
        <Card
          title="Upcoming dues"
          subtitle="Due in the next 30 days, soonest first — due soon in the last 7 days, pending only after the due date passes unpaid"
          actions={
            <Link to="/reminders?within=30">
              <Button variant="subtle" size="sm" iconRight={ArrowRight}>
                View all expiring
              </Button>
            </Link>
          }
          bodyClass="tight"
        >
          {expiring?.length ? (
            <div style={{ padding: '0 12px' }}>
              {expiring.map((s) => (
                <ExpiringRow key={s._id} s={s} money={money} />
              ))}
            </div>
          ) : (
            <EmptyState
              icon={BellRing}
              title="No upcoming dues"
              hint={`No ${labels.memberSingular.toLowerCase()} has a fee due in the next 30 days.`}
            />
          )}
        </Card>
      </div>
    </>
  );
}
