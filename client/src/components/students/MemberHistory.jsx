import { useMemo, useState } from 'react';
import { formatDate, formatMonthKey, initials } from '../../lib/format.js';
import PaymentTagPill from './PaymentTagPill.jsx';
import './MemberHistory.css';

/* Premium member profile + history/graphs (real data from
   GET /students/:id/history). Shared by mobile admin member sheet and
   desktop member detail: gradient hero with conic avatar ring +
   days-left ring, KPI glass cards, polished tabs, donut/monthly bars,
   heat calendar, weekly bars, timeline with fee-month + tag pills.
   Honest empty states; untagged legacy payments say "Untagged". */

const COLORS = ['#6e7bf2', '#2dd4bf', '#f5a623', '#a78bfa', '#fb7185', '#38bdf8'];
const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : '—');
const fmtMins = (m) => (m >= 60 ? `${Math.floor(m / 60)}h ${m % 60 ? `${m % 60}m` : ''}`.trim() : `${m}m`);
const memberIdOf = (s) => s?.barcode || (s?._id ? `#${String(s._id).slice(-6).toUpperCase()}` : '—');

function Bars({ rows, valueKey = 'total', format = (v) => v }) {
  const max = Math.max(1, ...rows.map((r) => Number(r[valueKey]) || 0));
  return (
    <div className="mh-bars">
      {rows.map((r, i) => {
        const v = Number(r[valueKey]) || 0;
        return (
          <div className="mh-bar-col" key={r.key || r.weekStart || i}>
            <span className="mh-bar-val">{v ? format(v) : ''}</span>
            <div className="mh-bar" style={{
              height: Math.max(4, (v / max) * 66),
              background: `linear-gradient(180deg, ${COLORS[i % COLORS.length]}, ${COLORS[i % COLORS.length]}55)`,
              opacity: v ? 1 : 0.25,
              animationDelay: `${i * 60}ms`,
            }} />
            <span className="mh-bar-lab">{r.label}</span>
          </div>
        );
      })}
    </div>
  );
}

