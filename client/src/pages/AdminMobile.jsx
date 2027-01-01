/* Feasy admin mobile UI — pixel-perfect port of the approved prototype
   (feasy-admin-mobile-ui.html), wired to the real staff APIs. Styles live
   in AdminMobile.css, scoped under .aapp like the member app's .mapp. */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../api/client.js';
import PlanCompareTable, { differentiators, vsCurrent } from '../components/PlanCompare.jsx';
import {
  StudentsAPI, ClassesAPI, SubjectsAPI, PaymentsAPI, DashboardAPI,
  RemindersAPI, SettingsAPI, WorkspacesAPI, UsersAPI, AuditLogsAPI,
  AttendanceAPI, DiscountsAPI, DietAPI, MemberPinAPI,
} from '../api/endpoints.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useSettings } from '../context/SettingsContext.jsx';
import { MAIN_ORIGIN } from '../lib/host.js';
import { PLAN_LABELS, PLAN_OPTIONS, PAYMENT_TAGS } from '../lib/constants.js';
import { money as moneyFmt, moneyShort, initials, symbolFor, feeMonthOptions, formatMonthKey } from '../lib/format.js';
import MemberHistory from '../components/students/MemberHistory.jsx';
import PaymentTagPill from '../components/students/PaymentTagPill.jsx';
import './AdminMobile.css';

/* Prototype icon set, verbatim paths (24x24, stroke 1.9). */

// Styled A4 colour poster PDF (canvas -> JPEG -> minimal PDF, no deps)
async function downloadPosterPdf(qrSrc, name) {
  const W = 1240, H = 1754;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(W/2, 0, 100, W/2, 500, 1400);
  g.addColorStop(0, '#23265e'); g.addColorStop(.45, '#1a1c3f'); g.addColorStop(1, '#0a0d1c');
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  x.strokeStyle = 'rgba(240,161,60,.55)'; x.lineWidth = 6;
  x.beginPath(); x.roundRect(36, 36, W-72, H-72, 48); x.stroke();
  x.textAlign = 'center';
  const badge = 'MEMBER CHECK-IN';
  x.font = '800 34px Inter, system-ui, sans-serif';
  const bw = x.measureText(badge).width + 72;
  const bg = x.createLinearGradient(W/2-bw/2, 0, W/2+bw/2, 0);
  bg.addColorStop(0, '#f5b45c'); bg.addColorStop(1, '#d9821e');
  x.fillStyle = bg; x.beginPath(); x.roundRect(W/2-bw/2, 130, bw, 72, 36); x.fill();
  x.fillStyle = '#1d1d1f'; x.fillText(badge, W/2, 179);
  x.fillStyle = '#ffffff'; x.font = '800 84px Inter, -apple-system, system-ui, sans-serif';
  const words = String(name || 'Gym').split(' '); let line = '', lines = [];
  for (const w of words) { if (x.measureText(line + ' ' + w).width > W-220 && line) { lines.push(line); line = w; } else line = line ? line + ' ' + w : w; }
  lines.push(line);
  lines.slice(0,2).forEach((l,i) => x.fillText(l, W/2, 320 + i*96));
  const qrY = 320 + Math.min(lines.length,2)*96 + 40, qrS = 760, qrX = (W-qrS)/2;
  x.fillStyle = '#ffffff'; x.beginPath(); x.roundRect(qrX-44, qrY-44, qrS+88, qrS+88, 44); x.fill();
  const img = new Image();
  await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = qrSrc; });
  x.drawImage(img, qrX, qrY, qrS, qrS);
  x.fillStyle = '#f5b45c'; x.font = '800 92px Inter, -apple-system, system-ui, sans-serif';
  x.fillText('Scan to check in', W/2, qrY + qrS + 190);
  x.fillStyle = 'rgba(255,255,255,.75)'; x.font = '500 40px Inter, system-ui, sans-serif';
  x.fillText('Open the member app \u2192 Scan QR', W/2, qrY + qrS + 262);
  x.fillText('Point at this code \u00b7 location confirms you are here', W/2, qrY + qrS + 322);
  const jpeg = await new Promise(r => c.toBlob(r, 'image/jpeg', .92));
  const buf = new Uint8Array(await jpeg.arrayBuffer());
  const enc = new TextEncoder(); const parts = []; let len = 0;
  const push = (d) => { const b = typeof d === 'string' ? enc.encode(d) : d; parts.push(b); len += b.length; };
  const offsets = [];
  push('%PDF-1.4\n');
  const obj = (n, body) => { offsets[n] = len; push(n + ' 0 obj\n'); if (typeof body === 'function') body(); else push(body); push('\nendobj\n'); };
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  obj(2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
  obj(3, '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /XObject << /Im1 4 0 R >> >> /Contents 5 0 R >>');
  obj(4, () => { push('<< /Type /XObject /Subtype /Image /Width ' + W + ' /Height ' + H + ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + buf.length + ' >>\nstream\n'); push(buf); push('\nendstream'); });
  const content = 'q 595 0 0 842 0 0 cm /Im1 Do Q';
  obj(5, '<< /Length ' + content.length + ' >>\nstream\n' + content + '\nendstream');
  const xref = len;
  push('xref\n0 6\n0000000000 65535 f \n');
  for (let i = 1; i <= 5; i++) push(String(offsets[i]).padStart(10, '0') + ' 00000 n \n');
  push('trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF');
  const url = URL.createObjectURL(new Blob(parts, { type: 'application/pdf' }));
  const a = document.createElement('a'); a.href = url;
  a.download = String(name || 'gym').toLowerCase().replace(/[^a-z0-9]+/g, '-') + '-checkin-poster.pdf';
  a.click(); setTimeout(() => URL.revokeObjectURL(url), 4000);
}


// Growth line graph: collection + new members, monthly/quarterly/half-yearly/annual (IST buckets)
function GrowthChart({ payments, students, currency }) {
  const [period, setPeriod] = useState('monthly');
  const ist = (d) => new Date(new Date(d).toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));
  const now = ist(new Date());
  const buckets = [];
  const MON = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  if (period === 'monthly') for (let i = 11; i >= 0; i--) { const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    buckets.push({ label: MON[d.getMonth()], test: (x) => x.getFullYear() === d.getFullYear() && x.getMonth() === d.getMonth() }); }
  if (period === 'quarterly') for (let i = 7; i >= 0; i--) { const base = new Date(now.getFullYear(), Math.floor(now.getMonth()/3)*3 - i*3, 1);
    buckets.push({ label: 'Q' + (Math.floor(base.getMonth()/3)+1) + ' ' + String(base.getFullYear()).slice(2),
      test: (x) => x.getFullYear() === base.getFullYear() && Math.floor(x.getMonth()/3) === Math.floor(base.getMonth()/3) }); }
  if (period === 'half') for (let i = 5; i >= 0; i--) { const base = new Date(now.getFullYear(), (now.getMonth() < 6 ? 0 : 6) - i*6, 1);
    buckets.push({ label: (base.getMonth() < 6 ? 'Jan–Jun ' : 'Jul–Dec ') + String(base.getFullYear()).slice(2),
      test: (x) => x.getFullYear() === base.getFullYear() && (x.getMonth() < 6) === (base.getMonth() < 6) }); }
  if (period === 'annual') for (let i = 4; i >= 0; i--) { const y = now.getFullYear() - i;
    buckets.push({ label: String(y), test: (x) => x.getFullYear() === y }); }
  for (const b of buckets) {
    b.collection = payments.filter(p => p.paidAt && b.test(ist(p.paidAt))).reduce((s,p) => s + (p.amount || 0), 0);
    b.members = students.filter(s => (s.createdAt || s.startDate) && b.test(ist(s.createdAt || s.startDate))).length;
  }
  const W = 640, H = 240, PX = 34, PY = 26;
  const line = (key) => { const max = Math.max(1, ...buckets.map(b => b[key]));
    return buckets.map((b,i) => [PX + i*(W-2*PX)/Math.max(1,buckets.length-1), H-PY-(b[key]/max)*(H-2*PY-14)]); };
  const coll = line('collection'), mem = line('members');
  const path = (pts) => pts.map((p,i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' ');
  const area = path(coll) + ' L' + coll[coll.length-1][0] + ' ' + (H-PY) + ' L' + coll[0][0] + ' ' + (H-PY) + ' Z';
  const delta = (key) => { const a = buckets[buckets.length-2]?.[key] || 0, b = buckets[buckets.length-1]?.[key] || 0;
    if (!a) return b ? '▲ new' : '—'; const pct = Math.round(((b-a)/a)*100); return (pct >= 0 ? '▲ ' : '▼ ') + Math.abs(pct) + '%'; };
  const up = (key) => (buckets[buckets.length-1]?.[key] || 0) >= (buckets[buckets.length-2]?.[key] || 0);
  return (
    <div className="growth">
      <div className="growth-head">
        <div><b>Growth</b><span>Collection & new members</span></div>
        <div className="growth-deltas">
          <span className={up('collection') ? 'up' : 'down'}>Collection {delta('collection')}</span>
          <span className={up('members') ? 'up' : 'down'}>Members {delta('members')}</span>
        </div>
      </div>
      <div className="chips growth-chips">
        {[['monthly','Monthly'],['quarterly','Quarterly'],['half','Half-yearly'],['annual','Annual']].map(([k,l]) => (
          <button key={k} type="button" className={`chip ${period === k ? 'on' : ''}`} onClick={() => setPeriod(k)}>{l}</button>
        ))}
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="growth-svg" role="img" aria-label="Growth line graph">
        {[0.25,0.5,0.75,1].map(f => <line key={f} x1={PX} x2={W-PX} y1={H-PY-f*(H-2*PY-14)} y2={H-PY-f*(H-2*PY-14)} className="growth-grid" />)}
        <path d={area} className="growth-area" />
        <path d={path(coll)} className="growth-line coll" />
        <path d={path(mem)} className="growth-line mem" />
        {coll.map((p,i) => <circle key={'c'+i} cx={p[0]} cy={p[1]} r={i === coll.length-1 ? 6 : 4} className="growth-dot coll" />)}
        {mem.map((p,i) => <circle key={'m'+i} cx={p[0]} cy={p[1]} r={i === mem.length-1 ? 6 : 4} className="growth-dot mem" />)}
        {buckets.map((b,i) => (buckets.length <= 8 || i % 2 === 0 || i === buckets.length-1) &&
          <text key={i} x={PX + i*(W-2*PX)/Math.max(1,buckets.length-1)} y={H-4} className="growth-x">{b.label}</text>)}
      </svg>
      <div className="growth-legend">
        <span><i className="dot coll" />Collection {moneyShort(buckets[buckets.length-1]?.collection || 0, currency)}</span>
        <span><i className="dot mem" />New members {buckets[buckets.length-1]?.members || 0}</span>
      </div>
    </div>
  );
}

const ICONS = {
  home: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/><path d="M9.5 21v-6h5v6"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.4 3.4-5 6.5-5s5.7 1.6 6.5 5"/><path d="M16 5.2a3.5 3.5 0 0 1 0 5.9M18.5 15.4c1.6.7 2.7 2.2 3 4.6"/>',
  card: '<rect x="2.5" y="5" width="19" height="14" rx="3"/><path d="M2.5 10h19"/>',
  grid: '<rect x="3.5" y="3.5" width="7" height="7" rx="2"/><rect x="13.5" y="3.5" width="7" height="7" rx="2"/><rect x="3.5" y="13.5" width="7" height="7" rx="2"/><rect x="13.5" y="13.5" width="7" height="7" rx="2"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  bell: '<path d="M6 9.5a6 6 0 1 1 12 0c0 4 1.5 5.5 1.5 5.5h-15S6 13.5 6 9.5"/><path d="M10 19a2.2 2.2 0 0 0 4 0"/>',
  check: '<circle cx="12" cy="12" r="9"/><path d="m8.5 12.2 2.4 2.4 4.6-5"/>',
  alert: '<path d="M12 3.5 22 20H2Z"/><path d="M12 10v4.5M12 17.4v.1"/>',
  userplus: '<circle cx="10" cy="8" r="3.5"/><path d="M3.5 20c.8-3.4 3.4-5 6.5-5 1.8 0 3.4.6 4.6 1.7"/><path d="M18.5 14v6M15.5 17h6"/>',
  wallet: '<rect x="3" y="6" width="18" height="13" rx="3"/><path d="M3 10h18M16.5 15h.1"/>',
  scan: '<path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3"/><path d="M4 12h16"/>',
  inbox: '<path d="M3.5 13.5 6 4h12l2.5 9.5V19a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 19Z"/><path d="M3.5 13.5H9l1.2 2h3.6l1.2-2h5.5"/>',
  qr: '<rect x="3.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.5"/><path d="M13.5 13.5h3v3h-3zM20.5 17.5v3h-3M17 20.5h.1"/>',
  chev: '<path d="m9 5 7 7-7 7"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20.5 20.5-4.8-4.8"/>',
  eye: '<path d="M2.5 12S6 5 12 5s9.5 7 9.5 7-3.5 7-9.5 7-9.5-7-9.5-7Z"/><circle cx="12" cy="12" r="3"/>',
  eyeoff: '<path d="M4 4l16 16"/><path d="M9.9 5.2A9.6 9.6 0 0 1 12 5c6 0 9.5 7 9.5 7a17 17 0 0 1-3.2 3.9M6 8A16.4 16.4 0 0 0 2.5 12S6 19 12 19c1.4 0 2.7-.4 3.8-1"/>',
  phone: '<path d="M5 3.5h4l1.5 5L8 10.5a12.5 12.5 0 0 0 5.5 5.5l2-2.5 5 1.5v4a2 2 0 0 1-2.2 2A17.5 17.5 0 0 1 3 5.7 2 2 0 0 1 5 3.5Z"/>',
  msg: '<path d="M21 12a8.5 8.5 0 1 1-4.2-7.3L21 3.5l-1 4A8.4 8.4 0 0 1 21 12Z"/><path d="M8.5 10.5c.5 2.5 2.5 4.5 5 5l1.5-1.5 2.5 1"/>',
  lock: '<rect x="5" y="10.5" width="14" height="9.5" rx="2.5"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/><circle cx="12" cy="15.2" r="1.4"/>',
  tag: '<path d="M3.5 3.5H12L20.5 12a2 2 0 0 1 0 2.8l-5.7 5.7a2 2 0 0 1-2.8 0L3.5 12Z"/><circle cx="8" cy="8" r="1.6"/>',
  bowl: '<path d="M3.5 12h17a8.5 8.5 0 0 1-17 0Z"/><path d="M8 8.5c0-1.8 1.5-2 1.5-3.7M13 8.5c0-1.8 1.5-2 1.5-3.7"/>',
  send: '<path d="M21 3 10.5 13.5M21 3l-6.8 18-3.7-7.5L3 9.8Z"/>',
  shield: '<path d="M12 3 5 5.5v5.7c0 4.6 3 7.7 7 9.3 4-1.6 7-4.7 7-9.3V5.5Z"/><path d="m9 11.8 2.2 2.2 4-4.3"/>',
  building: '<rect x="5" y="3.5" width="14" height="17" rx="2"/><path d="M9 8h2M13 8h2M9 12h2M13 12h2M10 20.5v-3.5h4v3.5"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.7 2.6 4 5.6 4 9s-1.3 6.4-4 9c-2.7-2.6-4-5.6-4-9s1.3-6.4 4-9Z"/>',
  list: '<path d="M9 6h11M9 12h11M9 18h11"/><path d="M4 6h.1M4 12h.1M4 18h.1"/>',
  gear: '<circle cx="12" cy="12" r="3.2"/><path d="M12 2.8v3M12 18.2v3M2.8 12h3M18.2 12h3M5.5 5.5l2.1 2.1M16.4 16.4l2.1 2.1M18.5 5.5l-2.1 2.1M7.6 16.4l-2.1 2.1"/>',
  cal: '<rect x="3.5" y="5" width="17" height="16" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  chart: '<path d="M4 20.5h16.5"/><path d="M7 20v-6M12 20V7M17 20v-9"/>',
  pin: '<path d="M12 21.5S5 15.8 5 10a7 7 0 0 1 14 0c0 5.8-7 11.5-7 11.5Z"/><circle cx="12" cy="10" r="2.6"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>',
  trash: '<path d="M4 7h16M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13"/><path d="M10 11v5M14 11v5"/>',
  back: '<path d="m14.5 5-7 7 7 7"/>',
  refresh: '<path d="M20 12a8 8 0 1 1-2.3-5.6M20 3.5v4h-4"/>',
  device: '<rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M11 18.5h2"/>',
  edit: '<path d="M16.5 4.5a2.1 2.1 0 0 1 3 3L8 19l-4 1 1-4Z"/><path d="m14.5 6.5 3 3"/>',
};
function Ic({ n, s = 22 }) {
  return (
    <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: ICONS[n] || '' }} />
  );
}

const ACCENTS = ['a-amber', 'a-violet', 'a-sky', 'a-green', 'a-coral'];
const accentFor = (i) => ACCENTS[Math.abs(i || 0) % 5];
const digits = (v) => String(v || '').replace(/\D/g, '');
const waNumber = (phone) => {
  const d = digits(phone);
  return d.length === 10 ? `91${d}` : d;
};
const memberIdOf = (s) => s?.barcode || (s?._id ? `#${String(s._id).slice(-6).toUpperCase()}` : '—');
const planNameOf = (s) => s?.classPlan?.name || PLAN_LABELS[s?.plan] || s?.plan || '—';
function statusOf(s) {
  if (!s) return 'Active';
  if (s.subscriptionStatus === 'expired' || (s.remainingDays != null && s.remainingDays < 0)) return 'Expired';
  if (s.subscriptionStatus === 'paused') return 'Paused';
  if (s.subscriptionStatus === 'inactive' || s.status === 'inactive') return 'Inactive';
  if (s.subscriptionStatus === 'expiring') return 'Expiring';
  return 'Active';
}
function pillClass(label) {
  if (label === 'Active' || label === 'Live' || label === 'Cleared' || label === 'Done' || label === 'Joined' || label === 'Current' || label === 'Converted') return 'p-green';
  if (label === 'Expired' || label === 'Inactive' || String(label).includes('overdue')) return 'p-coral';
  if (label === 'Due today') return 'p-amber';
  if (label === 'Dues' || label === 'Expiring' || label === 'New' || label === 'Due' || label === 'Trial' || label === 'Owner') return 'p-amber';
  if (label === 'Simulated') return 'p-coral';
  if (label === 'Paused' || label === 'Called' || label === 'Contacted' || label === 'Scheduled' || label === 'In gym' || label === 'Admin') return 'p-sky';
  return 'p-violet';
}
const Pill = ({ children }) => <span className={`pill ${pillClass(children)}`}>{children}</span>;
/* All AdminMobile dates/times are Asia/Kolkata (IST), matching the server,
   regardless of the phone's timezone. Never use device-local getters here. */
const IST = 'Asia/Kolkata';
const istFmt = new Intl.DateTimeFormat('en-GB', {
  timeZone: IST, year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
});
function istParts(ts) {
  const parts = {};
  for (const part of istFmt.formatToParts(new Date(ts))) parts[part.type] = part.value;
  return {
    year: Number(parts.year), month: Number(parts.month), day: Number(parts.day),
    hour: Number(parts.hour) % 24, minute: Number(parts.minute), second: Number(parts.second),
  };
}
const pad2 = (n) => String(n).padStart(2, '0');
const istDateStr = (ts) => {
  if (!ts) return '';
  const p = istParts(ts);
  return `${p.year}-${pad2(p.month)}-${pad2(p.day)}`;
};
const todayStr = () => istDateStr(Date.now());
const monthKeyOf = (d) => istDateStr(d).slice(0, 7);
const istMonthName = () => new Date().toLocaleDateString('en-IN', { timeZone: IST, month: 'long' });
const istHour = () => istParts(Date.now()).hour;
const fmtD = (ts) => (ts
  ? new Date(ts).toLocaleDateString('en-IN', { timeZone: IST, day: 'numeric', month: 'short', year: 'numeric' })
  : '—');
const timeOf = (ts) => (ts
  ? new Date(ts).toLocaleTimeString('en-IN', { timeZone: IST, hour: 'numeric', minute: '2-digit' })
  : '—');
const fmtDT = (ts) => (ts ? `${fmtD(ts)}, ${timeOf(ts)}` : '—');
function relDay(ts) {
  if (!ts) return '—';
  const day = istDateStr(ts);
  if (day === todayStr()) return `Today, ${timeOf(ts)}`;
  if (day === istDateStr(Date.now() - 864e5)) return 'Yesterday';
  return fmtD(ts);
}
function countdown(ts) {
  const diff = new Date(ts).getTime() - Date.now();
  if (diff <= 0) return 'Expired';
  if (diff < 36e5) return `Auto-deletes in ${Math.max(1, Math.round(diff / 6e4))} min`;
  if (diff < 864e5) return `Auto-deletes in ${Math.round(diff / 36e5)} hrs`;
  const d = Math.floor(diff / 864e5);
  return `Auto-deletes in ${d}${d === 1 ? ' day' : ' days'}`;
}
/* Add calendar months to a YYYY-MM-DD date (IST calendar, day clamped). */
function addMonthsToDateStr(dateStr, months) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr || '');
  if (!m) return '';
  const total = Number(m[1]) * 12 + (Number(m[2]) - 1) + months;
  const year = Math.floor(total / 12);
  const month = (total % 12) + 1;
  const maxDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return `${year}-${pad2(month)}-${pad2(Math.min(Number(m[3]), maxDay))}`;
}
const PLAN_MONTHS = Object.fromEntries(PLAN_OPTIONS.map((pp) => [pp.value, pp.months]));
/* Normalise an Indian phone query: strip +91 / 91 / leading 0 prefixes. */
function normalizePhoneQuery(q) {
  const d = digits(q);
  if (d.length === 12 && d.startsWith('91')) return d.slice(2);
  if (d.length === 11 && d.startsWith('0')) return d.slice(1);
  return d;
}
const isPhoneLike = (q) => /^[+\d][\d\s-]*$/.test(String(q || '').trim()) && digits(q).length >= 4;
const phoneMatches = (phone, q) => {
  const needle = normalizePhoneQuery(q);
  return needle.length >= 3 && normalizePhoneQuery(phone).includes(needle);
};
const newIdempotencyKey = () => (window.crypto?.randomUUID
  ? window.crypto.randomUUID()
  : `pay-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`);
const cap = (v) => (v ? v.charAt(0).toUpperCase() + v.slice(1) : '—');
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const daysUntilStr = (dateStr) => {
  if (!dateStr) return null;
  const ms = Date.parse(`${String(dateStr).slice(0, 10)}T00:00:00Z`)
    - Date.parse(`${todayStr()}T00:00:00Z`);
  return Number.isFinite(ms) ? Math.round(ms / 864e5) : null;
};
const dueInLabel = (dateStr) => {
  const d = daysUntilStr(dateStr);
  if (d == null) return '';
  if (d < 0) return `${plural(-d, 'day', 'days')} overdue`;
  if (d === 0) return 'Due today';
  if (d === 1) return 'Due tomorrow';
  return `Due in ${d} days`;
};
/* Days a due amount has been owed: server duesOverdueDays (IST today
   minus due/since date) when present, else derived from nextDue.date.
   Due date itself = 0 ("Due today"), next day = 1. */
const overdueDaysOf = (s) => {
  if (s?.duesOverdueDays != null) return Math.max(0, s.duesOverdueDays);
  const d = s?.nextDue?.daysUntil ?? daysUntilStr(s?.nextDue?.date);
  return d == null ? null : Math.max(0, -d);
};
const overdueLabelOf = (s) => {
  if (s?.duesOverdueLabel) return s.duesOverdueLabel;
  const d = overdueDaysOf(s);
  if (d == null) return '';
  return d === 0 ? 'Due today' : `${plural(d, 'day', 'days')} overdue`;
};
const errMsg = (e, fallback) => e?.message || fallback;

/* ---------------- PWA: manifest, SW, install prompt (admin host only) ---------------- */
const ADMIN_INSTALL_DISMISS_KEY = 'feasy_admin_install_dismissed';
let adminSwRegistered = false;
function isAdminPwaHost() {
  const h = window.location.hostname;
  return h.split('.')[0].endsWith('-admin') || h.split('.')[0] === 'admin' || h === 'localhost';
}
function setupAdminPwa() {
  if (!isAdminPwaHost()) return;
  // Manifest + iOS standalone meta, injected here so landing/member
  // pages never become installable as the admin app.
  if (!document.querySelector('link[rel="manifest"]')) {
    const link = document.createElement('link');
    link.rel = 'manifest';
    link.href = '/admin-manifest.webmanifest';
    document.head.appendChild(link);
  }
  const metas = [
    ['apple-mobile-web-app-capable', 'yes'],
    ['mobile-web-app-capable', 'yes'],
    ['apple-mobile-web-app-title', 'TIC Admin'],
    ['apple-mobile-web-app-status-bar-style', 'black-translucent'],
    ['theme-color', '#0a0d1c'],
  ];
  for (const [name, content] of metas) {
    let meta = document.querySelector(`meta[name="${name}"]`);
    if (!meta) { meta = document.createElement('meta'); meta.name = name; document.head.appendChild(meta); }
    meta.setAttribute('content', content);
  }
  document.title = 'TIC Admin';
  for (const [rel, href] of [['icon', '/icons/admin-a6.svg'], ['apple-touch-icon', '/icons/admin-a6-180.png']]) {
    let link = document.querySelector(`link[rel="${rel}"]`);
    if (!link) { link = document.createElement('link'); link.rel = rel; document.head.appendChild(link); }
    link.type = 'image/svg+xml'; link.href = href;
  }
  // Zoom lock like member PWA (restored never — admin host only).
  const vp = document.querySelector('meta[name="viewport"]');
  if (vp) vp.setAttribute('content', 'width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover');
  const prevent = (e) => e.preventDefault();
  document.addEventListener('gesturestart', prevent);
  document.addEventListener('gesturechange', prevent);
  if (adminSwRegistered || !('serviceWorker' in navigator)) return;
  adminSwRegistered = true;
  navigator.serviceWorker.register('/admin-sw.js', { scope: '/' }).then((reg) => {
    // A worker may already be waiting from a previous visit — surface it
    // instead of stranding the user on the old version.
    if (reg.waiting && navigator.serviceWorker.controller) {
      window.dispatchEvent(new CustomEvent('feasy-admin-sw-update', { detail: { worker: reg.waiting } }));
    }
    reg.update().catch(() => {});
    reg.addEventListener('updatefound', () => {
      const worker = reg.installing;
      if (!worker) return;
      worker.addEventListener('statechange', () => {
        if (worker.state === 'installed' && navigator.serviceWorker.controller) {
          window.dispatchEvent(new CustomEvent('feasy-admin-sw-update', { detail: { worker } }));
        }
      });
    });
  }).catch(() => { /* PWA is progressive enhancement */ });
}
const isIOSDevice = () => /iphone|ipad|ipod/i.test(navigator.userAgent)
  || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isStandaloneApp = () => window.matchMedia('(display-mode: standalone)').matches
  || window.navigator.standalone;

