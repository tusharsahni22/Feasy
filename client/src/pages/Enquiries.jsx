/* Desktop admin — Enquiries.
   Real staff APIs, same as AdminMobile: GET /enquiries (newest first,
   { enquiries, counts, total }), POST /enquiries (log a desk lead),
   PATCH /enquiries/:id { status }. Server statuses are exactly
   new | contacted | converted | closed — there is no "trial booked"
   state and no convert-to-member endpoint: "converted" only marks the
   lead joined, the member record is added separately (hint shown). */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  Inbox, Phone, MessageCircle, Plus, Search, UserCheck, Clock, XCircle,
} from 'lucide-react';
import api from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useSettings } from '../context/SettingsContext.jsx';
import Card from '../components/ui/Card.jsx';
import Button from '../components/ui/Button.jsx';
import Badge from '../components/ui/Badge.jsx';
import Modal from '../components/ui/Modal.jsx';
import Field from '../components/ui/Field.jsx';
import StatCard from '../components/ui/StatCard.jsx';
import EmptyState from '../components/ui/EmptyState.jsx';
import ConfirmDialog from '../components/ui/ConfirmDialog.jsx';
import { Spinner } from '../components/ui/Loader.jsx';
import { formatDate, formatTime, initials, istToday, toDateInput } from '../lib/format.js';
import ErrorState from './ErrorState.jsx';

const STATUSES = [
  { value: 'new', label: 'New', tone: 'expired' },
  { value: 'contacted', label: 'Contacted', tone: 'sky' },
  { value: 'converted', label: 'Joined', tone: 'active' },
  { value: 'closed', label: 'Closed', tone: 'neutral' },
];
const statusMeta = (v) => STATUSES.find((s) => s.value === v)
  || { value: v, label: v ? v[0].toUpperCase() + v.slice(1) : '—', tone: 'neutral' };

const SOURCE_LABELS = {
  landing: 'Landing page free-trial form',
  staff: 'Logged by staff',
  walkin: 'Walk-in',
  phone: 'Phone',
  whatsapp: 'WhatsApp',
  referral: 'Referral',
};
const sourceLabel = (s) => SOURCE_LABELS[s] || (s ? s[0].toUpperCase() + s.slice(1) : '—');

const digits = (v) => String(v || '').replace(/\D/g, '');
/* Normalise an Indian mobile to its 10 digits (strip +91 / 91 / 0). */
function tenDigit(v) {
  const d = digits(v);
  if (d.length === 12 && d.startsWith('91')) return d.slice(2);
  if (d.length === 11 && d.startsWith('0')) return d.slice(1);
  return d;
}
const waNumber = (phone) => {
  const d = tenDigit(phone);
  return d.length === 10 ? `91${d}` : digits(phone);
};

/* "Today, 8:02 AM" / "Yesterday" / "31 Dec 2026" — IST, like AdminMobile. */
function relDay(ts) {
  if (!ts) return '—';
  const day = toDateInput(ts);
  if (day === istToday()) return `Today, ${formatTime(ts)}`;
  if (day === toDateInput(Date.now() - 864e5)) return `Yesterday, ${formatTime(ts)}`;
  return formatDate(ts);
}
const preferredLabel = (e) => {
  if (!e.date && !e.time) return '';
  const d = e.date ? formatDate(`${e.date}T00:00:00+05:30`) : '';
  return [d, e.time].filter(Boolean).join(' · ');
};

const pillStyle = (on) => ({
  cursor: 'pointer',
  ...(on
    ? {
      background: 'var(--violet-soft)', color: 'var(--violet)',
      borderColor: 'var(--violet)', fontWeight: 600,
    }
    : {}),
});

