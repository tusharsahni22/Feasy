/** A small HTTP-aware error class used across controllers. */
export class ApiError extends Error {
  constructor(status, message, code, extra) {
    super(message);
    this.status = status;
    this.name = 'ApiError';
    if (code) this.code = code;
    // Extra machine-readable fields (e.g. feature / requiredPlan for
    // FEATURE_LOCKED) — surfaced verbatim by the error handler.
    if (extra && typeof extra === 'object') Object.assign(this, extra);
  }
}
