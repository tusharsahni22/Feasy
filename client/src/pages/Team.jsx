import { useState, useEffect } from 'react';
import toast from 'react-hot-toast';
import {
  Users,
  UserPlus,
  Shield,
  Trash2,
  Mail,
  Phone,
  CheckCircle2,
  XCircle,
  KeyRound,
} from 'lucide-react';
import { UsersAPI } from '../api/endpoints.js';
import { useAuth } from '../context/AuthContext.jsx';
import Card from '../components/ui/Card.jsx';
import Button from '../components/ui/Button.jsx';
import Badge from '../components/ui/Badge.jsx';
import Field from '../components/ui/Field.jsx';
import Modal from '../components/ui/Modal.jsx';
import ConfirmDialog from '../components/ui/ConfirmDialog.jsx';
import { Spinner } from '../components/ui/Loader.jsx';
import { formatDate } from '../lib/format.js';
import ErrorState from './ErrorState.jsx';

function AddUserModal({ onClose, onAdded }) {
  const [form, setForm] = useState({
    name: '',
    email: '',
    phone: '',
    password: '',
    role: 'staff',
  });
  const [saving, setSaving] = useState(false);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function handleSubmit(e) {
    e.preventDefault();
    if (!form.name.trim() || !form.email.trim() || !form.password) {
      toast.error('Name, email, and password are required');
      return;
    }
    setSaving(true);
    try {
      await UsersAPI.create(form);
      toast.success(`Added ${form.name} to workspace`);
      onAdded();
      onClose();
    } catch (err) {
      toast.error(err.message || 'Failed to add user');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      title="Add Team Member to Workspace"
      onClose={onClose}
      footer={
        <>
          <Button variant="subtle" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button variant="primary" onClick={handleSubmit} disabled={saving}>
            {saving ? 'Adding…' : 'Add Team Member'}
          </Button>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="stack" style={{ gap: 14 }}>
        <Field label="Full Name" htmlFor="fld-team-1">
          <input id="fld-team-1"
            className="input"
            value={form.name}
            onChange={set('name')}
            placeholder="e.g. Rahul Sharma"
            required
          />
        </Field>

        <div className="form-grid">
          <Field label="Email Address" htmlFor="fld-team-2">
            <input id="fld-team-2"
              type="email"
              className="input"
              value={form.email}
              onChange={set('email')}
              placeholder="rahul@domain.com"
              required
            />
          </Field>
          <Field label="Mobile Phone" htmlFor="fld-team-3">
            <input id="fld-team-3"
              className="input"
              value={form.phone}
              onChange={set('phone')}
              placeholder="10-digit number"
            />
          </Field>
        </div>

        <Field label="Role & Permissions" htmlFor="fld-team-4">
          <select id="fld-team-4" className="select" value={form.role} onChange={set('role')}>
            <option value="admin">Admin (Manage members, fees, settings & team)</option>
            <option value="accountant">Accountant (Manage payments & receipts)</option>
            <option value="staff">Staff (View & edit members, record fees)</option>
            <option value="readonly">Read-only (View dashboards & member lists)</option>
          </select>
        </Field>

        <Field label="Initial Temporary Password" htmlFor="fld-team-5">
          <input id="fld-team-5"
            type="password"
            className="input"
            value={form.password}
            onChange={set('password')}
            placeholder="Minimum 6 characters"
            required
          />
        </Field>
      </form>
    </Modal>
  );
}

export default function Team() {
  const { user: currentUser } = useAuth();
  const [team, setTeam] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [showAdd, setShowAdd] = useState(false);
  const [delTarget, setDelTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const canManage = currentUser?.role === 'owner' || currentUser?.role === 'admin' || currentUser?.isSuperAdmin;

  async function loadTeam() {
    setLoading(true);
    setLoadError(null);
    try {
      const data = await UsersAPI.list();
      setTeam(data);
    } catch (err) {
      setLoadError(err);
      toast.error(err.message || 'Failed to load team members');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadTeam();
  }, []);

  async function handleDelete() {
    if (!delTarget) return;
    setDeleting(true);
    try {
      await UsersAPI.remove(delTarget._id);
      toast.success(`Removed ${delTarget.name} from workspace`);
      setDelTarget(null);
      loadTeam();
    } catch (err) {
      toast.error(err.message || 'Failed to remove user');
    } finally {
      setDeleting(false);
    }
  }

  return (
    <>
      <div className="page-head">
        <div>
          <div className="eyebrow">Workspace Access &amp; Permissions</div>
          <p>
            Add staff, managers, or accountants to collaborate inside this workspace.
          </p>
        </div>
        {canManage && (
          <Button variant="primary" icon={UserPlus} onClick={() => setShowAdd(true)}>
            Add Team Member
          </Button>
        )}
      </div>

      <Card
        title="Workspace Team"
        subtitle={`${team.length} member(s) with access`}
        bodyClass="tight"
      >
        {loading ? (
          <Spinner />
        ) : loadError ? (
          <ErrorState title="Team couldn’t load" error={loadError} onRetry={loadTeam} />
        ) : team.length === 0 ? (
          <div style={{ padding: 24, textAlign: 'center', color: 'var(--text-dim)' }}>
            No team members found.
          </div>
        ) : (
          <div className="table-scroll">
            <table className="tbl" style={{ '--tbl-min': '620px' }}>
              <thead>
                <tr>
                  <th>Name &amp; Contact</th>
                  <th>Role</th>
                  <th>Status</th>
                  <th>Gate access</th>
                  <th>Joined</th>
                  {canManage && <th className="right">Actions</th>}
                </tr>
              </thead>
              <tbody>
                {team.map((u) => {
                  const isSelf = String(u._id) === String(currentUser?.id);
                  const isOwner = u.role === 'owner';
                  return (
                    <tr key={u._id}>
                      <td className="cell-main">
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <span style={{ fontWeight: 600 }}>{u.name}</span>
                          {isSelf && <Badge tone="active">You</Badge>}
                        </div>
                        <div style={{ fontSize: 12.5, color: 'var(--text-faint)' }}>
                          {u.email} {u.phone ? `• ${u.phone}` : ''}
                        </div>
                      </td>
                      <td data-label="Role">
                        <span
                          className="tag-pill"
                          style={{
                            textTransform: 'uppercase',
                            fontSize: 11,
                            letterSpacing: '0.04em',
                            fontWeight: 600,
                          }}
                        >
                          {u.role}
                        </span>
                      </td>
                      <td data-label="Status">
                        {u.status === 'active' ? (
                          <Badge tone="active" dot>
                            Active
                          </Badge>
                        ) : (
                          <Badge tone="neutral">Inactive</Badge>
                        )}
                      </td>
                      <td data-label="Gate access" style={{ fontSize: 13 }}>
                        <div>{u.gateId || 'No gate ID yet'}</div>
                        <div style={{ fontSize: 12, color: 'var(--text-faint)' }}>
                          {u.gateEnabled && u.gatePinSet ? 'Gate PIN set · enabled' : u.gatePinSet ? 'PIN set · disabled' : 'No gate PIN'}
                        </div>
                        {canManage && (
                          <div style={{ display: 'flex', gap: 6, marginTop: 6, flexWrap: 'wrap' }}>
                            <Button size="sm" variant="ghost" onClick={async () => {
                              const pin = window.prompt(`Set 4-digit gate PIN for ${u.name}`);
                              if (!pin) return;
                              try { await UsersAPI.setGatePin(u._id, pin); toast.success('Gate PIN set'); loadTeam(); }
                              catch (e) { toast.error(e.message || 'Could not set gate PIN'); }
                            }}>Set gate PIN</Button>
                            <Button size="sm" variant="ghost" onClick={async () => {
                              try { await UsersAPI.toggleGate(u._id, !u.gateEnabled); toast.success(u.gateEnabled ? 'Gate access revoked' : 'Gate access enabled'); loadTeam(); }
                              catch (e) { toast.error(e.message || 'Could not update gate access'); }
                            }}>{u.gateEnabled ? 'Revoke gate' : 'Enable gate'}</Button>
                          </div>
                        )}
                      </td>
                      <td data-label="Joined" style={{ fontSize: 13, color: 'var(--text-dim)' }}>
                        {formatDate(u.createdAt)}
                      </td>
                      {canManage && (
                        <td className="cell-actions">
                          <div className="row-actions">
                            {!isOwner && !isSelf && (
                              <Button
                                variant="danger"
                                size="sm"
                                icon={Trash2}
                                title="Remove team member"
                                onClick={() => setDelTarget(u)}
                              />
                            )}
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {showAdd && (
        <AddUserModal onClose={() => setShowAdd(false)} onAdded={loadTeam} />
      )}

      {delTarget && (
        <ConfirmDialog
          title={`Remove ${delTarget.name}?`}
          message={`Are you sure you want to revoke workspace access for ${delTarget.name} (${delTarget.email})?`}
          confirmLabel="Remove User"
          busy={deleting}
          onConfirm={handleDelete}
          onClose={() => !deleting && setDelTarget(null)}
        />
      )}
    </>
  );
}

