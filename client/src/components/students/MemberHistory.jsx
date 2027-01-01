import { useMemo, useState } from 'react';
import { formatDate } from '../../lib/format.js';

/* Member profile history + graphs (real data from GET /students/:id/history).
   Shared by mobile admin member sheet and desktop member detail.
   Pure SVG/CSS, v2 indigo/teal/amber palette, honest empty states. */

const COLORS = ['#6e7bf2', '#2dd4bf', '#f5a623', '#a78bfa', '#fb7185', '#38bdf8'];
const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : '—');
const fmtMins = (m) => (m >= 60 ? `${Math.floor(m / 60)}h ${m % 60 ? `${m % 60}m` : ''}`.trim() : `${m}m`);

const card = {
  background: 'rgba(148,163,255,.07)',
  border: '1px solid rgba(148,163,255,.18)',
  borderRadius: 18,
  padding: 16,
  marginTop: 14,
};
const h4 = { margin: '0 0 12px', fontSize: 15, fontWeight: 700 };
const muted = { color: 'var(--muted, #94a3b8)', fontSize: 13 };
const kpiGrid = { display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 10 };
const kpi = {
  background: 'rgba(148,163,255,.06)', border: '1px solid rgba(148,163,255,.14)',
  borderRadius: 14, padding: '12px 14px',
};

