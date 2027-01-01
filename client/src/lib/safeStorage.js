export const safeStorage = {
  get(k) { try { return window.localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { window.localStorage.setItem(k, v); } catch { /* storage blocked */ } },
  remove(k) { try { window.localStorage.removeItem(k); } catch { /* storage blocked */ } },
};
export const arr = (v) => (Array.isArray(v) ? v : []);