function Donut({ rows, total, money }) {
  const R = 34;
  const C = 2 * Math.PI * R;
  let offset = 0;
  return (
    <div className="mh-donut">
      <svg width="104" height="104" viewBox="0 0 96 96" role="img" aria-label="Payment method split">
        <circle cx="48" cy="48" r={R} fill="none" stroke="rgba(148,163,255,.16)" strokeWidth="13" />
        {rows.map((r, i) => {
          const frac = total > 0 ? r.total / total : 0;
          const dash = frac * C;
          const el = (
            <circle key={r.method} cx="48" cy="48" r={R} fill="none"
              stroke={COLORS[i % COLORS.length]} strokeWidth="13"
              strokeDasharray={`${Math.max(0, dash - 2)} ${C - dash + 2}`}
              strokeDashoffset={-offset}
              transform="rotate(-90 48 48)" strokeLinecap="round" />
          );
          offset += dash;
          return el;
        })}
        <text x="48" y="46" textAnchor="middle" fill="currentColor" fontSize="13" fontWeight="800">
          {money(total)}
        </text>
        <text x="48" y="61" textAnchor="middle" fill="currentColor" opacity=".55" fontSize="9">total paid</text>
      </svg>
      <div className="mh-split">
        {rows.map((r, i) => (
          <div key={r.method}>
            <div className="mh-split-row">
              <span>
                <span style={{ display: 'inline-block', width: 9, height: 9, borderRadius: 3, background: COLORS[i % COLORS.length], marginRight: 7 }} />
                {cap(r.method)} · {r.count}×
              </span>
              <b>{money(r.total)}</b>
            </div>
            <div className="mh-track">
              <i style={{ width: `${total ? (r.total / total) * 100 : 0}%`, background: COLORS[i % COLORS.length] }} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function CalendarHeat({ days }) {
  const ist = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' })
    .formatToParts(new Date()).reduce((o, p) => ({ ...o, [p.type]: p.value }), {});
  const year = Number(ist.year);
  const month = Number(ist.month);
  const today = Number(ist.day);
  const firstDow = (new Date(Date.UTC(year, month - 1, 1)).getUTCDay() + 6) % 7; // Mon=0
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const byDate = new Map(days.map((d) => [d.date, d]));
  const cells = [];
  for (let i = 0; i < firstDow; i += 1) cells.push(null);
  for (let d = 1; d <= daysInMonth; d += 1) cells.push(d);
  const monthName = new Date(Date.UTC(year, month - 1, 1))
    .toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  return (
    <div>
      <div className="mh-muted" style={{ marginBottom: 9 }}>{monthName} · bigger dot = longer workout</div>
      <div className="mh-cal">
        {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => (
          <span className="dow" key={i}>{d}</span>
        ))}
        {cells.map((d, i) => {
          if (!d) return <span key={`x${i}`} />;
          const key = `${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
          const visit = byDate.get(key);
          const intensity = visit ? Math.min(1, 0.35 + (visit.durationMinutes || 30) / 120) : 0;
          return (
            <span key={key} title={visit ? `${key} · ${fmtMins(visit.durationMinutes || 0)}` : key}
              className={`day${d === today ? ' today' : ''}`}
              style={visit ? { background: `rgba(45,212,191,${0.12 + intensity * 0.3})` } : undefined}>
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
    </div>
  );
}

function Timeline({ rows, empty }) {
  if (!rows.length) return <p className="mh-muted" style={{ margin: 0 }}>{empty}</p>;
  return (
    <div className="mh-tl">
      {rows.map((r, i) => (
        <div className="mh-tl-row" key={r.key || i}>
          <div className="mh-tl-rail">
            <span className="mh-tl-dot" style={{ background: r.color || COLORS[i % COLORS.length] }} />
            {i < rows.length - 1 && <span className="mh-tl-line" />}
          </div>
          <div className="mh-tl-body">
            <div className="mh-tl-head">
              <b>{r.title}</b>
              {r.right && <span className="mh-tl-right">{r.right}</span>}
            </div>
            {r.sub && <div className="mh-tl-sub">{r.sub}</div>}
            {r.pills}
          </div>
        </div>
      ))}
    </div>
  );
}

export default function MemberHistory({
  history, money, studentFallback = null, duesFallback = null,
  actions = null, extraOverview = null,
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
  const planLabel = student.classPlan?.name || cap(student.plan);
  const tabs = [
    ['overview', 'Overview'], ['payments', 'Payments'],
    ['attendance', 'Attendance'], ['membership', 'Membership'],
  ];
  const kpis = [
    ['Total paid', money(payments.totalPaid), `${payments.count} payment${payments.count === 1 ? '' : 's'}`, '#6e7bf2'],
    ['Total visits', attendance.totalVisits,
      attendance.lastVisit ? `Last ${formatDate(attendance.lastVisit.checkIn || attendance.lastVisit.date)}` : 'No visits yet', '#2dd4bf'],
    ['Current streak', `${attendance.streak} day${attendance.streak === 1 ? '' : 's'}`, 'consecutive visit days', '#f5a623'],
    ['Avg workout', attendance.avgDurationMinutes ? fmtMins(attendance.avgDurationMinutes) : '—', 'per visit', '#a78bfa'],
  ];

  return (
    <div className="mh">
      {/* Premium hero */}
      <div className="mh-hero">
        <div className="mh-hero-top">
          <div className="mh-avatar-ring"><div className="mh-avatar">{initials(student.name || '?')}</div></div>
          <div className="mh-hero-main">
            <div className="mh-hero-name" title={student.name || 'Member'}>{student.name || 'Member'}</div>
            <div className="mh-hero-sub">
              <span>{memberIdOf(student)} · {planLabel} plan</span>
              {student.parentPhone ? <span>{student.parentPhone}</span> : null}
            </div>
            <div className="mh-chips">
              <span className={`mh-chip ${statusTone}`}><span className="dot" />{status}</span>
              {dues.amountDue > 0
                ? <span className="mh-chip warn">{money(dues.amountDue)} due</span>
                : dues.status === 'extended_without_fee'
                  ? <span className="mh-chip">Extended without fee</span>
                  : (dues.status === 'due_soon' || dues.dueSoon)
                    ? <span className="mh-chip warn">Due soon</span>
                    : null}
            </div>
          </div>
          <div className="mh-ring">
            <svg width="64" height="64" viewBox="0 0 76 76" role="img" aria-label="Days left">
              <circle cx="38" cy="38" r={R} fill="none" stroke="rgba(255,255,255,.18)" strokeWidth="8" />
              <circle cx="38" cy="38" r={R} fill="none"
                stroke={ring.left < 0 ? '#fb7185' : ring.left <= 7 ? '#f5a623' : '#2dd4bf'}
                strokeWidth="8" strokeLinecap="round"
                strokeDasharray={`${ring.frac * C} ${C}`} transform="rotate(-90 38 38)" />
              <text x="38" y="38" textAnchor="middle" fill="#fff" fontSize="17" fontWeight="800">
                {Math.abs(ring.left)}
              </text>
              <text x="38" y="51" textAnchor="middle" fill="#fff" opacity=".65" fontSize="8.5">
                {ring.left < 0 ? 'days expired' : 'days left'}
              </text>
            </svg>
          </div>
        </div>
        <div className="mh-meta">
          <div><span>Expires</span><b>{formatDate(student.subscriptionEnd)}</b></div>
          <div><span>{dues.amountDue > 0 ? 'Due now' : 'Next due'}</span>
            <b>{dues.amountDue > 0
              ? `${money(dues.amountDue)} · ${dues.dueLabel || 'fee due'}`
              : dues.nextDue
                ? `${money(dues.nextDue.amount)} · ${formatDate(dues.nextDue.date, { day: '2-digit', month: 'short' })}`
                : 'Nothing pending'}</b></div>
          <div><span>Fee/mo</span><b>{student.monthlyFee != null ? money(student.monthlyFee) : '—'}</b></div>
          <div><span>Joined</span><b>{formatDate(membership.joinedAt || student.subscriptionStart || student.createdAt)}</b></div>
        </div>
        {(dues.lastFeeLabel || dues.statusLabel) && (
          <div className="mh-lastfee">{dues.lastFeeLabel || dues.statusLabel}</div>
        )}
      </div>

      {/* Tabs */}
      <div className="mh-tabs" role="tablist" aria-label="Member profile sections">
        {tabs.map(([value, label]) => (
          <button key={value} type="button" role="tab" aria-selected={tab === value}
            className={`mh-tab${tab === value ? ' on' : ''}`} onClick={() => setTab(value)}>
            {label}
          </button>
        ))}
      </div>

      {!history && <p className="mh-muted">Loading history &amp; graphs…</p>}

      {history && tab === 'overview' && (
        <>
          <div className="mh-kpis">
            {kpis.map(([label, value, sub, accent]) => (
              <div className="mh-kpi" key={label} style={{ '--kpi-accent': accent }}>
                <span>{label}</span><b>{value}</b><em>{sub}</em>
              </div>
            ))}
          </div>
          <div className="mh-grid2">
            <div className="mh-card">
              <h4>Collection — last 6 months</h4>
              {payments.count
                ? <Bars rows={payments.monthly} format={(v) => money(v)} />
                : <p className="mh-muted" style={{ margin: 0 }}>No payments recorded yet.</p>}
            </div>
            <div className="mh-card">
              <h4>Visits per week</h4>
              {attendance.totalVisits
                ? <Bars rows={attendance.weekly} valueKey="count" />
                : <p className="mh-muted" style={{ margin: 0 }}>No attendance recorded yet.</p>}
            </div>
          </div>
          {extraOverview}
        </>
      )}

      {history && tab === 'payments' && (
        <>
          <div className="mh-grid2">
            <div className="mh-card">
              <h4>Paid by method</h4>
              {payments.count
                ? <Donut rows={payments.methodSplit} total={payments.totalPaid} money={money} />
                : <p className="mh-muted" style={{ margin: 0 }}>No payments recorded yet.</p>}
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
              ) : <p className="mh-muted" style={{ margin: 0 }}>No payments recorded yet.</p>}
            </div>
          </div>
          <div className="mh-card">
            <h4>Monthly collection — last 6 months</h4>
            {payments.count
              ? <Bars rows={payments.monthly} format={(v) => money(v)} />
              : <p className="mh-muted" style={{ margin: 0 }}>Nothing to chart yet.</p>}
          </div>
          <div className="mh-card">
            <h4>Payment history</h4>
            <Timeline empty="No payments recorded yet."
              rows={payments.timeline.map((p) => ({
                key: p._id,
                title: p.tag === 'extension_without_fee' && !(p.amount > 0)
                  ? `Extension without fee · ${money(0)}${p.renewed ? ' · extended' : ''}`
                  : `${money(p.amount)} · ${cap(p.method)}${p.renewed ? ' · renewed' : ''}`,
                right: formatDate(p.paidAt),
                sub: [p.discountAmount > 0 ? `Discount ${money(p.discountAmount)}` : '', p.note || '']
                  .filter(Boolean).join(' · '),
                pills: (
                  <div className="mh-pillrow">
                    {p.forMonth && <span className="mh-fee-month">Fee for {formatMonthKey(p.forMonth)}</span>}
                    <PaymentTagPill payment={p} />
                  </div>
                ),
              }))} />
          </div>
        </>
      )}

      {history && tab === 'attendance' && (
        <>
          <div className="mh-kpis">
            {[
              ['Total visits', attendance.totalVisits, 'all time', '#2dd4bf'],
              ['Streak', `${attendance.streak} day${attendance.streak === 1 ? '' : 's'}`, 'consecutive days', '#f5a623'],
              ['Avg duration', attendance.avgDurationMinutes ? fmtMins(attendance.avgDurationMinutes) : '—', 'per visit', '#a78bfa'],
              ['Last visit', attendance.lastVisit ? formatDate(attendance.lastVisit.checkIn || attendance.lastVisit.date) : '—', 'most recent', '#6e7bf2'],
            ].map(([label, value, sub, accent]) => (
              <div className="mh-kpi" key={label} style={{ '--kpi-accent': accent }}>
                <span>{label}</span><b>{value}</b><em>{sub}</em>
              </div>
            ))}
          </div>
          <div className="mh-grid2">
            <div className="mh-card">
              <h4>This month</h4>
              <CalendarHeat days={attendance.days} />
            </div>
            <div className="mh-card">
              <h4>Visits per week — last 8 weeks</h4>
              {attendance.totalVisits
                ? <Bars rows={attendance.weekly} valueKey="count" />
                : <p className="mh-muted" style={{ margin: 0 }}>No attendance recorded yet.</p>}
            </div>
          </div>
          <div className="mh-card">
            <h4>Recent visits</h4>
            <Timeline empty="No visits recorded yet."
              rows={attendance.recent.map((a) => ({
                key: a._id,
                title: formatDate(a.checkIn || a.date),
                right: a.durationMinutes ? fmtMins(a.durationMinutes) : cap(a.status),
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
            <div className="mh-muted" style={{ marginTop: 6 }}>
              Joined {formatDate(membership.joinedAt)} · Current plan {cap(membership.plan)} ·
              valid till {formatDate(membership.subscriptionEnd)}
            </div>
          </div>
          <div className="mh-grid2">
            <div className="mh-card">
              <h4>Diet plan</h4>
              {history.dietPlan ? (
                <div style={{ fontSize: 14, display: 'grid', gap: 6 }}>
                  <b>{history.dietPlan.title || 'Assigned diet plan'}</b>
                  {history.dietPlan.caloriesTarget > 0 && (
                    <span className="mh-muted">{history.dietPlan.caloriesTarget} kcal target</span>
                  )}
                  {history.dietPlan.details && (
                    <span className="mh-muted" style={{ whiteSpace: 'pre-wrap' }}>{history.dietPlan.details}</span>
                  )}
                </div>
              ) : <p className="mh-muted" style={{ margin: 0 }}>No diet plan assigned.</p>}
            </div>
            <div className="mh-card">
              <h4>Active notices</h4>
              {(history.notices || []).length ? (
                <Timeline rows={history.notices.map((n) => ({
                  key: n._id, title: n.title, right: formatDate(n.createdAt), sub: n.message,
                }))} />
              ) : <p className="mh-muted" style={{ margin: 0 }}>No active notices.</p>}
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
