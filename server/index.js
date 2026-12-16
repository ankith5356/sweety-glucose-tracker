import { createApp } from './app.js';
import { createPool } from './db.js';

const db = createPool();
await db.query('SELECT 1');
const port = Number(process.env.PORT || 3001);
createApp(db, { secureCookies: process.env.NODE_ENV === 'production' }).listen(port, '127.0.0.1', () => {
  console.log('Sweety API listening on http://127.0.0.1:' + port);
});
