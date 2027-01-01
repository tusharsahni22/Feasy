import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from 'recharts';

function CountTip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  return (
    <div
      style={{
        background: 'var(--bg-elevated)',
        color: 'var(--text)',
        border: '1px solid var(--border)',
        borderRadius: 10,
        padding: '8px 12px',
        fontSize: 13,
      }}
    >
      <div style={{ color: 'var(--text-dim)', marginBottom: 2 }}>{label}</div>
      <div style={{ fontWeight: 700 }}>
        {payload[0].value} {payload[0].value === 1 ? 'student' : 'students'}
      </div>
    </div>
  );
}

export default function StudentsByClass({ data = [] }) {
  return (
    <div style={{ width: '100%', height: Math.max(220, data.length * 40) }}>
      <ResponsiveContainer>
        <BarChart layout="vertical" data={data} margin={{ top: 0, right: 18, left: 6, bottom: 0 }}>
          <CartesianGrid stroke="var(--border)" horizontal={false} strokeDasharray="3 3" />
          <XAxis
            type="number"
            stroke="var(--text-faint)"
            allowDecimals={false}
            tickLine={false}
            axisLine={false}
            fontSize={12}
          />
          <YAxis
            type="category"
            dataKey="name"
            stroke="var(--text-dim)"
            width={84}
            tickLine={false}
            axisLine={false}
            fontSize={12.5}
          />
          <Tooltip cursor={{ fill: 'rgba(168,85,247,0.08)' }} content={<CountTip />} />
          <Bar dataKey="count" radius={[0, 6, 6, 0]} fill="#a855f7" barSize={16} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
