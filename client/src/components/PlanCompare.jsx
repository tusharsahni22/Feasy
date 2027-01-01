import { FEATURE_META } from '../lib/featureGate.js';

export const planFeatureKeys = (pl) => (Array.isArray(pl?.features)
  ? pl.features.map((x) => (typeof x === 'string' ? x : x.key)).filter(Boolean)
  : Object.entries(pl?.features || {}).filter(([, v]) => v).map(([k]) => k));

export function differentiators(plans, idx) {
  const mine = planFeatureKeys(plans[idx]);
  if (idx === 0) return mine.slice(0, 4).map((k) => FEATURE_META[k]?.[0] || k);
  const prev = new Set(planFeatureKeys(plans[idx - 1]));
  return mine.filter((k) => !prev.has(k)).map((k) => FEATURE_META[k]?.[0] || k);
}

export function vsCurrent(plans, idx, currentId) {
  const cur = plans.find((p) => p.id === currentId || p.key === currentId);
  if (!cur || (plans[idx].id || plans[idx].key) === currentId) return [];
  const curSet = new Set(planFeatureKeys(cur));
  return planFeatureKeys(plans[idx]).filter((k) => !curSet.has(k))
    .map((k) => `+${FEATURE_META[k]?.[0] || k}`);
}

export default function PlanCompareTable({ plans, currentId }) {
  if (!plans?.length) return null;
  const cell = { padding: '8px 10px', textAlign: 'center', borderBottom: '1px solid var(--border-soft, rgba(127,127,160,.18))', whiteSpace: 'nowrap' };
  return (
    <div style={{ overflowX: 'auto', marginTop: 18 }}>
      <h3 style={{ margin: '0 0 10px' }}>Compare plans</h3>
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13.5, minWidth: 560 }}>
        <thead>
          <tr>
            <th style={{ ...cell, textAlign: 'left' }}>Feature</th>
            {plans.map((pl) => {
              const id = pl.id || pl.key;
              return (
                <th key={id} style={{ ...cell, color: id === currentId ? '#6d7cff' : undefined }}>
                  {pl.name}{id === currentId ? ' · current' : ''}
                </th>
              );
            })}
          </tr>
          <tr>
            <td style={{ ...cell, textAlign: 'left', opacity: .75 }}>Members / staff</td>
            {plans.map((pl) => (
              <td key={pl.id || pl.key} style={cell}>
                {pl.limits?.maxMembers == null ? 'Unlimited' : pl.limits.maxMembers.toLocaleString('en-IN')}
                {' / '}
                {pl.limits?.maxStaff == null ? 'unlimited' : pl.limits.maxStaff}
              </td>
            ))}
          </tr>
        </thead>
        <tbody>
          {Object.entries(FEATURE_META).map(([key, [label]]) => (
            <tr key={key}>
              <td style={{ ...cell, textAlign: 'left' }}>{label}</td>
              {plans.map((pl) => {
                const on = planFeatureKeys(pl).includes(key);
                return (
                  <td key={pl.id || pl.key} style={{ ...cell, color: on ? '#34d399' : 'var(--text-faint, #8a93a8)' }}
                    aria-label={`${label} ${on ? 'included' : 'not included'} in ${pl.name}`}>
                    {on ? '✓' : '🔒'}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
