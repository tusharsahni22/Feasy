import { useState } from 'react';
import { Check, Lock } from 'lucide-react';
import api from '../api/client.js';
import { useApi } from '../hooks/useApi.js';
import { useAuth } from '../context/AuthContext.jsx';
import { Loading } from '../components/ui/Loader.jsx';
import ErrorState from './ErrorState.jsx';
import { FEATURE_META, waNumber } from '../lib/featureGate.js';
import PlanCompareTable, { differentiators, vsCurrent } from '../components/PlanCompare.jsx';

const money = (n) => `₹${Number(n || 0).toLocaleString('en-IN')}`;
const fmtD = (d) => (d
  ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' })
  : '—');

/** Desktop My Plan: current plan, usage, features, available plans and
 *  payment history — parity with the mobile admin My Plan screen. */
export default function MyPlan() {
  const { user } = useAuth();
  const [billing, setBilling] = useState('monthly');
  const { data: p, loading, error, refetch } = useApi(() => api.get('/tenant/plan').then((r) => r.data), []);

  if (loading && !p) return <Loading label="Loading your plan…" />;
  if (error && !p) {
    return (
      <ErrorState
        title={error?.status === 403 ? 'My Plan is for workspace owners and admins' : 'Plan could not load'}
        error={error}
        onRetry={refetch}
      />
    );
  }
  if (!p) return null;

  const phone = waNumber(p.branding?.contactPhone);
  const usageRow = (label, used, limit) => (
    <div key={label} style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0', borderBottom: '1px solid var(--border-soft)' }}>
      <span style={{ color: 'var(--text-dim)' }}>{label}</span>
      <b>{used.toLocaleString('en-IN')} / {limit == null ? 'Unlimited' : limit.toLocaleString('en-IN')}</b>
    </div>
  );

  return (
    <>

      <div className="grid dash-cols" style={{ marginBottom: 18, alignItems: 'start' }}>
        <div className="card"><div className="card-body">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <div>
              <div style={{ fontSize: 26, fontWeight: 800 }}>{p.planName}</div>
              <div style={{ color: 'var(--text-dim)' }}>
                {money(p.priceMonthly)}/month{p.priceYearly ? ` · ${money(p.priceYearly)}/year` : ''}
              </div>
            </div>
            <span className={`badge ${p.planStatus === 'active' ? 'active' : 'expiring'}`}>{p.planStatus}</span>
          </div>
          <div style={{ marginTop: 14 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0', borderBottom: '1px solid var(--border-soft)' }}>
              <span style={{ color: 'var(--text-dim)' }}>Expires</span>
              <b>{p.planExpiresAt ? `${fmtD(p.planExpiresAt)}${p.daysLeft != null ? ` · ${p.daysLeft} days left` : ''}` : 'No expiry date set'}</b>
            </div>
            {usageRow('Members', p.usage?.members || 0, p.limits?.maxMembers)}
            {usageRow('Staff', p.usage?.staff || 0, p.limits?.maxStaff)}
          </div>
          {(p.domains || []).length > 0 && (
            <div style={{ marginTop: 14, color: 'var(--text-dim)', fontSize: 13.5 }}>
              Domains: {p.domains.map((d) => d.host).join(', ')}
            </div>
          )}
        </div></div>

        <div className="card"><div className="card-body">
          <h3 style={{ marginTop: 0 }}>Features</h3>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px 18px' }}>
            {Object.keys(FEATURE_META).map((key) => {
              const on = Boolean(p.features?.[key]);
              const source = p.featureSources?.[key];
              return (
                <div key={key} style={{ display: 'flex', gap: 8, alignItems: 'flex-start', opacity: on ? 1 : 0.65 }}>
                  {on ? <Check size={16} color="#34d399" /> : <Lock size={15} color="var(--text-faint)" />}
                  <span>
                    {FEATURE_META[key][0]}
                    <span style={{ display: 'block', fontSize: 12, color: 'var(--text-faint)' }}>
                      {source === 'override' ? 'Unlocked by super admin'
                        : on ? 'Included in plan'
                          : `Locked — upgrade to ${p.featureRequiredPlan?.[key]?.name || FEATURE_META[key][1]}`}
                    </span>
                  </span>
                </div>
              );
            })}
          </div>
        </div></div>
      </div>

      <div className="card" style={{ marginBottom: 18 }}><div className="card-body">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
          <h3 style={{ margin: 0 }}>Available plans</h3>
          <div style={{ display: 'flex', gap: 6 }}>
            {['monthly', 'yearly'].map((b) => (
              <button key={b} type="button" className={`btn btn-sm ${billing === b ? 'btn-primary' : 'btn-ghost'}`}
                onClick={() => setBilling(b)}>
                {b === 'monthly' ? 'Monthly' : 'Yearly'}
              </button>
            ))}
          </div>
        </div>
        <div className="grid grid-4" style={{ gap: 14, marginTop: 16 }}>
          {(p.availablePlans || []).map((pl, idx, all) => {
            const curIdx = all.findIndex((x) => x.id === p.plan);
            const isCur = pl.id === p.plan;
            const isUp = idx > curIdx;
            const price = billing === 'yearly' ? (pl.yearlyPrice ?? pl.priceYearly) : (pl.price ?? pl.priceMonthly);
            const msg = `Hi, I want to ${isUp ? 'upgrade' : 'change'} ${p.workspace?.name || 'my workspace'} from ${p.planName} to ${pl.name} (${billing}) plan.`;
            return (
              <div key={pl.id} style={{
                border: `1px solid ${isCur ? '#6d7cff' : 'var(--border)'}`,
                borderRadius: 14, padding: 16,
              }}>
                <div style={{ fontWeight: 800 }}>{pl.name}</div>
                <div style={{ fontSize: 22, fontWeight: 800, margin: '6px 0' }}>
                  {money(price)}<span style={{ fontSize: 13, color: 'var(--text-dim)' }}>/{billing === 'yearly' ? 'year' : 'month'}</span>
                </div>
                <div style={{ fontSize: 13, color: 'var(--text-dim)', lineHeight: 1.6 }}>
                  {pl.limits?.maxMembers == null ? 'Unlimited members' : `${pl.limits.maxMembers.toLocaleString('en-IN')} members`}
                  {' · '}
                  {pl.limits?.maxStaff == null ? 'unlimited staff' : `${pl.limits.maxStaff} staff`}
                </div>
                <div style={{ marginTop: 10, fontSize: 13, lineHeight: 1.7 }}>
                  <b>{idx === 0 ? 'Includes' : `Everything in ${all[idx - 1].name}, plus`}:</b>
                  {differentiators(all, idx).map((f) => <div key={f}>✓ {f}</div>)}
                  {vsCurrent(all, idx, p.plan).length > 0 && (
                    <div style={{ color: '#34d399', marginTop: 6 }}>vs your plan: {vsCurrent(all, idx, p.plan).join(' · ')}</div>
                  )}
                </div>
                {isCur ? (
                  <span className="badge active" style={{ marginTop: 12 }}>Current plan</span>
                ) : phone ? (
                  <a className="btn btn-ghost btn-sm" style={{ marginTop: 12 }}
                    href={`https://wa.me/${phone}?text=${encodeURIComponent(msg)}`}
                    target="_blank" rel="noreferrer">
                    {isUp ? 'Upgrade' : 'Change'} via WhatsApp
                  </a>
                ) : (
                  <div style={{ marginTop: 12, fontSize: 13, color: 'var(--text-faint)' }}>Contact Feasy to change plan.</div>
                )}
              </div>
            );
          })}
        </div>
        <PlanCompareTable plans={p.availablePlans || []} currentId={p.plan} />
      </div></div>

      <div className="card"><div className="card-body">
        <h3 style={{ marginTop: 0 }}>Plan payment history</h3>
        {(p.planPayments || []).length === 0 ? (
          <p style={{ color: 'var(--text-dim)' }}>No payments recorded yet — contact Feasy to renew.</p>
        ) : (
          p.planPayments.map((pay) => (
            <div key={pay.id || `${pay.date}-${pay.amount}`}
              style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '10px 0', borderBottom: '1px solid var(--border-soft)' }}>
              <span>
                <b>{money(pay.amount)}</b>
                <span style={{ color: 'var(--text-dim)' }}>
                  {' '}· {String(pay.method || '').toUpperCase()} · {fmtD(pay.date)}
                  {pay.periodFrom && pay.periodTo ? ` · ${fmtD(pay.periodFrom)} – ${fmtD(pay.periodTo)}` : ''}
                  {pay.note ? ` · ${pay.note}` : ''}
                </span>
              </span>
            </div>
          ))
        )}
        {user?.isSuperAdmin && (
          <p style={{ color: 'var(--text-faint)', fontSize: 13 }}>Super admin: record plan payments from the Super Admin panel.</p>
        )}
      </div></div>
    </>
  );
}
