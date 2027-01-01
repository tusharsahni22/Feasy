import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from 'recharts';

function AttendanceTip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  return (
    <div
      style={{
        background: 'var(--solid)',
        color: 'var(--text)',
        border: '1px solid var(--border)',
        borderRadius: 14,
        padding: '8px 12px',
        fontSize: 13,
        boxShadow: 'var(--shadow)',
      }}
    >
      <div style={{ color: 'var(--text-dim)', marginBottom: 2 }}>{label}</div>
      <div style={{ fontWeight: 700, color: '#2dd4bf' }}>
        {payload[0].value} check-ins
      </div>
    </div>
  );
}

export default function AttendanceBarChart({ data = [] }) {
  return (
    <div style={{ width: '100%', height: 262 }}>
      <ResponsiveContainer>
        <BarChart data={data} margin={{ top: 12, right: 10, left: -16, bottom: 0 }}>
          <CartesianGrid stroke="var(--border-soft)" strokeDasharray="3 3" vertical={false} />
          <XAxis
            dataKey="day"
            stroke="var(--text-faint)"
            tickLine={false}
            axisLine={false}
            fontSize={12}
            dy={4}
          />
          <YAxis
            stroke="var(--text-faint)"
            tickLine={false}
            axisLine={false}
            fontSize={12}
            allowDecimals={false}
          />
          <Tooltip content={<AttendanceTip />} cursor={{ fill: 'rgba(109,124,255,0.08)' }} />
          <Bar
            dataKey="count"
            fill="#2dd4bf"
            radius={[8, 8, 0, 0]} activeBar={{ fill: '#38bdf8' }}
            maxBarSize={40}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

