import { useMemo, useState } from 'react';
import { formatDate, formatMonthKey, initials } from '../../lib/format.js';
import PaymentTagPill from './PaymentTagPill.jsx';
import './MemberHistory.css';

/* Refreshed member profile (approved prototype) + history/graphs,
   real data from GET /students/:id/history. Shared by mobile admin
   member sheet and desktop member detail: Member header + close,
   compact hero (conic avatar, status chip, days ring, full plan line,
   2x2 meta, last-fee line), segmented tabs fully visible, KPI glass
   cards, split/monthly/weekly bars, heat calendar, timelines with
   fee-month + tag pills, sticky solid action bar. Honest empty
   states; untagged legacy payments say "Untagged". */

const COLORS = ['#6e7bf2', '#2dd4bf', '#f5a623', '#a78bfa', '#fb7185', '#38bdf8'];
const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : '—');
const fmtMins = (m) => (m >= 60 ? `${Math.floor(m / 60)}h ${m % 60 ? `${m % 60}m` : ''}`.trim() : `${m}m`);
const memberIdOf = (s) => s?.barcode || (s?._id ? `#${String(s._id).slice(-6).toUpperCase()}` : '—');

function Bars({ rows, valueKey = 'total', format = (v) => v }) {
  const max = Math.max(0, ...rows.map((r) => Number(r[valueKey]) || 0));
  return (
    <>
      <div className="mh-bars">
        {rows.map((r, i) => {
          const v = Number(r[valueKey]) || 0;
          const hot = max > 0 && v === max;
          return (
            <div className="mh-bar-col" key={r.key || r.weekStart || i}>
              <span className={`mh-bar-val${hot ? ' hot' : ''}`}>{format(v)}</span>
              <div className={`mh-bar${hot ? ' hot' : ''}`} style={{
                height: Math.max(4, max ? (v / max) * 88 : 4),
                animationDelay: `${i * 60}ms`,
              }} />
            </div>
          );
        })}
      </div>
      <div className="mh-bar-axis">
        {rows.map((r, i) => <span key={r.key || r.weekStart || i}>{r.label}</span>)}
      </div>
    </>
  );
}

/* Paid-by-method split bar + legend (prototype), counts preserved. */
function MethodSplit({ rows, total, money }) {
  return (
    <>
      <div className="mh-splitbar" role="img" aria-label="Payment method split">
        {rows.map((r, i) => (
          <i key={r.method} style={{
            width: `${total ? (r.total / total) * 100 : 0}%`,
            background: COLORS[i % COLORS.length],
          }} />
        ))}
      </div>
      <div className="mh-legend">
        {rows.map((r, i) => (
          <span key={r.method}>
            <span className="dot" style={{ background: COLORS[i % COLORS.length] }} />
            {cap(r.method)} <b>{money(r.total)}</b> · {r.count}×
          </span>
        ))}
      </div>
    </>
  );
}

