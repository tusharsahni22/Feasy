// Admin/staff UI lives only on the dev-admin host; main host is customer-facing.
export const isAdminHost =
  typeof window !== 'undefined' &&
  (window.location.hostname.startsWith('dev-admin.') ||
    window.location.hostname.includes('-admin.'));
export const ADMIN_ORIGIN = 'https://dev-admin.teamironchamps.in';
export const MAIN_ORIGIN = 'https://dev.teamironchamps.in';
