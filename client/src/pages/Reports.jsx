/* Desktop admin — Reports.
   Real APIs only: DashboardAPI.charts() (monthlyCollection,
   studentsByClass, subscriptionBreakdown, attendanceTrend),
   DashboardAPI.summary() (money / members / subscriptions /
   attendance) and GET /dashboard/dues (dues, dueSoon, upcoming,
   totalDue — the authoritative dues list, same model as AdminMobile).
   Each source fails independently: a locked reports feature or a
   role without financial access shows an honest note in that section
   instead of fake numbers. Collection-by-method is not in the charts
   API, so it is not shown. */
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BarChart3, Wallet, Users, Activity, TrendingUp, AlertTriangle,
} from 'lucide-react';
import api from '../api/client.js';
import { DashboardAPI } from '../api/endpoints.js';
import { useSettings } from '../context/SettingsContext.jsx';
import Card from '../components/ui/Card.jsx';
import Badge from '../components/ui/Badge.jsx';
import StatCard from '../components/ui/StatCard.jsx';
import EmptyState from '../components/ui/EmptyState.jsx';
import { Spinner } from '../components/ui/Loader.jsx';
import { formatDate, formatMonthKey } from '../lib/format.js';
import ErrorState from './ErrorState.jsx';

const AGE_BUCKETS = [
  { key: 'today', label: 'Due today', test: (d) => d === 0 },
  { key: 'w1', label: '1–7 days overdue', test: (d) => d >= 1 && d <= 7 },
  { key: 'w2', label: '8–15 days overdue', test: (d) => d >= 8 && d <= 15 },
  { key: 'm1', label: '16–30 days overdue', test: (d) => d >= 16 && d <= 30 },
  { key: 'old', label: '30+ days overdue', test: (d) => d > 30 },
];

const STATUS_TONES = {
  active: 'var(--emerald)', expiring: 'var(--sky)', expired: 'var(--coral)',
  paused: 'var(--violet)', inactive: 'var(--text-faint)',
};
const PLAN_TONES = ['var(--violet)', 'var(--sky)', 'var(--emerald)', 'var(--coral)'];

function SectionError({ what, error }) {
  return (
    <div className="callout" role="alert">
      <AlertTriangle size={17} />
      <span>
        <b>{what} couldn’t load.</b>{' '}
        {error?.status === 403
          ? 'This may be locked on your current plan or role — the rest of this page is unaffected.'
          : error?.message || 'Check your connection and reload the page.'}
      </span>
    </div>
  );
}

/* One horizontal bar row: label, track, value. Widths are % of max. */
function BarRow({ label, sub, value, pct, tone }) {
  return (
    <div style={{ padding: '9px 0' }}>
      <div
        className="hstack"
        style={{ justifyContent: 'space-between', gap: 12, fontSize: 13.5 }}
      >
        <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>
          {label}
          {sub && <span style={{ color: 'var(--text-faint)' }}> · {sub}</span>}
        </span>
        <b className="num" style={{ whiteSpace: 'nowrap' }}>{value}</b>
      </div>
      <div
        role="img" aria-label={`${label}: ${value}`}
        style={{
          height: 9, borderRadius: 999, background: 'var(--surface-3)',
          marginTop: 6, overflow: 'hidden',
        }}
      >
        <div style={{
          height: '100%', width: `${Math.max(0, Math.min(100, pct))}%`,
          borderRadius: 999, background: tone,
        }}
        />
      </div>
    </div>
  );
}

