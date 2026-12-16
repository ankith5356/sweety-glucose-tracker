# Sweety

Sweety is a blood glucose journal built with React, Express, and PostgreSQL. Each account can record one reading per time slot and review the daily, month-to-date, and previous-month totals.

## Local setup

Use Node.js 22.13+ and PostgreSQL 16. Docker Compose is available for starting the database.

1. Run `npm ci`.
2. Copy `.env.example` to `.env` (`Copy-Item .env.example .env` in PowerShell or `cp .env.example .env` on macOS/Linux).
3. Run `docker compose up -d --wait db`, or create a PostgreSQL database and set `DATABASE_URL` in `.env` to its connection string.
4. Run `npm run db:setup` to create the tables.
5. Optionally, run `npm run seed` to create a local demo account and sample readings.
6. Run `npm run server` in one terminal and `npm run client` in another. Open the Vite URL, usually `http://localhost:5173`.

Demo login after seeding is **demo@example.com** with password **DemoSweety2026!**. Seed only local databases. Re-running the seed restores the demo password and fills missing sample slots.

## Tests

- `npm test` checks reading validation and calendar boundaries without a database.
- `npm run test:integration` runs the API against the configured database after setup. Use a development database. The test creates two temporary accounts and removes them afterward.
- `npm run build` produces the React bundle in `dist/`.

## Notes

- Calendar dates use the API process timezone. Set `TZ` when the server should follow a specific timezone. The client uses the API's date for the date picker and validation. Report boundaries are inclusive, and Monthly means the entire month before the selected date's month.
- Valid slot values and the database's unique account/date/slot constraint enforce the four-reading limit even when submissions overlap. A create request on a full day shows the daily limit.
- Passwords are bcrypt-hashed. Sessions use random tokens in HTTP-only cookies with hashed tokens stored in PostgreSQL. Local development uses HTTP. A hosted setup should use HTTPS, secure cookies, and a same-origin proxy for `/api`.
- With more time I would add per-account timezones, login rate limiting, session cleanup, and browser-level regression tests.

## Screenshots

- [Reports dashboard](docs/reports.png)
- [Reading history](docs/reading-history.png)