function AdminInstallHint() {
  const [promptEvent, setPromptEvent] = useState(null);
  const [hidden, setHidden] = useState(() => {
    try {
      const dismissedAt = Number(localStorage.getItem(ADMIN_INSTALL_DISMISS_KEY));
      const recentlyDismissed = dismissedAt > 0 && Date.now() - dismissedAt < 7 * 864e5;
      return recentlyDismissed || isStandaloneApp();
    } catch { return true; }
  });
  useEffect(() => {
    const handler = (e) => { e.preventDefault(); setPromptEvent(e); };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);
  if (hidden || (!promptEvent && !isIOSDevice())) return null;
  return (
    <button type="button" className="install-hint"
      onClick={async () => {
        if (promptEvent) {
          promptEvent.prompt();
          await promptEvent.userChoice.catch(() => {});
        }
        try { localStorage.setItem(ADMIN_INSTALL_DISMISS_KEY, String(Date.now())); } catch { /* ignore */ }
        setHidden(true);
      }}>
      <span className="ini a-amber"><Ic n="device" /></span>
      <span className="grow">
        <b>Install TIC Admin on your home screen</b>
        <span>{promptEvent
          ? 'Opens like an app — members, fees and attendance one tap away.'
          : 'On iPhone: tap Share, then "Add to Home Screen". Opens like an app, no app store needed.'}</span>
      </span>
      <Ic n="chev" s={18} />
    </button>
  );
}

/* Tab/sub-screen state lives in the URL hash (#/members, #/more/enquiries)
   so refresh restores the screen and the back button navigates in-app. */
const ADMIN_TABS = ['home', 'members', 'payments', 'more'];
const ADMIN_SUBS = ['notices', 'enquiries', 'deskqr', 'attendance', 'plans', 'discounts',
  'diet', 'reminders', 'team', 'gatepass', 'workspaces', 'landing', 'audit', 'settings', 'reports', 'myplan'];
function parseAdminHash() {
  const parts = window.location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  if (parts[0] === 'more' && ADMIN_SUBS.includes(parts[1])) return { tab: 'more', sub: parts[1] };
  if (ADMIN_TABS.includes(parts[0])) return { tab: parts[0], sub: null };
  return { tab: 'home', sub: null };
}

function GateQr({ payload }) {
  const [src, setSrc] = useState('');
  useEffect(() => {
    let alive = true;
    import('qrcode').then((m) => m.default.toDataURL(payload, { width: 220, margin: 1 }))
      .then((url) => { if (alive) setSrc(url); }).catch(() => {});
    return () => { alive = false; };
  }, [payload]);
  return src
    ? <img src={src} alt="Staff gate QR" width={220} height={220} style={{ background: '#fff', borderRadius: 16, padding: 8 }} />
    : <p className="small muted">Loading QR…</p>;
}

export default function AdminMobile() {
  const navigate = useNavigate();
  const { user, tenant, loading: authLoading, isAuthenticated, login, logout } = useAuth();
  const { settings, refresh: refreshSettings, currency } = useSettings();
  const money = useCallback((a) => moneyFmt(a, currency), [currency]);
  const curSym = symbolFor(currency).trim();
  /* Never show a previous tenant's name on the login screen after logout:
     settings context may still hold it, so only trust it while signed in. */
  const gymName = tenant?.name || (isAuthenticated ? settings?.instituteName : null) || 'Feasy workspace';
  const isSuperAdmin = Boolean(user?.isSuperAdmin);
  /* Role gating mirrors the server requireRoles matrix (superadmin bypasses). */
  const role = user?.role || '';
  const can = (...roles) => isSuperAdmin || roles.includes(role);
  const canWriteMembers = can('owner', 'admin', 'staff');
  const canCollect = can('owner', 'admin', 'accountant', 'staff');
  const canEnquiries = can('owner', 'admin', 'staff');
  const canNotices = can('owner', 'admin', 'staff');
  const canAttendance = can('owner', 'admin', 'staff');
  const canOwnerAdmin = can('owner', 'admin');
  const canDiet = can('owner', 'admin', 'staff');
  const canRemind = can('owner', 'admin', 'staff');
  /* Plan feature gating: plan features on by default, super-admin may
     unlock out-of-plan features; locked modules show upgrade sheet. */
  const SUB_FEATURE = {
    enquiries: ['enquiries', 'Enquiries', 'Growth'], notices: ['notices', 'Notices', 'Growth'],
    deskqr: ['qrAttendance', 'QR attendance', 'Growth'], discounts: ['discounts', 'Discounts', 'Pro'],
    diet: ['diet', 'Diet plans', 'Pro'], reminders: ['reminders', 'Reminders', 'Pro'],
    landing: ['landing', 'Landing page', 'Starter'], audit: ['audit', 'Audit logs', 'Pro'],
    reports: ['reports', 'Reports', 'Growth'],
  };
  const lockedSub = (key) => {
    const meta = SUB_FEATURE[key];
    if (!meta || isSuperAdmin || !tenant?.features) return null;
    return tenant.features[meta[0]] ? null : meta;
  };
  const readOnlyNote = (what) => (
    <p className="small muted" style={{ lineHeight: 1.6, margin: '12px 2px' }}>
      Your {role || 'staff'} role can view {what} but not change them.
    </p>
  );

  const [tab, setTab] = useState(() => parseAdminHash().tab);
  const [planBilling, setPlanBilling] = useState('monthly');
  /* Appearance theme: switched only in Settings > Appearance, persisted. */
  const [theme, setTheme] = useState(() => { try { return localStorage.getItem('feasy-admin-theme') || 'dark'; } catch { return 'dark'; } });
  useEffect(() => { try { localStorage.setItem('feasy-admin-theme', theme); } catch { /* private mode */ } }, [theme]);
  const [sub, setSub] = useState(() => parseAdminHash().sub);
  const [sheet, setSheet] = useState(null);
  const [memberHistory, setMemberHistory] = useState({ id: '', data: null, loading: false, error: '' });
  useEffect(() => {
    if (sheet?.kind !== 'member' || !sheet.student?._id) return undefined;
    const id = String(sheet.student._id);
    let live = true;
    setMemberHistory({ id, data: null, loading: true, error: '' });
    StudentsAPI.history(id)
      .then((data) => { if (live) setMemberHistory({ id, data, loading: false, error: '' }); })
      .catch((e) => { if (live) setMemberHistory({ id, data: null, loading: false, error: errMsg(e, 'History could not load') }); });
    return () => { live = false; };
  }, [sheet?.kind, sheet?.student?._id]);
  const sheetLockedRef = useRef(false);
  const sheetRef = useRef(null);
  const sheetDragRef = useRef(null);
  const [toastState, setToastState] = useState({ msg: '', type: 'ok' });
  const toastTimer = useRef(null);
  const toast = useCallback((msg, type = 'ok') => {
    setToastState({ msg, type });
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToastState({ msg: '', type: 'ok' }), 3600);
  }, []);
  const toastErr = useCallback((msg) => toast(msg, 'error'), [toast]);
  /* Confirm dialog for destructive / bulk actions. */
  const [confirmDlg, setConfirmDlg] = useState(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const askConfirm = useCallback((opts) => setConfirmDlg(opts), []);
  const scrollTop = () => window.scrollTo({ top: 0, behavior: 'auto' });
  const go = (name) => {
    setSub(null); setTab(name); scrollTop();
    if (parseAdminHash().tab !== name || parseAdminHash().sub) window.location.hash = `#/${name}`;
  };
  const openSub = (key) => {
    const locked = lockedSub(key);
    if (locked) { setSheet({ kind: 'upgrade', feature: locked[0], label: locked[1], plan: locked[2] }); return; }
    setSub(key); setTab('more'); scrollTop();
    if (parseAdminHash().sub !== key) window.location.hash = `#/more/${key}`;
  };
  useEffect(() => {
    const onHash = () => {
      const next = parseAdminHash();
      setTab(next.tab); setSub(next.sub); scrollTop();
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  const closeSheet = useCallback(() => {
    if (sheetLockedRef.current) return; // busy sheet (e.g. recording fee) is not dismissible
    setSheet(null);
  }, []);
  const forceCloseSheet = useCallback(() => { sheetLockedRef.current = false; setSheet(null); }, []);
  /* Swipe-down-to-close, shared by sheet grab zone + member profile header. */
  const sheetDragHandlers = {
    onTouchStart: (e) => { sheetDragRef.current = { y: e.touches[0].clientY, dy: 0 }; },
    onTouchMove: (e) => { const d = sheetDragRef.current; if (!d) return;
      d.dy = Math.max(0, e.touches[0].clientY - d.y);
      if (sheetRef.current) { sheetRef.current.style.transition = 'none';
        sheetRef.current.style.transform = `translateY(${d.dy}px)`; } },
    onTouchEnd: () => { const d = sheetDragRef.current; sheetDragRef.current = null;
      if (sheetRef.current) { sheetRef.current.style.transition = 'transform .25s ease';
        sheetRef.current.style.transform = ''; }
      if (d && d.dy > 90) closeSheet(); },
  };
  /* Esc closes confirm first, then the sheet (unless locked); focus the sheet on open. */
  useEffect(() => {
    if (!sheet && !confirmDlg) return undefined;
    const onKey = (e) => {
      if (e.key !== 'Escape') return;
      if (confirmDlg) { if (!confirmBusy) setConfirmDlg(null); }
      else closeSheet();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [sheet, confirmDlg, confirmBusy, closeSheet]);
  const confirmRef = useRef(null);
  useEffect(() => {
    if (!sheet && !confirmDlg) return undefined;
    const prevFocus = document.activeElement;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const container = () => confirmRef.current || sheetRef.current;
    /* Focus the dialog itself, not its first input — no keyboard pop. */
    container()?.focus?.({ preventScroll: true });
    const onKey = (e) => {
      if (e.key !== 'Tab') return;
      const el = container();
      if (!el) return;
      const focusables = [...el.querySelectorAll(
        'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled])'
      )].filter((n) => n.offsetParent !== null);
      if (!focusables.length) { e.preventDefault(); el.focus(); return; }
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === el)) {
        e.preventDefault(); last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault(); first.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
      prevFocus?.focus?.({ preventScroll: true });
    };
  }, [sheet?.kind, Boolean(confirmDlg)]);
  const [updateWorker, setUpdateWorker] = useState(null);
  useEffect(() => {
    setupAdminPwa();
    const onUpdate = (e) => setUpdateWorker(e.detail.worker);
    window.addEventListener('feasy-admin-sw-update', onUpdate);
    let reloading = false;
    const onControllerChange = () => {
      let updating = false;
      try { updating = sessionStorage.getItem('feasy_admin_updating') === '1'; } catch { /* ignore */ }
      if (!updating || reloading) return;
      reloading = true;
      try { sessionStorage.removeItem('feasy_admin_updating'); } catch { /* ignore */ }
      window.location.reload();
    };
    navigator.serviceWorker?.addEventListener?.('controllerchange', onControllerChange);
    return () => {
      window.removeEventListener('feasy-admin-sw-update', onUpdate);
      navigator.serviceWorker?.removeEventListener?.('controllerchange', onControllerChange);
    };
  }, []);
  const updateBar = updateWorker && (
    <div className="updatebar" role="status">
      <span className="grow"><b>Update available</b>
        <span>A new version of TIC Admin is ready.</span></span>
      <button type="button" className="later" onClick={() => setUpdateWorker(null)}>Later</button>
      <button type="button" className="now"
        onClick={() => {
          try { sessionStorage.setItem('feasy_admin_updating', '1'); } catch { /* ignore */ }
          updateWorker.postMessage('SKIP_WAITING');
          /* controllerchange reloads as soon as the new worker takes over;
             this fallback only fires if that never happens, so the user is
             never stranded on the old version. */
          setTimeout(() => {
            try { sessionStorage.removeItem('feasy_admin_updating'); } catch { /* ignore */ }
            window.location.reload();
          }, 4000);
        }}>
        Update now
      </button>
    </div>
  );

  /* ---------- login ---------- */
  const [loginForm, setLoginForm] = useState(() => {
    let email = '';
    try { email = localStorage.getItem('feasy_admin_email') || ''; } catch { /* ignore */ }
    return { email, password: '', show: false, remember: true, busy: false };
  });
  async function doLogin(e) {
    e.preventDefault();
    if (!loginForm.email.trim() || !loginForm.password) { toastErr('Enter both email and password'); return; }
    if (loginForm.busy) return;
    clearTenantState();
    setLoginForm((f) => ({ ...f, busy: true }));
    try {
      const res = await login(loginForm.email.trim(), loginForm.password);
      try {
        if (loginForm.remember) localStorage.setItem('feasy_admin_email', loginForm.email.trim());
        else localStorage.removeItem('feasy_admin_email');
      } catch { /* ignore */ }
      setTab('home'); setSub(null); window.location.hash = '#/home'; scrollTop();
      toast(`Welcome back — ${res?.tenant?.name || gymName} admin`);
    } catch (err) {
      toastErr(errMsg(err, 'Login failed'));
    } finally {
      setLoginForm((f) => ({ ...f, busy: false }));
    }
  }

  /* ---------- core data (fail closed: failures clear, never show stale) ---------- */
  const EMPTY_CORE = {
    summary: null, students: [], payments: [], expiring: [], enquiries: [],
    notices: [], classes: [], loading: true, error: '', partialError: '',
    failed: {}, paymentsTruncated: false,
  };
  const [core, setCore] = useState(EMPTY_CORE);
  const coreGenRef = useRef(0);
  const refreshCore = useCallback(async () => {
    const gen = coreGenRef.current;
    setCore((c) => ({ ...c, loading: true }));
    const [summary, students, payments, expiring, enquiries, notices, classes] =
      await Promise.allSettled([
        DashboardAPI.summary(),
        StudentsAPI.list({ sort: 'name' }),
        /* Dues need every payment for the current month, incl. advance
           payments made earlier — fetch deep, and flag if we ever hit the cap. */
        PaymentsAPI.list({ limit: 5000 }),
        DashboardAPI.expiring({ limit: 50 }),
        /* Enquiries are owner/admin/staff only on the server; don't 403
           readonly/accountant into a false load failure. */
        canEnquiries ? api.get('/enquiries').then((r) => r.data) : Promise.resolve({ enquiries: [] }),
        api.get('/notices').then((r) => r.data),
        ClassesAPI.list(),
      ]);
    if (gen !== coreGenRef.current) return; // logged out / switched tenant mid-flight
    const ok = (r) => r.status === 'fulfilled';
    const failed = {
      summary: !ok(summary), students: !ok(students), payments: !ok(payments),
      expiring: !ok(expiring), enquiries: !ok(enquiries), notices: !ok(notices),
      classes: !ok(classes),
    };
    const essential = [summary, students, payments].find((r) => !ok(r));
    const partial = [expiring, enquiries, notices, classes].find((r) => !ok(r));
    const paymentRows = ok(payments) ? (payments.value || []) : [];
    setCore({
      summary: ok(summary) ? summary.value : null,
      students: ok(students) ? (students.value || []) : [],
      payments: paymentRows,
      expiring: ok(expiring) ? (expiring.value || []) : [],
      enquiries: ok(enquiries) ? (enquiries.value?.enquiries || []) : [],
      notices: ok(notices) ? (notices.value?.notices || []) : [],
      classes: ok(classes) ? (classes.value || []) : [],
      loading: false,
      /* Essential failure = error state with retry, NOT empty/all-clear. */
      error: essential ? errMsg(essential.reason, 'Could not load workspace data') : '',
      partialError: !essential && partial
        ? errMsg(partial.reason, 'Some data could not be loaded') : '',
      failed,
      paymentsTruncated: paymentRows.length >= 5000,
    });
  }, [canEnquiries]);
  useEffect(() => { if (isAuthenticated) refreshCore(); }, [isAuthenticated, refreshCore]);
  /* Signed out (logout or 401): wipe every tenant slice immediately. */
  useEffect(() => {
    if (!authLoading && !isAuthenticated) clearTenantState({ keepRoute: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authLoading, isAuthenticated]);

  const { summary, students, payments, enquiries, notices, classes } = core;
  const curMonth = monthKeyOf(new Date());
  /* Dues come from the server billing-cycle model (decorateStudent):
     amountDue is only money already due for the current cycle — a fee
     cleared today for last month does NOT make this month "cleared";
     the next cycle shows as nextDue / due_soon instead. Local fallback
     only if an older API response lacks the fields. */
  const paidThisMonth = useMemo(() => {
    const map = new Map();
    for (const p of payments) {
      if (!p.paidAt || monthKeyOf(new Date(p.paidAt)) !== curMonth) continue;
      const id = String(p.student?._id || p.student || '');
      if (id) map.set(id, (map.get(id) || 0) + (p.amount || 0));
    }
    return map;
  }, [payments, curMonth]);
  const dueFor = useCallback(
    (s) => (s?.amountDue != null ? Math.max(0, s.amountDue)
      : Math.max(0, (s?.monthlyFee || 0) - (paidThisMonth.get(String(s?._id)) || 0))),
    [paidThisMonth]
  );
  /* Most overdue first, then largest amount, then name. */
  const byMostOverdue = useCallback((a, b) => (overdueDaysOf(b) ?? -1) - (overdueDaysOf(a) ?? -1)
    || dueFor(b) - dueFor(a)
    || String(a.name || '').localeCompare(String(b.name || '')), [dueFor]);
  const duesList = useMemo(
    () => students.filter((s) => s.status === 'active' && dueFor(s) > 0)
      .sort(byMostOverdue),
    [students, dueFor, byMostOverdue]
  );
  /* Upcoming dues: next cycle due within 30 days, nothing owed yet.
     Due-soon (<=7 days) is the urgent subset; neither counts in
     dues pending until the due date passes unpaid. */
  const upcomingList = useMemo(
    () => students.filter((s) => {
      if (s.status !== 'active' || dueFor(s) > 0 || !s.nextDue?.date) return false;
      const d = s.nextDue.daysUntil ?? daysUntilStr(s.nextDue.date);
      return d != null && d >= 0 && d <= 30;
    }).sort((a, b) => String(a.nextDue.date).localeCompare(String(b.nextDue.date))
      || a.name.localeCompare(b.name)),
    [students, dueFor]
  );
  const expiringSoon = useMemo(() => {
    const soon = (s) => s.remainingDays != null && s.remainingDays >= 0 && s.remainingDays <= 7
      && s.status !== 'inactive' && s.status !== 'paused';
    const fromServer = (core.expiring || []).filter(
      (s) => s.remainingDays == null || (s.remainingDays >= 0 && s.remainingDays <= 7)
    );
    const list = fromServer.length ? fromServer
      : students.filter(soon).sort((a, b) => a.remainingDays - b.remainingDays);
    return list.slice(0, 50);
  }, [core.expiring, students]);
  const newEnquiries = enquiries.filter((e) => e.status === 'new').length;
  const activeNotices = notices.filter((n) => new Date(n.expiresAt || n.expiry).getTime() > Date.now());
  const monthName = istMonthName();
  const monthPayments = payments.filter((p) => p.paidAt && monthKeyOf(new Date(p.paidAt)) === curMonth);
  /* Collected = money actually paid. ₹0 extension-without-fee rows are
     fee events, not collections: excluded from collected lists/counts. */
  const paidMonthPayments = monthPayments.filter((p) => (p.amount || 0) > 0);
  const freeMonthPayments = monthPayments.filter((p) => !((p.amount || 0) > 0));
  const methodTotals = useMemo(() => {
    const t = { upi: 0, cash: 0, card: 0, other: 0 };
    for (const p of monthPayments) {
      const m = String(p.method || '').toLowerCase();
      if (t[m] != null) t[m] += p.amount || 0; else t.other += p.amount || 0;
    }
    return t;
  }, [monthPayments]);
  const todayPayments = payments.filter((p) => p.paidAt && istDateStr(p.paidAt) === todayStr());
  const paidTodayPayments = todayPayments.filter((p) => (p.amount || 0) > 0);
  const freeTodayPayments = todayPayments.filter((p) => !((p.amount || 0) > 0));

  /* ---------- members search (server q, race-guarded, +91 normalised) ---------- */
  const [memberQ, setMemberQ] = useState('');
  const [payTagFilter, setPayTagFilter] = useState('all');
  const [showAllDues, setShowAllDues] = useState(false);
  const [showAllTxns, setShowAllTxns] = useState(false);
  const [showAllUpcoming, setShowAllUpcoming] = useState(false);
  const [showAllCollected, setShowAllCollected] = useState(false);
  const [memberChip, setMemberChip] = useState('All');
  const [memberResults, setMemberResults] = useState(null);
  const [memberSearchError, setMemberSearchError] = useState('');
  const memberSearchSeq = useRef(0);
  useEffect(() => {
    const q = memberQ.trim();
    const seq = ++memberSearchSeq.current;
    if (!q) { setMemberResults(null); setMemberSearchError(''); return undefined; }
    const serverQ = isPhoneLike(q) ? normalizePhoneQuery(q) : q;
    const t = setTimeout(() => {
      StudentsAPI.list({ q: serverQ, sort: 'name' })
        .then((rows) => {
          if (seq !== memberSearchSeq.current) return; // stale response
          setMemberResults(rows || []); setMemberSearchError('');
        })
        .catch((e) => {
          if (seq !== memberSearchSeq.current) return;
          setMemberResults(null);
          setMemberSearchError(errMsg(e, 'Search failed — check connection and retry'));
        });
    }, 300);
    return () => clearTimeout(t);
  }, [memberQ]);
  const memberRows = (memberResults ?? students).filter((s) => {
    if (memberChip === 'All') return true;
    if (memberChip === 'Dues') return dueFor(s) > 0;
    if (memberChip === 'Upcoming dues') {
      if (dueFor(s) > 0 || !s.nextDue?.date) return false;
      const d = s.nextDue.daysUntil ?? daysUntilStr(s.nextDue.date);
      return d != null && d >= 0 && d <= 30;
    }
    if (memberChip === 'Expired') return statusOf(s) === 'Expired';
    return statusOf(s) === 'Active' || statusOf(s) === 'Expiring';
  }).sort((a, b) => (memberChip === 'Upcoming dues'
    ? String(a.nextDue?.date || '').localeCompare(String(b.nextDue?.date || ''))
    : memberChip === 'Dues' ? byMostOverdue(a, b) : 0));

  /* ---------- record fee sheet (busy-locked, idempotent) ---------- */
  const [collect, setCollect] = useState({
    q: '', selId: '', selStudent: null, amount: '', method: 'upi', busy: false, idemKey: '', paidDate: '', extendMode: 'from_end', renewUntil: '',
    forMonth: curMonth, tag: 'on_time', customTag: '',
  });
  const collectBusyRef = useRef(false);
  const [collectServerResults, setCollectServerResults] = useState(null);
  const collectSearchSeq = useRef(0);
  const openCollect = (student) => {
    if (!canCollect) { toastErr('Your role cannot record fees'); return; }
    collectBusyRef.current = false;
    setCollectServerResults(null);
    /* Arrears (e.g. December fee paid in January): default to the fee
       month actually owed, Late fee tag, and No extend — coverage
       already runs to the current expiry, so extending would create
       an unpaid next cycle that shows due immediately. */
    const arrears = student && dueFor(student) > 0;
    setCollect({
      q: '', selId: student?._id || '', selStudent: student || null,
      amount: student ? (dueFor(student) || student.monthlyFee || '') : '',
      method: 'upi', busy: false, idemKey: newIdempotencyKey(),
      paidDate: todayStr(), extendMode: arrears ? 'none' : 'from_end', renewUntil: '',
      forMonth: arrears && student.duesForMonth ? student.duesForMonth : curMonth,
      tag: arrears ? 'late_fee' : 'on_time', customTag: '',
    });
    setSheet({ kind: 'collect' });
  };
  const collectSel = collect.selStudent
    || students.find((st) => String(st._id) === String(collect.selId)) || null;
  /* Extend preview — mirrors server computation exactly (IST calendar):
     from_end = current expiry + plan duration (today + duration if
     expired), from_today = today + duration, till_date = picked date. */
  const collectPlanMonths = PLAN_MONTHS[collectSel?.plan] || 1;
  const collectCurExpiry = collectSel?.subscriptionEnd ? istDateStr(collectSel.subscriptionEnd) : '';
  const collectNewExpiry = !collectSel ? ''
    : collect.extendMode === 'none' ? collectCurExpiry
    : collect.extendMode === 'till_date' ? (collect.renewUntil || '')
    : collect.extendMode === 'from_today' ? addMonthsToDateStr(todayStr(), collectPlanMonths)
    : addMonthsToDateStr(collectCurExpiry >= todayStr() ? collectCurExpiry : todayStr(), collectPlanMonths);
  const fmtDateStr = (ds) => (ds ? fmtD(`${ds}T12:00:00Z`) : '—');
  /* Server search so an exact member is never hidden by a local cap. */
  useEffect(() => {
    const q = collect.q.trim();
    const seq = ++collectSearchSeq.current;
    if (!q) { setCollectServerResults(null); return undefined; }
    const serverQ = isPhoneLike(q) ? normalizePhoneQuery(q) : q;
    const t = setTimeout(() => {
      StudentsAPI.list({ q: serverQ, sort: 'name' })
        .then((rows) => { if (seq === collectSearchSeq.current) setCollectServerResults(rows || []); })
        .catch(() => { if (seq === collectSearchSeq.current) setCollectServerResults(null); });
    }, 300);
    return () => clearTimeout(t);
  }, [collect.q]);
  const collectAllResults = useMemo(() => {
    const q = collect.q.trim().toLowerCase();
    const pool = q && collectServerResults ? collectServerResults : students;
    return pool
      .filter((st) => !q
        || st.name?.toLowerCase().includes(q)
        || memberIdOf(st).toLowerCase().includes(q)
        || (st.barcode || '').toLowerCase().includes(q)
        || phoneMatches(st.parentPhone, q))
      .sort(byMostOverdue);
  }, [students, collect.q, collectServerResults, byMostOverdue]);
  const collectResults = collectAllResults.slice(0, 50);
  async function recordPayment() {
    if (collectBusyRef.current) return; // double-tap / double-submit guard
    if (!collectSel) { toastErr('Search and select a member first'); return; }
    const freeExtension = collect.tag === 'extension_without_fee';
    const amount = freeExtension
      ? 0
      : Number(String(collect.amount).replace(/[^\d.]/g, ''));
    if (!freeExtension && (!amount || amount <= 0)) { toastErr('Enter the fee amount'); return; }
    if (freeExtension && !(collect.forMonth || curMonth)) { toastErr('Pick the fee month being waived'); return; }
    if ((collect.paidDate || todayStr()) > todayStr()) { toastErr('Payment date cannot be in the future'); return; }
    if (collect.tag === 'other' && collect.customTag.trim().length > 40) { toastErr('Custom tag must be 40 characters or less'); return; }
    if (collect.extendMode === 'till_date') {
      const floor = collectCurExpiry >= todayStr() ? collectCurExpiry : todayStr();
      if (!collect.renewUntil) { toastErr('Pick the date membership should be valid till'); return; }
      if (collect.renewUntil <= floor) { toastErr('Renewed-till date must be after the current expiry'); return; }
    }
    collectBusyRef.current = true;
    sheetLockedRef.current = true;
    setCollect((c) => ({ ...c, busy: true }));
    try {
      /* Same idempotency key is reused on retry of this exact attempt;
         editing student/amount/method mints a fresh key (see sheet). */
      await api.post('/payments', {
        student: collectSel._id, amount,
        method: freeExtension ? '' : collect.method,
        forMonth: collect.forMonth || curMonth, paidAt: collect.paidDate || todayStr(),
        tag: collect.tag || 'on_time',
        ...(collect.tag === 'other' && collect.customTag.trim() ? { customTag: collect.customTag.trim() } : {}),
        extendMode: collect.extendMode,
        renew: collect.extendMode !== 'none',
        ...(collect.extendMode === 'till_date' && collect.renewUntil
          ? { renewUntil: collect.renewUntil } : {}),
        originalAmount: freeExtension ? 0 : (collectSel.monthlyFee || amount),
        idempotencyKey: collect.idemKey,
      }, { headers: { 'Idempotency-Key': collect.idemKey } });
      collectBusyRef.current = false;
      forceCloseSheet();
      toast(freeExtension
        ? `Extension without fee recorded for ${collectSel.name} — ₹0, dues waived for ${formatMonthKey(collect.forMonth || curMonth)}`
        : `Fee recorded for ${collectSel.name} — ${money(amount)} via ${cap(collect.method)}`);
      refreshCore();
    } catch (e) {
      toastErr(errMsg(e, 'Could not record payment'));
      collectBusyRef.current = false;
      sheetLockedRef.current = false;
      setCollect((c) => ({ ...c, busy: false }));
    }
  }

  /* ---------- member detail / PIN ---------- */
  const [pinForm, setPinForm] = useState({ pin: '', busy: false });
  async function savePin(student) {
    if (pinForm.busy) return;
    if (pinForm.pin.length !== 4) { toastErr('Enter a 4-digit PIN'); return; }
    setPinForm((f) => ({ ...f, busy: true }));
    try {
      await MemberPinAPI.setPin(student._id, pinForm.pin);
      forceCloseSheet();
      toast(`PIN updated for ${student.name.split(' ')[0]} — remembered phones signed out`);
    } catch (e) {
      toastErr(errMsg(e, 'Could not set PIN'));
      setPinForm((f) => ({ ...f, busy: false }));
    }
  }

  /* ---------- add member / enquiry / register sheets ---------- */
  const [addForm, setAddForm] = useState({
    name: '', mobile: '', parentName: '', emergency: '', classPlan: '', plan: 'quarterly',
    start: todayStr(), busy: false,
  });
  async function addMember() {
    if (addForm.busy) return;
    if (!addForm.name.trim() || !addForm.mobile.trim()) { toastErr('Name and mobile number are required'); return; }
    const classPlan = addForm.classPlan || classes[0]?._id;
    if (!classPlan) { toastErr('Create a plan first in Fees & Plans'); return; }
    setAddForm((f) => ({ ...f, busy: true }));
    try {
      const saved = await StudentsAPI.create({
        name: addForm.name.trim(),
        /* Emergency contact is its own field — never written into parentName. */
        parentName: addForm.parentName.trim() || addForm.name.trim(),
        emergencyContact: addForm.emergency.trim(),
        parentPhone: normalizePhoneQuery(addForm.mobile) || addForm.mobile.trim(),
        classPlan, plan: addForm.plan, subjects: [],
        subscriptionStart: addForm.start || todayStr(), status: 'active',
      });
      forceCloseSheet();
      toast(`Member added — ${saved.name} (${memberIdOf(saved)})`);
      setAddForm({ name: '', mobile: '', parentName: '', emergency: '', classPlan: '', plan: 'quarterly', start: todayStr(), busy: false });
      refreshCore();
    } catch (e) {
      toastErr(errMsg(e, 'Could not add member'));
      setAddForm((f) => ({ ...f, busy: false }));
    }
  }
  /* ---------- edit member (in-app mobile sheet) ---------- */
  const [editForm, setEditForm] = useState(null);
  function openEdit(student) {
    setEditForm({
      id: student._id,
      name: student.name || '',
      mobile: student.parentPhone || '',
      parentName: student.parentName || '',
      emergency: student.emergencyContact || '',
      classPlan: student.classPlan?._id || student.classPlan || '',
      plan: student.plan || 'monthly',
      start: istDateStr(student.subscriptionStart),
      renews: istDateStr(student.subscriptionEnd),
      notes: student.notes || '',
      subjects: (student.subjects || []).map((x) => x?._id || x),
      status: student.status || 'active',
      monthlyFee: student.monthlyFee || 0,
      busy: false,
    });
    setSheet({ kind: 'editmember', student });
  }
  async function saveEdit() {
    if (!editForm || editForm.busy) return;
    if (!editForm.name.trim() || !editForm.mobile.trim()) { toastErr('Name and mobile number are required'); return; }
    if (!editForm.classPlan) { toastErr('Select a plan'); return; }
    setEditForm((f) => ({ ...f, busy: true }));
    try {
      const saved = await StudentsAPI.update(editForm.id, {
        name: editForm.name.trim(),
        /* Emergency contact stays separate from parent/contact name. */
        parentName: editForm.parentName.trim() || editForm.name.trim(),
        emergencyContact: editForm.emergency.trim(),
        parentPhone: normalizePhoneQuery(editForm.mobile) || editForm.mobile.trim(),
        classPlan: editForm.classPlan,
        subjects: editForm.subjects,
        plan: editForm.plan,
        subscriptionStart: editForm.start || undefined,
        subscriptionEnd: editForm.renews || addMonthsToDateStr(editForm.start, PLAN_MONTHS[editForm.plan] || 1) || undefined,
        notes: editForm.notes.trim(),
        status: editForm.status,
      });
      forceCloseSheet();
      toast(`Member updated — ${saved.name}`);
      refreshCore();
    } catch (e) {
      toastErr(errMsg(e, 'Could not update member'));
      setEditForm((f) => ({ ...f, busy: false }));
    }
  }
  const [enquiryForm, setEnquiryForm] = useState({
    name: '', mobile: '', goal: 'Free trial', date: todayStr(), time: '10:00 AM', busy: false,
  });
  async function addEnquiry() {
    if (enquiryForm.busy) return;
    if (!enquiryForm.name.trim() || !enquiryForm.mobile.trim()) { toastErr('Name and mobile number are required'); return; }
    setEnquiryForm((f) => ({ ...f, busy: true }));
    try {
      /* Staff endpoint (source=staff), not the public landing form. */
      await api.post('/enquiries', {
        name: enquiryForm.name.trim(), mobile: normalizePhoneQuery(enquiryForm.mobile) || enquiryForm.mobile.trim(),
        goal: enquiryForm.goal, date: enquiryForm.date || todayStr(),
        time: enquiryForm.time || '10:00 AM', message: 'Logged at desk by staff', source: 'staff',
      });
      forceCloseSheet();
      toast('Enquiry saved to inbox');
      setEnquiryForm({ name: '', mobile: '', goal: 'Free trial', date: todayStr(), time: '10:00 AM', busy: false });
      refreshCore();
    } catch (e) {
      toastErr(errMsg(e, 'Could not save enquiry'));
      setEnquiryForm((f) => ({ ...f, busy: false }));
    }
  }
  const [registerForm, setRegisterForm] = useState({
    orgName: '', name: '', email: '', password: '', phone: '', businessType: 'gym', busy: false,
  });
  async function registerWorkspace() {
    if (registerForm.busy) return;
    if (!registerForm.orgName.trim() || !registerForm.name.trim()
      || !registerForm.email.trim() || !registerForm.password) {
      toastErr('Workspace, owner name, email and password are required'); return;
    }
    setRegisterForm((f) => ({ ...f, busy: true }));
    try {
      await WorkspacesAPI.create({ ...registerForm, busy: undefined });
      forceCloseSheet();
      toast(`Workspace "${registerForm.orgName.trim()}" created`);
      setRegisterForm({ orgName: '', name: '', email: '', password: '', phone: '', businessType: 'gym', busy: false });
      if (sub === 'workspaces') loadSub('workspaces');
    } catch (e) {
      toastErr(errMsg(e, 'Could not create workspace'));
      setRegisterForm((f) => ({ ...f, busy: false }));
    }
  }

  /* ---------- notices ---------- */
  const [noticeForm, setNoticeForm] = useState({
    title: '', message: '', audience: 'all', expiryDays: null,
    custom: '', busy: false,
  });
  const noticeExpiryTs = () => {
    if (noticeForm.expiryDays === 'custom') {
      /* datetime-local value is IST wall time, whatever the phone TZ is. */
      return noticeForm.custom ? new Date(`${noticeForm.custom}:00+05:30`).getTime() : 0;
    }
    return noticeForm.expiryDays ? Date.now() + noticeForm.expiryDays * 864e5 : 0;
  };
  const noticeValid = Boolean(noticeForm.title.trim() && noticeForm.message.trim()
    && noticeExpiryTs() > Date.now());
  async function publishNotice() {
    if (noticeForm.busy) return;
    const ts = noticeExpiryTs();
    if (!ts || ts <= Date.now()) { toastErr('Choose a future expiry for the notice'); return; }
    setNoticeForm((f) => ({ ...f, busy: true }));
    try {
      await api.post('/notices', {
        title: noticeForm.title.trim(), message: noticeForm.message.trim(),
        audience: noticeForm.audience, expiresAt: new Date(ts).toISOString(),
      });
      forceCloseSheet();
      setNoticeForm({ title: '', message: '', audience: 'all', expiryDays: null, custom: '', busy: false });
      toast(`Notice published — auto-deletes ${fmtD(ts)}`);
      await refreshCore();
      openSub('notices');
    } catch (e) {
      toastErr(errMsg(e, 'Could not publish notice'));
      setNoticeForm((f) => ({ ...f, busy: false }));
    }
  }
  function deleteNotice(n) {
    askConfirm({
      title: 'Delete notice?',
      message: `"${n.title}" will be removed from the member app immediately. This cannot be undone.`,
      confirmLabel: 'Delete notice',
      danger: true,
      onConfirm: async () => {
        await api.delete(`/notices/${n._id}`);
        toast(`Notice deleted — "${n.title}"`);
        refreshCore();
      },
    });
  }

  /* ---------- enquiry status (PATCH /api/enquiries/:id) ---------- */
  const [enquiryBusyId, setEnquiryBusyId] = useState('');
  async function setEnquiryStatus(enquiry, status) {
    if (enquiryBusyId) return;
    setEnquiryBusyId(enquiry._id);
    try {
      const { data } = await api.patch(`/enquiries/${enquiry._id}`, { status });
      const updated = data?.enquiry || data || { ...enquiry, status };
      setCore((c) => ({
        ...c,
        enquiries: c.enquiries.map((e) => (e._id === enquiry._id ? { ...e, ...updated, status } : e)),
      }));
      setSheet((sh) => (sh?.kind === 'enquiryDetail' && sh.enquiry._id === enquiry._id
        ? { ...sh, enquiry: { ...sh.enquiry, ...updated, status } } : sh));
      toast(`Enquiry marked ${status === 'converted' ? 'joined' : status}`);
    } catch (e) {
      /* Endpoint may not be deployed yet — say so, don't fake the change. */
      toastErr(e?.status === 404 || e?.status === 405 || e?.status === 501
        ? 'Enquiry status updates are not available on the server yet'
        : errMsg(e, 'Could not update enquiry status'));
    } finally {
      setEnquiryBusyId('');
    }
  }

  /* ---------- sub-screen data ---------- */
  const [subData, setSubData] = useState({ loading: false, error: '', errorKey: '' });
  const subGenRef = useRef(0);
  const [settingsLoaded, setSettingsLoaded] = useState(false);
  const settingsSnapshotRef = useRef(null);
  const loadSub = useCallback(async (key) => {
    if (!key) return;
    const gen = subGenRef.current;
    setSubData((d) => ({ ...d, loading: true, error: '', errorKey: '' }));
    const MODULE_KEYS = {
      attendance: ['attendance', 'attendanceTotal'], plans: ['planClasses', 'planSubjects'],
      discounts: ['discounts'], reminders: ['reminderList', 'reminderLogs'],
      team: ['team'], gatepass: ['gatePass'], workspaces: ['workspaces'], audit: ['audit'],
      settings: ['settingsData'], reports: ['charts'], myplan: ['myPlan'],
    };
    try {
      let patch = {};
      if (key === 'attendance') {
        /* Fetch every page (server caps page size at 200) so counts are
           never page-only math. */
        const first = await AttendanceAPI.list({ date: todayStr(), page: 1, limit: 200 });
        let records = first.records || first || [];
        const total = first.total ?? records.length;
        for (let page = 2; records.length < total && page <= 25; page += 1) {
          const next = await AttendanceAPI.list({ date: todayStr(), page, limit: 200 });
          const rows = next.records || [];
          if (!rows.length) break;
          records = records.concat(rows);
        }
        patch = { attendance: records, attendanceTotal: total };
      } else if (key === 'plans') {
        const [cls, subs] = await Promise.all([ClassesAPI.list(), SubjectsAPI.list()]);
        patch = { planClasses: cls || [], planSubjects: subs || [] };
      } else if (key === 'discounts') {
        patch = { discounts: (await DiscountsAPI.list()) || [] };
      } else if (key === 'reminders') {
        const [exp, logs] = await Promise.all([
          DashboardAPI.expiring({ within: 7 }), RemindersAPI.list({ limit: 40 }),
        ]);
        patch = {
          reminderList: (exp || []).filter(
            (st) => st.remainingDays == null || (st.remainingDays >= 0 && st.remainingDays <= 7)
          ),
          reminderLogs: logs || [],
        };
      } else if (key === 'team') {
        patch = { team: (await UsersAPI.list()) || [] };
      } else if (key === 'gatepass') {
        patch = { gatePass: await UsersAPI.myGatePass() };
      } else if (key === 'workspaces') {
        patch = { workspaces: (await WorkspacesAPI.list()) || [] };
      } else if (key === 'audit') {
        patch = { audit: (await AuditLogsAPI.list({})) || [] };
      } else if (key === 'settings') {
        const st = await SettingsAPI.get();
        patch = { settingsData: st };
        const form = {
          instituteName: st.instituteName || '', contactPhone: st.branding?.contactPhone || '',
          contactEmail: st.branding?.contactEmail || '', address: st.branding?.address || '',
          currency: st.currency || 'INR', reminderLeadDays: st.reminderLeadDays ?? 7,
          reminderTemplate: st.reminderTemplate || '', busy: false,
        };
        settingsSnapshotRef.current = { ...form };
        setSettingsForm(form);
        setSettingsLoaded(true);
      } else if (key === 'reports') {
        patch = { charts: await DashboardAPI.charts() };
      } else if (key === 'myplan') {
        patch = { myPlan: (await api.get('/tenant/plan')).data };
      }
      if (gen !== subGenRef.current) return;
      setSubData((d) => ({ ...d, ...patch, loading: false }));
    } catch (e) {
      if (gen !== subGenRef.current) return;
      /* Fail closed: clear this module's data, show error + retry. */
      if (key === 'settings') { setSettingsLoaded(false); settingsSnapshotRef.current = null; }
      setSubData((d) => {
        const next = {
          ...d, loading: false, errorKey: key,
          error: key === 'myplan' && e?.status === 403
            ? 'Your plan details are available to the workspace owner and admins only.'
            : errMsg(e, 'Could not load this module'),
        };
        for (const k of MODULE_KEYS[key] || []) delete next[k];
        return next;
      });
    }
  }, []);
  useEffect(() => { if (isAuthenticated && sub) loadSub(sub); }, [sub, isAuthenticated, loadSub]);

  const [settingsForm, setSettingsForm] = useState({
    instituteName: '', contactPhone: '', contactEmail: '', address: '',
    currency: 'INR', reminderLeadDays: 7, reminderTemplate: '', busy: false,
  });
  const [attForm, setAttForm] = useState({ q: '', busy: false });
  const [planForm, setPlanForm] = useState({ name: '', baseMonthlyFee: '', order: 0, busy: false });
  const [discountForm, setDiscountForm] = useState({
    code: '', description: '', discountType: 'percentage', value: 10, busy: false,
  });
  const [teamForm, setTeamForm] = useState({
    name: '', email: '', phone: '', password: '', role: 'staff', busy: false,
  });
  const [reminderForm, setReminderForm] = useState({ channel: 'whatsapp', busy: false });
  const [dietForm, setDietForm] = useState({
    q: '', studentId: '', title: '', caloriesTarget: '', details: '', pdfUrl: '',
    busy: false, sendBusy: false,
  });

  /* ---------- desk QR (rotating staff token) ---------- */
  const [desk, setDesk] = useState({ payload: '', qr: '', secs: 0, error: '', busy: false });
  const deskTimer = useRef(null);
  const deskGenRef = useRef(0);
  const loadDesk = useCallback(async () => {
    const gen = deskGenRef.current;
    setDesk((d) => ({ ...d, busy: true, error: '' }));
    try {
      const { data } = await api.get('/attendance/desk-token');
      if (gen !== deskGenRef.current) return; // left the screen mid-flight
      const expiresInSec = data.expiresInSec || 60;
      let qr = '';
      try {
        const QRCode = (await import('qrcode')).default;
        qr = await QRCode.toDataURL(data.payload, { width: 440, margin: 1, color: { dark: '#0a0d1c', light: '#ffffff' } });
      } catch { /* payload text still shown */ }
      if (gen !== deskGenRef.current) return;
      setDesk({ payload: data.payload, qr, secs: expiresInSec, error: '', busy: false });
      clearTimeout(deskTimer.current);
      deskTimer.current = setTimeout(loadDesk, Math.max(5000, (expiresInSec - 5) * 1000));
    } catch (e) {
      if (gen !== deskGenRef.current) return;
      setDesk((d) => ({ ...d, busy: false, error: errMsg(e, 'Could not load the desk QR') }));
    }
  }, []);
  /* ---------- gym QR (printed poster + GPS) ---------- */
  const [gym, setGym] = useState({
    payload: '', qr: '', gymName: '', locationSet: false, lat: null, lng: null,
    radiusM: 150, error: '', busy: false, locBusy: false,
  });
  const loadGym = useCallback(async () => {
    setGym((g) => ({ ...g, busy: true, error: '' }));
    try {
      let data;
      for (let attempt = 0; ; attempt++) {
        try { ({ data } = await api.get('/attendance/gym-qr')); break; }
        catch (e) { if (attempt >= 3 || e?.response?.status < 500) throw e;
          await new Promise(r => setTimeout(r, 2500)); }
      }
      let qr = '';
      try {
        const QRCode = (await import('qrcode')).default;
        qr = await QRCode.toDataURL(data.payload, { width: 720, margin: 1, color: { dark: '#0a0d1c', light: '#ffffff' } });
      } catch { /* payload text still shown */ }
      setGym((g) => ({ ...g, ...data, qr, busy: false, error: '' }));
    } catch (e) {
      setGym((g) => ({ ...g, busy: false, error: errMsg(e, 'Could not load the gym QR') }));
    }
  }, []);
  const saveGymLocation = useCallback(async (lat, lng, radiusM) => {
    const { data } = await api.put('/attendance/gym-location', { lat, lng, radiusM });
    setGym((g) => ({ ...g, locationSet: true, lat: data.lat, lng: data.lng, radiusM: data.radiusM }));
  }, []);
  const setLocationHere = useCallback(() => {
    if (!navigator.geolocation) { toastErr('Location is not available on this phone'); return; }
    setGym((g) => ({ ...g, locBusy: true, error: '' }));
    navigator.geolocation.getCurrentPosition(async (pos) => {
      try {
        await saveGymLocation(pos.coords.latitude, pos.coords.longitude, gym.radiusM || 150);
        toast('Gym location set');
      } catch (e) {
        setGym((g) => ({ ...g, error: errMsg(e, 'Could not save gym location') }));
      } finally {
        setGym((g) => ({ ...g, locBusy: false }));
      }
    }, (err) => {
      setGym((g) => ({ ...g, locBusy: false }));
      toastErr(err?.code === 1 ? 'Location permission denied — allow it and try again' : 'Could not get location — try near the entrance');
    }, { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 });
  }, [gym.radiusM, saveGymLocation]);
  const pickRadius = useCallback(async (radiusM) => {
    setGym((g) => ({ ...g, radiusM }));
    if (gym.locationSet && gym.lat !== null && gym.lng !== null) {
      try { await saveGymLocation(gym.lat, gym.lng, radiusM); toast(`Check-in radius ${radiusM} m`); }
      catch (e) { toastErr(errMsg(e, 'Could not save radius')); }
    }
  }, [gym.locationSet, gym.lat, gym.lng, saveGymLocation]);

  useEffect(() => {
    if (sub !== 'deskqr' || !canAttendance) {
      deskGenRef.current += 1;
      clearTimeout(deskTimer.current);
      return undefined;
    }
    loadGym();
    loadDesk();
    const tick = setInterval(
      () => setDesk((d) => (d.secs > 0 ? { ...d, secs: d.secs - 1 } : d)), 1000
    );
    return () => {
      deskGenRef.current += 1; // invalidate in-flight loads + refresh timer
      clearInterval(tick);
      clearTimeout(deskTimer.current);
    };
  }, [sub, loadDesk, loadGym, canAttendance]);

  /* ---------- tenant state wipe (logout / login / 401) ---------- */
  function clearTenantState({ keepRoute = false } = {}) {
    coreGenRef.current += 1;
    subGenRef.current += 1;
    deskGenRef.current += 1;
    memberSearchSeq.current += 1;
    collectSearchSeq.current += 1;
    collectBusyRef.current = false;
    sheetLockedRef.current = false;
    clearTimeout(deskTimer.current);
    setCore(EMPTY_CORE);
    setSubData({ loading: false, error: '', errorKey: '' });
    setSheet(null);
    setConfirmDlg(null);
    setMemberQ(''); setMemberChip('All'); setMemberResults(null); setMemberSearchError('');
    setCollect({ q: '', selId: '', selStudent: null, amount: '', method: 'upi', busy: false, idemKey: '', paidDate: '', extendMode: 'from_end', renewUntil: '', forMonth: curMonth, tag: 'on_time', customTag: '' });
    setCollectServerResults(null);
    setPinForm({ pin: '', busy: false });
    setAddForm({ name: '', mobile: '', parentName: '', emergency: '', classPlan: '', plan: 'quarterly', start: todayStr(), busy: false });
    setEditForm(null);
    setEnquiryForm({ name: '', mobile: '', goal: 'Free trial', date: todayStr(), time: '10:00 AM', busy: false });
    setEnquiryBusyId('');
    setRegisterForm({ orgName: '', name: '', email: '', password: '', phone: '', businessType: 'gym', busy: false });
    setNoticeForm({ title: '', message: '', audience: 'all', expiryDays: null, custom: '', busy: false });
    setSettingsForm({ instituteName: '', contactPhone: '', contactEmail: '', address: '', currency: 'INR', reminderLeadDays: 7, reminderTemplate: '', busy: false });
    setSettingsLoaded(false);
    settingsSnapshotRef.current = null;
    setAttForm({ q: '', busy: false });
    setPlanForm({ name: '', baseMonthlyFee: '', order: 0, busy: false });
    setDiscountForm({ code: '', description: '', discountType: 'percentage', value: 10, busy: false });
    setTeamForm({ name: '', email: '', phone: '', password: '', role: 'staff', busy: false });
    setReminderForm({ channel: 'whatsapp', busy: false });
    setDietForm({ q: '', studentId: '', title: '', caloriesTarget: '', details: '', pdfUrl: '', busy: false, sendBusy: false });
    setDesk({ payload: '', qr: '', secs: 0, error: '', busy: false });
    setGym({ payload: '', qr: '', gymName: '', locationSet: false, lat: null, lng: null, radiusM: 150, error: '', busy: false, locBusy: false });
    if (!keepRoute) { setTab('home'); setSub(null); }
  }
  const coreErrorCard = () => (
    <div className="card errorcard" role="alert">
      <div className="empty">
        <b>Couldn’t load workspace data</b><br />{core.error}<br />
        Nothing is shown rather than risk showing another workspace’s data.
      </div>
      <button type="button" className="btn" disabled={core.loading} onClick={refreshCore}>
        {core.loading ? 'Retrying…' : 'Retry'}
      </button>
    </div>
  );
  const partialErrorNote = () => (core.partialError ? (
    <div className="expnote" role="alert"><b>Some data couldn’t load:</b> {core.partialError}{' '}
      <button type="button" className="link" style={{ padding: 0 }} onClick={refreshCore}>Retry</button>
    </div>
  ) : null);

  /* ---------- shared rows ---------- */
  /* Member profile opens from ANY name/avatar: resolve the full student
     from the loaded list when only a partial row (payment/attendance)
     was clicked; history fetch fills the rest. */
  const openMember = (studentOrId, fallback = null) => {
    const id = String(studentOrId?._id || studentOrId || '');
    if (!id) return;
    const full = students.find((st) => String(st._id) === id);
    setSheet({ kind: 'member', student: full || fallback || studentOrId });
  };
  const memberRow = (s, i, extra) => (
    <button key={s._id} type="button" className="listrow"
      onClick={() => openMember(s)}>
      <span className={`ini ${accentFor(i)}`}>{initials(s.name)}</span>
      <span className="grow">
        <b>{s.name}</b>
        <span>{memberIdOf(s)} · {planNameOf(s)} · expires {fmtD(s.subscriptionEnd)}</span>
        {dueFor(s) > 0
          ? <span>{s.duesStatusLabel || `${money(dueFor(s))} due`}</span>
          : s.nextDue?.date
            ? <span>Next due {money(s.nextDue.amount || s.monthlyFee || 0)} · {fmtD(`${s.nextDue.date}T12:00:00Z`)} · {dueInLabel(s.nextDue.date)}</span>
            : s.lastFeeLabel ? <span>{s.lastFeeLabel}</span> : null}
      </span>
      {dueFor(s) > 0 && overdueLabelOf(s)
        ? <Pill>{overdueLabelOf(s)}</Pill>
        : extra || <Pill>{dueFor(s) > 0 && statusOf(s) === 'Active' ? 'Dues' : s.duesStatus === 'extended_without_fee' ? 'Extended · ₹0' : (s.duesStatus === 'due_soon' || s.duesDueSoon) ? 'Due soon' : statusOf(s)}</Pill>}
    </button>
  );
  const payRow = (p, i) => {
    const sid = p.student?._id || p.student;
    const inner = (
      <>
        <span className={`ini ${accentFor(i)}`}>{initials(p.student?.name || '?')}</span>
        <span className="grow">
          <b>{p.student?.name || 'Deleted member'}</b>
          <span>{p.method ? `${cap(p.method)} · ` : ''}{relDay(p.paidAt)}{p.forMonth ? ` · fee for ${formatMonthKey(p.forMonth)}` : ''}</span>
          <span style={{ display: 'flex', marginTop: 6 }}><PaymentTagPill payment={p} /></span>
        </span>
        <span className="amt" style={{ color: 'var(--green)' }}>{p.amount > 0 ? `+${money(p.amount)}` : money(0)}</span>
      </>
    );
    return sid && p.student?.name ? (
      <button key={p._id || i} type="button" className="listrow"
        aria-label={`Open profile of ${p.student.name}`}
        onClick={() => openMember(sid, p.student)}>{inner}</button>
    ) : (
      <div key={p._id || i} className="listrow">{inner}</div>
    );
  };
  const genericRow = (title, subText, right, icon, i = 0) => (
    <div className="listrow" key={`${title}-${i}`}>
      <span className={`ini ${accentFor(i)}`}>{icon ? <Ic n={icon} /> : initials(title)}</span>
      <span className="grow"><b>{title}</b><span>{subText}</span></span>
      {right || null}
    </div>
  );
  const subHead = (title, subText) => (
    <div className="backrow">
      <button type="button" className="iconbtn" onClick={() => go('more')} aria-label="Back"><Ic n="back" /></button>
      <div><h2>{title}</h2><div className="gym muted small">{subText}</div></div>
    </div>
  );
  const emptyCard = (text) => <div className="card"><div className="empty">{text}</div></div>;
  const loadingCard = () => (
    <div className="card" aria-busy="true" aria-label="Loading">
      <div className="skl">{[0, 1, 2].map((i) => (
        <div className="skl-row" key={i}><span className="skl-tile" />
          <span className="skl-lines"><span className="skl-line" style={{ display: 'block', width: '62%' }} />
            <span className="skl-line" style={{ display: 'block', width: '42%' }} /></span></div>
      ))}</div>
    </div>
  );

  /* ---------- screens ---------- */
  function renderHome() {
    const hour = istHour();
    const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
    const firstName = (user?.name || 'Admin').split(' ')[0];
    const roleLabel = cap(user?.role || 'admin');
    const head = (
      <div className="head">
        <div className="avatar">{initials(user?.name || 'A')}</div>
        <div className="grow head-greet"><h2><span>{greeting},</span><span>{user?.name || firstName}</span></h2><div className="gym" title={`${gymName} · ${roleLabel}${tenant?.plan ? ` · ${cap(tenant.plan)} plan` : ''}`}>{gymName} · {roleLabel}{tenant?.plan ? ` · ${cap(tenant.plan)} plan` : ''}</div></div>
        <button type="button" className="iconbtn" onClick={() => openSub('gatepass')} aria-label="My Gate Pass" title="My Gate Pass">
          <Ic n="qr" />
        </button>
        {canEnquiries && (
          <button type="button" className="iconbtn" onClick={() => openSub('enquiries')} aria-label={newEnquiries ? `Notifications, ${newEnquiries} new enquiries` : 'Notifications'}>
            <Ic n="bell" />
            {newEnquiries > 0 && <span className="badge">{newEnquiries}</span>}
          </button>
        )}
      </div>
    );
    if (core.error && !core.loading) {
      return <section className="screen on">{head}{coreErrorCard()}</section>;
    }
    return (
      <section className="screen on">
        {head}
        {partialErrorNote()}
        <AdminInstallHint />
        <div className="stats">
          <button type="button" className="stat" onClick={() => go('members')}>
            <span className="ic a-amber"><Ic n="users" /></span>
            <b>{summary?.students?.active ?? '—'}</b><span>Active members</span>
            <em className="up">{plural(summary?.students?.total ?? 0, 'member', 'members')} total</em>
          </button>
          <button type="button" className="stat" onClick={() => openSub('attendance')}>
            <span className="ic a-green"><Ic n="check" /></span>
            <b>{summary?.attendance?.daily ?? '—'}</b><span>Today&apos;s check-ins</span>
            <em className="up">{summary?.attendance?.insideNow ?? 0} in gym now</em>
          </button>
          <button type="button" className="stat" aria-label={`View members who paid in ${monthName}`}
            onClick={() => { setShowAllCollected(false); setSheet({ kind: 'collected', period: 'month' }); }}>
            <span className="ic a-sky"><Ic n="card" /></span>
            <b>{summary ? moneyShort(summary.money?.collectedThisMonth || 0, currency) : '—'}</b>
            <span>Collected · {monthName}</span>
            <em className="up">{plural(summary?.money?.paymentsThisMonth ?? paidMonthPayments.length, 'payment', 'payments')} · view paid members</em>
          </button>
          <button type="button" className="stat" onClick={() => go('payments')}>
            <span className="ic a-coral"><Ic n="wallet" /></span>
            <b>{summary ? money(summary.money?.pendingThisMonth || 0) : '—'}</b>
            <span>Dues pending · {plural(summary?.collection?.studentsDue ?? duesList.length, 'member', 'members')}</span>
            <em className="warn">{canRemind ? 'Send reminders →' : 'View dues →'}</em>
          </button>
        </div>
        <GrowthChart payments={payments} students={students} currency={currency} />
        <div className="sec"><h3>Quick actions</h3></div>
        <div className="qa-grid">
          {canWriteMembers && (
            <button type="button" className="qa" onClick={() => setSheet({ kind: 'addmember' })}>
              <span className="ic a-amber"><Ic n="userplus" /></span>Add member
            </button>
          )}
          {canCollect && (
            <button type="button" className="qa" onClick={() => openCollect(null)}>
              <span className="ic a-green"><Ic n="wallet" /></span>Collect fee
            </button>
          )}
          <button type="button" className="qa" onClick={() => openSub('attendance')}>
            <span className="ic a-sky"><Ic n="scan" /></span>Attendance
          </button>
          {canEnquiries && (
            <button type="button" className="qa" onClick={() => openSub('enquiries')}>
              <span className="ic a-violet"><Ic n="inbox" /></span>Enquiries
              {newEnquiries > 0 && <span className="badge">{newEnquiries}</span>}
            </button>
          )}
        </div>
        {canAttendance && (
        <button type="button" className="qrbanner" onClick={() => openSub('deskqr')}>
          <span className="ic a-amber" style={{ width: 48, height: 48, borderRadius: 16, display: 'grid', placeItems: 'center' }}><Ic n="qr" /></span>
          <span className="grow"><b>Gym QR check-in</b>
            <span>Print the QR poster — members scan + location confirms they are at the gym.</span></span>
          <Ic n="chev" s={18} />
        </button>
        )}
        <div className="sec"><h3>Notices</h3>
          {canNotices && <button type="button" onClick={() => setSheet({ kind: 'notice' })}>+ Add notice</button>}</div>
        <div className="card">
          {activeNotices.length ? (
            <button type="button" className="listrow" onClick={() => openSub('notices')}>
              <span className="ini a-violet"><Ic n="bell" /></span>
              <span className="grow"><b>{activeNotices[0].title}</b>
                <span className="clamp">{activeNotices[0].message}</span></span>
              <span className="pill p-amber">{countdown(activeNotices[0].expiresAt).replace('Auto-deletes ', '')}</span>
            </button>
          ) : core.failed.notices ? (
            <div className="empty">Notices couldn’t load. <button type="button" className="link" onClick={refreshCore}>Retry</button></div>
          ) : (
            <button type="button" className="listrow"
              onClick={() => (canNotices ? setSheet({ kind: 'notice' }) : openSub('notices'))}>
              <span className="ini a-violet"><Ic n="bell" /></span>
              <span className="grow"><b>No active notices</b>
                <span>{canNotices ? 'Tap to post an announcement for members' : 'Announcements will appear here'}</span></span>
              <Ic n="chev" s={18} />
            </button>
          )}
        </div>
        <div className="sec"><h3>Expiring soon</h3>
          <button type="button" onClick={() => go('members')}>View all</button></div>
        {core.loading ? loadingCard() : expiringSoon.length ? (
          <div className="card">
            {expiringSoon.slice(0, 3).map((s, i) => memberRow(s, i, <Pill>Expiring</Pill>))}
          </div>
        ) : emptyCard('Nothing expiring in the next 7 days.')}
        <div className="sec"><h3>Recent payments</h3>
          <button type="button" onClick={() => go('payments')}>View all</button></div>
        {core.loading ? loadingCard() : payments.some((p) => (p.amount || 0) > 0) ? (
          <div className="card">{payments.filter((p) => (p.amount || 0) > 0).slice(0, 3).map(payRow)}</div>
        ) : emptyCard('No payments recorded yet.')}
      </section>
    );
  }

  function renderMembers() {
    return (
      <section className="screen on">
        <div className="pagehead"><h2>Members</h2>
          <p>{summary?.students?.active ?? students.filter((s) => s.status === 'active').length} active · {plural(duesList.length, 'member', 'members')} with dues pending · {plural(upcomingList.length, 'member', 'members')} due in next 30 days</p></div>
        <div className="search"><Ic n="search" />
          <input className="input" aria-label="Search members" placeholder="Search name, phone or member ID…"
            value={memberQ} onChange={(e) => setMemberQ(e.target.value)} autoComplete="off" /></div>
        <div className="chips chips-scroll">
          {['All', 'Active', 'Expired', 'Dues', 'Upcoming dues'].map((c) => (
            <button key={c} type="button" className={`chip${memberChip === c ? ' on' : ''}`}
              onClick={(e) => { setMemberChip(c); pillIntoView(e); }}>{c}</button>
          ))}
        </div>
        {memberChip === 'Dues' && memberRows.length > 0 && (
          <p className="small muted" style={{ margin: '0 2px 12px' }}>
            {plural(memberRows.length, 'member', 'members')} · {money(memberRows.reduce((sum, x) => sum + dueFor(x), 0))} pending · most overdue first
          </p>
        )}
        {core.error && !core.loading ? coreErrorCard()
          : memberSearchError ? (
            <div className="card errorcard" role="alert"><div className="empty">{memberSearchError}</div></div>
          ) : core.loading && !students.length ? loadingCard() : memberRows.length ? (
          <><div className="card">{memberRows.slice(0, 50).map((s, i) => memberRow(s, i))}</div>{memberRows.length > 50 && <p className="small muted" style={{ marginTop: 10 }}>Showing first 50 of {memberRows.length} — refine your search to see the rest.</p>}</>
        ) : (
          <div className="card"><div className="empty">
            No members match{memberQ ? ` “${memberQ}”` : ''}.<br />Try a name, phone or member ID.
          </div></div>
        )}
        {canWriteMembers && (
          <button type="button" className="btn" style={{ marginTop: 16 }}
            onClick={() => setSheet({ kind: 'addmember' })}>+ Add member</button>
        )}
      </section>
    );
  }

  const viewAllBtn = (expanded, total, cap, onToggle) => (total > 4 ? (
    <button type="button" className="viewall" aria-expanded={expanded} onClick={onToggle}>
      {expanded ? 'View less' : `View all (${total > cap ? `${cap} of ${total}` : total})`}
      <span className="viewall-chev" style={{ transform: expanded ? 'rotate(-90deg)' : 'rotate(90deg)' }}>
        <Ic n="chev" s={16} />
      </span>
    </button>
  ) : null);
  const pillIntoView = (e) => e.currentTarget.scrollIntoView(
    { behavior: 'smooth', inline: 'center', block: 'nearest' });

  function renderPayments() {
    const collected = summary?.money?.collectedThisMonth
      ?? monthPayments.reduce((sum, p) => sum + (p.amount || 0), 0);
    if (core.error && !core.loading) {
      return (
        <section className="screen on">
          <div className="pagehead"><h2>Payments</h2><p>Fees, dues and collections for {gymName}</p></div>
          {coreErrorCard()}
        </section>
      );
    }
    return (
      <section className="screen on">
        <div className="pagehead"><h2>Payments</h2>
          <p>Fees, dues and collections for {gymName}</p></div>
        {partialErrorNote()}
        {core.paymentsTruncated && (
          <div className="expnote" role="alert"><b>Very large payment history:</b> dues below are
            computed from the latest 5,000 payments and may be incomplete.</div>
        )}
        <button type="button" className="summary" style={{ width: '100%', textAlign: 'left' }}
          aria-label={`View members who paid in ${monthName}`}
          onClick={() => { setShowAllCollected(false); setSheet({ kind: 'collected', period: 'month' }); }}>
          <span className="small muted">Collected in {monthName} · {plural(paidMonthPayments.length, 'payment', 'payments')}</span>
          <div className="big">{money(collected)}</div>
          <span className="small muted">
            UPI {moneyShort(methodTotals.upi, currency)} · Cash {moneyShort(methodTotals.cash, currency)} · Card {moneyShort(methodTotals.card, currency)}
            {methodTotals.other > 0 ? ` · Other ${moneyShort(methodTotals.other, currency)}` : ''}
            {' · '}Tap to see who paid
          </span>
        </button>
        <div className="mini">
          <div className="stat"><b>{money(summary?.money?.pendingThisMonth ?? duesList.reduce((s, x) => s + dueFor(x), 0))}</b>
            <span>Dues pending · {plural(summary?.collection?.studentsDue ?? duesList.length, 'member', 'members')}</span></div>
          <button type="button" className="stat" aria-label="View members who paid today"
            onClick={() => { setShowAllCollected(false); setSheet({ kind: 'collected', period: 'today' }); }}>
            <b>{money(paidTodayPayments.reduce((s, p) => s + (p.amount || 0), 0))}</b>
            <span>Collected today · {plural(paidTodayPayments.length, 'payment', 'payments')} · tap to see who paid</span>
          </button>
        </div>
        <div className="sec"><h3>Dues to collect</h3>
          {canRemind && <button type="button" onClick={() => openSub('reminders')}>Remind all</button>}</div>
        {!core.loading && duesList.length > 0 && (
          <p className="small muted" style={{ margin: '-6px 2px 12px' }}>
            {plural(duesList.length, 'member', 'members')} · {money(duesList.reduce((sum, x) => sum + dueFor(x), 0))} pending · most overdue first
          </p>
        )}
        {core.loading ? loadingCard() : duesList.length ? (
          <div className="card">
            {duesList.slice(0, showAllDues ? 50 : 4).map((s, i) => (
              <div className="listrow" key={s._id}>
                <button type="button" className="grow" style={{ display: 'flex', gap: 12, alignItems: 'center', textAlign: 'left', minWidth: 0 }}
                  aria-label={`Open profile of ${s.name}`} onClick={() => openMember(s)}>
                  <span className={`ini ${accentFor(i)}`}>{initials(s.name)}</span>
                  <span className="grow"><b>{s.name}</b>
                    <span>{s.duesStatusLabel || `${memberIdOf(s)} · expires ${fmtD(s.subscriptionEnd)}`}</span>
                    {overdueLabelOf(s) && (
                      <span style={{ display: 'flex', marginTop: 6 }}><Pill>{overdueLabelOf(s)}</Pill></span>
                    )}
                    {s.lastFeeLabel && <span>{s.lastFeeLabel}</span>}</span>
                </button>
                <span style={{ textAlign: 'right' }}>
                  <span className="amt">{money(dueFor(s))}</span><br />
                  {canCollect && (
                    <button type="button" className="link" style={{ padding: '4px 0' }}
                      onClick={() => openCollect(s)}>Collect</button>
                  )}
                </span>
              </div>
            ))}
          </div>
        ) : emptyCard('No dues pending — nothing is overdue.')}
        {!core.loading && viewAllBtn(showAllDues, duesList.length, 50,
          () => setShowAllDues((v) => !v))}
        <div className="sec"><h3>Upcoming dues</h3>
          <span className="small muted">Next 30 days</span></div>
        <p className="small muted" style={{ margin: '-6px 2px 12px' }}>
          Members appear here up to 30 days before their due date, and as
          “due soon” in the last 7 days. They join Dues pending only after
          the due date passes unpaid — upcoming amounts are not counted above.
        </p>
        {core.loading ? loadingCard() : upcomingList.length ? (
          <>
            <div className="card">
              {upcomingList.slice(0, showAllUpcoming ? 50 : 4).map((s, i) => (
                <div className="listrow" key={s._id}>
                  <button type="button" className="grow" style={{ display: 'flex', gap: 12, alignItems: 'center', textAlign: 'left', minWidth: 0 }}
                    aria-label={`Open profile of ${s.name}`} onClick={() => openMember(s)}>
                    <span className={`ini ${accentFor(i)}`}>{initials(s.name)}</span>
                    <span className="grow"><b>{s.name}</b>
                      <span>{dueInLabel(s.nextDue.date)} · {money(s.nextDue.amount || s.monthlyFee || 0)} by {fmtD(`${s.nextDue.date}T12:00:00Z`)}</span>
                      {s.lastFeeLabel && <span>{s.lastFeeLabel}</span>}</span>
                  </button>
                  <span style={{ textAlign: 'right' }}>
                    <span className="amt">{money(s.nextDue.amount || s.monthlyFee || 0)}</span><br />
                    {canCollect && (
                      <button type="button" className="link" style={{ padding: '4px 0' }}
                        onClick={() => openCollect(s)}>Collect</button>
                    )}
                  </span>
                </div>
              ))}
            </div>
            {viewAllBtn(showAllUpcoming, upcomingList.length, 50,
              () => setShowAllUpcoming((v) => !v))}
          </>
        ) : emptyCard('No dues coming up in the next 30 days.')}

        <div className="sec"><h3>Recent transactions</h3>
          <span className="small muted">Paid fees + ₹0 extensions</span></div>
        <div className="chips chips-scroll" role="group" aria-label="Filter by fee tag">
          {[['all', 'All tags'], ...PAYMENT_TAGS.map((t) => [t.value, t.label]), ['untagged', 'Untagged']]
            .map(([value, label]) => (
              <button key={value} type="button" aria-pressed={payTagFilter === value}
                className={`chip${payTagFilter === value ? ' on' : ''}`}
                onClick={(e) => { setPayTagFilter(value); setShowAllTxns(false); pillIntoView(e); }}>{label}</button>
            ))}
        </div>
        {core.loading ? loadingCard() : (() => {
          const filtered = payments.filter((p) => payTagFilter === 'all'
            || (payTagFilter === 'untagged' ? !p.tag : p.tag === payTagFilter));
          return filtered.length ? (
            <>
              <div className="card">{filtered.slice(0, showAllTxns ? 20 : 4).map(payRow)}</div>
              {viewAllBtn(showAllTxns, filtered.length, 20, () => setShowAllTxns((v) => !v))}
            </>
          ) : emptyCard(payTagFilter === 'all' ? 'No transactions yet.' : 'No payments with this tag yet.');
        })()}
        {canCollect && (
          <button type="button" className="btn" style={{ marginTop: 16 }} onClick={() => openCollect(null)}>
            + Record fee
          </button>
        )}
      </section>
    );
  }

  function renderMore() {
    const modules = [
      ...(canEnquiries ? [['enquiries', 'inbox', 'a-violet', 'Enquiries', 'Free-trial leads', newEnquiries || '']] : []),
      ['notices', 'bell', 'a-violet', 'Notices', 'Announcements & offers', activeNotices.length || ''],
      ...(canAttendance ? [['deskqr', 'qr', 'a-amber', 'Gym QR (print)', 'Poster + GPS check-in', '']] : []),
      ['attendance', 'check', 'a-green', 'Attendance', 'Today’s roster', ''],
      ['plans', 'card', 'a-sky', 'Fees & Plans', 'Plans + add-ons', ''],
      ['discounts', 'tag', 'a-coral', 'Discounts', 'Offers & coupons', ''],
      ['diet', 'bowl', 'a-green', 'Diet Plans', 'Member meal plans', ''],
      ['reminders', 'send', 'a-amber', 'Reminders', 'WhatsApp / SMS dues', ''],
      ['team', 'shield', 'a-violet', 'Team & Staff', 'Roles & access', ''],
      ['gatepass', 'qr', 'a-green', 'My Gate Pass', 'Staff ID, PIN & door entry', ''],
      ...(isSuperAdmin ? [['workspaces', 'building', 'a-sky', 'Workspaces', 'Client gyms', '']] : []),
      ['landing', 'globe', 'a-green', 'Landing Page', 'Workspace website', ''],
      ...(canOwnerAdmin ? [['audit', 'list', 'a-coral', 'Audit Logs', 'Admin activity', '']] : []),
      ...(canOwnerAdmin ? [['myplan', 'wallet', 'a-amber', 'My Plan', 'Feasy subscription & billing', '']] : []),
      ['settings', 'gear', 'a-amber', 'Settings', 'Branding & contact', ''],
    ];
    return (
      <section className="screen on">
        <div className="pagehead"><h2>More</h2>
          <p>All Feasy admin modules for {gymName}</p></div>
        <div className="tiles">
          {modules.map(([key, icon, acc, title, subText, badge]) => (
            <button key={key} type="button" className={`tile ${lockedSub(key) ? 'tile-locked' : ''}`} onClick={() => openSub(key)}>
              {lockedSub(key)
                ? <span className="lockbadge"><Ic n="lock" s={13} /> {lockedSub(key)[2]}</span>
                : badge ? <span className="badge">{badge}</span> : null}
              <span className={`ic ${acc}`}><Ic n={icon} /></span>
              <b>{title}</b><span>{subText}</span>
            </button>
          ))}
          {isSuperAdmin && (
            <button type="button" className="tile" onClick={() => setSheet({ kind: 'register' })}>
              <span className="ic a-violet"><Ic n="building" /></span>
              <b>Register Workspace</b><span>Provision a new client gym</span>
            </button>
          )}
          <button type="button" className={`tile ${lockedSub('reports') ? 'tile-locked' : ''}`} onClick={() => openSub('reports')}>
            {lockedSub('reports') && <span className="lockbadge"><Ic n="lock" s={13} /> {lockedSub('reports')[2]}</span>}
            <span className="ic a-sky"><Ic n="chart" /></span>
            <b>Reports</b><span>Collections &amp; growth</span>
          </button>
        </div>
        <button type="button" className="btn danger" style={{ marginTop: 20 }}
          onClick={() => askConfirm({
            title: 'Log out?',
            message: 'You will need your email and password to sign in again on this phone. Workspace data will be cleared from this screen.',
            confirmLabel: 'Log out',
            danger: true,
            onConfirm: () => {
              clearTenantState();
              window.location.hash = '#/home';
              logout();
              toast('Logged out of admin panel');
            },
          })}>
          Log out
        </button>
        <p className="small muted" style={{ textAlign: 'center', marginTop: 16 }}>
          Feasy Admin · {gymName} workspace
        </p>
      </section>
    );
  }

  /* ---------- sub screens ---------- */
  function renderSub() {
    const d = subData;
    const SUB_TITLES = {
      attendance: 'Attendance', plans: 'Fees & Plans', discounts: 'Discounts',
      reminders: 'Reminders', team: 'Team & Staff', gatepass: 'My Gate Pass', workspaces: 'Workspaces',
      audit: 'Audit Logs', settings: 'Settings', reports: 'Reports', myplan: 'My Plan',
    };
    if (d.error && d.errorKey === sub && SUB_TITLES[sub]) {
      return (
        <section className="screen on">
          {subHead(SUB_TITLES[sub], gymName)}
          <div className="card errorcard" role="alert">
            <div className="empty"><b>Couldn’t load {SUB_TITLES[sub]}</b><br />{d.error}</div>
            <button type="button" className="btn" disabled={d.loading} onClick={() => loadSub(sub)}>
              {d.loading ? 'Retrying…' : 'Retry'}
            </button>
          </div>
        </section>
      );
    }
    if (sub === 'notices') {
      return (
        <section className="screen on">
          {subHead('Notices', 'Announcements shown in the member app')}
          {canNotices
            ? <button type="button" className="btn" onClick={() => setSheet({ kind: 'notice' })}>+ Add notice</button>
            : readOnlyNote('notices')}
          <p className="small muted" style={{ lineHeight: 1.6, margin: '14px 2px' }}>
            Every notice needs an expiry. It <b style={{ color: 'var(--amber2)' }}>auto-deletes</b> after
            expiry and disappears from the member app — no manual cleanup.
          </p>
          {activeNotices.length ? (
            <div className="card">
              {activeNotices.map((n) => (
                <div className="notice" key={n._id}>
                  <div className="row" style={{ alignItems: 'flex-start' }}>
                    <span className="ini a-violet"><Ic n="bell" /></span>
                    <div className="grow"><b>{n.title}</b>
                      <span className="meta">{!n.audience || n.audience === 'all' ? 'All members' : n.audience} · Posted {fmtD(n.createdAt)}</span></div>
                    {canNotices && (
                      <button type="button" className="delbtn" onClick={() => deleteNotice(n)} aria-label="Delete notice">
                        <Ic n="trash" s={19} />
                      </button>
                    )}
                  </div>
                  <p>{n.message}</p>
                  <div className="pillrow">
                    <span className="pill p-amber">{countdown(n.expiresAt)}</span>
                    <span className="pill p-sky">Expires {fmtDT(n.expiresAt)}</span>
                  </div>
                </div>
              ))}
            </div>
          ) : core.failed.notices ? (
            <div className="card errorcard" role="alert"><div className="empty">Notices couldn’t load.</div>
              <button type="button" className="btn" onClick={refreshCore}>Retry</button></div>
          ) : emptyCard('No active notices. Post one — it will show in the member app until it expires.')}
        </section>
      );
    }
    if (sub === 'enquiries') {
      const statusLabel = { new: 'New', contacted: 'Contacted', converted: 'Joined', closed: 'Closed' };
      if (!canEnquiries) {
        return (
          <section className="screen on">
            {subHead('Enquiries', 'Free-trial leads')}
            {emptyCard('Enquiries contain lead contact details and are available to owner, admin and staff roles only.')}
          </section>
        );
      }
      return (
        <section className="screen on">
          {subHead('Enquiries', 'Free-trial leads from your landing page')}
          {core.failed.enquiries ? (
            <div className="card errorcard" role="alert">
              <div className="empty"><b>Enquiries couldn’t load</b><br />{core.partialError}</div>
              <button type="button" className="btn" onClick={refreshCore}>Retry</button>
            </div>
          ) : core.loading && !enquiries.length ? loadingCard() : enquiries.length ? (
            <div className="card">
              {enquiries.map((e, i) => (
                <button key={e._id} type="button" className="listrow"
                  onClick={() => setSheet({ kind: 'enquiryDetail', enquiry: e })}>
                  <span className={`ini ${accentFor(i)}`}>{initials(e.name)}</span>
                  <span className="grow"><b>{e.name}</b>
                    <span>{e.mobile || 'No mobile'} · {e.goal || 'Enquiry'} · {relDay(e.createdAt)}</span></span>
                  <Pill>{statusLabel[e.status] || cap(e.status)}</Pill>
                </button>
              ))}
            </div>
          ) : emptyCard('No enquiries yet — leads from your landing page will appear here.')}
          <button type="button" className="btn ghost" style={{ marginTop: 10 }}
            onClick={() => setSheet({ kind: 'enquiry' })}>+ Log new enquiry</button>
        </section>
      );
    }
    if (sub === 'deskqr') {
      return (
        <section className="screen on">
          {subHead('Gym QR (print)', 'Print this poster at the entrance — no screen needed')}
          <div className="gym-poster">
            <div className="gym-poster-badge">Member check-in</div>
            <div className="gym-poster-name">{gym.gymName || gymName}</div>
            <div className="gym-poster-qr">
              {gym.qr
                ? <img src={gym.qr} alt="Gym check-in QR code" />
                : <div className="empty" style={{ color: 'var(--muted)' }}>{gym.busy ? 'Loading gym QR…' : 'QR unavailable'}</div>}
            </div>
            <div className="gym-poster-title">Scan to check in</div>
            <div className="gym-poster-sub">Open the member app → Scan QR → point at this code</div>
          </div>
          {gym.error && <div className="expnote"><b>Gym QR:</b> {gym.error} <button type="button" className="link" onClick={loadGym}>Retry</button></div>}
          <button type="button" className="btn" disabled={!gym.qr} onClick={() => downloadPosterPdf(gym.qr, gym.gymName || gymName)}>
            Download colour PDF poster (print this)
          </button>
          <div className="sec"><h3>Gym location</h3></div>
          <div className="card" style={{ padding: 16 }}>
            <p className="small muted" style={{ lineHeight: 1.6, marginBottom: 12 }}>
              {gym.locationSet
                ? <>Location set ✓ — members must be within <b>{gym.radiusM} m</b> of the gym to check in with the poster.</>
                : 'Not set yet. Stand at the gym entrance and tap below — until then poster check-in stays off.'}
            </p>
            {canOwnerAdmin ? (
              <>
                <div className="chips" style={{ marginBottom: 12 }}>
                  {[100, 150, 250].map((r) => (
                    <button key={r} type="button" className={`chip ${gym.radiusM === r ? 'on' : ''}`}
                      onClick={() => pickRadius(r)}>{r} m</button>
                  ))}
                </div>
                <button type="button" className="btn ghost" disabled={gym.locBusy} onClick={setLocationHere}>
                  {gym.locBusy ? 'Getting location…' : gym.locationSet ? 'Update gym location (I am at the gym)' : 'Set gym location (I am at the gym)'}
                </button>
              </>
            ) : readOnlyNote('the gym location (owner/admin only)')}
          </div>
          <div className="sec"><h3>Rotating desk QR</h3></div>
          <p className="small muted" style={{ lineHeight: 1.6, margin: '0 2px 12px' }}>
            Optional, if a screen is ever available at reception. Refreshes in <b>{desk.secs > 0 ? `${desk.secs}s` : 'a moment'}</b> — no GPS needed for this one.
          </p>
          <div className="qrbox">
            {desk.qr
              ? <img src={desk.qr} alt="Rotating desk QR code" />
              : <div className="empty" style={{ color: 'var(--muted)' }}>{desk.busy ? 'Loading…' : 'QR unavailable'}</div>}
          </div>
          {desk.error && <div className="expnote"><b>Desk QR:</b> {desk.error}</div>}
        </section>
      );
    }
    if (sub === 'attendance') {
      const records = d.attendance || [];
      const presentRecords = records.filter((r) => ['present', 'late', 'half_day'].includes(r.status || 'present'));
      const presentIds = new Set(presentRecords.map((r) => String(r.studentId?._id || r.studentId || r.student?._id || '')));
      /* Prefer server summary counts; otherwise the full fetched roster. */
      const presentCount = summary?.attendance?.daily ?? presentIds.size;
      const insideCount = summary?.attendance?.insideNow
        ?? presentRecords.filter((r) => !r.checkOut).length;
      const activeCount = summary?.students?.active ?? students.filter((st) => st.status === 'active').length;
      const doMarkPresent = async (student) => {
        setAttForm((f) => ({ ...f, busy: true }));
        try {
          /* Explicit present endpoint — never the toggle scan, so marking
             present can never check a member out. */
          await AttendanceAPI.manual({ studentId: student._id, date: todayStr(), status: 'present' });
          toast(`${student.name} marked present`);
          setAttForm({ q: '', busy: false });
          loadSub('attendance'); refreshCore();
        } catch (e) {
          toastErr(errMsg(e, 'Could not mark present'));
          setAttForm((f) => ({ ...f, busy: false }));
        }
      };
      const markPresent = async () => {
        const q = attForm.q.trim();
        if (!q || attForm.busy) { if (!q) toastErr('Enter a member ID, phone or barcode first'); return; }
        const qDigits = normalizePhoneQuery(q);
        const matchesLocal = (st) => (st.barcode || '').toLowerCase() === q.toLowerCase()
          || memberIdOf(st).toLowerCase() === q.toLowerCase()
          || String(st._id).toLowerCase() === q.toLowerCase()
          || (qDigits.length >= 10 && normalizePhoneQuery(st.parentPhone) === qDigits);
        let student = students.find(matchesLocal) || null;
        if (!student) {
          setAttForm((f) => ({ ...f, busy: true }));
          try {
            const rows = await StudentsAPI.list({ q: isPhoneLike(q) ? qDigits : q, sort: 'name' });
            const exact = (rows || []).filter(matchesLocal);
            if (exact.length === 1) student = exact[0];
            else if ((rows || []).length === 1) student = rows[0];
            else if ((rows || []).length > 1) {
              toastErr('Multiple members match — use the full member ID');
              setAttForm((f) => ({ ...f, busy: false }));
              return;
            }
          } catch (e) {
            toastErr(errMsg(e, 'Member lookup failed'));
            setAttForm((f) => ({ ...f, busy: false }));
            return;
          }
          setAttForm((f) => ({ ...f, busy: false }));
        }
        if (!student) { toastErr('No member found for that ID / phone / barcode'); return; }
        const existing = records.find(
          (r) => String(r.studentId?._id || r.studentId || '') === String(student._id)
        );
        if (existing && ['present', 'late', 'half_day'].includes(existing.status || 'present') && !existing.checkOut) {
          toast(`${student.name} is already marked present today`);
          return;
        }
        const status = statusOf(student);
        const warnings = [];
        if (status === 'Expired') warnings.push(`${student.name}'s membership expired on ${fmtD(student.subscriptionEnd)}.`);
        if (status === 'Paused') warnings.push(`${student.name}'s membership is paused.`);
        if (status === 'Inactive') warnings.push(`${student.name} is inactive.`);
        if (existing?.checkOut) warnings.push(`${student.name} already checked out today; marking present again will clear that check-out.`);
        if (warnings.length) {
          askConfirm({
            title: 'Mark present anyway?',
            message: warnings.join(' '),
            confirmLabel: 'Mark present',
            danger: status === 'Expired',
            onConfirm: () => doMarkPresent(student),
          });
          return;
        }
        doMarkPresent(student);
      };
      return (
        <section className="screen on">
          {subHead('Attendance', new Date().toLocaleDateString('en-IN', {
            timeZone: IST, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
          }))}
          <div className="mini">
            <div className="stat"><span className="ic a-green"><Ic n="check" /></span>
              <b>{presentCount} present</b><span>{insideCount} in gym now</span></div>
            <div className="stat"><span className="ic a-coral"><Ic n="alert" /></span>
              <b>{Math.max(0, activeCount - presentCount)} absent</b><span>Of {activeCount} active members</span></div>
          </div>
          {canAttendance ? (
            <>
              <div className="sec"><h3>Mark attendance</h3></div>
              <div className="search"><Ic n="search" />
                <input className="input" placeholder="Member ID, phone or barcode…"
                  value={attForm.q} onChange={(e) => setAttForm((f) => ({ ...f, q: e.target.value }))}
                  autoComplete="off" /></div>
              <button type="button" className="btn" disabled={attForm.busy} onClick={markPresent}>
                {attForm.busy ? 'Marking…' : 'Mark present'}
              </button>
            </>
          ) : readOnlyNote('attendance')}
          <div className="sec"><h3>Live check-in feed</h3>
            <button type="button" onClick={() => { loadSub('attendance'); refreshCore(); toast('Feed refreshed'); }}>Refresh</button></div>
          {d.loading && !records.length ? loadingCard() : records.length ? (
            <div className="card">
              {records.map((r, i) => {
                const stu = r.studentId || r.student || {};
                const sid = stu._id || r.studentId;
                return (
                  <button key={r._id || i} type="button" className="listrow"
                    aria-label={`Open profile of ${stu.name || 'member'}`}
                    onClick={() => openMember(sid, stu)}>
                    <span className={`ini ${accentFor(i)}`}>{initials(stu.name || '?')}</span>
                    <span className="grow"><b>{stu.name || 'Member'}</b>
                      <span>{memberIdOf(stu)} · In {timeOf(r.checkIn)}{r.checkOut ? ` · Out ${timeOf(r.checkOut)}` : ''}</span></span>
                    <Pill>{r.status === 'absent' ? 'Absent' : r.checkOut ? 'Done' : 'In gym'}</Pill>
                  </button>
                );
              })}
            </div>
          ) : emptyCard('No check-ins yet today.')}
          <button type="button" className="btn ghost" style={{ marginTop: 16 }}
            onClick={() => navigate('/attendance')}>Open full attendance station</button>
        </section>
      );
    }
    if (sub === 'plans') {
      const cls = d.planClasses || [];
      const subs = d.planSubjects || [];
      return (
        <section className="screen on">
          {subHead('Fees & Plans', 'Membership tiers and add-ons')}
          {d.loading && !cls.length ? loadingCard() : (
            <div className="card">
              {cls.map((c, i) => genericRow(c.name, `${money(c.baseMonthlyFee)} / month · base fee`,
                <Pill>Active</Pill>, 'card', i))}
              {subs.map((s, i) => genericRow(s.name,
                `${money(s.addOnFee)} / month${s.classPlan?.name ? ` · ${s.classPlan.name}` : ''}`,
                <span className="pill p-violet">Add-on</span>, 'plus', cls.length + i))}
              {!cls.length && !subs.length && <div className="empty">No plans yet — add your first plan below.</div>}
            </div>
          )}
          {canOwnerAdmin ? (
            <>
              <button type="button" className="btn" style={{ marginTop: 16 }}
                onClick={() => setSheet({ kind: 'plan' })}>+ Add plan</button>
              <button type="button" className="btn ghost" style={{ marginTop: 10 }}
                onClick={() => navigate('/fees')}>Edit plans &amp; add-ons (full screen)</button>
            </>
          ) : readOnlyNote('plans (owner/admin only)')}
        </section>
      );
    }
    if (sub === 'discounts') {
      const list = d.discounts || [];
      return (
        <section className="screen on">
          {subHead('Discounts', 'Offers applied at billing')}
          {d.loading && !list.length ? loadingCard() : list.length ? (
            <div className="card">
              {list.map((c, i) => (
                <div className="listrow" key={c._id}>
                  <span className={`ini ${accentFor(i)}`}><Ic n="tag" /></span>
                  <span className="grow"><b>{c.code}</b>
                    <span>{c.discountType === 'percentage' ? `${c.value}% off` : `${money(c.value)} off`}
                      {c.description ? ` · ${c.description}` : ''} · used {c.usageCount || 0}{c.usageLimit ? `/${c.usageLimit}` : ''}</span></span>
                  {canOwnerAdmin ? (
                    <button type="button" className={`pill ${c.isActive ? 'p-green' : 'p-coral'}`}
                      onClick={() => askConfirm({
                        title: c.isActive ? `Turn off ${c.code}?` : `Turn on ${c.code}?`,
                        message: c.isActive
                          ? 'Members will no longer be able to use this code at billing.'
                          : 'This code will become usable at billing immediately.',
                        confirmLabel: c.isActive ? 'Turn off' : 'Turn on',
                        danger: c.isActive,
                        onConfirm: async () => { await DiscountsAPI.toggle(c._id); loadSub('discounts'); },
                      })}>{c.isActive ? 'Live' : 'Off'}</button>
                  ) : <Pill>{c.isActive ? 'Live' : 'Off'}</Pill>}
                </div>
              ))}
            </div>
          ) : emptyCard('No discount codes yet.')}
          {canOwnerAdmin
            ? <button type="button" className="btn" style={{ marginTop: 16 }}
                onClick={() => setSheet({ kind: 'discount' })}>+ Create discount</button>
            : readOnlyNote('discounts (owner/admin only)')}
        </section>
      );
    }
    if (sub === 'diet') {
      const withDiet = students.filter((s) => s.dietPlan?.details || s.dietPlan?.pdfUrl);
      const byTitle = {};
      withDiet.forEach((s) => {
        const t = s.dietPlan.title || 'Assigned diet plan';
        byTitle[t] = (byTitle[t] || 0) + 1;
      });
      const q = dietForm.q.trim().toLowerCase();
      const results = students.filter((st) => !q
        || st.name.toLowerCase().includes(q)
        || (st.barcode || '').toLowerCase().includes(q)
        || phoneMatches(st.parentPhone, q)).slice(0, 8);
      const sel = students.find((s) => String(s._id) === String(dietForm.studentId));
      return (
        <section className="screen on">
          {subHead('Diet Plans', 'Assigned to members in the member app')}
          <div className="card">
            {Object.entries(byTitle).map(([title, count], i) => genericRow(
              title, `${count} member${count === 1 ? '' : 's'}`, <Pill>Active</Pill>, 'bowl', i
            ))}
            {!withDiet.length && <div className="empty">No diet plans assigned yet.</div>}
          </div>
          <div className="sec"><h3>Assign to member</h3></div>
          <div className="search"><Ic n="search" />
            <input className="input" placeholder="Search member name or phone…"
              value={dietForm.q}
              onChange={(e) => setDietForm((f) => ({ ...f, q: e.target.value, studentId: '' }))}
              autoComplete="off" /></div>
          {!sel && q && (
            <div className="card" style={{ marginBottom: 14 }}>
              {results.length ? results.map((s, i) => (
                <div key={s._id} className="studentrow">
                <button type="button" className="grow" style={{ display: 'flex', gap: 12, alignItems: 'center', textAlign: 'left', minWidth: 0 }}
                  onClick={() => setDietForm((f) => ({
                    ...f, studentId: s._id, q: s.name,
                    title: s.dietPlan?.title || f.title,
                    caloriesTarget: s.dietPlan?.caloriesTarget || f.caloriesTarget,
                    details: s.dietPlan?.details || f.details,
                    pdfUrl: s.dietPlan?.pdfUrl || '',
                  }))}>
                  <span className={`ini ${accentFor(i)}`}>{initials(s.name)}</span>
                  <span className="grow"><b>{s.name}</b><span>{memberIdOf(s)} · {s.parentPhone}</span></span>
                  {s.dietPlan?.title ? <Pill>Active</Pill> : null}
                </button>
                <button type="button" className="link" aria-label={`Open profile of ${s.name}`}
                  onClick={() => openMember(s)}>Profile</button>
                </div>
              )) : <div className="empty">No member matches “{dietForm.q}”.</div>}
            </div>
          )}
          <div className="field"><label htmlFor="diet-title">Plan title</label>
            <input id="diet-title" className="input" placeholder="e.g. Muscle Gain · 2,800 kcal"
              value={dietForm.title} onChange={(e) => setDietForm((f) => ({ ...f, title: e.target.value }))} /></div>
          <div className="field"><label htmlFor="diet-cal">Calories target</label>
            <input id="diet-cal" className="input" inputMode="numeric" placeholder="e.g. 2800"
              value={dietForm.caloriesTarget}
              onChange={(e) => setDietForm((f) => ({ ...f, caloriesTarget: e.target.value }))} /></div>
          <div className="field"><label htmlFor="diet-details">Meal plan</label>
            <textarea id="diet-details" className="input" placeholder="Breakfast, lunch, dinner…"
              value={dietForm.details}
              onChange={(e) => setDietForm((f) => ({ ...f, details: e.target.value }))} /></div>
          {sel?.dietPlan?.pdfUrl && (
            <p className="small muted" style={{ lineHeight: 1.6, margin: '0 2px 12px' }}>
              Current PDF: <a className="link" style={{ padding: 0 }} href={sel.dietPlan.pdfUrl}
                target="_blank" rel="noreferrer">open</a> — it is kept when you save changes here.
            </p>
          )}
          {canDiet ? (
            <>
              <button type="button" className="btn" disabled={!sel || dietForm.busy}
                onClick={async () => {
                  if (dietForm.busy) return;
                  setDietForm((f) => ({ ...f, busy: true }));
                  try {
                    await DietAPI.updateStudent(sel._id, {
                      title: dietForm.title.trim() || 'Diet Plan',
                      caloriesTarget: Number(dietForm.caloriesTarget) || 0,
                      details: dietForm.details,
                      /* Preserve the existing PDF — omitting pdfUrl wipes it server-side. */
                      pdfUrl: dietForm.pdfUrl || sel.dietPlan?.pdfUrl || '',
                    });
                    toast(`Diet plan assigned to ${sel.name.split(' ')[0]}`);
                    refreshCore();
                  } catch (e) { toastErr(errMsg(e, 'Could not assign diet plan')); }
                  setDietForm((f) => ({ ...f, busy: false }));
                }}>
                {sel ? `Assign plan to ${sel.name.split(' ')[0]}` : 'Select a member to assign'}
              </button>
              {sel && (sel.dietPlan?.details || sel.dietPlan?.pdfUrl) && (
                <button type="button" className="btn ghost" style={{ marginTop: 10 }}
                  disabled={dietForm.sendBusy}
                  onClick={() => askConfirm({
                    title: `Send diet plan to ${sel.name.split(' ')[0]}?`,
                    message: `The plan will be sent by WhatsApp to ${sel.parentPhone}. If WhatsApp is not configured on the server, the send is simulated (logged only, not delivered) and will be labelled as such.`,
                    confirmLabel: 'Send via WhatsApp',
                    onConfirm: async () => {
                      setDietForm((f) => ({ ...f, sendBusy: true }));
                      try {
                        const message = `Hi ${sel.name}, here is your ${sel.dietPlan?.title || 'diet plan'} from ${gymName}.`;
                        const res = await DietAPI.send(sel._id, {
                          channel: 'whatsapp', message, text: message,
                        });
                        const status = res?.dispatchResult?.status || res?.status;
                        toast(status === 'simulated'
                          ? 'Diet plan simulated — WhatsApp not configured, nothing was delivered'
                          : `Diet plan sent to ${sel.name.split(' ')[0]}`);
                      } finally {
                        setDietForm((f) => ({ ...f, sendBusy: false }));
                      }
                    },
                  })}>
                  {dietForm.sendBusy ? 'Sending…' : 'Send plan via WhatsApp'}
                </button>
              )}
              <button type="button" className="btn ghost" style={{ marginTop: 10 }}
                onClick={() => navigate('/diet-plans')}>Bulk upload &amp; templates (full screen)</button>
            </>
          ) : readOnlyNote('diet plans')}
        </section>
      );
    }
    if (sub === 'reminders') {
      const list = d.reminderList || [];
      const logs = d.reminderLogs || [];
      const doSend = async (channel, targets) => {
        setReminderForm({ channel, busy: true });
        try {
          const res = await RemindersAPI.send({
            studentIds: targets.map((st) => st._id), channel,
            template: settings?.reminderTemplate || undefined,
          });
          const summary = res.summary || {};
          const parts = [];
          if (summary.sent) parts.push(`${summary.sent} sent`);
          if (summary.simulated) parts.push(`${summary.simulated} simulated (not delivered — ${channel === 'sms' ? 'no SMS provider' : 'WhatsApp not configured'})`);
          if (summary.failed) parts.push(`${summary.failed} failed`);
          toast(`Reminders: ${parts.join(', ') || 'done'}`,
            summary.failed && !summary.sent && !summary.simulated ? 'error' : 'ok');
          loadSub('reminders');
        } catch (e) { toastErr(errMsg(e, 'Could not send reminders')); }
        setReminderForm((f) => ({ ...f, busy: false }));
      };
      const send = (channel, targets, audienceLabel) => {
        if (!targets.length) { toastErr('No members to remind right now'); return; }
        if (reminderForm.busy) return;
        askConfirm({
          title: `Send ${channel === 'sms' ? 'SMS' : 'WhatsApp'} reminders?`,
          message: channel === 'sms'
            ? `SMS is simulated — there is no SMS provider configured, so ${targets.length} ${audienceLabel} member(s) will be logged only and nothing will be delivered.`
            : `${targets.length} ${audienceLabel} member(s) will get the reminder template by WhatsApp. If WhatsApp is not configured on the server, sends are simulated (logged only) and labelled as such.`,
          confirmLabel: channel === 'sms' ? 'Simulate SMS' : 'Send WhatsApp',
          onConfirm: () => doSend(channel, targets),
        });
      };
      return (
        <section className="screen on">
          {subHead('Reminders', 'Fee dues & expiry nudges')}
          <div className="card">
            {genericRow(`${plural(duesList.length, 'member', 'members')} with dues pending`,
              `${money(duesList.reduce((sum, x) => sum + dueFor(x), 0))} pending · template ready`,
              <Pill>Due</Pill>, 'send', 0)}
            {genericRow(`${list.length} expiring in 7 days`, 'Renewal reminders ready to send',
              <span className="pill p-sky">Expiry</span>, 'clock', 1)}
            {logs[0] && genericRow('Last reminder',
              `${relDay(logs[0].sentAt)} · ${logs[0].student?.name || 'Member'} · ${logs[0].status === 'simulated' ? 'simulated (not delivered)' : logs[0].status}`,
              <Pill>{logs[0].status === 'simulated' ? 'Simulated' : 'Done'}</Pill>, 'check', 2)}
          </div>
          {canRemind ? (
            <>
              <div className="btnrow">
                <button type="button" className="btn" disabled={reminderForm.busy || !duesList.length}
                  onClick={() => send('whatsapp', duesList, 'with dues')}>
                  WhatsApp dues ({duesList.length})
                </button>
                <button type="button" className="btn ghost" disabled={reminderForm.busy || !list.length}
                  onClick={() => send('whatsapp', list, 'expiring')}>
                  WhatsApp expiring ({list.length})
                </button>
              </div>
              <button type="button" className="btn ghost" style={{ marginTop: 10 }}
                disabled={reminderForm.busy || !(duesList.length || list.length)}
                onClick={() => send('sms',
                  [...duesList, ...list.filter((st) => !duesList.some((x) => x._id === st._id))],
                  'dues/expiring')}>
                Send SMS (simulated — no SMS provider)
              </button>
            </>
          ) : readOnlyNote('reminders')}
          <div className="sec"><h3>Expiring in 7 days</h3></div>
          {list.length ? <div className="card">{list.map((st, i) => memberRow(st, i))}</div>
            : emptyCard('Nobody expiring in the next 7 days.')}
          <div className="sec"><h3>Recent reminders</h3></div>
          {logs.length ? (
            <div className="card">
              {logs.slice(0, 10).map((l, i) => (
                <button key={l._id || i} type="button" className="listrow"
                  aria-label={`Open profile of ${l.student?.name || 'member'}`}
                  onClick={() => openMember(l.student?._id || l.student, l.student)}>
                  <span className={`ini ${accentFor(i)}`}>{initials(l.student?.name || '?')}</span>
                  <span className="grow"><b>{l.student?.name || 'Member'}</b>
                    <span>{cap(l.channel)} · {relDay(l.sentAt)} · {(l.message || '').slice(0, 60)}</span></span>
                  <Pill>{l.status === 'sent' ? 'Done' : l.status === 'simulated' ? 'Simulated' : cap(l.status)}</Pill>
                </button>
              ))}
            </div>
          ) : emptyCard('No reminders sent yet.')}
        </section>
      );
    }
    return renderSub2();
  }

  function renderSub2() {
    const d = subData;
    if (sub === 'gatepass') {
      const g = d.gatePass || {};
      return (
        <section className="screen on">
          {subHead('My Gate Pass', 'Staff door entry & attendance')}
          <div className="card" style={{ textAlign: 'center', padding: 20 }}>
            <div className="small muted">Staff gate ID</div>
            <div style={{ fontSize: 28, fontWeight: 800, letterSpacing: 1 }}>{g.gateId || '—'}</div>
            <p className="small muted">{g.name} · {cap(g.role || '')} · {g.pinSet ? (g.gateEnabled ? 'Gate PIN set · enabled' : 'PIN set · gate disabled by owner') : 'No gate PIN yet'}</p>
            {g.qrPayload && <GateQr payload={g.qrPayload} />}
            <p className="small muted">Show this QR at the gate and enter your 4-digit PIN, or use the button below. Door bridge: {g.bridge || 'offline'}{g.doorUnlockFeature ? '' : ' · door unlock not in plan'}</p>
            <p className="small">{g.today?.inside ? 'You are checked in (inside)' : 'You are not checked in'}</p>
            <button type="button" className="btn" onClick={async () => {
              const pin = window.prompt('Set your 4-digit gate PIN');
              if (!pin) return;
              try { await UsersAPI.setMyGatePin(pin); toast('Gate PIN set'); loadSub('gatepass'); }
              catch (e) { toastErr(e.message || 'Could not set gate PIN'); }
            }}>{g.pinSet ? 'Reset gate PIN' : 'Set gate PIN'}</button>
            <button type="button" className="btn ghost" style={{ marginTop: 10 }} onClick={async () => {
              try {
                const r = await UsersAPI.myGateUnlock();
                toast(r.action === 'out' ? 'Checked out' : r.action === 'already' ? 'Already checked in' : 'Checked in');
                if (r.unlock?.message) toast(r.unlock.message);
                loadSub('gatepass');
              } catch (e) { toastErr(e.message || 'Gate action failed'); }
            }}>{g.today?.inside ? 'Exit — check out' : 'Entry — check in / unlock'}</button>
          </div>
        </section>
      );
    }
    if (sub === 'team') {
      const team = d.team || [];
      const canManage = user?.role === 'owner' || user?.role === 'admin' || isSuperAdmin;
      return (
        <section className="screen on">
          {subHead('Team & Staff', 'Who can access this workspace')}
          {d.loading && !team.length ? loadingCard() : team.length ? (
            <div className="card">
              {team.map((u, i) => genericRow(u.name,
                `${u.email} · ${u.gateId || 'no gate ID'} · ${u.gateEnabled && u.gatePinSet ? 'gate on' : 'gate off'}`,
                <Pill>{cap(u.role)}</Pill>, null, i))}
            </div>
          ) : emptyCard('No team members found.')}
          {canManage && (
            <button type="button" className="btn" style={{ marginTop: 16 }}
              onClick={() => setSheet({ kind: 'team' })}>+ Invite staff</button>
          )}
          {canManage ? (
            <button type="button" className="btn ghost" style={{ marginTop: 10 }}
              onClick={() => navigate('/team')}>Manage roles (full screen)</button>
          ) : readOnlyNote('team roles (owner/admin only)')}
        </section>
      );
    }
    if (sub === 'workspaces') {
      const list = d.workspaces || [];
      return (
        <section className="screen on">
          {subHead('Workspaces', 'Client gyms on Feasy (superadmin)')}
          {d.loading && !list.length ? loadingCard() : list.length ? (
            <div className="card">
              {list.map((ws, i) => genericRow(ws.name,
                `${ws.slug} · ${cap(ws.businessType || 'gym')}${ws.owner?.email ? ` · ${ws.owner.email}` : ''}`,
                String(ws._id) === String(tenant?.id) ? <Pill>Current</Pill>
                  : <Pill>{cap(ws.status || 'Active')}</Pill>, 'building', i))}
            </div>
          ) : emptyCard('No workspaces found.')}
          {isSuperAdmin && (
            <>
              <button type="button" className="btn" style={{ marginTop: 16 }}
                onClick={() => setSheet({ kind: 'register' })}>+ Register workspace</button>
              <button type="button" className="btn ghost" style={{ marginTop: 10 }}
                onClick={() => navigate('/workspaces')}>Manage workspaces (full screen)</button>
            </>
          )}
        </section>
      );
    }
    if (sub === 'landing') {
      const slug = tenant?.slug;
      const url = slug ? `${MAIN_ORIGIN}/w/${slug}` : MAIN_ORIGIN;
      const weekAgo = Date.now() - 7 * 864e5;
      const weekEnquiries = enquiries.filter((e) => new Date(e.createdAt).getTime() >= weekAgo).length;
      return (
        <section className="screen on">
          {subHead('Landing Page', 'Your public workspace website')}
          <div className="summary">
            <span className="small muted">Workspace website</span>
            <div style={{ fontFamily: "'Inter',-apple-system,system-ui,sans-serif", fontSize: 19, fontWeight: 700, margin: '6px 0', overflowWrap: 'anywhere' }}>
              {url.replace(/^https?:\/\//, '')}
            </div>
            <span className="small muted">Free-trial form feeds the Enquiries inbox · Member Login button included</span>
          </div>
          <div className="card">
            {genericRow('Enquiries this week', `${weekEnquiries} leads · ${newEnquiries} new`,
              <Pill>Live</Pill>, 'inbox', 0)}
            {genericRow('Member app (PWA)', 'Installable · PIN login · QR check-in',
              <Pill>Live</Pill>, 'phone', 1)}
          </div>
          <div className="btnrow">
            <a className="btn" style={{ display: 'grid', placeItems: 'center' }}
              href={url} target="_blank" rel="noreferrer">Preview site</a>
            <button type="button" className="btn ghost" onClick={async () => {
              try { await navigator.clipboard.writeText(url); toast('Landing link copied'); }
              catch { toastErr(`Copy failed — link: ${url}`); }
            }}>Copy link</button>
          </div>
        </section>
      );
    }
    if (sub === 'audit') {
      const logs = d.audit || [];
      return (
        <section className="screen on">
          {subHead('Audit Logs', 'Every admin action, recorded')}
          {d.loading && !logs.length ? loadingCard() : logs.length ? (
            <div className="card">
              {logs.slice(0, 30).map((l, i) => genericRow(
                l.description || l.action,
                `${l.userName || 'System'} · ${l.entityType || ''} · ${fmtDT(l.createdAt)}`,
                null, 'list', i
              ))}
            </div>
          ) : emptyCard('No audit records found.')}
          <button type="button" className="btn ghost" style={{ marginTop: 16 }}
            onClick={() => navigate('/audit-logs')}>Filter audit logs (full screen)</button>
        </section>
      );
    }
    if (sub === 'settings') {
      const set = (k) => (e) => setSettingsForm((f) => ({ ...f, [k]: e.target.value }));
      const disabled = !canOwnerAdmin || !settingsLoaded || settingsForm.busy;
      const saveSettings = async () => {
        if (settingsForm.busy) return;
        if (!settingsLoaded || !settingsSnapshotRef.current) {
          toastErr('Settings have not loaded yet — wait or retry before saving');
          return;
        }
        if (!settingsForm.instituteName.trim()) { toastErr('Gym name is required'); return; }
        if (settingsForm.contactEmail.trim()
          && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(settingsForm.contactEmail.trim())) {
          toastErr('Enter a valid contact email'); return;
        }
        const lead = Number(settingsForm.reminderLeadDays);
        if (!Number.isFinite(lead) || lead < 0 || lead > 90) {
          toastErr('Reminder lead time must be 0–90 days'); return;
        }
        /* Dirty fields only — a blank/unchanged field can never overwrite
           saved branding, contact details or the reminder template. */
        const snap = settingsSnapshotRef.current;
        const payload = {};
        const branding = {};
        if (settingsForm.instituteName.trim() !== snap.instituteName) payload.instituteName = settingsForm.instituteName.trim();
        if (settingsForm.currency !== snap.currency) payload.currency = settingsForm.currency;
        if (lead !== Number(snap.reminderLeadDays)) payload.reminderLeadDays = lead;
        if (settingsForm.reminderTemplate !== snap.reminderTemplate) payload.reminderTemplate = settingsForm.reminderTemplate;
        for (const k of ['contactPhone', 'contactEmail', 'address']) {
          if (settingsForm[k].trim() !== (snap[k] || '')) branding[k] = settingsForm[k].trim();
        }
        if (Object.keys(branding).length) payload.branding = branding;
        if (!Object.keys(payload).length) { toast('No changes to save'); return; }
        setSettingsForm((f) => ({ ...f, busy: true }));
        try {
          await SettingsAPI.update(payload);
          settingsSnapshotRef.current = { ...settingsForm, busy: false };
          await refreshSettings();
          toast('Settings saved — member app & landing updated');
        } catch (e) { toastErr(errMsg(e, 'Could not save settings')); }
        setSettingsForm((f) => ({ ...f, busy: false }));
      };
      return (
        <section className="screen on">
          {subHead('Settings', 'Branding & contact')}
          {!settingsLoaded && d.loading ? loadingCard() : null}
          {!canOwnerAdmin && readOnlyNote('settings (owner/admin only)')}
          <div className="sec"><h3>Appearance</h3></div>
          <div className="appearance-seg" role="group" aria-label="Appearance theme">
            <button type="button" className={theme === 'dark' ? 'on' : ''} aria-pressed={theme === 'dark'} onClick={() => setTheme('dark')}>Linear Dark</button>
            <button type="button" className={theme === 'light' ? 'on' : ''} aria-pressed={theme === 'light'} onClick={() => setTheme('light')}>Apple Light</button>
          </div>
          <div className="sec"><h3>Branding &amp; contact</h3></div>
          <div className="field"><label htmlFor="set-name">Gym name</label>
            <input id="set-name" className="input" disabled={disabled} value={settingsForm.instituteName} onChange={set('instituteName')} /></div>
          <div className="field"><label htmlFor="set-phone">Contact / WhatsApp</label>
            <input id="set-phone" className="input" inputMode="tel" placeholder="+91 …" disabled={disabled}
              value={settingsForm.contactPhone} onChange={set('contactPhone')} /></div>
          <div className="field"><label htmlFor="set-email">Contact email</label>
            <input id="set-email" className="input" type="email" disabled={disabled}
              value={settingsForm.contactEmail} onChange={set('contactEmail')} /></div>
          <div className="field"><label htmlFor="set-address">Address</label>
            <input id="set-address" className="input" disabled={disabled} value={settingsForm.address} onChange={set('address')} /></div>
          <div className="field"><label htmlFor="set-currency">Currency</label>
            <select id="set-currency" className="input" disabled={disabled} value={settingsForm.currency} onChange={set('currency')}>
              <option value="INR">₹ Indian Rupee</option><option value="USD">$ US Dollar</option>
              <option value="EUR">€ Euro</option><option value="GBP">£ British Pound</option>
              <option value="AED">AED Dirham</option>
            </select></div>
          <div className="field"><label htmlFor="set-lead">Reminder lead time (days)</label>
            <input id="set-lead" className="input" inputMode="numeric" disabled={disabled}
              value={settingsForm.reminderLeadDays} onChange={set('reminderLeadDays')} /></div>
          <div className="field"><label htmlFor="set-template">Reminder template</label>
            <textarea id="set-template" className="input" disabled={disabled}
              value={settingsForm.reminderTemplate} onChange={set('reminderTemplate')} /></div>
          {canOwnerAdmin && (
            <>
              <button type="button" className="btn" disabled={disabled} onClick={saveSettings}>
                {settingsForm.busy ? 'Saving…' : settingsLoaded ? 'Save settings' : 'Loading settings…'}
              </button>
              <button type="button" className="btn ghost" style={{ marginTop: 10 }}
                onClick={() => navigate('/settings')}>Advanced settings (full screen)</button>
            </>
          )}
        </section>
      );
    }
    if (sub === 'reports') {
      const monthly = d.charts?.monthlyCollection || [];
      const subs = summary?.subscriptions || {};
      return (
        <section className="screen on">
          {subHead('Reports', 'Collections & growth — live from your data')}
          <div className="summary">
            <span className="small muted">Collected in {monthName}</span>
            <div className="big">{money(summary?.money?.collectedThisMonth || 0)}</div>
            <span className="small muted">
              Expected {money(summary?.money?.expectedMonthly || 0)} / month · dues {money(summary?.money?.pendingThisMonth || 0)}
            </span>
          </div>
          <div className="mini">
            <div className="stat"><b>{summary?.students?.active ?? '—'}</b><span>Active members</span></div>
            <div className="stat"><b>{subs.expired ?? '—'}</b><span>Expired memberships</span></div>
            <div className="stat"><b>{summary?.attendance?.monthly ?? '—'}</b><span>Check-ins this month</span></div>
            <div className="stat"><b>{moneyShort(summary?.money?.collectedAllTime || 0, currency)}</b><span>Collected all time</span></div>
          </div>
          <div className="sec"><h3>Monthly collection</h3></div>
          {monthly.length ? (
            <div className="card">
              {monthly.map((m, i) => genericRow(
                m.label || m.month || `Month ${i + 1}`,
                m.month || 'Collection',
                <span className="amt">{money(m.total ?? m.amount ?? m.value ?? 0)}</span>, 'chart', i
              ))}
            </div>
          ) : emptyCard('No collection history yet.')}
          <p className="small muted" style={{ lineHeight: 1.6, marginTop: 14 }}>
          </p>
        </section>
      );
    }
    if (sub === 'myplan') {
      const p = d.myPlan;
      if (!p) {
        return (
          <section className="screen on">
            {subHead('My Plan', 'Your Feasy subscription')}
            {d.loading ? loadingCard() : (
              <div className="card errorcard" role="alert">
                <div className="empty"><b>Couldn’t load My Plan</b><br />{d.error || 'Please retry.'}</div>
                <button type="button" className="btn" onClick={() => loadSub('myplan')}>Retry</button>
              </div>
            )}
          </section>
        );
      }
      const planCur = p.currency || currency;
      const planMoney = (a) => moneyFmt(a, planCur);
      const monthly = p.priceMonthly ?? p.price;
      const statusRaw = String(
        (p.state && p.state !== 'active' ? p.state : p.planStatus || p.state || 'active')
      ).toLowerCase();
      const statusLabel = statusRaw.split(/[\s_-]+/).map(cap).join(' ');
      const statusClass = ['active', 'paid'].includes(statusRaw) ? 'p-green'
        : ['expired', 'suspended', 'cancelled', 'canceled', 'inactive'].includes(statusRaw) ? 'p-coral'
          : 'p-amber';
      const daysLeft = p.daysLeft == null ? null : Number(p.daysLeft);
      const needsRenewal = ['expired', 'suspended'].includes(statusRaw)
        || (daysLeft != null && Number.isFinite(daysLeft) && daysLeft <= 7);
      const daysText = daysLeft == null || !Number.isFinite(daysLeft) ? null
        : daysLeft < 0 ? `Expired ${Math.abs(daysLeft)} ${Math.abs(daysLeft) === 1 ? 'day' : 'days'} ago`
          : daysLeft === 0 ? 'Expires today'
            : `${daysLeft} ${daysLeft === 1 ? 'day' : 'days'} left`;
      const FEATURE_LABELS = [
        ['landing', 'Landing page'], ['memberApp', 'Member app'],
        ['qrAttendance', 'QR attendance'], ['gpsCheckin', 'GPS check-in'],
        ['notices', 'Notices'], ['enquiries', 'Enquiries'],
        ['diet', 'Diet plans'], ['discounts', 'Discounts'],
        ['reminders', 'Reminders'], ['whatsapp', 'WhatsApp messaging'],
        ['reports', 'Reports'], ['audit', 'Audit logs'],
        ['customDomain', 'Custom domain'], ['doorUnlock', 'QR door unlock'],
        ['multiBranch', 'Multi-branch'], ['whiteLabel', 'White label'],
      ];
      const knownKeys = new Set(FEATURE_LABELS.map(([k]) => k));
      const extraFeatures = Object.keys(p.features || {})
        .filter((k) => !knownKeys.has(k))
        .map((k) => [k, cap(k.replace(/([a-z0-9])([A-Z])/g, '$1 $2'))]);
      const featureRows = [...FEATURE_LABELS, ...extraFeatures];
      const usageBar = (label, used, limit) => {
        const usedN = Number(used) || 0;
        const unlimited = limit == null;
        const limitN = unlimited ? null : Number(limit);
        const pct = unlimited || !limitN ? (unlimited ? 100 : 0)
          : Math.min(100, Math.round((usedN / limitN) * 100));
        const over = !unlimited && limitN != null && usedN > limitN;
        const near = !unlimited && pct >= 90;
        return (
          <div className="myplan-usage" key={label}>
            <div className="row between">
              <b>{label}</b>
              <span className="small muted">
                {usedN.toLocaleString('en-IN')} / {unlimited ? 'Unlimited' : limitN.toLocaleString('en-IN')}
              </span>
            </div>
            <div className="myplan-bar" role="progressbar" aria-label={`${label} usage`}
              aria-valuenow={unlimited ? undefined : usedN}
              aria-valuemax={unlimited ? undefined : limitN}>
              <span className={over ? 'over' : near ? 'near' : unlimited ? 'unlimited' : ''}
                style={{ width: `${pct}%` }} />
            </div>
            <span className="small muted">
              {unlimited ? 'No limit on your plan'
                : over ? `Over the limit by ${(usedN - limitN).toLocaleString('en-IN')}`
                  : `${Math.max(0, limitN - usedN).toLocaleString('en-IN')} remaining`}
            </span>
          </div>
        );
      };
      const domains = p.domains || [];
      const planPayments = [...(p.planPayments || [])]
        .sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0));
      const contactPhone = p.branding?.contactPhone || '';
      const contactEmail = p.branding?.contactEmail || '';
      const renewMsg = `Hi Feasy, I'd like to renew / upgrade the Feasy plan for ${p.workspace?.name || gymName}.`;
      return (
        <section className="screen on">
          {subHead('My Plan', 'Your Feasy subscription & billing')}
          <div className="myplan-wrap">
            <div className="summary myplan-hero">
              <div className="row between" style={{ alignItems: 'flex-start' }}>
                <span className="small muted">
                  {p.workspace?.name || gymName}
                  {p.workspace?.slug ? ` · ${p.workspace.slug}` : ''}
                </span>
                <span className={`pill ${statusClass}`}>{statusLabel}</span>
              </div>
              <div className="big">{p.planName || cap(p.plan) || 'Feasy plan'}</div>
              <span className="small muted">
                {monthly != null ? `${planMoney(monthly)}/month` : 'Price on request'}
                {p.priceYearly != null ? ` · ${planMoney(p.priceYearly)}/year` : ''}
              </span>
              <div className="pillrow" style={{ marginTop: 14 }}>
                <span className="pill p-sky">
                  {p.planExpiresAt ? `Expires ${fmtD(p.planExpiresAt)}` : 'No expiry date set'}
                </span>
                {daysText && (
                  <span className={`pill ${needsRenewal ? 'p-coral' : 'p-green'}`}>{daysText}</span>
                )}
              </div>
            </div>
            {needsRenewal && (
              <div className="myplan-warn" role="alert">
                <Ic n="alert" s={20} />
                <span>
                  <b>{statusRaw === 'suspended' ? 'Your workspace is suspended.'
                    : statusRaw === 'expired' || (daysLeft != null && daysLeft < 0)
                      ? 'Your Feasy plan has expired.'
                      : daysLeft === 0 ? 'Your Feasy plan expires today.'
                        : `Your Feasy plan renews in ${daysLeft} ${daysLeft === 1 ? 'day' : 'days'}.`}</b>{' '}
                  Contact Feasy to renew so your workspace keeps running without interruption.
                </span>
              </div>
            )}
            <div className="sec"><h3>Available plans</h3></div>
            <div className="myplan-billing" role="group" aria-label="Billing period">
              <button type="button" className={planBilling === 'monthly' ? 'on' : ''}
                onClick={() => setPlanBilling('monthly')}>Monthly</button>
              <button type="button" className={planBilling === 'yearly' ? 'on' : ''}
                onClick={() => setPlanBilling('yearly')}>Yearly · 2 months free</button>
            </div>
            <div className="myplan-plans">
              {(p.availablePlans || []).map((pl, idx, all) => {
                const curIdx = all.findIndex((x) => x.id === p.plan);
                const isCur = pl.id === p.plan;
                const isUp = idx > curIdx;
                const price = planBilling === 'yearly' ? (pl.yearlyPrice ?? pl.priceYearly) : (pl.price ?? pl.priceMonthly);
                const featSet = new Set(pl.features || []);
                const upMsg = `Hi, I want to ${isUp ? 'upgrade' : 'change'} ${p.workspace?.name || gymName} from ${p.planName || cap(p.plan)} to ${pl.name} (${planBilling}) plan.`;
                return (
                  <div className={`card myplan-plan ${isCur ? 'current' : ''}`} key={pl.id}>
                    <div className="row between" style={{ alignItems: 'flex-start' }}>
                      <b className="myplan-plan-name">{pl.name}</b>
                      {isCur && <span className="pill p-green">Current plan</span>}
                      {!isCur && isUp && <span className="pill p-amber">Upgrade</span>}
                    </div>
                    <div className="myplan-plan-price">
                      {price != null ? planMoney(price) : '—'}
                      <span className="small muted">/{planBilling === 'yearly' ? 'year' : 'month'}</span>
                    </div>
                    <span className="small muted">
                      {pl.limits?.maxMembers == null && pl.maxMembers == null ? 'Unlimited members' : `Up to ${(pl.limits?.maxMembers ?? pl.maxMembers)?.toLocaleString('en-IN')} members`}
                      {' · '}
                      {pl.limits?.maxStaff == null && pl.maxStaff == null ? 'Unlimited staff' : `${pl.limits?.maxStaff ?? pl.maxStaff} staff`}
                    </span>
                    <div className="small" style={{ marginTop: 8, lineHeight: 1.6 }}>
                      <b>{idx === 0 ? 'Includes' : `Everything in ${all[idx - 1].name}, plus`}:</b>{' '}
                      {differentiators(all, idx).join(' · ')}
                      {vsCurrent(all, idx, p.plan).length > 0 && (
                        <div style={{ color: '#34d399' }}>vs your plan: {vsCurrent(all, idx, p.plan).join(' · ')}</div>
                      )}
                    </div>
                    <div className="myplan-plan-feats">
                      {FEATURE_LABELS.map(([key, label]) => {
                        const on = pl.featureMap ? Boolean(pl.featureMap[key]) : featSet.has(key);
                        return (
                          <span className={`myplan-plan-feat ${on ? '' : 'off'}`} key={key}>
                            <Ic n={on ? 'check' : 'lock'} s={14} /> {label}
                          </span>
                        );
                      })}
                    </div>
                    {isCur ? (
                      <button type="button" className="btn ghost" disabled>Current plan</button>
                    ) : contactPhone ? (
                      <a className={`btn ${isUp ? '' : 'ghost'}`} style={{ display: 'grid', placeItems: 'center' }}
                        href={`https://wa.me/${waNumber(contactPhone)}?text=${encodeURIComponent(upMsg)}`}
                        target="_blank" rel="noreferrer">
                        {isUp ? `Upgrade to ${pl.name}` : `Downgrade to ${pl.name} — contact Feasy`}
                      </a>
                    ) : contactEmail ? (
                      <a className={`btn ${isUp ? '' : 'ghost'}`} style={{ display: 'grid', placeItems: 'center' }}
                        href={`mailto:${contactEmail}?subject=${encodeURIComponent(`Feasy plan ${isUp ? 'upgrade' : 'change'} to ${pl.name}`)}&body=${encodeURIComponent(upMsg)}`}>
                        {isUp ? `Upgrade to ${pl.name}` : `Downgrade to ${pl.name} — contact Feasy`}
                      </a>
                    ) : (
                      <span className="small muted">Contact Feasy to {isUp ? 'upgrade' : 'change plan'}.</span>
                    )}
                  </div>
                );
              })}
            </div>
            <div className="card" style={{ padding: 16 }}><PlanCompareTable plans={p.availablePlans || []} currentId={p.plan} /></div>
            <div className="sec"><h3>Usage</h3></div>
            <div className="card myplan-usages">
              {usageBar('Members', p.usage?.members, p.limits?.maxMembers)}
              {usageBar('Staff', p.usage?.staff, p.limits?.maxStaff)}
            </div>
            <div className="sec"><h3>Features</h3></div>
            <div className="card myplan-features">
              {featureRows.map(([key, label]) => {
                const on = Boolean(p.features?.[key]);
                return (
                  <div className={`myplan-feature ${on ? '' : 'locked'}`} key={key}>
                    <span className={`ini ${on ? 'a-green' : 'a-coral'}`}>
                      <Ic n={on ? 'check' : 'lock'} s={20} />
                    </span>
                    <span className="grow">
                      <b>{label}</b>
                      {key === 'whiteLabel' && <span>White-label — remove Feasy branding, use your own logo/name/colours in member & admin apps</span>}
                      <span>{p.featureSources?.[key] === 'override'
                        ? 'Unlocked by super admin'
                        : on ? 'Included in your plan'
                          : `Locked — upgrade to ${p.featureRequiredPlan?.[key]?.name || 'a higher plan'} to unlock`}</span>
                    </span>
                  </div>
                );
              })}
            </div>
            <div className="sec"><h3>Domains</h3></div>
            {domains.length ? (
              <div className="card">
                {domains.map((dom, i) => genericRow(
                  dom.host || 'Domain',
                  cap(dom.type || 'Domain'),
                  <span className={`pill ${dom.verified ? 'p-green' : 'p-amber'}`}>
                    {dom.verified ? 'Verified' : 'Pending'}
                  </span>, 'globe', i
                ))}
              </div>
            ) : emptyCard('No domains connected yet.')}
            <div className="sec"><h3>Payment history</h3></div>
            {planPayments.length ? (
              <div className="card">
                {planPayments.map((pay, i) => genericRow(
                  fmtD(pay.date),
                  `${cap(pay.method || 'Payment')}${pay.periodFrom || pay.periodTo
                    ? ` · ${fmtD(pay.periodFrom)} – ${fmtD(pay.periodTo)}` : ''}${pay.note ? ` · ${pay.note}` : ''}`,
                  <span className="amt">{planMoney(pay.amount)}</span>, 'wallet', i
                ))}
              </div>
            ) : emptyCard('No payments recorded yet — contact Feasy to renew')}
            {(contactPhone || contactEmail) && (
              <div className="btnrow myplan-contact"
                style={contactPhone ? undefined : { gridTemplateColumns: '1fr' }}>
                {contactPhone && (
                  <a className="btn" style={{ display: 'grid', placeItems: 'center' }}
                    href={`https://wa.me/${waNumber(contactPhone)}?text=${encodeURIComponent(renewMsg)}`}
                    target="_blank" rel="noreferrer">WhatsApp Feasy</a>
                )}
                {contactPhone && (
                  <a className="btn ghost" style={{ display: 'grid', placeItems: 'center' }}
                    href={`tel:+${waNumber(contactPhone)}`}>Call {contactPhone}</a>
                )}
                {!contactPhone && contactEmail && (
                  <a className="btn" style={{ display: 'grid', placeItems: 'center' }}
                    href={`mailto:${contactEmail}?subject=${encodeURIComponent('Feasy plan renewal')}&body=${encodeURIComponent(renewMsg)}`}>
                    Email Feasy
                  </a>
                )}
              </div>
            )}
            <button type="button" className="btn ghost" style={{ marginTop: 10 }}
              disabled={d.loading} onClick={() => loadSub('myplan')}>
              {d.loading ? 'Refreshing…' : 'Refresh plan details'}
            </button>
          </div>
        </section>
      );
    }
    return (
      <section className="screen on">
        {subHead('Module', gymName)}
        {subData.error ? emptyCard(subData.error) : loadingCard()}
      </section>
    );
  }

  /* ---------- sheets ---------- */
  const actionRow = (icon, acc, title, subText, onClick) => (
    <button type="button" className="actionrow" onClick={onClick}>
      <span className={`ini ${acc}`}><Ic n={icon} /></span>
      <span className="grow"><b>{title}</b><span>{subText}</span></span>
      <Ic n="chev" s={18} />
    </button>
  );
  function renderSheet() {
    if (!sheet) return null;
    let body = null;
    if (sheet.kind === 'upgrade') {
      const phone = tenant?.branding?.contactPhone || '';
      const msg = `Hi, I want to upgrade ${gymName} to the ${sheet.plan} plan to unlock ${sheet.label}.`;
      body = (
        <>
          <h3>{sheet.label} is locked</h3>
          <p className="sub">{sheet.label} is available on the <b>{sheet.plan}</b> plan and above.
            Your current plan is <b>{cap(tenant?.plan || 'growth')}</b>.</p>
          <button type="button" className="btn" style={{ width: '100%', marginTop: 12 }}
            onClick={() => { forceCloseSheet(); openSub('myplan'); }}>View plans</button>
          {phone && (
            <a className="btn ghost" style={{ display: 'grid', placeItems: 'center', marginTop: 10 }}
              href={`https://wa.me/${waNumber(phone)}?text=${encodeURIComponent(msg)}`}
              target="_blank" rel="noreferrer">WhatsApp to upgrade</a>
          )}
        </>
      );
    } else if (sheet.kind === 'quickadd') {
      body = (
        <>
          <h3>Quick add</h3><p className="sub">The things you do most at the desk.</p>
          {canWriteMembers && actionRow('userplus', 'a-amber', 'Add member', 'New admission with plan & fees',
            () => setSheet({ kind: 'addmember' }))}
          {canCollect && actionRow('wallet', 'a-green', 'Record fee', 'Search member & record UPI, cash or card',
            () => openCollect(null))}
          {canAttendance && actionRow('scan', 'a-sky', 'Mark attendance', 'Search by ID, phone or barcode',
            () => { forceCloseSheet(); openSub('attendance'); })}
          {canEnquiries && actionRow('inbox', 'a-violet', 'New enquiry', 'Log a walk-in or phone lead',
            () => setSheet({ kind: 'enquiry' }))}
          {canNotices && actionRow('bell', 'a-violet', 'Post notice', 'Announcement with auto-delete expiry',
            () => setSheet({ kind: 'notice' }))}
        </>
      );
    } else if (sheet.kind === 'collected') {
      const isToday = sheet.period === 'today';
      const paid = isToday ? paidTodayPayments : paidMonthPayments;
      const free = isToday ? freeTodayPayments : freeMonthPayments;
      const total = paid.reduce((sum, p) => sum + (p.amount || 0), 0);
      body = (
        <>
          <h3>{isToday ? 'Collected today' : `Collected in ${monthName}`}</h3>
          <p className="sub">{money(total)} from {plural(paid.length, 'payment', 'payments')} — only members who actually paid are listed.</p>
          {paid.length ? (
            <>
              <div className="card">{paid.slice(0, showAllCollected ? 50 : 4).map(payRow)}</div>
              {viewAllBtn(showAllCollected, paid.length, 50, () => setShowAllCollected((v) => !v))}
            </>
          ) : emptyCard(isToday ? 'Nobody has paid today yet.' : `Nobody has paid in ${monthName} yet.`)}
          {free.length > 0 && (
            <>
              <div className="sec"><h3>Extensions without fee</h3>
                <span className="small muted">₹0 · not collected</span></div>
              <div className="card">{free.slice(0, 4).map(payRow)}</div>
            </>
          )}
        </>
      );
    } else if (sheet.kind === 'member') {
      const s = { ...sheet.student, ...(memberHistory.data?.student || {}) };
      const due = dueFor(s);
      const devices = (s.memberDevices || []).filter((dv) => new Date(dv.expiresAt) > new Date()).length
        || s.memberDeviceCount || 0;
      const validMobile = normalizePhoneQuery(s.parentPhone).length === 10;
      const waText = due > 0
        ? `Hi ${s.name.split(' ')[0]}! Friendly reminder from ${gymName}: your fee of ${money(due)} is due${s.subscriptionEnd ? ` and your ${planNameOf(s)} plan expires on ${fmtD(s.subscriptionEnd)}` : ''}. Please renew at the gym or reply here to pay. Thank you!`
        : s.duesStatus === 'due_soon'
          ? `Hi ${s.name.split(' ')[0]}! Your next fee${s.nextDue?.amount ? ` of ${money(s.nextDue.amount)}` : ''} at ${gymName} is due by ${fmtD(s.subscriptionEnd)}. Renew early to keep training without a break.`
          : statusOf(s) !== 'Active'
            ? `Hi ${s.name.split(' ')[0]}! Your ${planNameOf(s)} plan at ${gymName}${s.subscriptionEnd ? ` expired on ${fmtD(s.subscriptionEnd)}` : ' has expired'}. Renew today to continue your training — reply here and we will help you.`
            : `Hi ${s.name.split(' ')[0]}! This is ${gymName}. Your ${planNameOf(s)} plan is active${s.subscriptionEnd ? ` till ${fmtD(s.subscriptionEnd)}` : ''}. Let us know if you need anything. Happy training!`;
      body = (
        <>
          <MemberHistory
            title="Member"
            subtitle={gymName}
            onClose={closeSheet}
            headerDrag={sheetDragHandlers}
            history={memberHistory.data && String(memberHistory.id) === String(s._id) ? memberHistory.data : null}
            studentFallback={s}
            duesFallback={{
              amountDue: due, dueLabel: s.dueLabel, status: s.duesStatus,
              statusLabel: s.duesStatusLabel, lastFee: s.lastFee, lastFeeLabel: s.lastFeeLabel,
              nextDue: s.nextDue, nextDueLabel: s.nextDueLabel,
              overdueDays: s.duesOverdueDays, overdueLabel: s.duesOverdueLabel || overdueLabelOf(s),
            }}
            money={money}
            extraOverview={(
              <div className="mh-card">
                <h4>Contact &amp; app access</h4>
                <div className="kv"><span>Mobile</span><b>{s.parentPhone || '—'}</b></div>
                <div className="kv"><span>Parent / contact name</span><b>{s.parentName || '—'}</b></div>
                <div className="kv"><span>Emergency contact</span><b>{s.emergencyContact || 'Not recorded'}</b></div>
                <div className="kv"><span>Member app PIN</span><b>{s.memberPinSetAt || s.memberPinSet ? 'Set' : 'Not set / unknown'}</b></div>
                <div className="kv"><span>Remembered phones</span><b>{devices ? `${devices} phone${devices === 1 ? '' : 's'}` : '—'}</b></div>
              </div>
            )}
            actions={(
              <>
                {validMobile
                  ? <a href={`tel:+${waNumber(s.parentPhone)}`}><Ic n="phone" s={20} />Call</a>
                  : <button type="button" disabled><Ic n="phone" s={20} />Call</button>}
                {validMobile
                  ? <a href={`https://wa.me/${waNumber(s.parentPhone)}?text=${encodeURIComponent(waText)}`}
                      target="_blank" rel="noreferrer"><Ic n="msg" s={20} />WhatsApp</a>
                  : <button type="button" disabled><Ic n="msg" s={20} />WhatsApp</button>}
                {canCollect
                  ? <button type="button" className="primary" onClick={() => openCollect(s)}><Ic n="wallet" s={20} />Collect</button>
                  : <button type="button" disabled><Ic n="wallet" s={20} />Collect</button>}
                {canWriteMembers
                  ? <button type="button" onClick={() => openEdit(s)}><Ic n="edit" s={20} />Edit</button>
                  : <button type="button" disabled><Ic n="edit" s={20} />Edit</button>}
              </>
            )}
          />
          {memberHistory.error && String(memberHistory.id) === String(s._id) && (
            <p className="small muted" style={{ marginTop: 12 }}>{memberHistory.error}</p>
          )}
          {canOwnerAdmin && (
            <div className="btnrow" style={{ marginTop: 14 }}>
              <button type="button" className="btn ghost"
                onClick={() => { setPinForm({ pin: '', busy: false }); setSheet({ kind: 'pin', student: s }); }}>
                Set / reset PIN
              </button>
              <button type="button" className="btn ghost"
                onClick={() => { setPinForm({ pin: '', busy: false }); setSheet({ kind: 'pin', student: s, revoke: true }); }}>
                Revoke phones
              </button>
            </div>
          )}
          <button type="button" className="btn ghost" style={{ marginTop: 10 }}
            onClick={() => navigate(`/students/${s._id}`)}>Full member profile</button>
        </>
      );
    } else if (sheet.kind === 'pin') {
      const s = sheet.student;
      body = (
        <>
          <h3>Member PIN</h3>
          <p className="sub">
            {sheet.revoke
              ? `Resetting the PIN signs out all remembered phones for ${s.name}. Set a new 4-digit PIN to revoke them.`
              : `Set a 4-digit PIN for ${s.name} to log in to the member app. Stored hashed on the server — never on the phone.`}
          </p>
          <div className="field"><label htmlFor="pin-input">New 4-digit PIN</label>
            <input id="pin-input" className="input" inputMode="numeric" maxLength={4}
              placeholder="••••" autoComplete="off"
              style={{ letterSpacing: '.5em', textAlign: 'center', fontSize: 22 }}
              value={pinForm.pin}
              onChange={(e) => setPinForm((f) => ({ ...f, pin: digits(e.target.value).slice(0, 4) }))} /></div>
          <button type="button" className="btn" disabled={pinForm.busy || pinForm.pin.length !== 4}
            onClick={() => (sheet.revoke ? askConfirm({
              title: 'Revoke remembered phones?',
              message: `Resetting the PIN signs out all remembered phones for ${s.name}. They will need the new PIN to log in again.`,
              confirmLabel: 'Reset PIN & revoke',
              danger: true,
              onConfirm: () => savePin(s),
            }) : savePin(s))}>
            {pinForm.busy ? 'Saving…' : sheet.revoke ? 'Reset PIN & revoke phones' : 'Save PIN'}
          </button>
        </>
      );
    } else if (sheet.kind === 'collect') {
      body = (
        <>
          <h3>Record fee</h3>
          <p className="sub">Search the member, confirm the amount, and record the payment.</p>
          {!collectSel && (
            <>
              <div className="field" style={{ marginBottom: 8 }}>
                <label htmlFor="collect-q">Search member</label>
                <div className="search" style={{ marginBottom: 0 }}><Ic n="search" />
                  <input id="collect-q" className="input" placeholder="Name, mobile or member ID…"
                    autoComplete="off" value={collect.q}
                    onChange={(e) => setCollect((c) => ({ ...c, q: e.target.value }))} /></div>
              </div>
              <div className="picklabel">
                {collect.q.trim()
                  ? (collectAllResults.length
                    ? `${collectAllResults.length} member${collectAllResults.length === 1 ? '' : 's'} found${collectAllResults.length > collectResults.length ? ` · showing first ${collectResults.length}, refine search` : ''}`
                    : `No member matches “${collect.q.trim()}”`)
                  : `All members · dues first${collectAllResults.length > collectResults.length ? ` · showing first ${collectResults.length} of ${collectAllResults.length}` : ''}`}
              </div>
              <div style={{ marginBottom: 16 }}>
                {collectResults.length ? collectResults.map((s, i) => (
                  <button key={s._id} type="button" className="studentrow" disabled={collect.busy}
                    onClick={() => setCollect((c) => ({
                      ...c, selId: s._id, selStudent: s,
                      amount: dueFor(s) || s.monthlyFee || '', idemKey: newIdempotencyKey(),
                    }))}>
                    <span className={`ini ${accentFor(i)}`}>{initials(s.name)}</span>
                    <span className="grow"><b>{s.name}</b>
                      <span>{memberIdOf(s)} · {planNameOf(s)} · {s.parentPhone}</span></span>
                    {dueFor(s) > 0
                      ? <span className="pill p-amber">{money(dueFor(s))} due</span>
                      : <span className="pill p-green">Cleared</span>}
                  </button>
                )) : <div className="empty" style={{ padding: '18px 8px' }}>Try a name, mobile number or member ID.</div>}
              </div>
            </>
          )}
          {collectSel && (
            <div className="selectedcard">
              <span className="ini a-amber">{initials(collectSel.name)}</span>
              <span className="grow"><b>{collectSel.name}</b>
                <span>{memberIdOf(collectSel)} · {planNameOf(collectSel)} plan · {dueFor(collectSel) > 0 ? `${money(dueFor(collectSel))} due` : collectSel.duesStatus === 'extended_without_fee' ? (collectSel.duesStatusLabel || `extended without fee till ${fmtD(collectSel.subscriptionEnd)}`) : (collectSel.duesStatus === 'due_soon' || collectSel.duesDueSoon) ? (collectSel.nextDueLabel || 'due soon') : `paid till ${fmtD(collectSel.subscriptionEnd)}`}</span></span>
              <button type="button" className="changebtn" disabled={collect.busy}
                onClick={() => setCollect((c) => ({ ...c, selId: '', selStudent: null, amount: '', idemKey: newIdempotencyKey() }))}>Change</button>
            </div>
          )}
          <div className="field"><label htmlFor="collect-amt">Amount ({curSym})</label>
            <input id="collect-amt" className="input" inputMode="numeric"
              disabled={collect.busy || collect.tag === 'extension_without_fee'}
              placeholder="Select a member first"
              value={collect.tag === 'extension_without_fee' ? '0' : collect.amount}
              onChange={(e) => setCollect((c) => ({ ...c, amount: e.target.value, idemKey: newIdempotencyKey() }))} />
            {collectSel && (
              <span className="small muted" style={{ display: 'block', marginTop: 7 }}>
                {collect.tag === 'extension_without_fee'
                  ? 'Extension without fee — amount is ₹0 and that fee month is waived, so the member will not show in dues pending.'
                  : dueFor(collectSel) > 0
                    ? `Amount auto-filled from ${collectSel.name.split(' ')[0]}’s dues — edit if part-paying.`
                    : 'No dues pending — enter the renewal amount.'}
              </span>
            )}
          </div>
          <div className="field"><label htmlFor="collect-date">Payment date</label>
            <input id="collect-date" type="date" className="input" disabled={collect.busy}
              value={collect.paidDate || ''} max={todayStr()}
              onChange={(e) => setCollect((c) => ({ ...c, paidDate: e.target.value, idemKey: newIdempotencyKey() }))} /></div>
          <div className="field"><label htmlFor="collect-formonth">Fee for month</label>
            <select id="collect-formonth" className="input" disabled={collect.busy}
              value={collect.forMonth || curMonth}
              onChange={(e) => setCollect((c) => ({ ...c, forMonth: e.target.value, idemKey: newIdempotencyKey() }))}>
              {feeMonthOptions().map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>
            <span className="small muted" style={{ display: 'block', marginTop: 7 }}>
              Which month this fee clears — can differ from the payment date (e.g. December fee paid in January).
            </span></div>
          <span className="small muted" style={{ fontWeight: 600 }}>Fee tag</span>
          <div className="chips chips-scroll" style={{ margin: '8px 0 14px' }} role="group" aria-label="Fee tag">
            {PAYMENT_TAGS.map((t) => (
              <button key={t.value} type="button" disabled={collect.busy} aria-pressed={collect.tag === t.value}
                className={`chip${collect.tag === t.value ? ' on' : ''}`}
                style={collect.tag === t.value ? undefined : { borderColor: `${t.color}66`, color: t.color }}
                onClick={(e) => { pillIntoView(e); setCollect((c) => ({
                  ...c, tag: t.value, idemKey: newIdempotencyKey(),
                  amount: t.value === 'extension_without_fee'
                    ? '0'
                    : (c.tag === 'extension_without_fee' && (!c.amount || Number(c.amount) === 0)
                      ? (dueFor(collectSel) || collectSel?.monthlyFee || '')
                      : c.amount),
                })); }}>
                {t.label}
              </button>
            ))}
          </div>
          {collect.tag === 'other' && (
            <div className="field"><label htmlFor="collect-customtag">Custom tag</label>
              <input id="collect-customtag" className="input" maxLength={40} disabled={collect.busy}
                placeholder="e.g. PT session, Locker fee"
                value={collect.customTag}
                onChange={(e) => setCollect((c) => ({ ...c, customTag: e.target.value, idemKey: newIdempotencyKey() }))} /></div>
          )}
          <span className="small muted" style={{ fontWeight: 600 }}>Extend membership</span>
          <div className="methods" style={{ gridTemplateColumns: 'repeat(2, 1fr)' }}>
            {[['from_end', 'From end date'], ['from_today', 'From today'], ['till_date', 'Till date'], ['none', 'No extend']].map(([value, label]) => (
              <button key={value} type="button" disabled={collect.busy || !collectSel}
                className={`method${collect.extendMode === value ? ' on' : ''}`}
                onClick={() => setCollect((c) => ({ ...c, extendMode: value, idemKey: newIdempotencyKey(),
                  renewUntil: value === 'till_date' && (!c.renewUntil || c.renewUntil <= (collectCurExpiry >= todayStr() ? collectCurExpiry : todayStr()))
                    ? collectNewExpiry || addMonthsToDateStr(todayStr(), collectPlanMonths)
                    : c.renewUntil }))}>{label}</button>
            ))}
          </div>
          {collect.extendMode === 'till_date' && (
            <div className="field"><label htmlFor="collect-until">Renewed till (membership valid till)</label>
              <input id="collect-until" type="date" className="input" disabled={collect.busy}
                value={collect.renewUntil || ''}
                onChange={(e) => setCollect((c) => ({ ...c, renewUntil: e.target.value, idemKey: newIdempotencyKey() }))} /></div>
          )}
          {collectSel && (
            <span className="small muted" style={{ display: 'block', margin: '2px 2px 12px' }}>
              {collect.extendMode === 'from_end'
                ? 'Recommended: adds the plan duration to the current end date, so paid days are never lost.'
                : collect.extendMode === 'from_today'
                  ? 'Adds the plan duration from today, ignoring the current end date.'
                  : collect.extendMode === 'none'
                    ? 'Membership date will not change.'
                    : 'Membership will be valid till the date you select above.'}
              <br />
              Current expiry <b>{fmtDateStr(collectCurExpiry)}</b>
              {' → '}New expiry <b>{fmtDateStr(collectNewExpiry)}</b>
              {dueFor(collectSel) > 0 && collect.extendMode !== 'none' && (
                <><br /><b>Careful:</b> this member still owes {money(dueFor(collectSel))}
                {collectSel.duesForMonth ? ` for ${formatMonthKey(collectSel.duesForMonth)}` : ''}.
                Extending now makes the next cycle due straight away — for a
                last-month fee paid this month, keep the fee month as
                {collectSel.duesForMonth ? ` ${formatMonthKey(collectSel.duesForMonth)}` : ' the month owed'} and
                choose <b>No extend</b>; the next due then shows on the current expiry date.</>
              )}
              {dueFor(collectSel) > 0 && collect.extendMode === 'none' && (
                <><br />This clears the amount owed; next due will show
                {collectSel.nextDue?.date ? ` ${money(collectSel.nextDue.amount || collectSel.monthlyFee || 0)} by ${fmtDateStr(collectSel.nextDue.date)}` : ` on ${fmtDateStr(collectCurExpiry)}`}.</>
              )}
            </span>
          )}
          {collect.tag === 'extension_without_fee' ? (
            <p className="small muted" style={{ margin: '0 2px 12px' }}>
              No payment method needed — no money is collected. Pick the fee month
              being waived above and how far membership extends.
            </p>
          ) : (
            <>
              <span className="small muted" style={{ fontWeight: 600 }}>Payment method</span>
              <div className="methods">
                {[['upi', 'UPI'], ['cash', 'Cash'], ['card', 'Card']].map(([value, label]) => (
                  <button key={value} type="button" disabled={collect.busy}
                    className={`method${collect.method === value ? ' on' : ''}`}
                    onClick={() => setCollect((c) => ({ ...c, method: value, idemKey: newIdempotencyKey() }))}>{label}</button>
                ))}
              </div>
            </>
          )}
          {collect.busy && <p className="small muted" style={{ margin: '0 2px 10px' }}>Recording — please wait, don’t close this sheet.</p>}
          <button type="button" className="btn" disabled={!collectSel || collect.busy} onClick={recordPayment}>
            {collect.busy ? 'Recording…'
              : collectSel
                ? (collect.tag === 'extension_without_fee'
                  ? `Record extension without fee for ${collectSel.name.split(' ')[0]}`
                  : `Record payment for ${collectSel.name.split(' ')[0]}`)
                : 'Select a member to record fee'}
          </button>
        </>
      );
    } else if (sheet.kind === 'editmember' && editForm) {
      const cls = classes.find((c) => c._id === editForm.classPlan);
      const baseFee = cls?.baseMonthlyFee || 0;
      const addOns = Math.max(0, (editForm.monthlyFee || 0)
        - (classes.find((c) => c._id === (sheet.student.classPlan?._id || sheet.student.classPlan))?.baseMonthlyFee || 0));
      const setE = (k) => (e) => setEditForm((f) => ({ ...f, [k]: e.target.value }));
      body = (
        <>
          <h3>Edit member</h3>
          <p className="sub">{memberIdOf(sheet.student)} · updates plan, dates and fee summary.</p>
          <div className="field"><label htmlFor="edit-name">Full name</label>
            <input id="edit-name" className="input" value={editForm.name} onChange={setE('name')} /></div>
          <div className="field"><label htmlFor="edit-mobile">Mobile number</label>
            <input id="edit-mobile" className="input" inputMode="tel" value={editForm.mobile} onChange={setE('mobile')} /></div>
          <div className="field"><label htmlFor="edit-parent">Parent / contact name</label>
            <input id="edit-parent" className="input" placeholder="Contact person name"
              value={editForm.parentName} onChange={setE('parentName')} /></div>
          <div className="field"><label htmlFor="edit-emergency">Emergency contact (separate)</label>
            <input id="edit-emergency" className="input" placeholder="Name · mobile"
              value={editForm.emergency} onChange={setE('emergency')} /></div>
          <div className="field"><label htmlFor="edit-plan">Plan</label>
            <select id="edit-plan" className="input" value={editForm.classPlan} onChange={setE('classPlan')}>
              {classes.length ? classes.map((c) => (
                <option key={c._id} value={c._id}>{c.name} — {money(c.baseMonthlyFee)}/month</option>
              )) : <option value="">No plans yet</option>}
            </select></div>
          <div className="field"><label htmlFor="edit-duration">Duration</label>
            <select id="edit-duration" className="input" value={editForm.plan}
              onChange={(e) => setEditForm((f) => ({
                ...f, plan: e.target.value,
                renews: addMonthsToDateStr(f.start, PLAN_MONTHS[e.target.value] || 1) || f.renews,
              }))}>
              {PLAN_OPTIONS.map((pp) => <option key={pp.value} value={pp.value}>{pp.label}</option>)}
            </select></div>
          <div className="field"><label htmlFor="edit-start">Start date</label>
            <input id="edit-start" className="input" type="date" value={editForm.start}
              onChange={(e) => setEditForm((f) => ({
                ...f, start: e.target.value,
                renews: addMonthsToDateStr(e.target.value, PLAN_MONTHS[f.plan] || 1) || f.renews,
              }))} /></div>
          <div className="field"><label htmlFor="edit-renews">Renews on</label>
            <input id="edit-renews" className="input" type="date" value={editForm.renews} onChange={setE('renews')} />
            <span className="hint">Recalculated from start date + duration; can be corrected manually</span></div>
          <div className="field"><label htmlFor="edit-notes">Notes (optional)</label>
            <textarea id="edit-notes" className="input" placeholder="Anything worth remembering about this member…"
              value={editForm.notes} onChange={setE('notes')} /></div>
          <div className="feesummary">
            <b className="feesummary-title">Membership fee summary</b>
            <span className="hint">Updates as you choose</span>
            <div className="kv"><span>{cls?.name || 'Plan'} base membership fee</span><b>{money(baseFee)}</b></div>
            {(addOns > 0 || editForm.subjects.length > 0) && <div className="kv"><span>Add-ons / Training × {editForm.subjects.length}</span><b>{money(addOns)}</b></div>}
            <div className="kv total"><span>Monthly membership fee</span><b>{money(baseFee + addOns)}</b></div>
          </div>
          <button type="button" className="btn" disabled={editForm.busy} onClick={saveEdit}>
            {editForm.busy ? 'Saving…' : 'Save changes'}
          </button>
          <button type="button" className="btn ghost" style={{ marginTop: 10 }}
            onClick={() => navigate(`/students/${editForm.id}/edit`)}>Full edit form</button>
        </>
      );
    } else if (sheet.kind === 'addmember') {
      body = (
        <>
          <h3>Add member</h3><p className="sub">Creates the member and plan. Record the first fee separately from Collect fee.</p>
          <div className="field"><label htmlFor="add-name">Full name</label>
            <input id="add-name" className="input" placeholder="e.g. Rahul Khanna"
              value={addForm.name} onChange={(e) => setAddForm((f) => ({ ...f, name: e.target.value }))} /></div>
          <div className="field"><label htmlFor="add-mobile">Mobile number</label>
            <input id="add-mobile" className="input" inputMode="tel" placeholder="10-digit mobile"
              value={addForm.mobile} onChange={(e) => setAddForm((f) => ({ ...f, mobile: e.target.value }))} /></div>
          <div className="field"><label htmlFor="add-parent">Parent / contact name</label>
            <input id="add-parent" className="input" placeholder="Contact person name (optional)"
              value={addForm.parentName} onChange={(e) => setAddForm((f) => ({ ...f, parentName: e.target.value }))} /></div>
          <div className="field"><label htmlFor="add-emergency">Emergency contact (separate)</label>
            <input id="add-emergency" className="input" placeholder="Name · mobile"
              value={addForm.emergency} onChange={(e) => setAddForm((f) => ({ ...f, emergency: e.target.value }))} /></div>
          <div className="field"><label htmlFor="add-plan">Plan</label>
            <select id="add-plan" className="input" value={addForm.classPlan || classes[0]?._id || ''}
              onChange={(e) => setAddForm((f) => ({ ...f, classPlan: e.target.value }))}>
              {classes.length ? classes.map((c) => (
                <option key={c._id} value={c._id}>{c.name} — {money(c.baseMonthlyFee)}/month</option>
              )) : <option value="">No plans yet — create one in Fees &amp; Plans</option>}
            </select></div>
          <div className="field"><label htmlFor="add-duration">Duration</label>
            <select id="add-duration" className="input" value={addForm.plan}
              onChange={(e) => setAddForm((f) => ({ ...f, plan: e.target.value }))}>
              {PLAN_OPTIONS.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
            </select></div>
          <div className="field"><label htmlFor="add-start">Joining date</label>
            <input id="add-start" className="input" type="date" value={addForm.start}
              onChange={(e) => setAddForm((f) => ({ ...f, start: e.target.value }))} /></div>
          <button type="button" className="btn" disabled={addForm.busy} onClick={addMember}>
            {addForm.busy ? 'Adding…' : 'Add member'}
          </button>
          <button type="button" className="btn ghost" style={{ marginTop: 10 }}
            onClick={() => navigate('/students/new')}>Full admission form</button>
        </>
      );
    } else if (sheet.kind === 'enquiry') {
      body = (
        <>
          <h3>New enquiry</h3><p className="sub">Log a walk-in, call or WhatsApp lead.</p>
          <div className="field"><label htmlFor="enq-name">Name</label>
            <input id="enq-name" className="input" placeholder="Lead name"
              value={enquiryForm.name} onChange={(e) => setEnquiryForm((f) => ({ ...f, name: e.target.value }))} /></div>
          <div className="field"><label htmlFor="enq-mobile">Mobile number</label>
            <input id="enq-mobile" className="input" inputMode="tel" placeholder="10-digit mobile"
              value={enquiryForm.mobile} onChange={(e) => setEnquiryForm((f) => ({ ...f, mobile: e.target.value }))} /></div>
          <div className="field"><label htmlFor="enq-goal">Interested in</label>
            <select id="enq-goal" className="input" value={enquiryForm.goal}
              onChange={(e) => setEnquiryForm((f) => ({ ...f, goal: e.target.value }))}>
              <option>Free trial</option><option>Monthly plan</option>
              <option>Personal training</option><option>Weight loss program</option>
            </select></div>
          <div className="field"><label htmlFor="enq-date">Preferred date</label>
            <input id="enq-date" className="input" type="date" value={enquiryForm.date}
              onChange={(e) => setEnquiryForm((f) => ({ ...f, date: e.target.value }))} /></div>
          <div className="field"><label htmlFor="enq-time">Preferred time</label>
            <input id="enq-time" className="input" placeholder="e.g. 10:00 AM"
              value={enquiryForm.time} onChange={(e) => setEnquiryForm((f) => ({ ...f, time: e.target.value }))} /></div>
          <button type="button" className="btn" disabled={enquiryForm.busy} onClick={addEnquiry}>
            {enquiryForm.busy ? 'Saving…' : 'Save enquiry'}
          </button>
        </>
      );
    } else if (sheet.kind === 'notice') {
      const ts = noticeExpiryTs();
      body = (
        <>
          <h3>Add notice</h3>
          <p className="sub">Shows in the member app under Notices &amp; support.</p>
          <div className="field"><label htmlFor="notice-title">Title</label>
            <input id="notice-title" className="input" placeholder="e.g. Gym closed on Sunday"
              value={noticeForm.title}
              onChange={(e) => setNoticeForm((f) => ({ ...f, title: e.target.value }))} /></div>
          <div className="field"><label htmlFor="notice-msg">Message</label>
            <textarea id="notice-msg" className="input" placeholder="What should members know?"
              value={noticeForm.message}
              onChange={(e) => setNoticeForm((f) => ({ ...f, message: e.target.value }))} /></div>
          <p className="hint" style={{ margin: '0 2px 16px' }}>Audience: all members — targeted audiences are not supported yet.</p>
          <div className="field"><span style={{ display: 'block', fontSize: 13.5, fontWeight: 600, color: 'var(--muted)', margin: '0 0 8px 2px' }}>
            Expiry — when should it auto-delete? *</span>
            <div className="chips" style={{ marginBottom: 4 }}>
              {[1, 3, 7, 30].map((days) => (
                <button key={days} type="button"
                  className={`chip${noticeForm.expiryDays === days ? ' on' : ''}`}
                  onClick={() => setNoticeForm((f) => ({ ...f, expiryDays: days }))}>
                  {days} day{days === 1 ? '' : 's'}
                </button>
              ))}
              <button type="button"
                className={`chip${noticeForm.expiryDays === 'custom' ? ' on' : ''}`}
                onClick={() => setNoticeForm((f) => {
                  let custom = f.custom;
                  if (!custom) {
                    const p = istParts(Date.now() + 3 * 864e5);
                    custom = `${p.year}-${pad2(p.month)}-${pad2(p.day)}T${pad2(p.hour)}:${pad2(p.minute)}`;
                  }
                  return { ...f, expiryDays: 'custom', custom };
                })}>Custom date &amp; time</button>
            </div></div>
          {noticeForm.expiryDays === 'custom' && (
            <div className="field"><label htmlFor="notice-expiry">Expiry date &amp; time</label>
              <input id="notice-expiry" className="input" type="datetime-local"
                value={noticeForm.custom}
                onChange={(e) => setNoticeForm((f) => ({ ...f, custom: e.target.value }))} /></div>
          )}
          <div className="expnote">
            {ts > Date.now()
              ? <>Expires <b>{fmtDT(ts)}</b> — auto-deletes after expiry and disappears from the member app.</>
              : noticeForm.expiryDays === 'custom' && ts
                ? <><b>Pick a future date &amp; time</b> for expiry.</>
                : <>Pick an expiry above — the notice <b>auto-deletes</b> at that time and disappears from the member app.</>}
          </div>
          <button type="button" className="btn" disabled={!noticeValid || noticeForm.busy} onClick={publishNotice}>
            {noticeForm.busy ? 'Publishing…' : 'Publish notice'}
          </button>
        </>
      );
    } else if (sheet.kind === 'register') {
      const set = (k) => (e) => setRegisterForm((f) => ({ ...f, [k]: e.target.value }));
      body = (
        <>
          <h3>Register workspace</h3>
          <p className="sub">Provision a new client gym on Feasy (superadmin).</p>
          <div className="field"><label htmlFor="reg-org">Gym / workspace name</label>
            <input id="reg-org" className="input" placeholder="e.g. Iron Paradise Fitness"
              value={registerForm.orgName} onChange={set('orgName')} /></div>
          <div className="field"><label htmlFor="reg-owner">Owner name</label>
            <input id="reg-owner" className="input" placeholder="Owner full name"
              value={registerForm.name} onChange={set('name')} /></div>
          <div className="field"><label htmlFor="reg-email">Owner email</label>
            <input id="reg-email" className="input" type="email" placeholder="owner@gym.in"
              value={registerForm.email} onChange={set('email')} /></div>
          <div className="field"><label htmlFor="reg-phone">Owner phone</label>
            <input id="reg-phone" className="input" inputMode="tel" placeholder="10-digit mobile"
              value={registerForm.phone} onChange={set('phone')} /></div>
          <div className="field"><label htmlFor="reg-pass">Initial password</label>
            <input id="reg-pass" className="input" type="password" placeholder="Minimum 6 characters"
              value={registerForm.password} onChange={set('password')} /></div>
          <div className="field"><label htmlFor="reg-type">Business type</label>
            <select id="reg-type" className="input" value={registerForm.businessType} onChange={set('businessType')}>
              <option value="gym">Fitness Centre / Gym / Yoga Studio</option>
              <option value="education">Education / Coaching / Tuition</option>
              <option value="library">Library / Co-working Space</option>
              <option value="general">Subscription / Membership Club</option>
            </select></div>
          <button type="button" className="btn" disabled={registerForm.busy} onClick={registerWorkspace}>
            {registerForm.busy ? 'Creating…' : 'Create workspace'}
          </button>
        </>
      );
    } else if (sheet.kind === 'plan') {
      body = (
        <>
          <h3>Add plan</h3><p className="sub">A membership tier with a base monthly fee.</p>
          <div className="field"><label htmlFor="plan-name">Plan name</label>
            <input id="plan-name" className="input" placeholder="e.g. Quarterly"
              value={planForm.name} onChange={(e) => setPlanForm((f) => ({ ...f, name: e.target.value }))} /></div>
          <div className="field"><label htmlFor="plan-fee">Base monthly fee ({curSym})</label>
            <input id="plan-fee" className="input" inputMode="numeric" placeholder="e.g. 1500"
              value={planForm.baseMonthlyFee}
              onChange={(e) => setPlanForm((f) => ({ ...f, baseMonthlyFee: e.target.value }))} /></div>
          <button type="button" className="btn" disabled={planForm.busy} onClick={async () => {
            if (!planForm.name.trim()) { toastErr('Plan name is required'); return; }
            setPlanForm((f) => ({ ...f, busy: true }));
            try {
              await ClassesAPI.create({
                name: planForm.name.trim(), order: Number(planForm.order) || 0,
                baseMonthlyFee: Number(planForm.baseMonthlyFee) || 0,
              });
              forceCloseSheet(); toast('Plan added');
              setPlanForm({ name: '', baseMonthlyFee: '', order: 0, busy: false });
              loadSub('plans'); refreshCore();
            } catch (e) {
              toastErr(errMsg(e, 'Could not add plan'));
              setPlanForm((f) => ({ ...f, busy: false }));
            }
          }}>{planForm.busy ? 'Saving…' : 'Add plan'}</button>
        </>
      );
    } else if (sheet.kind === 'discount') {
      body = (
        <>
          <h3>Create discount</h3><p className="sub">A coupon code applied at billing.</p>
          <div className="field"><label htmlFor="disc-code">Code</label>
            <input id="disc-code" className="input" placeholder="e.g. NEWYEAR20"
              style={{ textTransform: 'uppercase' }} value={discountForm.code}
              onChange={(e) => setDiscountForm((f) => ({ ...f, code: e.target.value.toUpperCase() }))} /></div>
          <div className="field"><label htmlFor="disc-desc">Description</label>
            <input id="disc-desc" className="input" placeholder="e.g. 20% off Annual"
              value={discountForm.description}
              onChange={(e) => setDiscountForm((f) => ({ ...f, description: e.target.value }))} /></div>
          <div className="field"><label htmlFor="disc-type">Discount type</label>
            <select id="disc-type" className="input" value={discountForm.discountType}
              onChange={(e) => setDiscountForm((f) => ({ ...f, discountType: e.target.value }))}>
              <option value="percentage">Percentage (%)</option>
              <option value="flat">Flat amount ({curSym})</option>
            </select></div>
          <div className="field"><label htmlFor="disc-value">Value</label>
            <input id="disc-value" className="input" inputMode="numeric"
              value={discountForm.value}
              onChange={(e) => setDiscountForm((f) => ({ ...f, value: e.target.value }))} /></div>
          <button type="button" className="btn" disabled={discountForm.busy} onClick={async () => {
            if (!discountForm.code.trim()) { toastErr('Enter coupon code'); return; }
            setDiscountForm((f) => ({ ...f, busy: true }));
            try {
              await DiscountsAPI.create({
                code: discountForm.code.trim(), description: discountForm.description,
                discountType: discountForm.discountType, value: Number(discountForm.value) || 0,
                minOrderAmount: 0, maxDiscountAmount: 0, usageLimit: 0,
              });
              forceCloseSheet(); toast('Discount coupon created!');
              setDiscountForm({ code: '', description: '', discountType: 'percentage', value: 10, busy: false });
              loadSub('discounts');
            } catch (e) {
              toastErr(errMsg(e, 'Could not create coupon'));
              setDiscountForm((f) => ({ ...f, busy: false }));
            }
          }}>{discountForm.busy ? 'Creating…' : 'Create discount'}</button>
        </>
      );
    } else if (sheet.kind === 'team') {
      const set = (k) => (e) => setTeamForm((f) => ({ ...f, [k]: e.target.value }));
      body = (
        <>
          <h3>Invite staff</h3><p className="sub">Add a team member to this workspace.</p>
          <div className="field"><label htmlFor="team-name">Full name</label>
            <input id="team-name" className="input" placeholder="e.g. Rahul Sharma"
              value={teamForm.name} onChange={set('name')} /></div>
          <div className="field"><label htmlFor="team-email">Email</label>
            <input id="team-email" className="input" type="email" placeholder="rahul@domain.com"
              value={teamForm.email} onChange={set('email')} /></div>
          <div className="field"><label htmlFor="team-phone">Mobile phone</label>
            <input id="team-phone" className="input" inputMode="tel" placeholder="10-digit number"
              value={teamForm.phone} onChange={set('phone')} /></div>
          <div className="field"><label htmlFor="team-role">Role</label>
            <select id="team-role" className="input" value={teamForm.role} onChange={set('role')}>
              <option value="admin">Admin (members, fees, settings &amp; team)</option>
              <option value="accountant">Accountant (payments &amp; receipts)</option>
              <option value="staff">Staff (members &amp; record fees)</option>
              <option value="readonly">Read-only (dashboards &amp; lists)</option>
            </select></div>
          <div className="field"><label htmlFor="team-pass">Initial password</label>
            <input id="team-pass" className="input" type="password" placeholder="Minimum 6 characters"
              value={teamForm.password} onChange={set('password')} /></div>
          <button type="button" className="btn" disabled={teamForm.busy} onClick={async () => {
            if (!teamForm.name.trim() || !teamForm.email.trim() || !teamForm.password) {
              toastErr('Name, email, and password are required'); return;
            }
            setTeamForm((f) => ({ ...f, busy: true }));
            try {
              await UsersAPI.create({ ...teamForm, busy: undefined });
              forceCloseSheet(); toast(`Added ${teamForm.name} to workspace`);
              setTeamForm({ name: '', email: '', phone: '', password: '', role: 'staff', busy: false });
              loadSub('team');
            } catch (e) {
              toastErr(errMsg(e, 'Failed to add user'));
              setTeamForm((f) => ({ ...f, busy: false }));
            }
          }}>{teamForm.busy ? 'Adding…' : 'Invite staff'}</button>
        </>
      );
    } else if (sheet.kind === 'enquiryDetail') {
      const e = sheet.enquiry;
      const statusLabel = { new: 'New', contacted: 'Contacted', converted: 'Joined', closed: 'Closed' };
      const validMobile = normalizePhoneQuery(e.mobile).length === 10;
      body = (
        <>
          <div className="row">
            <span className="ini a-violet" style={{ width: 58, height: 58, borderRadius: 20, fontSize: 18 }}>
              {initials(e.name)}
            </span>
            <div className="grow"><h3>{e.name}</h3>
              <p className="sub" style={{ margin: '3px 0 0' }}>{e.goal || 'Enquiry'} · {cap(e.source || 'landing')}</p></div>
            <Pill>{statusLabel[e.status] || cap(e.status)}</Pill>
          </div>
          <div style={{ marginTop: 14 }}>
            <div className="kv"><span>Mobile</span><b>{e.mobile || '—'}</b></div>
            <div className="kv"><span>Preferred</span><b>{e.date ? fmtD(`${e.date}T00:00:00+05:30`) : '—'}{e.time ? ` · ${e.time}` : ''}</b></div>
            <div className="kv"><span>Received</span><b>{relDay(e.createdAt)}</b></div>
            {e.message && <div className="kv"><span>Message</span><b>{e.message}</b></div>}
          </div>
          <div className="btnrow">
            {validMobile ? (
              <a className="btn" style={{ display: 'grid', placeItems: 'center' }}
                href={`tel:+${waNumber(e.mobile)}`}>Call {e.name.split(' ')[0]}</a>
            ) : <button type="button" className="btn" disabled>Call (no valid mobile)</button>}
            {validMobile ? (
              <a className="btn ghost" style={{ display: 'grid', placeItems: 'center' }}
                href={`https://wa.me/${waNumber(e.mobile)}?text=${encodeURIComponent(`Hi ${e.name.split(' ')[0]}, thanks for your enquiry at ${gymName}! When would you like to come for your free trial?`)}`}
                target="_blank" rel="noreferrer">WhatsApp</a>
            ) : <button type="button" className="btn ghost" disabled>WhatsApp (no valid mobile)</button>}
          </div>
          {e.status === 'converted' && (() => {
            const match = students.find((st) => normalizePhoneQuery(st.parentPhone)
              && normalizePhoneQuery(st.parentPhone) === normalizePhoneQuery(e.mobile))
              || students.find((st) => st.name?.trim().toLowerCase() === e.name?.trim().toLowerCase());
            return match ? (
              <button type="button" className="btn" style={{ marginTop: 14 }}
                onClick={() => openMember(match)}>Open member profile</button>
            ) : (
              <p className="small muted" style={{ marginTop: 14 }}>
                Marked joined — add them as a member to open their profile here.
              </p>
            );
          })()}
          <div className="sec"><h3>Update status</h3></div>
          <div className="chips chips-scroll">
            {[['new', 'New'], ['contacted', 'Contacted'], ['converted', 'Joined'], ['closed', 'Closed']]
              .map(([value, label]) => (
                <button key={value} type="button" disabled={enquiryBusyId === e._id || e.status === value}
                  className={`chip${e.status === value ? ' on' : ''}`}
                  onClick={() => (value === 'closed' || value === 'converted'
                    ? askConfirm({
                      title: value === 'closed' ? 'Close this enquiry?' : 'Mark as joined?',
                      message: value === 'closed'
                        ? `${e.name}'s enquiry will be marked closed and leave the new-leads badge.`
                        : `${e.name} will be marked as joined. Add them as a member separately if they have paid.`,
                      confirmLabel: value === 'closed' ? 'Close enquiry' : 'Mark joined',
                      danger: value === 'closed',
                      onConfirm: () => setEnquiryStatus(e, value),
                    })
                    : setEnquiryStatus(e, value))}>
                  {label}
                </button>
              ))}
          </div>
          {enquiryBusyId === e._id && <p className="small muted">Updating status…</p>}
        </>
      );
    }
    /* Busy sheets are not dismissible (backdrop/Esc) while saving. */
    const busyByKind = {
      collect: collect.busy, addmember: addForm.busy, editmember: editForm?.busy,
      enquiry: enquiryForm.busy, notice: noticeForm.busy, register: registerForm.busy,
      plan: planForm.busy, discount: discountForm.busy, team: teamForm.busy, pin: pinForm.busy,
    };
    sheetLockedRef.current = Boolean(busyByKind[sheet.kind]);
    const SHEET_TITLES = {
      quickadd: 'Quick add', member: 'Member details', pin: 'Member PIN',
      collect: 'Record fee', editmember: 'Edit member', addmember: 'Add member',
      enquiry: 'New enquiry', notice: 'Add notice', register: 'Register workspace',
      plan: 'Add plan', discount: 'Create discount', team: 'Invite staff',
      enquiryDetail: 'Enquiry details', upgrade: 'Upgrade plan', collected: 'Collected fees',
    };
    return (
      <div className="sheetwrap on" onClick={(e) => { if (e.target === e.currentTarget) closeSheet(); }}>
        <div className={`sheet${sheet.kind === 'member' ? ' sheet-member' : ''}`} ref={sheetRef} role="dialog" aria-modal="true"
          aria-label={SHEET_TITLES[sheet.kind] || 'Dialog'} tabIndex={-1}>
          {sheet.kind !== 'member' && (
          <div className="sheet-head">
            <span aria-hidden="true" />
            <div className="grabzone" aria-hidden="true" {...sheetDragHandlers}>
              <div className="grab" />
            </div>
            <button type="button" className="sheet-close" aria-label="Close"
            disabled={sheetLockedRef.current} onClick={closeSheet}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
              strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>
          </div>
          )}
          {body}
        </div>
      </div>
    );
  }

  function renderConfirm() {
    if (!confirmDlg) return null;
    return (
      <div className="sheetwrap on confirmwrap" role="presentation"
        onClick={(e) => { if (e.target === e.currentTarget && !confirmBusy) setConfirmDlg(null); }}>
        <div className="sheet confirmsheet" ref={confirmRef} tabIndex={-1} role="alertdialog" aria-modal="true"
          aria-label={confirmDlg.title} aria-describedby="confirm-msg">
          <h3>{confirmDlg.title}</h3>
          <p className="sub" id="confirm-msg">{confirmDlg.message}</p>
          <div className="btnrow">
            <button type="button" className="btn ghost" disabled={confirmBusy}
              onClick={() => setConfirmDlg(null)}>Cancel</button>
            <button type="button" className={`btn${confirmDlg.danger ? ' danger-solid' : ''}`}
              disabled={confirmBusy}
              onClick={async () => {
                if (confirmBusy) return;
                setConfirmBusy(true);
                try {
                  await confirmDlg.onConfirm();
                  setConfirmDlg(null);
                } catch (e) {
                  toastErr(errMsg(e, 'Action failed'));
                } finally {
                  setConfirmBusy(false);
                }
              }}>
              {confirmBusy ? 'Working…' : confirmDlg.confirmLabel || 'Confirm'}
            </button>
          </div>
        </div>
      </div>
    );
  }
  const toastEl = toastState.msg && (
    <div className={`toast on${toastState.type === 'error' ? ' err' : ''}`}
      role={toastState.type === 'error' ? 'alert' : 'status'}>
      <i>{toastState.type === 'error' ? '!' : '✓'}</i><span>{toastState.msg}</span>
    </div>
  );

  /* ---------- login screen ---------- */
  function renderLogin() {
    return (
      <section className="screen on login-screen">
        <form className="login" onSubmit={doLogin}>
          <div className="logo">F</div>
          <h1>Welcome back, Admin</h1>
          <p className="sub">{gymName} admin panel.<br />
            Manage members, fees, attendance &amp; enquiries from anywhere.</p>
          <div className="field"><label htmlFor="admin-email">Email</label>
            <input id="admin-email" className="input" type="email" autoComplete="username"
              placeholder="owner@gym.in" value={loginForm.email}
              onChange={(e) => setLoginForm((f) => ({ ...f, email: e.target.value }))} /></div>
          <div className="field"><label htmlFor="admin-pw">Password</label>
            <div className="pwwrap">
              <input id="admin-pw" className="input"
                type={loginForm.show ? 'text' : 'password'} autoComplete="current-password"
                placeholder="••••••••" value={loginForm.password}
                onChange={(e) => setLoginForm((f) => ({ ...f, password: e.target.value }))} />
              <button type="button" className="eye"
                aria-label={loginForm.show ? 'Hide password' : 'Show password'}
                onClick={() => setLoginForm((f) => ({ ...f, show: !f.show }))}>
                <Ic n={loginForm.show ? 'eyeoff' : 'eye'} />
              </button>
            </div></div>
          <div className="row between">
            <label className="check">
              <input type="checkbox" checked={loginForm.remember}
                onChange={(e) => setLoginForm((f) => ({ ...f, remember: e.target.checked }))} />
              Remember email
            </label>
            <button type="button" className="link"
              onClick={() => toast('Ask your workspace owner to reset your password from Team & Staff')}>
              Forgot password?
            </button>
          </div>
          <button type="submit" className="btn" style={{ marginTop: 14 }} disabled={loginForm.busy}>
            {loginForm.busy ? 'Logging in…' : 'Log in'}
          </button>
          <p className="small muted" style={{ marginTop: 22, lineHeight: 1.6 }}>
            Staff access only · Session stays signed in on this device<br />
            Members log in from the member app with their PIN.
          </p>
          <div className="install-wrap" style={{ marginTop: 18, textAlign: 'left' }}><AdminInstallHint /></div>
        </form>
      </section>
    );
  }

  if (authLoading) {
    return (
      <div className="aapp aapp-login" data-theme={theme}>
        <section className="screen on login-screen"><div className="login">
          <div className="logo">F</div><h1>Feasy Admin</h1>
          <p className="sub">Loading workspace…</p>
        </div></section>
      </div>
    );
  }
  if (!isAuthenticated) {
    return (
      <div className={`aapp aapp-login${updateWorker ? ' has-updatebar' : ''}`} data-theme={theme}>
        {renderLogin()}
        {updateBar}
        {toastEl}
      </div>
    );
  }
  return (
    <div className={`aapp${updateWorker ? ' has-updatebar' : ''}`} data-theme={theme}>
      {sub ? renderSub()
        : tab === 'members' ? renderMembers()
          : tab === 'payments' ? renderPayments()
            : tab === 'more' ? renderMore()
              : renderHome()}
      <nav className="nav on" aria-label="Admin">
        <button type="button" aria-current={!sub && tab === 'home' ? 'page' : undefined} className={!sub && tab === 'home' ? 'on' : ''} onClick={() => go('home')}>
          <Ic n="home" />Home
        </button>
        <button type="button" aria-current={!sub && tab === 'members' ? 'page' : undefined} className={!sub && tab === 'members' ? 'on' : ''} onClick={() => go('members')}>
          <Ic n="users" />Members
        </button>
        {(canWriteMembers || canCollect || canAttendance || canEnquiries || canNotices) ? (
          <button type="button" className="fab" aria-label="Quick add"
            onClick={() => setSheet({ kind: 'quickadd' })}>
            <Ic n="plus" />
          </button>
        ) : <span className="fab-spacer" aria-hidden="true" />}
        <button type="button" aria-current={!sub && tab === 'payments' ? 'page' : undefined} className={!sub && tab === 'payments' ? 'on' : ''} onClick={() => go('payments')}>
          <Ic n="card" />Payments
        </button>
        <button type="button" aria-current={(sub || tab === 'more') ? 'page' : undefined} className={(sub || tab === 'more') ? 'on' : ''} onClick={() => go('more')}>
          <Ic n="grid" />More
        </button>
      </nav>
      {renderSheet()}
      {renderConfirm()}
      {updateBar}
      {toastEl}
    </div>
  );
}
