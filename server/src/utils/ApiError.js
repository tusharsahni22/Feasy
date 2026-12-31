/** A small HTTP-aware error class used across controllers. */
export class ApiError extends Error {
  constructor(status, message, code) {
    super(message);
    this.status = status;
    this.name = 'ApiError';
    if (code) this.code = code;
  }
}
