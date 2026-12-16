import { createHash, randomBytes } from 'node:crypto';
import bcrypt from 'bcrypt';
import express from 'express';
import { dateError, readingError, reportRanges, slots, today } from '../shared/readings.js';

const hashToken = (token) => createHash('sha256').update(token).digest('hex');
const reject = (response, status, message) => response.status(status).json({ message });
const fields = 'id, reading_date::text AS date, slot, value';
const cookie = 'sweety_session';
const sessionAge = 7 * 24 * 60 * 60 * 1000;

export function createApp(db, { timeZone = process.env.TZ, secureCookies = false } = {}) {
  const app = express();
  const api = express.Router();
  const cookieOptions = { httpOnly: true, sameSite: 'strict', secure: secureCookies, path: '/api' };
  app.disable('x-powered-by');
  app.use('/api', api);
  api.use(express.json({ limit: '16kb' }));
  api.use((request, response, next) => {
    response.set('Cache-Control', 'no-store');
    if (['POST', 'PATCH', 'DELETE'].includes(request.method) && !request.is('application/json')) {
      return reject(response, 415, 'Send requests as JSON.');
    }
    next();
  });

  api.post('/register', async (request, response) => {
    const { name, email, password } = credentials(request.body);
    if (!name || name.length > 100) return reject(response, 400, 'Enter a name of 1 to 100 characters.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
      return reject(response, 400, 'Please enter a valid email address.');
    }
    if (password.length < 8 || Buffer.byteLength(password) > 72) {
      return reject(response, 400, 'Use at least 8 characters and at most 72 bytes for your password.');
    }
    const hash = await bcrypt.hash(password, 12);
    const result = await db.query(
      'INSERT INTO users (name, email, password_hash) VALUES ($1,$2,$3) ON CONFLICT (email) DO NOTHING',
      [name, email, hash],
    );
    if (!result.rowCount) return reject(response, 409, 'An account already exists for this email.');
    response.status(201).json({ message: 'Account created. Log in to continue.' });
  });

  api.post('/login', async (request, response) => {
    const { email, password } = credentials(request.body);
    const { rows: [user] } = await db.query(
      'SELECT id, name, password_hash FROM users WHERE email = $1', [email],
    );
    if (!user || !password || Buffer.byteLength(password) > 72 || !await bcrypt.compare(password, user.password_hash)) {
      return reject(response, 401, 'Email or password is incorrect.');
    }
    const token = randomBytes(32).toString('hex');
    await db.query('INSERT INTO sessions VALUES ($1, $2, $3)', [
      hashToken(token), user.id, new Date(Date.now() + sessionAge),
    ]);
    response.cookie(cookie, token, { ...cookieOptions, maxAge: sessionAge });
    response.json({ name: user.name, today: today(timeZone) });
  });

  api.use(async (request, response, next) => {
    const token = (request.headers.cookie || '').match(/(?:^|;\s*)sweety_session=([a-f0-9]{64})(?:;|$)/)?.[1];
    if (!token) return reject(response, 401, 'Log in to continue.');
    request.sessionHash = hashToken(token);
    const { rows: [user] } = await db.query(
      `SELECT users.id, users.name FROM sessions
       JOIN users ON users.id = sessions.user_id
       WHERE token_hash = $1 AND expires_at > now()`, [request.sessionHash],
    );
    if (!user) return reject(response, 401, 'Log in to continue.');
    request.user = user;
    next();
  });

  api.get('/me', (request, response) => response.json({ name: request.user.name, today: today(timeZone) }));
  api.post('/logout', async (request, response) => {
    await db.query('DELETE FROM sessions WHERE token_hash = $1', [request.sessionHash]);
    response.clearCookie(cookie, cookieOptions).status(204).end();
  });

  api.param('id', (request, response, next, raw) => {
    if (!/^[1-9]\d{0,9}$/.test(raw) || Number(raw) > 2147483647) {
      return reject(response, 404, 'Reading not found.');
    }
    next();
  });

  api.get('/readings', async (request, response) => {
    const { rows } = await db.query(
      'SELECT ' + fields + ' FROM readings WHERE user_id = $1 ORDER BY reading_date DESC, slot',
      [request.user.id],
    );
    response.json(rows);
  });

  async function saveReading(request, response) {
    const reading = request.body || {};
    const message = readingError(reading, today(timeZone));
    if (message) return reject(response, 400, message);
    const { date, slot, value } = reading;
    const user = request.user.id;
    const id = request.params.id;
    if (!id) {
      const { rows: [{ count }] } = await db.query(
        'SELECT count(*)::int AS count FROM readings WHERE user_id = $1 AND reading_date = $2', [user, date],
      );
      if (count >= slots.length) return reject(response, 409, 'You can add only 4 readings per day.');
    }
    try {
      const { rows: [saved] } = id
        ? await db.query(
          'UPDATE readings SET reading_date = $1, slot = $2, value = $3 WHERE user_id = $4 AND id = $5 RETURNING ' + fields,
          [date, slot, value, user, id],
        )
        : await db.query(
          'INSERT INTO readings (reading_date, slot, value, user_id) VALUES ($1,$2,$3,$4) RETURNING ' + fields,
          [date, slot, value, user],
        );
      if (!saved) return reject(response, 404, 'Reading not found.');
      response.status(id ? 200 : 201).json(saved);
    } catch (error) {
      if (error.code !== '23505' || error.constraint !== 'readings_user_id_reading_date_slot_key') throw error;
      reject(response, 409, 'You already have an ' + slots[slot] + ' reading for this date.');
    }
  }

  api.post('/readings', saveReading);
  api.patch('/readings/:id', saveReading);
  api.delete('/readings/:id', async (request, response) => {
    const { rowCount } = await db.query('DELETE FROM readings WHERE user_id = $1 AND id = $2', [
      request.user.id, request.params.id,
    ]);
    if (!rowCount) return reject(response, 404, 'Reading not found.');
    response.status(204).end();
  });

  api.get('/reports', async (request, response) => {
    const { date } = request.query;
    const message = dateError(date, today(timeZone));
    if (message) return reject(response, 400, message);
    const ranges = reportRanges(date);
    const { rows } = await db.query(
      'SELECT ' + fields + ' FROM readings WHERE user_id = $1 AND reading_date BETWEEN $2 AND $3 ORDER BY reading_date, slot',
      [request.user.id, ranges.monthly[0], date],
    );
    const reports = {};
    for (const [name, [start, end]] of Object.entries(ranges)) {
      const readings = rows.filter((row) => row.date >= start && row.date <= end);
      reports[name] = { start, end, ...summarize(readings) };
      if (name === 'daily') reports[name].readings = readings;
    }
    response.json(reports);
  });

  api.use((_request, response) => reject(response, 404, 'Endpoint not found.'));
  app.use((error, _request, response, _next) => {
    if (error.type === 'entity.parse.failed') return reject(response, 400, 'Invalid JSON request.');
    if (error.type === 'entity.too.large') return reject(response, 413, 'Request is too large.');
    console.error(error);
    reject(response, 500, 'Something went wrong. Please try again.');
  });
  return app;
}

function credentials(body = {}) {
  return {
    name: typeof body.name === 'string' ? body.name.trim() : '',
    email: typeof body.email === 'string' ? body.email.trim().toLowerCase() : '',
    password: typeof body.password === 'string' ? body.password : '',
  };
}

function summarize(readings) {
  const count = readings.length;
  if (!count) return { count, lowest: null, highest: null, average: null };
  let lowest = Infinity;
  let highest = -Infinity;
  let total = 0;
  for (const { value } of readings) {
    lowest = Math.min(lowest, value);
    highest = Math.max(highest, value);
    total += value;
  }
  return { count, lowest, highest, average: Math.round(total * 10 / count) / 10 };
}
