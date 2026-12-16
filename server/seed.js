import bcrypt from 'bcrypt';
import { createPool } from './db.js';
import { reportRanges, today } from '../shared/readings.js';

const db = createPool();
const client = await db.connect();
try {
  await client.query('BEGIN');
  const email = 'demo@example.com';
  const hash = await bcrypt.hash('DemoSweety2026!', 12);
  const { rows: [user] } = await client.query(
    `INSERT INTO users (name, email, password_hash) VALUES ($1,$2,$3)
     ON CONFLICT (email) DO UPDATE SET password_hash = EXCLUDED.password_hash RETURNING id`,
    ['Taylor', email, hash],
  );
  const date = today(process.env.TZ);
  const { monthToDate, monthly } = reportRanges(date);
  for (const [day, slot, value] of [
    [date, 0, 104], [date, 1, 142], [date, 2, 126],
    [monthToDate[0], 0, 99], [monthToDate[0], 2, 134],
    [monthly[0], 0, 101], [monthly[1], 3, 147],
  ]) {
    await client.query(
      `INSERT INTO readings (user_id, reading_date, slot, value) VALUES ($1,$2,$3,$4)
       ON CONFLICT (user_id, reading_date, slot) DO NOTHING`,
      [user.id, day, slot, value],
    );
  }
  await client.query('COMMIT');
  console.log('Demo login: demo@example.com / DemoSweety2026!');
} catch (error) {
  await client.query('ROLLBACK');
  throw error;
} finally {
  client.release();
  await db.end();
}