export default function Reports() {
  const { money, moneyShort } = useSettings();
  const [data, setData] = useState(null); // { charts, summary, dues, errors }
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    const [charts, summary, dues] = await Promise.allSettled([
      DashboardAPI.charts(),
      DashboardAPI.summary(),
      api.get('/dashboard/dues', { params: { limit: 2000 } }).then((r) => r.data),
    ]);
    const pick = (r) => (r.status === 'fulfilled' ? r.value : null);
    const fail = (r) => (r.status === 'rejected' ? r.reason : null);
    setData({
      charts: pick(charts), summary: pick(summary), dues: pick(dues),
      errors: { charts: fail(charts), summary: fail(summary), dues: fail(dues) },
    });
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const derived = useMemo(() => {
    if (!data) return null;
    const monthly = (data.charts?.monthlyCollection || [])
      .map((m) => ({ ...m, total: Number(m.total ?? m.amount ?? m.value ?? 0) }));
    const maxMonthly = Math.max(0, ...monthly.map((m) => m.total));
    const last = monthly[monthly.length - 1];
    const prev = monthly[monthly.length - 2];
    const deltaPct = prev && prev.total > 0 && last
      ? Math.round(((last.total - prev.total) / prev.total) * 100)
      : null;

    const duesRows = data.dues?.dues || [];
    const ageing = AGE_BUCKETS.map((b) => {
      const rows = duesRows.filter((s) => b.test(Math.max(0, s.duesOverdueDays ?? 0)));
      return {
        ...b,
        members: rows.length,
        amount: rows.reduce((sum, s) => sum + (s.amountDue || 0), 0),
      };
    });
    const maxAgeing = Math.max(0, ...ageing.map((b) => b.amount));

    const byClass = (data.charts?.studentsByClass || [])
      .filter((c) => c.count > 0)
      .sort((a, b) => b.count - a.count);
    const classTotal = byClass.reduce((sum, c) => sum + c.count, 0);

    const breakdown = (data.charts?.subscriptionBreakdown || [])
      .map((s) => ({ key: s.key, label: s.name, value: s.value || 0 }));
    const subs = data.summary?.subscriptions || {};
    if (subs.paused) breakdown.push({ key: 'paused', label: 'Paused', value: subs.paused });
    if (subs.inactive) breakdown.push({ key: 'inactive', label: 'Inactive', value: subs.inactive });
    const statusTotal = breakdown.reduce((sum, s) => sum + s.value, 0);

    const trend = data.charts?.attendanceTrend || [];
    const maxTrend = Math.max(0, ...trend.map((d) => d.count || 0));

    return {
      monthly, maxMonthly, last, deltaPct,
      duesRows, ageing, maxAgeing,
      byClass, classTotal, breakdown, statusTotal,
      trend, maxTrend,
    };
  }, [data]);

  const head = (
    <div className="page-head">
      <div>
        <div className="eyebrow" style={{ color: 'var(--violet)' }}>Grow</div>
        <h2>Reports</h2>
        <p>Collection, dues ageing and membership split — live from your data.</p>
      </div>
    </div>
  );

  if (loading || !data || !derived) {
    return <div className="stack" style={{ gap: 24 }}>{head}<Card><Spinner /></Card></div>;
  }

  const { charts, summary, dues, errors } = data;
  if (!charts && !summary && !dues) {
    return (
      <div className="stack" style={{ gap: 24 }}>
        {head}
        <Card>
          <ErrorState
            title="Reports couldn’t load"
            error={errors.charts || errors.summary || errors.dues}
            onRetry={load}
          />
        </Card>
      </div>
    );
  }

  const moneySummary = summary?.money || {};
  const collectedPct = moneySummary.expectedMonthly > 0
    ? Math.round((moneySummary.collectedThisMonth / moneySummary.expectedMonthly) * 100)
    : null;
  const upcoming = dues?.upcoming || [];
  const upcomingAmount = upcoming.reduce((sum, s) => sum + (s.nextDue?.amount || 0), 0);
  const duesTruncated = dues && (dues.membersDue ?? 0) > derived.duesRows.length;

  return (
    <div className="stack" style={{ gap: 24 }}>
      {head}

      <div className="grid grid-kpi">
        <StatCard
          label="Collected this month"
          value={summary ? money(moneySummary.collectedThisMonth || 0) : '—'}
          icon={Wallet} tone="emerald"
          foot={summary
            ? (collectedPct != null
              ? `${collectedPct}% of ${money(moneySummary.expectedMonthly)} expected · ${moneySummary.paymentsThisMonth || 0} payments`
              : `${moneySummary.paymentsThisMonth || 0} payments`)
            : 'Summary unavailable'}
        />
        <StatCard
          label="Dues pending"
          value={dues ? money(dues.totalDue || 0) : summary ? money(moneySummary.pendingThisMonth || 0) : '—'}
          icon={AlertTriangle} tone="coral"
          foot={dues
            ? `${dues.membersDue || 0} ${(dues.membersDue || 0) === 1 ? 'member' : 'members'} with fees due`
            : summary
              ? `${summary.collection?.studentsDue || 0} members with fees due`
              : 'Dues unavailable'}
        />
        <StatCard
          label="Active members"
          value={summary ? (summary.students?.active ?? '—') : '—'}
          icon={Users} tone="violet"
          foot={summary
            ? `${summary.students?.total ?? 0} total · ${summary.subscriptions?.expired ?? 0} expired memberships`
            : 'Summary unavailable'}
        />
        <StatCard
          label="Check-ins this month"
          value={summary ? (summary.attendance?.monthly ?? '—') : '—'}
          icon={Activity} tone="sky"
          foot={summary
            ? `${summary.attendance?.daily ?? 0} today · ${summary.attendance?.weekly ?? 0} in last 7 days`
            : 'Summary unavailable'}
        />
      </div>

      <div className="grid grid-2">
        <Card
          title="Monthly collection"
          subtitle="Last 6 months · fees actually collected"
          actions={derived.deltaPct != null && (
            <Badge tone={derived.deltaPct >= 0 ? 'active' : 'expired'}>
              <TrendingUp size={13} />
              {derived.deltaPct >= 0 ? '+' : ''}{derived.deltaPct}% vs last month
            </Badge>
          )}
        >
          {errors.charts ? (
            <SectionError what="Collection chart" error={errors.charts} />
          ) : derived.maxMonthly === 0 ? (
            <EmptyState
              icon={BarChart3}
              title="No collection yet"
              hint="No fees were collected in the last 6 months. Record a fee and it will appear here."
            />
          ) : (
            <>
              <div
                style={{
                  display: 'flex', alignItems: 'flex-end', gap: 14,
                  height: 190, paddingTop: 8,
                }}
                role="img"
                aria-label={`Monthly collection: ${derived.monthly
                  .map((m) => `${m.label || formatMonthKey(m.month)} ${money(m.total)}`)
                  .join(', ')}`}
              >
                {derived.monthly.map((m, i) => {
                  const isLast = i === derived.monthly.length - 1;
                  return (
                    <div
                      key={m.month || i}
                      title={`${m.label || formatMonthKey(m.month)}: ${money(m.total)}`}
                      style={{
                        flex: 1, minWidth: 0, height: '100%',
                        display: 'flex', flexDirection: 'column',
                        alignItems: 'center', justifyContent: 'flex-end', gap: 7,
                      }}
                    >
                      <span
                        className="num"
                        style={{
                          fontSize: 12, fontWeight: 600, whiteSpace: 'nowrap',
                          color: isLast ? 'var(--text)' : 'var(--text-dim)',
                        }}
                      >
                        {moneyShort(m.total)}
                      </span>
                      <div style={{
                        width: '100%', maxWidth: 54,
                        height: `${Math.max(m.total > 0 ? 4 : 1.5, (m.total / derived.maxMonthly) * 72)}%`,
                        borderRadius: '8px 8px 3px 3px',
                        background: isLast ? 'var(--emerald)' : 'var(--violet)',
                        opacity: isLast ? 1 : 0.55,
                      }}
                      />
                      <span style={{ fontSize: 12, color: 'var(--text-faint)', whiteSpace: 'nowrap' }}>
                        {m.label || formatMonthKey(m.month)}
                      </span>
                    </div>
                  );
                })}
              </div>
              {summary && (
                <p style={{ fontSize: 12.5, color: 'var(--text-faint)', margin: '14px 0 0' }}>
                  Collected all time: <b style={{ color: 'var(--text-dim)' }}>
                    {money(moneySummary.collectedAllTime || 0)}
                  </b>
                  {' · '}Expected {money(moneySummary.expectedMonthly || 0)} / month
                </p>
              )}
            </>
          )}
        </Card>

        <Card
          title="Dues ageing"
          subtitle={dues
            ? `${money(dues.totalDue || 0)} pending across ${dues.membersDue || 0} ${(dues.membersDue || 0) === 1 ? 'member' : 'members'}`
            : 'How long pending fees have been owed'}
        >
          {errors.dues ? (
            <SectionError what="Dues ageing" error={errors.dues} />
          ) : derived.duesRows.length === 0 ? (
            <EmptyState
              icon={Wallet}
              title="No dues pending"
              hint="Nothing is overdue right now — every active member’s current cycle is covered."
            />
          ) : (
            <>
              {derived.ageing.map((b) => (
                <BarRow
                  key={b.key}
                  label={b.label}
                  sub={`${b.members} ${b.members === 1 ? 'member' : 'members'}`}
                  value={money(b.amount)}
                  pct={derived.maxAgeing ? (b.amount / derived.maxAgeing) * 100 : 0}
                  tone={b.key === 'old' || b.key === 'm1' ? 'var(--coral)' : 'var(--sky)'}
                />
              ))}
              {duesTruncated && (
                <p style={{ fontSize: 12.5, color: 'var(--text-faint)', margin: '10px 0 0' }}>
                  Ageing covers the {derived.duesRows.length} most overdue of{' '}
                  {dues.membersDue} members with dues; the pending total above is complete.
                </p>
              )}
            </>
          )}
        </Card>
      </div>

      <div className="grid grid-2">
        <Card title="Members by plan" subtitle="All members on each plan">
          {errors.charts ? (
            <SectionError what="Plan split" error={errors.charts} />
          ) : derived.byClass.length === 0 ? (
            <EmptyState
              icon={Users}
              title="No plan data yet"
              hint="Add members on a plan and the split will appear here."
            />
          ) : (
            derived.byClass.map((c, i) => (
              <BarRow
                key={c.name}
                label={c.name}
                sub={`${c.count} ${c.count === 1 ? 'member' : 'members'}`}
                value={derived.classTotal
                  ? `${Math.round((c.count / derived.classTotal) * 100)}%`
                  : '—'}
                pct={derived.classTotal ? (c.count / derived.classTotal) * 100 : 0}
                tone={PLAN_TONES[i % PLAN_TONES.length]}
              />
            ))
          )}
        </Card>

        <Card title="Membership status" subtitle="Active, expiring and expired subscriptions">
          {errors.charts && !summary ? (
            <SectionError what="Status split" error={errors.charts} />
          ) : derived.statusTotal === 0 ? (
            <EmptyState
              icon={Users}
              title="No members yet"
              hint="Membership status will appear here once members are added."
            />
          ) : (
            <>
              <div
                role="img"
                aria-label={derived.breakdown
                  .map((s) => `${s.label} ${s.value}`).join(', ')}
                style={{
                  display: 'flex', height: 14, borderRadius: 999,
                  overflow: 'hidden', background: 'var(--surface-3)', marginBottom: 8,
                }}
              >
                {derived.breakdown.filter((s) => s.value > 0).map((s) => (
                  <div
                    key={s.key}
                    title={`${s.label}: ${s.value}`}
                    style={{
                      width: `${(s.value / derived.statusTotal) * 100}%`,
                      background: STATUS_TONES[s.key] || 'var(--violet)',
                    }}
                  />
                ))}
              </div>
              {derived.breakdown.map((s) => (
                <div
                  key={s.key}
                  className="hstack"
                  style={{
                    justifyContent: 'space-between', padding: '7px 0',
                    fontSize: 13.5, borderBottom: '1px solid var(--border-soft)',
                  }}
                >
                  <span className="hstack" style={{ gap: 8 }}>
                    <span
                      aria-hidden="true"
                      style={{
                        width: 10, height: 10, borderRadius: 3,
                        background: STATUS_TONES[s.key] || 'var(--violet)',
                      }}
                    />
                    {s.label}
                  </span>
                  <span>
                    <b className="num">{s.value}</b>
                    <span style={{ color: 'var(--text-faint)' }}>
                      {' · '}{Math.round((s.value / derived.statusTotal) * 100)}%
                    </span>
                  </span>
                </div>
              ))}
            </>
          )}
        </Card>
      </div>

      <div className="grid grid-2">
        <Card
          title="Upcoming dues"
          subtitle={dues
            ? `Next cycle due within 30 days · ${money(upcomingAmount)} across ${dues.membersUpcoming || 0} ${(dues.membersUpcoming || 0) === 1 ? 'member' : 'members'}`
            : 'Fees falling due in the next 30 days'}
          bodyClass="tight"
        >
          {errors.dues ? (
            <div style={{ padding: 20 }}>
              <SectionError what="Upcoming dues" error={errors.dues} />
            </div>
          ) : upcoming.length === 0 ? (
            <EmptyState
              icon={Wallet}
              title="Nothing due in the next 30 days"
              hint="Upcoming fees will appear here before they fall due, so renewals are never a surprise."
            />
          ) : (
            <div className="table-scroll">
              <table className="tbl" style={{ '--tbl-min': '420px' }}>
                <thead>
                  <tr><th>Member</th><th>Due</th><th className="right">Amount</th></tr>
                </thead>
                <tbody>
                  {upcoming.slice(0, 6).map((s) => (
                    <tr key={s._id}>
                      <td className="cell-main">
                        <div style={{ fontWeight: 600 }}>{s.name}</div>
                        <div style={{ fontSize: 12, color: 'var(--text-faint)' }}>
                          {s.classPlan?.name || 'Member'}
                        </div>
                      </td>
                      <td data-label="Due">
                        <span className="hstack" style={{ gap: 8 }}>
                          {s.nextDue?.date ? formatDate(`${s.nextDue.date}T00:00:00+05:30`) : '—'}
                          {s.nextDue?.daysUntil != null && s.nextDue.daysUntil <= 7 && (
                            <Badge tone="sky">
                              {s.nextDue.daysUntil === 0
                                ? 'Due today'
                                : `in ${s.nextDue.daysUntil} ${s.nextDue.daysUntil === 1 ? 'day' : 'days'}`}
                            </Badge>
                          )}
                        </span>
                      </td>
                      <td data-label="Amount" className="right num">
                        <b>{money(s.nextDue?.amount || 0)}</b>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {upcoming.length > 6 && (
                <p style={{ fontSize: 12.5, color: 'var(--text-faint)', padding: '10px 16px 14px', margin: 0 }}>
                  Showing the next 6 of {upcoming.length} upcoming dues
                  {dues.membersDueSoon
                    ? ` · ${dues.membersDueSoon} due within 7 days`
                    : ''}.
                </p>
              )}
            </div>
          )}
        </Card>

        <Card title="Attendance trend" subtitle="Check-ins per day · last 7 days">
          {errors.charts ? (
            <SectionError what="Attendance trend" error={errors.charts} />
          ) : derived.maxTrend === 0 ? (
            <EmptyState
              icon={Activity}
              title="No check-ins this week"
              hint="QR and manual check-ins from the last 7 days will chart here."
            />
          ) : (
            <div
              style={{
                display: 'flex', alignItems: 'flex-end', gap: 12,
                height: 170, paddingTop: 8,
              }}
              role="img"
              aria-label={`Check-ins: ${derived.trend
                .map((d) => `${d.day} ${d.count || 0}`).join(', ')}`}
            >
              {derived.trend.map((d, i) => {
                const isLast = i === derived.trend.length - 1;
                return (
                  <div
                    key={d.date || i}
                    title={`${d.day}: ${d.count || 0} check-ins`}
                    style={{
                      flex: 1, minWidth: 0, height: '100%',
                      display: 'flex', flexDirection: 'column',
                      alignItems: 'center', justifyContent: 'flex-end', gap: 7,
                    }}
                  >
                    <span className="num" style={{ fontSize: 12, fontWeight: 600 }}>
                      {d.count || 0}
                    </span>
                    <div style={{
                      width: '100%', maxWidth: 44,
                      height: `${Math.max(d.count > 0 ? 4 : 1.5, ((d.count || 0) / derived.maxTrend) * 68)}%`,
                      borderRadius: '8px 8px 3px 3px',
                      background: isLast ? 'var(--sky)' : 'var(--violet)',
                      opacity: isLast ? 1 : 0.55,
                    }}
                    />
                    <span style={{
                      fontSize: 11.5, color: 'var(--text-faint)',
                      whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                      maxWidth: '100%',
                    }}
                    >
                      {String(d.day || '').split(',')[0]}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
