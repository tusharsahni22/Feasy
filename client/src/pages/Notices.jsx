/* Desktop admin — Notices.
   Real staff APIs, same as AdminMobile: GET /notices, POST /notices
   { title, message, audience: 'all', expiresAt } (expiry required,
   future, max 90 days), DELETE /notices/:id. The server only returns
   active notices and TTL-deletes expired ones, so the Expired tab can
   only show rows that expired while this page was open — it says so
   instead of pretending to have an archive. */
import { useCallback, useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { Bell, Megaphone, Plus, Trash2, CalendarClock, Hourglass } from 'lucide-react';
import api from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import Card from '../components/ui/Card.jsx';
import Button from '../components/ui/Button.jsx';
import Badge from '../components/ui/Badge.jsx';
import Modal from '../components/ui/Modal.jsx';
import Field from '../components/ui/Field.jsx';
import StatCard from '../components/ui/StatCard.jsx';
import EmptyState from '../components/ui/EmptyState.jsx';
import ConfirmDialog from '../components/ui/ConfirmDialog.jsx';
import { Spinner } from '../components/ui/Loader.jsx';
import { formatDate, formatDateTime } from '../lib/format.js';
import ErrorState from './ErrorState.jsx';

const DAY = 864e5;
const expiryOf = (n) => new Date(n.expiresAt || n.expiry).getTime();
const isActive = (n) => expiryOf(n) > Date.now();

function countdown(ts) {
  const diff = ts - Date.now();
  if (diff <= 0) return 'Expired';
  if (diff < 36e5) return `Auto-deletes in ${Math.max(1, Math.round(diff / 6e4))} min`;
  if (diff < DAY) return `Auto-deletes in ${Math.round(diff / 36e5)} hrs`;
  const d = Math.floor(diff / DAY);
  return `Auto-deletes in ${d} ${d === 1 ? 'day' : 'days'}`;
}

/* datetime-local default (IST wall time) for the custom-expiry picker. */
function istLocalInput(ts) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date(ts));
  const v = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return `${v.year}-${v.month}-${v.day}T${v.hour}:${v.minute}`;
}

const pillStyle = (on) => ({
  cursor: 'pointer',
  ...(on
    ? {
      background: 'var(--violet-soft)', color: 'var(--violet)',
      borderColor: 'var(--violet)', fontWeight: 600,
    }
    : {}),
});

const EMPTY_FORM = { title: '', message: '', expiryDays: null, custom: '' };

