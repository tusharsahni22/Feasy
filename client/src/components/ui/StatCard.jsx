const TONES = {
  amber: ['#fbbf24', 'rgba(251,191,36,0.14)'],
  emerald: ['#34d399', 'rgba(52,211,153,0.13)'],
  coral: ['#fb7185', 'rgba(251,113,133,0.13)'],
  violet: ['#a855f7', 'rgba(168,85,247,0.14)'],
  sky: ['#38bdf8', 'rgba(56,189,248,0.13)'],
  indigo: ['#6d7cff', 'rgba(109,124,255,0.13)'],
  teal: ['#2dd4bf', 'rgba(45,212,191,0.13)'],
};

export default function StatCard({ label, value, foot, icon: Icon, tone = 'amber' }) {
  const [c, s] = TONES[tone] || TONES.amber;
  return (
    <div className="stat" style={{ '--tone': c, '--tone-soft': s }}>
      <div className="stat-top">
        <span className="stat-label">{label}</span>
        {Icon && (
          <span className="stat-icon">
            <Icon size={19} />
          </span>
        )}
      </div>
      <div className="stat-value num">{value}</div>
      {foot && <div className="stat-foot">{foot}</div>}
    </div>
  );
}