export default function Enquiries() {
  const { user } = useAuth();
  const { settings } = useSettings();
  const gymName = settings?.instituteName || 'our gym';
  /* Server: enquiries are owner/admin/staff only (lead contact details). */
  const canManage = Boolean(user?.isSuperAdmin)
    || ['owner', 'admin', 'staff'].includes(user?.role);

  const [rows, setRows] = useState([]);
  const [counts, setCounts] = useState({ new: 0, contacted: 0, converted: 0, closed: 0 });
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [filter, setFilter] = useState('all');
  const [query, setQuery] = useState('');
  const [busyId, setBusyId] = useState('');
  const [confirm, setConfirm] = useState(null); // { enquiry, status }
  const [showAdd, setShowAdd] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    name: '', mobile: '', goal: 'Free trial', source: 'walkin',
    date: istToday(), time: '10:00 AM',
  });

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const { data } = await api.get('/enquiries', { params: { limit: 200 } });
      setRows(Array.isArray(data?.enquiries) ? data.enquiries : []);
      setCounts({ new: 0, contacted: 0, converted: 0, closed: 0, ...(data?.counts || {}) });
      setTotal(data?.total ?? (data?.enquiries || []).length);
    } catch (err) {
      setRows([]);
      setLoadError(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!user) return;
    if (canManage) load();
    else setLoading(false);
  }, [user, canManage, load]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    const qDigits = digits(q);
    return rows.filter((e) => {
      if (filter !== 'all' && e.status !== filter) return false;
      if (!q) return true;
      return String(e.name || '').toLowerCase().includes(q)
        || String(e.goal || '').toLowerCase().includes(q)
        || (qDigits.length >= 3 && tenDigit(e.mobile).includes(tenDigit(qDigits)));
    });
  }, [rows, filter, query]);

  async function setStatus(enquiry, status) {
    if (busyId || enquiry.status === status) return;
    setBusyId(enquiry._id);
    try {
      const { data } = await api.patch(`/enquiries/${enquiry._id}`, { status });
      const updated = data?.enquiry || { ...enquiry, status };
      setRows((cur) => cur.map((e) => (e._id === enquiry._id ? { ...e, ...updated, status } : e)));
      setCounts((c) => ({
        ...c,
        [enquiry.status]: Math.max(0, (c[enquiry.status] || 0) - 1),
        [status]: (c[status] || 0) + 1,
      }));
      toast.success(status === 'converted'
        ? `${enquiry.name} marked joined — add them as a member to finish`
        : `${enquiry.name} marked ${statusMeta(status).label.toLowerCase()}`);
    } catch (err) {
      toast.error(err?.message || 'Could not update enquiry status');
    } finally {
      setBusyId('');
      setConfirm(null);
    }
  }

  function requestStatus(enquiry, status) {
    /* Joined/closed are end states — confirm first, like AdminMobile. */
    if (status === 'converted' || status === 'closed') setConfirm({ enquiry, status });
    else setStatus(enquiry, status);
  }

  async function addEnquiry() {
    if (saving) return;
    if (!form.name.trim()) { toast.error('Enter the lead’s name'); return; }
    if (tenDigit(form.mobile).length !== 10) {
      toast.error('Enter a valid 10-digit mobile number');
      return;
    }
    setSaving(true);
    try {
      await api.post('/enquiries', {
        name: form.name.trim(),
        mobile: tenDigit(form.mobile),
        goal: form.goal,
        source: form.source,
        date: form.date || istToday(),
        time: form.time || '10:00 AM',
        message: 'Logged at desk by staff',
      });
      toast.success('Enquiry saved to inbox');
      setShowAdd(false);
      setForm({
        name: '', mobile: '', goal: 'Free trial', source: 'walkin',
        date: istToday(), time: '10:00 AM',
      });
      load();
    } catch (err) {
      toast.error(err?.message || 'Could not save enquiry');
    } finally {
      setSaving(false);
    }
  }

  const head = (
    <div className="page-head">
      <div>
        <div className="eyebrow" style={{ color: 'var(--violet)' }}>Growth</div>
        <h2>Enquiries</h2>
        <p>Free-trial and membership enquiries from the landing page, WhatsApp and walk-ins.</p>
      </div>
      {canManage && (
        <Button variant="primary" icon={Plus} onClick={() => setShowAdd(true)}>
          Log enquiry
        </Button>
      )}
    </div>
  );

  if (!user || loading) {
    return <div className="stack" style={{ gap: 24 }}>{head}<Card><Spinner /></Card></div>;
  }

  if (!canManage) {
    return (
      <div className="stack" style={{ gap: 24 }}>
        {head}
        <Card>
          <EmptyState
            icon={Inbox}
            title="Enquiries are restricted"
            hint="Enquiries contain lead contact details and are available to owner, admin and staff roles only."
          />
        </Card>
      </div>
    );
  }

  return (
    <div className="stack" style={{ gap: 24 }}>
      {head}

      <div className="grid grid-kpi">
        <StatCard
          label="New enquiries" value={counts.new} icon={Inbox} tone="coral"
          foot={counts.new ? <span>Waiting for a first reply</span> : 'Inbox cleared'}
        />
        <StatCard
          label="Contacted" value={counts.contacted} icon={Phone} tone="sky"
          foot="Follow-up in progress"
        />
        <StatCard
          label="Joined" value={counts.converted} icon={UserCheck} tone="emerald"
          foot={total ? `${Math.round((counts.converted / total) * 100)}% of ${total} enquiries` : 'No enquiries yet'}
        />
        <StatCard
          label="Closed" value={counts.closed} icon={XCircle} tone="violet"
          foot={`${total} enquiries all time`}
        />
      </div>

      <Card
        title="Enquiry list"
        subtitle="Newest first · status changes save immediately"
        bodyClass="tight"
      >
        <div className="toolbar" style={{ padding: '14px 14px 4px', marginBottom: 8 }}>
          <div className="hstack wrap" role="group" aria-label="Filter by status">
            <button
              type="button" className="chip" style={pillStyle(filter === 'all')}
              aria-pressed={filter === 'all'} onClick={() => setFilter('all')}
            >
              All · {total}
            </button>
            {STATUSES.map((s) => (
              <button
                key={s.value} type="button" className="chip"
                style={pillStyle(filter === s.value)}
                aria-pressed={filter === s.value}
                onClick={() => setFilter(s.value)}
              >
                {s.label} · {counts[s.value] || 0}
              </button>
            ))}
          </div>
          <div className="search grow">
            <Search size={16} />
            <input
              className="input" placeholder="Search name, goal or mobile…"
              aria-label="Search enquiries" value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
        </div>

        {loadError ? (
          <ErrorState title="Enquiries couldn’t load" error={loadError} onRetry={load} />
        ) : rows.length === 0 ? (
          <EmptyState
            icon={Inbox}
            title="No enquiries yet"
            hint="Leads from your landing page free-trial form will appear here. You can also log a walk-in or phone lead."
            action={(
              <Button variant="primary" icon={Plus} onClick={() => setShowAdd(true)}>
                Log enquiry
              </Button>
            )}
          />
        ) : visible.length === 0 ? (
          <EmptyState
            icon={Search}
            title="Nothing matches"
            hint={query
              ? `No ${filter === 'all' ? '' : `${statusMeta(filter).label.toLowerCase()} `}enquiries match “${query.trim()}”.`
              : `No ${statusMeta(filter).label.toLowerCase()} enquiries right now.`}
          />
        ) : (
          <div className="table-scroll">
            <table className="tbl" style={{ '--tbl-min': '860px' }}>
              <thead>
                <tr>
                  <th>Lead</th>
                  <th>Goal / preferred</th>
                  <th>Source</th>
                  <th>Received</th>
                  <th>Status</th>
                  <th className="right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((e, i) => {
                  const validMobile = tenDigit(e.mobile).length === 10;
                  const meta = statusMeta(e.status);
                  const first = String(e.name || '').split(' ')[0];
                  return (
                    <tr key={e._id}>
                      <td className="cell-main">
                        <div className="person">
                          <span className={`avatar ${i % 2 ? 'sky' : 'violet'}`}>
                            {initials(e.name) || '?'}
                          </span>
                          <span className="who">
                            <span className="nm">{e.name}</span>
                            <span className="sub">{e.mobile || 'No mobile'}</span>
                            {e.message && e.message !== 'Logged at desk by staff' && (
                              <span className="sub" style={{ overflowWrap: 'anywhere' }}>
                                “{e.message}”
                              </span>
                            )}
                          </span>
                        </div>
                      </td>
                      <td data-label="Goal / preferred">
                        <div>{e.goal || 'Enquiry'}</div>
                        {preferredLabel(e) && (
                          <div style={{ fontSize: 12, color: 'var(--text-faint)' }}>
                            Preferred {preferredLabel(e)}
                          </div>
                        )}
                      </td>
                      <td data-label="Source" className="muted">{sourceLabel(e.source)}</td>
                      <td data-label="Received" className="muted">
                        <span className="hstack" style={{ gap: 5 }}>
                          <Clock size={13} style={{ color: 'var(--text-faint)' }} />
                          {relDay(e.createdAt)}
                        </span>
                      </td>
                      <td data-label="Status">
                        <Badge tone={meta.tone} dot>{meta.label}</Badge>
                        {e.status === 'converted' && (
                          <div style={{ fontSize: 12, marginTop: 5 }}>
                            <Link
                              to="/students/new"
                              style={{ color: 'var(--violet)', fontWeight: 600 }}
                            >
                              Add as member →
                            </Link>
                          </div>
                        )}
                      </td>
                      <td className="right cell-actions">
                        <div className="row-actions">
                          {validMobile ? (
                            <a
                              className="btn btn-ghost btn-sm" href={`tel:+${waNumber(e.mobile)}`}
                              aria-label={`Call ${e.name}`}
                            >
                              <Phone size={15} /> Call
                            </a>
                          ) : (
                            <Button variant="ghost" size="sm" disabled title="No valid mobile">
                              <Phone size={15} /> Call
                            </Button>
                          )}
                          {validMobile ? (
                            <a
                              className="btn btn-ghost btn-sm"
                              href={`https://wa.me/${waNumber(e.mobile)}?text=${encodeURIComponent(
                                `Hi ${first}, thanks for your enquiry at ${gymName}! When would you like to come for your free trial?`,
                              )}`}
                              target="_blank" rel="noreferrer"
                              aria-label={`WhatsApp ${e.name}`}
                            >
                              <MessageCircle size={15} /> WhatsApp
                            </a>
                          ) : (
                            <Button variant="ghost" size="sm" disabled title="No valid mobile">
                              <MessageCircle size={15} /> WhatsApp
                            </Button>
                          )}
                          <select
                            className="select head-select"
                            aria-label={`Status for ${e.name}`}
                            value={e.status}
                            disabled={busyId === e._id}
                            onChange={(ev) => requestStatus(e, ev.target.value)}
                            style={{ flex: '0 0 auto', width: 132 }}
                          >
                            {STATUSES.map((s) => (
                              <option key={s.value} value={s.value}>{s.label}</option>
                            ))}
                          </select>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {total > rows.length && !loadError && (
          <p style={{ fontSize: 12.5, color: 'var(--text-faint)', padding: '10px 16px 14px', margin: 0 }}>
            Showing the newest {rows.length} of {total} enquiries.
          </p>
        )}
      </Card>

      {confirm && (
        <ConfirmDialog
          title={confirm.status === 'closed' ? 'Close this enquiry?' : 'Mark as joined?'}
          message={confirm.status === 'closed'
            ? `${confirm.enquiry.name}’s enquiry will be marked closed and leave the new-leads count.`
            : `${confirm.enquiry.name} will be marked as joined. This only updates the enquiry — add them as a member separately if they have paid.`}
          confirmLabel={confirm.status === 'closed' ? 'Close enquiry' : 'Mark joined'}
          variant={confirm.status === 'closed' ? 'danger' : 'primary'}
          busy={busyId === confirm.enquiry._id}
          onConfirm={() => setStatus(confirm.enquiry, confirm.status)}
          onClose={() => setConfirm(null)}
        />
      )}

      {showAdd && (
        <Modal
          title="Log enquiry"
          onClose={() => !saving && setShowAdd(false)}
          footer={(
            <>
              <Button variant="subtle" onClick={() => setShowAdd(false)} disabled={saving}>
                Cancel
              </Button>
              <Button variant="primary" onClick={addEnquiry} disabled={saving}>
                {saving ? 'Saving…' : 'Save enquiry'}
              </Button>
            </>
          )}
        >
          <p style={{ margin: '0 0 18px', color: 'var(--text-dim)', fontSize: 13.5 }}>
            Log a walk-in, call or WhatsApp lead into the same inbox as landing-page enquiries.
          </p>
          <div className="form-grid">
            <Field label="Name" htmlFor="enq-name">
              <input
                id="enq-name" className="input" placeholder="Lead name" autoFocus
                value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </Field>
            <Field label="Mobile number" htmlFor="enq-mobile">
              <input
                id="enq-mobile" className="input" inputMode="tel" placeholder="10-digit mobile"
                value={form.mobile} onChange={(e) => setForm({ ...form, mobile: e.target.value })}
              />
            </Field>
            <Field label="Interested in" htmlFor="enq-goal">
              <select
                id="enq-goal" className="select" value={form.goal}
                onChange={(e) => setForm({ ...form, goal: e.target.value })}
              >
                <option>Free trial</option>
                <option>Monthly plan</option>
                <option>Personal training</option>
                <option>Weight loss program</option>
              </select>
            </Field>
            <Field label="Source" htmlFor="enq-source">
              <select
                id="enq-source" className="select" value={form.source}
                onChange={(e) => setForm({ ...form, source: e.target.value })}
              >
                <option value="walkin">Walk-in</option>
                <option value="phone">Phone</option>
                <option value="whatsapp">WhatsApp</option>
                <option value="referral">Referral</option>
                <option value="staff">Logged by staff</option>
              </select>
            </Field>
            <Field label="Preferred date" htmlFor="enq-date">
              <input
                id="enq-date" className="input" type="date" value={form.date}
                onChange={(e) => setForm({ ...form, date: e.target.value })}
              />
            </Field>
            <Field label="Preferred time" htmlFor="enq-time">
              <input
                id="enq-time" className="input" placeholder="e.g. 10:00 AM"
                value={form.time} onChange={(e) => setForm({ ...form, time: e.target.value })}
              />
            </Field>
          </div>
        </Modal>
      )}
    </div>
  );
}
