// Admin/staff UI lives only on the *-admin host; main host is customer-facing.
// Origins are derived from the current hostname pattern
// (dev.example.com <-> dev-admin.example.com, app.example.com <->
// app-admin.example.com) instead of hardcoding one environment, so a
// future prod host does not bounce users to dev.
const { protocol, hostname, port, origin } = typeof window !== 'undefined'
  ? window.location
  : { protocol: 'https:', hostname: '', port: '', origin: '' };

const labels = hostname.split('.');
const first = labels[0] || '';
const rest = labels.slice(1).join('.');
const isLocal = !rest || hostname === 'localhost' || /^[\d.]+$/.test(hostname);

export const isAdminHost = !isLocal && first.endsWith('-admin');

function originFor(label) {
  if (isLocal) return origin;
  return `${protocol}//${label}.${rest}${port ? `:${port}` : ''}`;
}

export const ADMIN_ORIGIN = originFor(isAdminHost ? first : `${first}-admin`);
export const MAIN_ORIGIN = originFor(isAdminHost ? first.replace(/-admin$/, '') : first);
