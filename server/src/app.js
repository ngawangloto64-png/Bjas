const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const rateLimit = require('express-rate-limit');
const config = require('./lib/config');
const { HttpError } = require('./lib/errors');
const { authenticate } = require('./middleware/auth');

// register workflow adapters / guards / effects
require('./workflow/manuscript');
require('./workflow/proposal');
require('./workflow/abstract');

const app = express();
app.set('trust proxy', 1);
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(cors({ origin: config.clientUrl, credentials: true, allowedHeaders: ['Content-Type', 'Authorization', 'X-Active-Role'] }));
app.use(express.json({ limit: '2mb' }));
if (process.env.NODE_ENV !== 'test') app.use(morgan('dev'));
app.use('/api', rateLimit({ windowMs: 60_000, limit: 600, standardHeaders: true, legacyHeaders: false }));
app.use('/api', authenticate);

app.get('/api/health', (_req, res) => res.json({ ok: true, time: new Date() }));
app.use('/api/auth', require('./routes/auth'));
app.use('/api/public', require('./routes/portal'));
app.use('/api/users', require('./routes/users'));
app.use('/api/manuscripts', require('./routes/manuscripts'));
app.use('/api/reviews', require('./routes/reviews'));
app.use('/api/proposals', require('./routes/proposals'));
const { events, abstracts } = require('./routes/abstracts');
app.use('/api/events', events);
app.use('/api/abstracts', abstracts);
app.use('/api/publishing', require('./routes/publishing'));
app.use('/api', require('./routes/reports'));
app.use('/api', require('./routes/admin'));

app.use('/api', (_req, _res, next) => next(new HttpError(404, 'Not found')));

// production: serve the built React client from the same origin (SPA fallback)
const path = require('path');
const fs = require('fs');
const dist = path.join(__dirname, '..', '..', 'client', 'dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist, { index: false, maxAge: '1h' }));
  app.get(/^\/(?!api\/).*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')));
}

// error handler – never leak stack traces
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, _next) => {
  const status = err.status || (err.code === 'LIMIT_FILE_SIZE' ? 413 : err.code === 'P2002' ? 409 : 500);
  if (status >= 500) console.error(err);
  const message = status >= 500 ? 'An unexpected error occurred' : err.code === 'P2002' ? 'A record with these details already exists' : err.message;
  res.status(status).json({ error: message, details: err.details });
});

module.exports = app;
