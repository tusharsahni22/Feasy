/* eslint-disable no-unused-vars */
import mongoose from 'mongoose';

/** Central error handler — normalises Mongoose & app errors into JSON. */
export function errorHandler(err, req, res, next) {
  let status = err.status || 500;
  let message = err.message || 'Server error';
  const code = err.code && typeof err.code === 'string' ? err.code : undefined;

  if (err instanceof mongoose.Error.ValidationError) {
    status = 400;
    message = Object.values(err.errors)
      .map((e) => e.message)
      .join(', ');
  } else if (err instanceof mongoose.Error.CastError) {
    status = 400;
    message = `Invalid ${err.path}`;
  } else if (err.code === 11000) {
    status = 409;
    const field = Object.keys(err.keyValue || {})[0] || 'value';
    message = `A record with this ${field} already exists`;
  } else if (err.type === 'entity.parse.failed' || err instanceof SyntaxError) {
    status = 400;
    message = 'Malformed request body';
  } else if (err.type === 'entity.too.large') {
    status = 413;
    message = 'Request body too large';
  } else if (err.isCorsError) {
    status = 403;
    message = 'Origin not allowed';
  }

  if (status >= 500) { console.error('[error]', err); message = 'Server error. Please try again.'; }
  const body = { message };
  if (code) body.code = code;
  if (err.feature) body.feature = err.feature;
  if (err.requiredPlan !== undefined) body.requiredPlan = err.requiredPlan;
  if (err.warning) body.warning = err.warning;
  res.status(status).json(body);
}
