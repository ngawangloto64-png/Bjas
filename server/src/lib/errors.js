class HttpError extends Error {
  constructor(status, message, details) { super(message); this.status = status; this.details = details; }
}
const bad = (msg, details) => new HttpError(400, msg, details);
const forbidden = (msg = 'You are not permitted to perform this action') => new HttpError(403, msg);
const notFound = (msg = 'Record not found') => new HttpError(404, msg);
// wraps async route handlers
const ah = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
module.exports = { HttpError, bad, forbidden, notFound, ah };
