// Admin/staff UI only on admin host; main host customer-facing.
// dev <-> dev-admin, qa <-> qa-admin, teamironchamps.in/www <-> admin.
const { protocol, hostname, port, origin } = typeof window !== 'undefined'
  ? window.location : { protocol: 'https:', hostname: '', port: '', origin: '' };
const labels = hostname.split('.');
const first = labels[0] || '';
const rest = labels.slice(1).join('.');
const isLocal = !rest || hostname === 'localhost' || /^[\d.]+$/.test(hostname);
const isProdMain = labels.length === 2 || first === 'www';
export const isAdminHost = !isLocal && (first === 'admin' || first.endsWith('-admin'));
// Super Admin: feasy.mrsahni.tech (prod), dev-feasy/qa-feasy.mrsahni.tech;
// legacy superadmin.* hosts kept working.
export const isSuperHost = !isLocal && (first === 'feasy' || first.endsWith('-feasy')
  || first === 'superadmin' || first.endsWith('-superadmin'));
function originFor(label) {
  if (isLocal) return origin;
  return `${protocol}//${label}.${isProdMain || first === 'admin' ? labels.slice(-2).join('.') : rest}${port ? `:${port}` : ''}`;
}
export const ADMIN_ORIGIN = isAdminHost ? origin
  : isProdMain ? originFor('admin') : originFor(`${first}-admin`);
export const MAIN_ORIGIN = !isAdminHost ? origin
  : first === 'admin' ? `${protocol}//${labels.slice(-2).join('.')}${port ? `:${port}` : ''}`
  : originFor(first.replace(/-admin$/, ''));

export const SUPER_ORIGIN = isSuperHost ? origin
  : isProdMain || first === 'admin' || first === 'superadmin' ? originFor('superadmin')
  : originFor(`${first.replace(/-admin$/, '')}-superadmin`);
