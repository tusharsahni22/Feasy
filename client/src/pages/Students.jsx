import { useState, useEffect } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Search, UserPlus, Eye, Pencil, Trash2, Users } from 'lucide-react';
import { useApi } from '../hooks/useApi.js';
import { StudentsAPI, ClassesAPI } from '../api/endpoints.js';
import { useSettings } from '../context/SettingsContext.jsx';
import Card from '../components/ui/Card.jsx';
import Button from '../components/ui/Button.jsx';
import { StatusBadge } from '../components/ui/Badge.jsx';
import SubscriptionBar from '../components/ui/SubscriptionBar.jsx';
import { Spinner } from '../components/ui/Loader.jsx';
import EmptyState from '../components/ui/EmptyState.jsx';
import ConfirmDialog from '../components/ui/ConfirmDialog.jsx';
import { initials, formatDate } from '../lib/format.js';
import ErrorState from './ErrorState.jsx';

export default function Students() {
  const { money, labels } = useSettings();
  const navigate = useNavigate();

  const [searchParams] = useSearchParams();
  const [q, setQ] = useState(() => searchParams.get('q') || '');
  const [debouncedQ, setDebouncedQ] = useState('');
  const [classPlan, setClassPlan] = useState('');
  const [status, setStatus] = useState('');
  const [sort, setSort] = useState('remaining');
  const [toDelete, setToDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => { const v = searchParams.get('q') || ''; setQ((prev) => (prev === v ? prev : v)); }, [searchParams]);
  useEffect(() => {
    const t = setTimeout(() => setDebouncedQ(q.trim()), 300);
    return () => clearTimeout(t);
  }, [q]);

  const { data: classes, error: classesError, refetch: refetchClasses } = useApi(() => ClassesAPI.list(), []);
  const params = {
    ...(debouncedQ && { q: debouncedQ }),
    ...(classPlan && { classPlan }),
    ...(status && { status }),
    sort,
  };
  const { data: students, loading, error, refetch } = useApi(
    () => StudentsAPI.list(params),
    [debouncedQ, classPlan, status, sort]
  );

  async function confirmDelete() {
    if (!toDelete) return;
    setDeleting(true);
    try {
      await StudentsAPI.remove(toDelete._id);
      toast.success(`${toDelete.name} removed`);
      setToDelete(null);
      refetch();
    } catch (e) {
      toast.error(e.message || `Could not delete ${labels.memberSingular.toLowerCase()}`);
    } finally {
      setDeleting(false);
    }
  }

  const [dueFilter, setDueFilter] = useState('');
  const allRows = students || [];
  const daysUntil = (dateStr) => {
    if (!dateStr) return null;
    const ms = Date.parse(`${String(dateStr).slice(0, 10)}T00:00:00Z`)
      - Date.parse(`${new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })}T00:00:00Z`);
    return Number.isFinite(ms) ? Math.round(ms / 864e5) : null;
  };
  /* Days owed: server duesOverdueDays (IST today - due/since date),
     else derived from nextDue.date. Due date itself = 0 ("Due today"). */
  const overdueDays = (s) => {
    if (s.duesOverdueDays != null) return Math.max(0, s.duesOverdueDays);
    const d = s.nextDue?.daysUntil ?? daysUntil(s.nextDue?.date);
    return d == null ? null : Math.max(0, -d);
  };
  const overdueLabel = (s) => {
    if (s.duesOverdueLabel) return s.duesOverdueLabel;
    const d = overdueDays(s);
    if (d == null) return '';
    return d === 0 ? 'Due today' : `${d} ${d === 1 ? 'day' : 'days'} overdue`;
  };
  const rows = allRows.filter((s) => {
    if (dueFilter === 'pending') return (s.amountDue || 0) > 0;
    if (dueFilter === 'upcoming') {
      if ((s.amountDue || 0) > 0 || !s.nextDue?.date) return false;
      const d = s.nextDue.daysUntil ?? daysUntil(s.nextDue.date);
      return d != null && d >= 0 && d <= 30;
    }
    return true;
  }).sort((a, b) => (dueFilter === 'upcoming'
    ? String(a.nextDue?.date || '').localeCompare(String(b.nextDue?.date || ''))
    : dueFilter === 'pending'
      ? (overdueDays(b) ?? -1) - (overdueDays(a) ?? -1)
        || (b.amountDue || 0) - (a.amountDue || 0)
        || String(a.name || '').localeCompare(String(b.name || ''))
      : 0));

  return (
    <>
      <div className="page-head">
        <div>
          <div className="eyebrow">Roster</div>
          <h2>{labels.memberPlural}</h2>
          <p>Everyone in your organization, with dues and upcoming due dates.</p>
        </div>
        <Link to="/students/new">
          <Button variant="primary" icon={UserPlus}>
            {labels.enrollAction}
          </Button>
        </Link>
      </div>

      <div className="toolbar">
        <div className="search grow">
          <Search size={16} />
          <input
            className="input"
            aria-label={`Search ${labels.memberPlural.toLowerCase()}`}
            placeholder={`Search by ${labels.memberSingular.toLowerCase()}, ID, ${labels.contactPersonLabel.toLowerCase()} or phone…`}
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        <select className="select" aria-label={labels.categorySingular} value={classPlan} onChange={(e) => setClassPlan(e.target.value)}>
          <option value="">All {labels.categoryPlural.toLowerCase()}</option>
          {(classes || []).map((c) => (
            <option key={c._id} value={c._id}>
              {c.name}
            </option>
          ))}
        </select>
        <select className="select" aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">Any status</option>
          <option value="active">Active</option>
          <option value="paused">On leave (Paused)</option>
          <option value="inactive">Inactive</option>
        </select>
        <select className="select" aria-label="Dues" value={dueFilter} onChange={(e) => setDueFilter(e.target.value)}>
          <option value="">All dues</option>
          <option value="pending">Dues pending</option>
          <option value="upcoming">Upcoming dues (next 30 days)</option>
        </select>
        <select className="select" aria-label="Sort" value={sort} onChange={(e) => setSort(e.target.value)}>
          <option value="remaining">Sort: Expiring first</option>
          <option value="name">Sort: Name (A–Z)</option>
          <option value="recent">Sort: Recently added</option>
        </select>
      </div>
      {dueFilter === 'pending' && rows.length > 0 && (
        <div style={{ color: 'var(--text-faint)', fontSize: 13, margin: '0 0 12px' }}>
          {rows.length} {rows.length === 1 ? labels.memberSingular.toLowerCase() : labels.memberPlural.toLowerCase()}
          {' · '}{money(rows.reduce((sum, s) => sum + (s.amountDue || 0), 0))} pending · most overdue first
        </div>
      )}

      <Card bodyClass="tight">
        {loading ? (
          <Spinner />
        ) : error ? (
          <ErrorState title={`${labels.memberPlural} couldn’t load`} error={error}
            onRetry={() => { refetch().catch(() => {}); if (classesError) refetchClasses().catch(() => {}); }} />
        ) : rows.length === 0 ? (
          <EmptyState
            icon={Users}
            title={`No ${labels.memberPlural.toLowerCase()} found`}
            hint={`Try clearing the filters, or add a new ${labels.memberSingular.toLowerCase()} to get started.`}
            action={
              <Link to="/students/new">
                <Button variant="primary" icon={UserPlus}>
                  {labels.enrollAction}
                </Button>
              </Link>
            }
          />
        ) : (
          <div className="table-scroll">
            <table className="tbl members-tbl">
              <colgroup><col style={{ width: 230 }} /><col style={{ width: 150 }} /><col style={{ width: 90 }} /><col style={{ width: 190 }} /><col style={{ width: 210 }} /><col style={{ width: 150 }} /><col style={{ width: 110 }} /><col style={{ width: 120 }} /></colgroup>
              <thead>
                <tr>
                  <th>{labels.memberSingular}</th>
                  <th>{labels.categorySingular}</th>
                  <th className="right">{labels.feeLabel} / mo</th>
                  <th>Next due</th>
                  <th className="hide-md">Last fee</th>
                  <th>{labels.subscriptionLabel}</th>
                  <th className="hide-md">Status</th>
                  <th className="right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((s) => (
                  <tr key={s._id}>
                    <td className="cell-main">
                      <Link to={`/students/${s._id}`} className="person" style={{ color: 'inherit' }}>
                        <div className="avatar">{initials(s.name)}</div>
                        <div className="who">
                          <span className="nm">{s.name}</span>
                          <span className="sub">{s.barcode || s.parentPhone || ''}</span>
                        </div>
                      </Link>
                    </td>
                    <td className="muted" data-label={labels.categorySingular}>{s.classPlan?.name || '—'}</td>
                    <td className="right num" data-label={`${labels.feeLabel} / mo`}>{money(s.monthlyFee)}</td>
                    <td data-label="Next due">
                      {(s.amountDue || 0) > 0
                        ? <><b>{money(s.amountDue)} due</b>
                            {overdueLabel(s) && (
                              <div style={{ marginTop: 4 }}>
                                <span className={`badge ${overdueDays(s) === 0 ? 'expiring' : 'expired'}`}>{overdueLabel(s)}</span>
                              </div>
                            )}
                            <div className="muted">{s.duesStatusLabel || ''}</div></>
                        : s.nextDue?.date
                          ? <>{money(s.nextDue.amount || s.monthlyFee || 0)} by {formatDate(`${s.nextDue.date}T12:00:00Z`)}
                              <div className="muted">{(() => { const d = s.nextDue.daysUntil ?? daysUntil(s.nextDue.date);
                                return d === 0 ? 'Due today' : d === 1 ? 'Due tomorrow' : `Due in ${d} days`; })()}</div></>
                          : <span className="muted">—</span>}
                    </td>
                    <td className="muted hide-md" data-label="Last fee">{s.lastFeeLabel || 'No fee recorded yet'}</td>
                    <td className="cell-runway" data-label={labels.subscriptionLabel}>
                      <SubscriptionBar days={s.remainingDays} />
                    </td>
                    <td className="hide-md" data-label="Status">
                      <StatusBadge status={s.subscriptionStatus} />
                    </td>
                    <td className="cell-actions">
                      <div className="row-actions">
                        <Button
                          variant="subtle"
                          size="sm"
                          icon={Eye}
                          title="View"
                          onClick={() => navigate(`/students/${s._id}`)}
                        />
                        <Button
                          variant="subtle"
                          size="sm"
                          icon={Pencil}
                          title="Edit"
                          onClick={() => navigate(`/students/${s._id}/edit`)}
                        />
                        <Button
                          variant="danger"
                          size="sm"
                          icon={Trash2}
                          title="Delete"
                          onClick={() => setToDelete(s)}
                        />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {rows.length > 0 && (
        <div style={{ color: 'var(--text-faint)', fontSize: 13, marginTop: 12 }}>
          {rows.length} {rows.length === 1 ? labels.memberSingular.toLowerCase() : labels.memberPlural.toLowerCase()}
        </div>
      )}

      {toDelete && (
        <ConfirmDialog
          title={`Delete ${labels.memberSingular.toLowerCase()}?`}
          message={`This permanently removes ${toDelete.name}, along with their payment and reminder history. This can’t be undone.`}
          confirmLabel={`Delete ${labels.memberSingular.toLowerCase()}`}
          busy={deleting}
          onConfirm={confirmDelete}
          onClose={() => !deleting && setToDelete(null)}
        />
      )}
    </>
  );
}