function CalendarHeat({ days }) {
  const ist = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' })
    .formatToParts(new Date()).reduce((o, p) => ({ ...o, [p.type]: p.value }), {});
  const year = Number(ist.year);
  const month = Number(ist.month);
  const today = Number(ist.day);
  const firstDow = new Date(Date.UTC(year, month - 1, 1)).getUTCDay(); // Sun=0
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const byDate = new Map(days.map((d) => [d.date, d]));
  const cells = [];
  for (let i = 0; i < firstDow; i += 1) cells.push(null);
  for (let d = 1; d <= daysInMonth; d += 1) cells.push(d);
  const monthName = new Date(Date.UTC(year, month - 1, 1))
    .toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  return (
    <div>
      <div className="mh-cal-head">
        {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, i) => (
          <span key={i}>{d}</span>
        ))}
      </div>
      <div className="mh-cal">
        {cells.map((d, i) => {
          if (!d) return <span key={`x${i}`} />;
          const key = `${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
          const visit = byDate.get(key);
          const intensity = visit ? Math.min(1, 0.35 + (visit.durationMinutes || 30) / 120) : 0;
          return (
            <span key={key} title={visit ? `${key} · ${fmtMins(visit.durationMinutes || 0)}` : key}
              className={`day${d === today ? ' today' : d > today ? ' future' : ''}`}
              style={visit ? { background: `rgba(45,212,191,${0.14 + intensity * 0.3})` } : undefined}>
              {d}
              {visit && (
                <span className="heat" style={{
                  width: 5 + intensity * 4, height: 5 + intensity * 4,
                  opacity: 0.5 + intensity * 0.5,
                }} />
              )}
            </span>
          );
        })}
      </div>
      <div className="mh-legend" aria-label={`${monthName} attendance legend`}>
        <span><span className="dot" style={{ background: '#2dd4bf' }} />Visited</span>
        <span><span className="dot" style={{ background: 'rgba(124,108,255,.7)' }} />Today</span>
        <span><span className="dot" style={{ background: 'rgba(148,163,255,.35)' }} />No visit</span>
      </div>
    </div>
  );
}

function Timeline({ rows, empty }) {
  if (!rows.length) return <p className="mh-muted" style={{ margin: '12px 0 0' }}>{empty}</p>;
  return (
    <div className="mh-tl">
      {rows.map((r, i) => (
        <div className="mh-tl-row" key={r.key || i}>
          <span className="mh-tl-dot" style={r.color ? {
            background: r.color, boxShadow: `0 0 0 4px ${r.color}2e`,
          } : undefined} />
          <div className="mh-tl-body">
            <div className="mh-tl-title">{r.title}</div>
            {r.sub && <div className="mh-tl-sub">{r.sub}</div>}
            {r.pills}
          </div>
          {(r.amount || r.right) && (
            <div className="mh-tl-side">
              {r.amount && <div className="mh-tl-amt">{r.amount}</div>}
              {r.right && <div className="mh-tl-date">{r.right}</div>}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

export default function MemberHistory({
  history, money, studentFallback = null, duesFallback = null,
  actions = null, extraOverview = null,
  title = null, subtitle = '', onClose = null, headerDrag = null,
}) {
  const [tab, setTab] = useState('overview');
  const student = { ...(studentFallback || {}), ...(history?.student || {}) };
  const payments = history?.payments || { totalPaid: 0, count: 0, methodSplit: [], tagSplit: [], monthly: [], timeline: [] };
  const attendance = history?.attendance || { totalVisits: 0, streak: 0, avgDurationMinutes: 0, weekly: [], days: [], recent: [] };
  const membership = history?.membership || { events: [] };
  const dues = history?.dues || duesFallback || {};

  const ring = useMemo(() => {
    const start = student.subscriptionStart ? new Date(student.subscriptionStart).getTime() : null;
    const end = student.subscriptionEnd ? new Date(student.subscriptionEnd).getTime() : null;
    const total = start && end && end > start ? (end - start) / 864e5 : 30;
    const left = student.remainingDays ?? 0;
    return { left, frac: Math.max(0, Math.min(1, left / total)) };
  }, [student.subscriptionStart, student.subscriptionEnd, student.remainingDays]);

  if (!history && !studentFallback) return null;
  const R = 30;
  const C = 2 * Math.PI * R;
  const status = cap(student.subscriptionStatus || student.status || 'active');
  const statusTone = ring.left < 0 || /expired|inactive/i.test(status) ? 'bad'
    : ring.left <= 7 || /expiring|paused/i.test(status) ? 'warn' : '';
  const planName = student.classPlan?.name || cap(student.plan);
  const planLabel = /plan$/i.test(planName) ? planName : `${planName} plan`;
  const tabs = [
    ['overview', 'Overview'], ['payments', 'Payments'],
    ['attendance', 'Attendance'], ['membership', 'Membership'],
  ];
  const nextDueText = dues.amountDue > 0
    ? `${money(dues.amountDue)}${dues.nextDue?.date ? ` by ${formatDate(dues.nextDue.date)}` : ''}`
    : dues.nextDue
      ? `${money(dues.nextDue.amount)} by ${formatDate(dues.nextDue.date)}`
      : 'Nothing pending';
  const kpiCard = ([label, value, sub, accent]) => (
    <div className="mh-kpi" key={label}>
      <span className="mh-label"><span className="dot" style={{ background: accent }} />{label}</span>
      <b>{value}</b><em>{sub}</em>
    </div>
  );
  const kpis = [
    ['Total paid', money(payments.totalPaid), `${payments.count} payment${payments.count === 1 ? '' : 's'}`, '#7c6cff'],
    ['Total visits', attendance.totalVisits,
      attendance.lastVisit ? `Last ${formatDate(attendance.lastVisit.checkIn || attendance.lastVisit.date)}` : 'No visits yet', '#2dd4bf'],
    ['Current streak', `${attendance.streak} day${attendance.streak === 1 ? '' : 's'}`, 'Consecutive visit days', '#f5b544'],
    ['Avg workout', attendance.avgDurationMinutes ? fmtMins(attendance.avgDurationMinutes) : '—', 'Per visit', '#38bdf8'],
  ];
  const lastFee = dues.lastFee || null;
  const recentActivity = [
    ...(payments.timeline[0] ? [{
      key: `pay-${payments.timeline[0]._id}`,
      color: payments.timeline[0].tag === 'late_fee' ? '#f5b544' : '#2dd4bf',
      title: payments.timeline[0].tag === 'extension_without_fee' && !(payments.timeline[0].amount > 0)
        ? `Extension without fee${payments.timeline[0].forMonth ? ` for ${formatMonthKey(payments.timeline[0].forMonth)}` : ''}`
        : `Fee cleared${payments.timeline[0].forMonth ? ` for ${formatMonthKey(payments.timeline[0].forMonth)}` : ''}`,
      sub: [
        payments.timeline[0].amount > 0 ? `Paid by ${cap(payments.timeline[0].method)}` : '',
        student.subscriptionEnd ? `membership valid till ${formatDate(student.subscriptionEnd)}` : '',
      ].filter(Boolean).join(' · '),
      amount: money(payments.timeline[0].amount || 0),
      right: formatDate(payments.timeline[0].paidAt),
      pills: (
        <div className="mh-pillrow">
          <PaymentTagPill payment={payments.timeline[0]} />
        </div>
      ),
    }] : []),
    ...(membership.events || []).slice(0, 2).map((e, i) => ({
      key: `ev-${e.type}-${i}`,
      title: e.label,
      sub: e.detail || '',
      right: formatDate(e.date),
    })),
  ];

  return (
    <div className="mh">
      {title && (
        <header className="mh-topbar" {...(headerDrag || {})}>
          <div className="titles">
            <h3>{title}</h3>
            {subtitle ? <p>{subtitle}</p> : null}
          </div>
          {onClose && (
            <button type="button" className="mh-close" aria-label="Close member profile" onClick={onClose}>
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor"
                strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                <path d="M3 3l10 10M13 3L3 13" />
              </svg>
            </button>
          )}
        </header>
      )}

      {/* Hero (prototype): avatar, name + status chip, days ring,
          full plan line, 2x2 meta, last-fee line with tag pill. */}
      <section className="mh-hero" aria-label="Member summary">
        <div className="mh-hero-top">
          <div className="mh-avatar" aria-hidden="true">{initials(student.name || '?')}</div>
          <div className="mh-hero-main">
            <div className="mh-hero-name">{student.name || 'Member'}</div>
            <div className="mh-chips">
              <span className={`mh-chip ${statusTone}`}><span className="dot" />{status}</span>
              {dues.amountDue > 0
                ? <span className="mh-chip warn">{money(dues.amountDue)} due{dues.overdueLabel ? ` · ${dues.overdueLabel}` : ''}</span>
                : dues.status === 'extended_without_fee'
                  ? <span className="mh-chip">Extended without fee</span>
                  : (dues.status === 'due_soon' || dues.dueSoon)
                    ? <span className="mh-chip warn">Due soon</span>
                    : null}
            </div>
          </div>
          <div className="mh-ring" role="img"
            aria-label={`${Math.abs(ring.left)} days ${ring.left < 0 ? 'expired' : 'left'}`}>
            <svg viewBox="0 0 72 72" aria-hidden="true">
              <circle cx="36" cy="36" r={R} fill="none" stroke="rgba(255,255,255,.12)" strokeWidth="6" />
              <circle cx="36" cy="36" r={R} fill="none"
                stroke={ring.left < 0 ? '#fb7185' : ring.left <= 7 ? '#f5b544' : '#2dd4bf'}
                strokeWidth="6" strokeLinecap="round"
                strokeDasharray={`${ring.frac * C} ${C}`} />
            </svg>
            <div className="mh-ring-num">
              <b>{Math.abs(ring.left)}</b>
              <span>{ring.left < 0 ? 'expired' : 'days'}</span>
            </div>
          </div>
        </div>
        <p className="mh-hero-sub">
          <b>{memberIdOf(student)}</b> · {planLabel}
          {student.parentPhone ? <> · <b>{student.parentPhone}</b></> : null}
        </p>
        <div className="mh-meta">
          <div><span className="mh-label">Expires</span><b>{formatDate(student.subscriptionEnd)}</b></div>
          <div><span className="mh-label">Next due</span><b>{nextDueText}</b></div>
          <div><span className="mh-label">Monthly fee</span>
            <b>{student.monthlyFee != null ? money(student.monthlyFee) : '—'}</b></div>
          <div><span className="mh-label">Joined</span>
            <b>{formatDate(membership.joinedAt || student.subscriptionStart || student.createdAt)}</b></div>
        </div>
        {(lastFee || dues.lastFeeLabel || dues.statusLabel) && (
          <p className="mh-lastfee">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
              strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M20 6L9 17l-5-5" />
            </svg>
            {lastFee ? (
              <span>
                <b>Last fee:</b> {lastFee.forMonthLabel} · {lastFee.tag === 'extension_without_fee' && !(lastFee.amount > 0)
                  ? `Extension without fee ${money(0)} · granted ${lastFee.paidAtLabel}`
                  : `cleared ${lastFee.paidAtLabel}`}
                {' · '}<PaymentTagPill payment={{ tag: lastFee.tag, customTag: lastFee.customTag }} />
              </span>
            ) : (
              <span>{dues.lastFeeLabel || dues.statusLabel}</span>
            )}
          </p>
        )}
      </section>

      {/* Segmented tabs — all four names fully visible */}
      <nav className="mh-tabs" role="tablist" aria-label="Member profile sections">
        {tabs.map(([value, label]) => (
          <button key={value} type="button" role="tab" aria-selected={tab === value}
            className={`mh-tab${tab === value ? ' on' : ''}`} onClick={() => setTab(value)}>
            {label}
          </button>
        ))}
      </nav>

      {!history && <p className="mh-muted" style={{ marginTop: 16 }}>Loading history &amp; graphs…</p>}

      {history && tab === 'overview' && (
        <>
          <div className="mh-kpis">{kpis.map(kpiCard)}</div>
          <div className="mh-card">
            <h4>Collection — last 6 months</h4>
            <p className="mh-card-sub">Fee collected from this member, by month paid</p>
            {payments.monthly?.length
              ? <Bars rows={payments.monthly} format={(v) => money(v)} />
              : <p className="mh-muted" style={{ margin: '12px 0 0' }}>No payments recorded yet.</p>}
          </div>
          <div className="mh-card">
            <h4>Recent activity</h4>
            <Timeline empty="No activity recorded yet." rows={recentActivity} />
          </div>
          <div className="mh-card">
            <h4>Visits per week</h4>
            <p className="mh-card-sub">Check-ins in each of the last 8 weeks</p>
            {attendance.weekly?.length
              ? <Bars rows={attendance.weekly} valueKey="count" />
              : <p className="mh-muted" style={{ margin: '12px 0 0' }}>No attendance recorded yet.</p>}
          </div>
          {extraOverview}
        </>
      )}

      {history && tab === 'payments' && (
        <>
          <div className="mh-kpis mh-kpis-2">
            {[
              ['Total paid', money(payments.totalPaid),
                `${payments.count} payment${payments.count === 1 ? '' : 's'}`, '#7c6cff'],
              ['Next due', dues.amountDue > 0 ? money(dues.amountDue)
                : dues.nextDue ? money(dues.nextDue.amount) : '—',
                dues.amountDue > 0
                  ? (dues.nextDue?.date ? `Due since ${formatDate(dues.nextDue.date)}` : 'Fee due now')
                  : dues.nextDue ? `By ${formatDate(dues.nextDue.date)}` : 'Nothing pending', '#f5b544'],
            ].map(kpiCard)}
          </div>
          <div className="mh-grid2">
            <div className="mh-card">
              <h4>Paid by method</h4>
              {payments.count
                ? <MethodSplit rows={payments.methodSplit} total={payments.totalPaid} money={money} />
                : <p className="mh-muted" style={{ margin: '12px 0 0' }}>No payments recorded yet.</p>}
            </div>
            <div className="mh-card">
              <h4>By fee tag</h4>
              {payments.count && (payments.tagSplit || []).length ? (
                <div className="mh-tagrows">
                  {payments.tagSplit.map((t) => (
                    <div key={t.tag}>
                      <div className="mh-split-row">
                        <PaymentTagPill payment={t.tag === 'untagged' ? {} : { tag: t.tag }} />
                        <span><b>{money(t.total)}</b> <span className="mh-muted">· {t.count}×</span></span>
                      </div>
                      <div className="mh-track">
                        <i style={{
                          width: `${payments.totalPaid ? (t.total / payments.totalPaid) * 100 : 0}%`,
                          background: COLORS[PAYMENT_TAG_INDEX(t.tag) % COLORS.length],
                        }} />
                      </div>
                    </div>
                  ))}
                </div>
              ) : <p className="mh-muted" style={{ margin: '12px 0 0' }}>No payments recorded yet.</p>}
            </div>
          </div>
          <div className="mh-card">
            <h4>Collection — last 6 months</h4>
            <p className="mh-card-sub">By month paid</p>
            {payments.monthly?.length
              ? <Bars rows={payments.monthly} format={(v) => money(v)} />
              : <p className="mh-muted" style={{ margin: '12px 0 0' }}>Nothing to chart yet.</p>}
          </div>
          <div className="mh-card">
            <h4>Payment history</h4>
            <Timeline empty="No payments recorded yet."
              rows={payments.timeline.map((p) => ({
                key: p._id,
                color: p.tag === 'late_fee' ? '#f5b544'
                  : p.tag === 'extension_without_fee' ? '#a78bfa' : '#2dd4bf',
                title: p.tag === 'extension_without_fee' && !(p.amount > 0)
                  ? `Extension without fee${p.forMonth ? ` for ${formatMonthKey(p.forMonth)}` : ''}`
                  : `Fee${p.forMonth ? ` for ${formatMonthKey(p.forMonth)}` : ''}`,
                sub: [
                  p.amount > 0 ? `Cleared ${formatDate(p.paidAt)} · ${cap(p.method)}` : `Recorded ${formatDate(p.paidAt)}`,
                  p.renewed ? 'membership extended' : '',
                  p.discountAmount > 0 ? `Discount ${money(p.discountAmount)}` : '',
                  p.note || '',
                ].filter(Boolean).join(' · '),
                amount: money(p.amount || 0),
                right: formatDate(p.paidAt),
                pills: (
                  <div className="mh-pillrow">
                    <PaymentTagPill payment={p} />
                  </div>
                ),
              }))} />
            {dues.nextDue && !(dues.amountDue > 0) && (
              <p className="mh-muted" style={{ margin: '12px 0 0' }}>
                Next fee {money(dues.nextDue.amount)} is due by {formatDate(dues.nextDue.date)}.
                It will appear here once collected.
              </p>
            )}
          </div>
        </>
      )}

      {history && tab === 'attendance' && (
        <>
          <div className="mh-kpis">
            {[
              ['Total visits', attendance.totalVisits, 'All time', '#2dd4bf'],
              ['Streak', `${attendance.streak} day${attendance.streak === 1 ? '' : 's'}`, 'Consecutive days', '#f5b544'],
              ['Avg duration', attendance.avgDurationMinutes ? fmtMins(attendance.avgDurationMinutes) : '—', 'Per visit', '#7c6cff'],
              ['Last visit', attendance.lastVisit ? formatDate(attendance.lastVisit.checkIn || attendance.lastVisit.date) : '—', 'Most recent', '#38bdf8'],
            ].map(kpiCard)}
          </div>
          <div className="mh-grid2">
            <div className="mh-card">
              <h4>{new Date().toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' })}</h4>
              <p className="mh-card-sub">
                {attendance.days?.length
                  ? 'Bigger dot = longer workout'
                  : 'No visits recorded yet this month'}
              </p>
              <CalendarHeat days={attendance.days} />
            </div>
            <div className="mh-card">
              <h4>Visits — last 8 weeks</h4>
              {attendance.weekly?.length
                ? <Bars rows={attendance.weekly} valueKey="count" />
                : <p className="mh-muted" style={{ margin: '12px 0 0' }}>No attendance recorded yet.</p>}
              {!attendance.totalVisits && (
                <p className="mh-muted" style={{ margin: '12px 0 0' }}>
                  First check-in will start the streak and fill this graph.
                </p>
              )}
            </div>
          </div>
          <div className="mh-card">
            <h4>Recent visits</h4>
            <Timeline empty="No visits recorded yet."
              rows={attendance.recent.map((a) => ({
                key: a._id,
                color: '#2dd4bf',
                title: formatDate(a.checkIn || a.date),
                amount: a.durationMinutes ? fmtMins(a.durationMinutes) : cap(a.status),
                sub: [cap(a.method), a.notes || ''].filter(Boolean).join(' · '),
              }))} />
          </div>
        </>
      )}

      {history && tab === 'membership' && (
        <>
          <div className="mh-card">
            <h4>Membership history</h4>
            <Timeline empty="No membership events yet."
              rows={membership.events.map((e, i) => ({
                key: `${e.type}-${i}`,
                title: e.label,
                right: formatDate(e.date),
                sub: e.detail || '',
              }))} />
            <p className="mh-muted" style={{ margin: '12px 0 0' }}>
              Joined {formatDate(membership.joinedAt)} · Current plan {cap(membership.plan)} ·
              valid till {formatDate(membership.subscriptionEnd)}
            </p>
          </div>
          <div className="mh-card">
            <h4>Member details</h4>
            <div className="mh-rows">
              <div className="mh-row"><span className="k">Member ID</span><span className="v">{memberIdOf(student)}</span></div>
              <div className="mh-row"><span className="k">Phone</span><span className="v">{student.parentPhone || '—'}</span></div>
              <div className="mh-row"><span className="k">Plan</span><span className="v">{planName}</span></div>
              <div className="mh-row"><span className="k">Monthly fee</span>
                <span className="v">{student.monthlyFee != null ? money(student.monthlyFee) : '—'}</span></div>
              <div className="mh-row"><span className="k">Dues</span>
                <span className="v">{dues.statusLabel || nextDueText}</span></div>
              <div className="mh-row"><span className="k">Member app PIN</span>
                <span className="v">{student.memberPinSetAt || student.memberPinSet ? 'Set' : 'Not set'}</span></div>
            </div>
          </div>
          <div className="mh-grid2">
            <div className="mh-card">
              <h4>Diet plan</h4>
              {history.dietPlan ? (
                <div style={{ fontSize: 15, display: 'grid', gap: 6, marginTop: 8 }}>
                  <b>{history.dietPlan.title || 'Assigned diet plan'}</b>
                  {history.dietPlan.caloriesTarget > 0 && (
                    <span className="mh-muted">{history.dietPlan.caloriesTarget} kcal target</span>
                  )}
                  {history.dietPlan.details && (
                    <span className="mh-muted" style={{ whiteSpace: 'pre-wrap' }}>{history.dietPlan.details}</span>
                  )}
                </div>
              ) : <p className="mh-muted" style={{ margin: '12px 0 0' }}>No diet plan assigned yet.</p>}
            </div>
            <div className="mh-card">
              <h4>Active notices</h4>
              {(history.notices || []).length ? (
                <Timeline rows={history.notices.map((n) => ({
                  key: n._id, title: n.title, right: formatDate(n.createdAt), sub: n.message,
                }))} />
              ) : <p className="mh-muted" style={{ margin: '12px 0 0' }}>No active notices.</p>}
            </div>
          </div>
        </>
      )}

      {actions && <div className="mh-actions"><div className="mh-actions-in">{actions}</div></div>}
    </div>
  );
}

function PAYMENT_TAG_INDEX(tag) {
  const order = ['on_time', 'late_fee', 'extension', 'extension_without_fee', 'admission', 'other', 'untagged'];
  const i = order.indexOf(tag);
  return i < 0 ? 0 : i;
}