function Bars({ rows, valueKey = 'total', format = (v) => v }) {
  const max = Math.max(1, ...rows.map((r) => Number(r[valueKey]) || 0));
  return (
    <div style={{ display: 'flex', alignItems: 'flex-end', gap: 8, height: 110, paddingTop: 18 }}>
      {rows.map((r, i) => {
        const v = Number(r[valueKey]) || 0;
        return (
          <div key={r.key || r.weekStart || i} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, minWidth: 0 }}>
            <span style={{ fontSize: 11, fontWeight: 700, whiteSpace: 'nowrap' }}>{v ? format(v) : ''}</span>
            <div style={{
              width: '100%', maxWidth: 34, height: Math.max(4, (v / max) * 64),
              borderRadius: '8px 8px 3px 3px',
              background: `linear-gradient(180deg, ${COLORS[i % COLORS.length]}, ${COLORS[i % COLORS.length]}55)`,
              opacity: v ? 1 : 0.25,
            }} />
            <span style={{ ...muted, fontSize: 11, whiteSpace: 'nowrap' }}>{r.label}</span>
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
    <div style={{ display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap' }}>
      <svg width="96" height="96" viewBox="0 0 96 96" role="img" aria-label="Payment method split">
        <circle cx="48" cy="48" r={R} fill="none" stroke="rgba(148,163,255,.15)" strokeWidth="13" />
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
      <div style={{ flex: 1, minWidth: 160, display: 'grid', gap: 8 }}>
        {rows.map((r, i) => (
          <div key={r.method}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
              <span><span style={{ display: 'inline-block', width: 9, height: 9, borderRadius: 3, background: COLORS[i % COLORS.length], marginRight: 7 }} />
                {cap(r.method)} · {r.count}×</span>
              <b>{money(r.total)}</b>
            </div>
            <div style={{ height: 6, borderRadius: 99, background: 'rgba(148,163,255,.14)', marginTop: 4 }}>
              <div style={{ height: '100%', borderRadius: 99, width: `${total ? (r.total / total) * 100 : 0}%`, background: COLORS[i % COLORS.length] }} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function CalendarHeat({ days }) {
  const now = new Date();
  const ist = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' })
    .formatToParts(now).reduce((o, p) => ({ ...o, [p.type]: p.value }), {});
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
      <div style={{ ...muted, marginBottom: 8 }}>{monthName} · darker dot = longer workout</div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 6, textAlign: 'center' }}>
        {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => (
          <span key={i} style={{ ...muted, fontSize: 11, fontWeight: 700 }}>{d}</span>
        ))}
        {cells.map((d, i) => {
          if (!d) return <span key={`x${i}`} />;
          const key = `${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
          const visit = byDate.get(key);
          const intensity = visit ? Math.min(1, 0.35 + (visit.durationMinutes || 30) / 120) : 0;
          return (
            <span key={key} title={visit ? `${key} · ${fmtMins(visit.durationMinutes || 0)}` : key}
              style={{
                position: 'relative', padding: '7px 0', borderRadius: 10, fontSize: 12,
                fontWeight: d === today ? 800 : 500,
                outline: d === today ? '1.5px solid #6e7bf2' : 'none',
                background: visit ? `rgba(45,212,191,${0.12 + intensity * 0.3})` : 'rgba(148,163,255,.05)',
              }}>
              {d}
              {visit && (
                <span style={{
                  position: 'absolute', left: '50%', bottom: 3, transform: 'translateX(-50%)',
                  width: 5 + intensity * 4, height: 5 + intensity * 4, borderRadius: '50%',
                  background: '#2dd4bf', opacity: 0.5 + intensity * 0.5,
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
  if (!rows.length) return <p style={{ ...muted, margin: 0 }}>{empty}</p>;
  return (
    <div style={{ display: 'grid', gap: 0 }}>
      {rows.map((r, i) => (
        <div key={r.key || i} style={{ display: 'flex', gap: 12 }}>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
            <span style={{ width: 10, height: 10, borderRadius: '50%', background: COLORS[i % COLORS.length], marginTop: 4, flex: 'none' }} />
            {i < rows.length - 1 && <span style={{ width: 2, flex: 1, background: 'rgba(148,163,255,.2)', minHeight: 18 }} />}
          </div>
          <div style={{ paddingBottom: 14, flex: 1, minWidth: 0 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, fontSize: 14 }}>
              <b>{r.title}</b>
              {r.right && <b style={{ whiteSpace: 'nowrap' }}>{r.right}</b>}
            </div>
            <div style={muted}>{r.sub}</div>
          </div>
        </div>
      ))}
    </div>
  );
}

export default function MemberHistory({ history, money }) {
  const [tab, setTab] = useState('overview');
  const student = history?.student || {};
  const payments = history?.payments || { totalPaid: 0, count: 0, methodSplit: [], monthly: [], timeline: [] };
  const attendance = history?.attendance || { totalVisits: 0, streak: 0, avgDurationMinutes: 0, weekly: [], days: [], recent: [] };
  const membership = history?.membership || { events: [] };
  const dues = history?.dues || {};

  const ring = useMemo(() => {
    const start = student.subscriptionStart ? new Date(student.subscriptionStart).getTime() : null;
    const end = student.subscriptionEnd ? new Date(student.subscriptionEnd).getTime() : null;
    const total = start && end && end > start ? (end - start) / 864e5 : 30;
    const left = student.remainingDays ?? 0;
    return { left, frac: Math.max(0, Math.min(1, left / total)) };
  }, [student.subscriptionStart, student.subscriptionEnd, student.remainingDays]);

  if (!history) return null;
  const R = 30;
  const C = 2 * Math.PI * R;
  const tabs = [
    ['overview', 'Overview'], ['payments', 'Payments'],
    ['attendance', 'Attendance'], ['membership', 'Membership'],
  ];

  return (
    <div>
      {/* Header: days-left ring + plan/dues */}
      <div style={{ ...card, display: 'flex', gap: 16, alignItems: 'center' }}>
        <svg width="76" height="76" viewBox="0 0 76 76" role="img" aria-label="Days left">
          <circle cx="38" cy="38" r={R} fill="none" stroke="rgba(148,163,255,.16)" strokeWidth="8" />
          <circle cx="38" cy="38" r={R} fill="none" stroke={ring.left < 0 ? '#fb7185' : '#6e7bf2'}
            strokeWidth="8" strokeLinecap="round"
            strokeDasharray={`${ring.frac * C} ${C}`} transform="rotate(-90 38 38)" />
          <text x="38" y="38" textAnchor="middle" fill="currentColor" fontSize="17" fontWeight="800">
            {ring.left < 0 ? Math.abs(ring.left) : ring.left}
          </text>
          <text x="38" y="51" textAnchor="middle" fill="currentColor" opacity=".55" fontSize="8.5">
            {ring.left < 0 ? 'days expired' : 'days left'}
          </text>
        </svg>
        <div style={{ flex: 1, minWidth: 0, display: 'grid', gap: 3, fontSize: 14 }}>
          <b>{cap(student.plan)} plan · {cap(student.subscriptionStatus || student.status)}</b>
          <span style={muted}>Expires {formatDate(student.subscriptionEnd)}</span>
          <span style={muted}>
            Dues{' '}
            <b style={{ color: dues.amountDue > 0 ? '#f5a623' : '#2dd4bf' }}>
              {dues.amountDue > 0 ? money(dues.amountDue) : 'Cleared'}
            </b>
            {dues.dueLabel ? ` · ${dues.dueLabel}` : ''}
          </span>
        </div>
      </div>

      {/* Tabs */}
      <div style={{ display: 'flex', gap: 8, marginTop: 14, overflowX: 'auto', paddingBottom: 2 }}>
        {tabs.map(([value, label]) => (
          <button key={value} type="button" onClick={() => setTab(value)}
            style={{
              flex: 'none', padding: '9px 16px', borderRadius: 99, fontWeight: 700, fontSize: 13,
              border: '1px solid rgba(148,163,255,.25)', cursor: 'pointer',
              background: tab === value ? 'linear-gradient(135deg,#6e7bf2,#8b5cf6)' : 'rgba(148,163,255,.07)',
              color: tab === value ? '#fff' : 'inherit',
            }}>
            {label}
          </button>
        ))}
      </div>

      {tab === 'overview' && (
        <>
          <div style={{ ...kpiGrid, marginTop: 14 }}>
            <div style={kpi}><div style={muted}>Total paid</div><b style={{ fontSize: 20 }}>{money(payments.totalPaid)}</b>
              <div style={muted}>{payments.count} payment{payments.count === 1 ? '' : 's'}</div></div>
            <div style={kpi}><div style={muted}>Total visits</div><b style={{ fontSize: 20 }}>{attendance.totalVisits}</b>
              <div style={muted}>{attendance.lastVisit ? `Last ${formatDate(attendance.lastVisit.checkIn || attendance.lastVisit.date)}` : 'No visits yet'}</div></div>
            <div style={kpi}><div style={muted}>Current streak</div><b style={{ fontSize: 20 }}>{attendance.streak} day{attendance.streak === 1 ? '' : 's'}</b>
              <div style={muted}>consecutive visit days</div></div>
            <div style={kpi}><div style={muted}>Avg workout</div>
              <b style={{ fontSize: 20 }}>{attendance.avgDurationMinutes ? fmtMins(attendance.avgDurationMinutes) : '—'}</b>
              <div style={muted}>per visit</div></div>
          </div>
          <div style={card}>
            <h4 style={h4}>Collection — last 6 months</h4>
            {payments.count
              ? <Bars rows={payments.monthly} format={(v) => money(v)} />
              : <p style={{ ...muted, margin: 0 }}>No payments recorded yet.</p>}
          </div>
          <div style={card}>
            <h4 style={h4}>Visits per week</h4>
            {attendance.totalVisits
              ? <Bars rows={attendance.weekly} valueKey="count" />
              : <p style={{ ...muted, margin: 0 }}>No attendance recorded yet.</p>}
          </div>
        </>
      )}

      {tab === 'payments' && (
        <>
          <div style={card}>
            <h4 style={h4}>Paid by method</h4>
            {payments.count
              ? <Donut rows={payments.methodSplit} total={payments.totalPaid} money={money} />
              : <p style={{ ...muted, margin: 0 }}>No payments recorded yet.</p>}
          </div>
          <div style={card}>
            <h4 style={h4}>Monthly collection — last 6 months</h4>
            {payments.count
              ? <Bars rows={payments.monthly} format={(v) => money(v)} />
              : <p style={{ ...muted, margin: 0 }}>Nothing to chart yet.</p>}
          </div>
          <div style={card}>
            <h4 style={h4}>Payment history</h4>
            <Timeline empty="No payments recorded yet."
              rows={payments.timeline.map((p) => ({
                key: p._id,
                title: `${money(p.amount)} · ${cap(p.method)}${p.renewed ? ' · renewed' : ''}`,
                right: formatDate(p.paidAt),
                sub: [p.forMonth ? `For ${p.forMonth}` : '', p.discountAmount > 0 ? `Discount ${money(p.discountAmount)}` : '', p.note || '']
                  .filter(Boolean).join(' · ') || 'Fee payment',
              }))} />
          </div>
        </>
      )}

      {tab === 'attendance' && (
        <>
          <div style={{ ...kpiGrid, marginTop: 14 }}>
            <div style={kpi}><div style={muted}>Total visits</div><b style={{ fontSize: 20 }}>{attendance.totalVisits}</b></div>
            <div style={kpi}><div style={muted}>Streak</div><b style={{ fontSize: 20 }}>{attendance.streak} day{attendance.streak === 1 ? '' : 's'}</b></div>
            <div style={kpi}><div style={muted}>Avg duration</div>
              <b style={{ fontSize: 20 }}>{attendance.avgDurationMinutes ? fmtMins(attendance.avgDurationMinutes) : '—'}</b></div>
            <div style={kpi}><div style={muted}>Last visit</div>
              <b style={{ fontSize: 15 }}>{attendance.lastVisit ? formatDate(attendance.lastVisit.checkIn || attendance.lastVisit.date) : '—'}</b></div>
          </div>
          <div style={card}>
            <h4 style={h4}>This month</h4>
            <CalendarHeat days={attendance.days} />
          </div>
          <div style={card}>
            <h4 style={h4}>Visits per week — last 8 weeks</h4>
            {attendance.totalVisits
              ? <Bars rows={attendance.weekly} valueKey="count" />
              : <p style={{ ...muted, margin: 0 }}>No attendance recorded yet.</p>}
          </div>
          <div style={card}>
            <h4 style={h4}>Recent visits</h4>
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

      {tab === 'membership' && (
        <>
          <div style={card}>
            <h4 style={h4}>Membership history</h4>
            <Timeline empty="No membership events yet."
              rows={membership.events.map((e, i) => ({
                key: `${e.type}-${i}`,
                title: e.label,
                right: formatDate(e.date),
                sub: e.detail || '',
              }))} />
            <div style={{ ...muted, marginTop: 6 }}>
              Joined {formatDate(membership.joinedAt)} · Current plan {cap(membership.plan)} ·
              valid till {formatDate(membership.subscriptionEnd)}
            </div>
          </div>
          <div style={card}>
            <h4 style={h4}>Diet plan</h4>
            {history.dietPlan ? (
              <div style={{ fontSize: 14, display: 'grid', gap: 6 }}>
                <b>{history.dietPlan.title || 'Assigned diet plan'}</b>
                {history.dietPlan.caloriesTarget > 0 && (
                  <span style={muted}>{history.dietPlan.caloriesTarget} kcal target</span>
                )}
                {history.dietPlan.details && (
                  <span style={{ ...muted, whiteSpace: 'pre-wrap' }}>{history.dietPlan.details}</span>
                )}
              </div>
            ) : <p style={{ ...muted, margin: 0 }}>No diet plan assigned.</p>}
          </div>
          <div style={card}>
            <h4 style={h4}>Active notices</h4>
            {(history.notices || []).length ? (
              <Timeline rows={history.notices.map((n) => ({
                key: n._id, title: n.title, right: formatDate(n.createdAt), sub: n.message,
              }))} />
            ) : <p style={{ ...muted, margin: 0 }}>No active notices.</p>}
          </div>
        </>
      )}
    </div>
  );
}