export default function Notices() {
  const { user } = useAuth();
  /* Reads: any staff role. Writes: owner/admin/staff (server-enforced). */
  const canWrite = Boolean(user?.isSuperAdmin)
    || ['owner', 'admin', 'staff'].includes(user?.role);

  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [tab, setTab] = useState('active');
  const [showAdd, setShowAdd] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [toDelete, setToDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const { data } = await api.get('/notices');
      setRows(Array.isArray(data?.notices) ? data.notices : []);
    } catch (err) {
      setRows([]);
      setLoadError(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const active = useMemo(
    () => rows.filter(isActive).sort((a, b) => expiryOf(a) - expiryOf(b)),
    [rows],
  );
  const expired = useMemo(
    () => rows.filter((n) => !isActive(n)).sort((a, b) => expiryOf(b) - expiryOf(a)),
    [rows],
  );
  const expiringWeek = active.filter((n) => expiryOf(n) - Date.now() <= 7 * DAY).length;
  const nextExpiry = active.length ? expiryOf(active[0]) : null;
  const shown = tab === 'active' ? active : expired;

  const expiryTs = () => {
    if (form.expiryDays === 'custom') {
      /* datetime-local value is IST wall time, whatever the device TZ is. */
      return form.custom ? new Date(`${form.custom}:00+05:30`).getTime() : 0;
    }
    return form.expiryDays ? Date.now() + form.expiryDays * DAY : 0;
  };
  const formTs = expiryTs();
  const formValid = Boolean(
    form.title.trim() && form.message.trim()
    && formTs > Date.now() && formTs <= Date.now() + 90 * DAY,
  );

  async function publish() {
    if (saving || !formValid) return;
    setSaving(true);
    try {
      const { data } = await api.post('/notices', {
        title: form.title.trim(),
        message: form.message.trim(),
        audience: 'all',
        expiresAt: new Date(formTs).toISOString(),
      });
      toast.success(`Notice published — auto-deletes ${formatDate(formTs)}`);
      setShowAdd(false);
      setForm(EMPTY_FORM);
      setTab('active');
      if (data?.notice) setRows((cur) => [data.notice, ...cur]);
      else load();
    } catch (err) {
      toast.error(err?.message || 'Could not publish notice');
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    if (!toDelete || deleting) return;
    setDeleting(true);
    try {
      await api.delete(`/notices/${toDelete._id}`);
      setRows((cur) => cur.filter((n) => n._id !== toDelete._id));
      toast.success(`Notice deleted — “${toDelete.title}”`);
      setToDelete(null);
    } catch (err) {
      toast.error(err?.message || 'Could not delete notice');
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="stack" style={{ gap: 24 }}>
      <div className="page-head">
        <div>
          <div className="eyebrow" style={{ color: 'var(--violet)' }}>Growth</div>
          <h2>Notices</h2>
          <p>Announcements shown in the member app until their expiry, then auto-deleted.</p>
        </div>
        {canWrite && (
          <Button variant="primary" icon={Plus} onClick={() => setShowAdd(true)}>
            Post notice
          </Button>
        )}
      </div>

      <div className="grid grid-3">
        <StatCard
          label="Active notices" value={loading ? '—' : active.length}
          icon={Megaphone} tone="violet" foot="Visible in the member app now"
        />
        <StatCard
          label="Expiring in 7 days" value={loading ? '—' : expiringWeek}
          icon={Hourglass} tone="coral"
          foot={expiringWeek ? 'Re-post if they should continue' : 'Nothing expiring soon'}
        />
        <StatCard
          label="Next expiry" value={nextExpiry ? formatDate(nextExpiry) : '—'}
          icon={CalendarClock} tone="sky"
          foot={nextExpiry ? countdown(nextExpiry) : 'No active notices'}
        />
      </div>

      <Card
        title={tab === 'active' ? 'Active notices' : 'Expired notices'}
        subtitle={tab === 'active'
          ? 'Shown to all members · soonest expiry first'
          : 'Expired notices auto-delete — there is no archive'}
        actions={(
          <div className="hstack" role="group" aria-label="Notice status">
            <button
              type="button" className="chip" style={pillStyle(tab === 'active')}
              aria-pressed={tab === 'active'} onClick={() => setTab('active')}
            >
              Active · {active.length}
            </button>
            <button
              type="button" className="chip" style={pillStyle(tab === 'expired')}
              aria-pressed={tab === 'expired'} onClick={() => setTab('expired')}
            >
              Expired · {expired.length}
            </button>
          </div>
        )}
        bodyClass="tight"
      >
        {loading ? (
          <Spinner />
        ) : loadError ? (
          <ErrorState title="Notices couldn’t load" error={loadError} onRetry={load} />
        ) : shown.length === 0 ? (
          tab === 'active' ? (
            <EmptyState
              icon={Bell}
              title="No active notices"
              hint={canWrite
                ? 'Post one — it will show in the member app until it expires.'
                : 'Announcements posted by owner, admin or staff will appear here.'}
              action={canWrite ? (
                <Button variant="primary" icon={Plus} onClick={() => setShowAdd(true)}>
                  Post notice
                </Button>
              ) : null}
            />
          ) : (
            <EmptyState
              icon={Hourglass}
              title="No expired notices to show"
              hint="Every notice needs an expiry and auto-deletes at that time, so expired notices are removed from the member app and from this list — nothing is archived."
            />
          )
        ) : (
          <div>
            {shown.map((n) => {
              const ts = expiryOf(n);
              const soon = ts - Date.now() <= DAY;
              return (
                <div
                  key={n._id}
                  style={{
                    display: 'flex', gap: 14, alignItems: 'flex-start',
                    padding: '16px 18px', borderBottom: '1px solid var(--border-soft)',
                  }}
                >
                  <span
                    aria-hidden="true"
                    style={{
                      width: 40, height: 40, borderRadius: 12, flexShrink: 0,
                      display: 'grid', placeItems: 'center',
                      background: 'var(--violet-soft)', color: 'var(--violet)',
                    }}
                  >
                    <Bell size={19} />
                  </span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 600, fontSize: 15.5, overflowWrap: 'anywhere' }}>
                      {n.title}
                    </div>
                    <p style={{
                      margin: '4px 0 0', color: 'var(--text-dim)',
                      fontSize: 14, lineHeight: 1.6, overflowWrap: 'anywhere',
                    }}
                    >
                      {n.message}
                    </p>
                    <div
                      className="hstack wrap"
                      style={{ marginTop: 10, gap: 8, fontSize: 12.5, color: 'var(--text-faint)' }}
                    >
                      <Badge tone={tab === 'active' ? 'active' : 'neutral'} dot>
                        {tab === 'active' ? 'Active' : 'Expired'}
                      </Badge>
                      <Badge tone={soon && tab === 'active' ? 'expired' : 'sky'}>
                        {countdown(ts)}
                      </Badge>
                      <span>
                        {!n.audience || n.audience === 'all' ? 'All members' : n.audience}
                        {' · Posted '}{formatDate(n.createdAt)}
                        {' · Expires '}{formatDateTime(ts)}
                      </span>
                    </div>
                  </div>
                  {canWrite && (
                    <Button
                      variant="danger" size="sm" icon={Trash2}
                      onClick={() => setToDelete(n)}
                      aria-label={`Delete notice ${n.title}`}
                    >
                      Delete
                    </Button>
                  )}
                </div>
              );
            })}
          </div>
        )}
        {!canWrite && !loading && !loadError && (
          <p style={{ fontSize: 12.5, color: 'var(--text-faint)', padding: '12px 18px 16px', margin: 0 }}>
            Your {user?.role || 'staff'} role can view notices but not post or delete them.
          </p>
        )}
      </Card>

      {toDelete && (
        <ConfirmDialog
          title="Delete notice?"
          message={`“${toDelete.title}” will be removed from the member app immediately. This cannot be undone.`}
          confirmLabel="Delete notice"
          busy={deleting}
          onConfirm={remove}
          onClose={() => setToDelete(null)}
        />
      )}

      {showAdd && (
        <Modal
          title="Post notice"
          onClose={() => !saving && setShowAdd(false)}
          footer={(
            <>
              <Button variant="subtle" onClick={() => setShowAdd(false)} disabled={saving}>
                Cancel
              </Button>
              <Button variant="primary" onClick={publish} disabled={saving || !formValid}>
                {saving ? 'Publishing…' : 'Publish notice'}
              </Button>
            </>
          )}
        >
          <p style={{ margin: '0 0 18px', color: 'var(--text-dim)', fontSize: 13.5 }}>
            Shows in the member app under Notices. Expiry is required — the notice
            auto-deletes then, no manual cleanup.
          </p>
          <Field label="Title" htmlFor="notice-title" hint={`${form.title.trim().length}/120 characters`}>
            <input
              id="notice-title" className="input" maxLength={120} autoFocus
              placeholder="e.g. Gym closed on Sunday"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
            />
          </Field>
          <Field label="Message for members" htmlFor="notice-message">
            <textarea
              id="notice-message" className="textarea" maxLength={2000}
              placeholder="Write the announcement members will see in the app"
              value={form.message}
              onChange={(e) => setForm({ ...form, message: e.target.value })}
            />
          </Field>
          <Field label="Audience" htmlFor="notice-audience" hint="Targeted audiences are not supported yet.">
            <select id="notice-audience" className="select" value="all" disabled>
              <option value="all">All members</option>
            </select>
          </Field>
          <div className="field">
            <label>Expiry — when should it auto-delete? *</label>
            <div className="hstack wrap" role="group" aria-label="Expiry preset">
              {[1, 3, 7, 30].map((days) => (
                <button
                  key={days} type="button" className="chip"
                  style={pillStyle(form.expiryDays === days)}
                  aria-pressed={form.expiryDays === days}
                  onClick={() => setForm({ ...form, expiryDays: days })}
                >
                  {days} {days === 1 ? 'day' : 'days'}
                </button>
              ))}
              <button
                type="button" className="chip"
                style={pillStyle(form.expiryDays === 'custom')}
                aria-pressed={form.expiryDays === 'custom'}
                onClick={() => setForm((f) => ({
                  ...f,
                  expiryDays: 'custom',
                  custom: f.custom || istLocalInput(Date.now() + 3 * DAY),
                }))}
              >
                Custom date &amp; time
              </button>
            </div>
          </div>
          {form.expiryDays === 'custom' && (
            <Field label="Expiry date & time (IST)" htmlFor="notice-expiry">
              <input
                id="notice-expiry" className="input" type="datetime-local"
                value={form.custom}
                onChange={(e) => setForm({ ...form, custom: e.target.value })}
              />
            </Field>
          )}
          <div className="callout" role="status">
            <CalendarClock size={17} />
            <span>
              {formTs > Date.now() + 90 * DAY
                ? 'Expiry cannot be more than 90 days from now.'
                : formTs > Date.now()
                  ? <>Expires <b>{formatDateTime(formTs)}</b> — auto-deletes after expiry and disappears from the member app.</>
                  : form.expiryDays
                    ? 'Pick a future date & time for expiry.'
                    : 'Pick an expiry above — the notice auto-deletes at that time.'}
            </span>
          </div>
        </Modal>
      )}
    </div>
  );
}
