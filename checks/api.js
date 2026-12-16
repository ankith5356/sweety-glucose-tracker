import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { createApp } from '../server/app.js';
import { createPool } from '../server/db.js';

test('account isolation, four-slot validation, reading CRUD, and report totals', async (t) => {
  const db = createPool();
  const server = createApp(db).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const url = 'http://127.0.0.1:' + server.address().port + '/api';
  const emails = [];
  t.after(async () => {
    server.close();
    try {
      await db.query('DELETE FROM users WHERE email = ANY($1::text[])', [emails]);
    } finally {
      await db.end();
    }
  });

  async function request(path, status, { method = 'GET', cookie, body } = {}) {
    const response = await fetch(url + path, {
      method,
      headers: { ...(cookie && { cookie }), ...(method !== 'GET' && { 'Content-Type': 'application/json' }) },
      body: method === 'GET' ? undefined : JSON.stringify(body ?? {}),
    });
    assert.equal(response.status, status, method + ' ' + path);
    return {
      cookie: response.headers.get('set-cookie')?.split(';')[0],
      data: status === 204 ? undefined : await response.json(),
    };
  }

  async function account() {
    const email = randomUUID() + '@example.com';
    emails.push(email);
    const body = { name: 'Test account', email, password: 'Test-glucose-42' };
    await request('/register', 201, { method: 'POST', body });
    await request('/login', 401, { method: 'POST', body: { ...body, password: 'incorrect' } });
    const { cookie } = await request('/login', 200, { method: 'POST', body });
    return cookie;
  }

  await request('/readings', 401);
  const cookie = await account();
  const other = await account();
  const date = '2024-03-15';
  const add = (status, slot, value, day = date) => request('/readings', status, {
    cookie, method: 'POST', body: { date: day, slot, value },
  });
  assert.match((await add(400, 0, null)).data.message, /enter a glucose value/);
  assert.match((await add(400, 0, 99.5)).data.message, /between 40 and 600/);
  assert.match((await add(400, 0, 99, '9999-01-01')).data.message, /future/);
  const { data: first } = await add(201, 0, 100);
  assert.match((await add(409, 0, 120)).data.message, /already have/);
  await add(201, 1, 141);
  await add(201, 2, 120);
  await add(201, 3, 140);
  assert.match((await add(409, 2, 110)).data.message, /only 4/);
  await add(201, 0, 88, '2024-03-01');
  await add(201, 0, 222, '2024-03-16');
  await add(201, 3, 180, '2024-02-29');

  const { data: reports } = await request('/reports?date=' + date, 200, { cookie });
  assert.equal(reports.daily.count, 4);
  assert.equal(reports.daily.lowest, 100);
  assert.equal(reports.daily.highest, 141);
  assert.equal(reports.daily.average, 125.3);
  assert.deepEqual(reports.daily.readings.map((reading) => reading.slot), [0, 1, 2, 3]);
  assert.equal(reports.monthToDate.count, 5);
  assert.equal(reports.monthToDate.average, 117.8);
  assert.equal(reports.monthly.average, 180);
  assert.equal(reports.monthly.end, '2024-02-29');

  const path = '/readings/' + first.id;
  const patch = { method: 'PATCH', body: { date, slot: 0, value: 99 } };
  await request(path, 404, { ...patch, cookie: other });
  await request(path, 404, { method: 'DELETE', cookie: other });
  assert.deepEqual((await request('/readings', 200, { cookie: other })).data, []);
  assert.equal((await request('/reports?date=' + date, 200, { cookie: other })).data.daily.average, null);
  await request(path, 200, { ...patch, cookie });
  assert.equal((await request('/readings', 200, { cookie })).data.find((row) => row.id === first.id).value, 99);
  await request(path, 204, { method: 'DELETE', cookie });
  assert.equal((await request('/reports?date=' + date, 200, { cookie })).data.daily.count, 3);
  await request('/logout', 204, { method: 'POST', cookie });
  await request('/readings', 401, { cookie });
});
