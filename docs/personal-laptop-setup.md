# Personal laptop setup (real data)

The company laptop only runs the app against the built-in test database with synthetic data. Real trips belong on your personal laptop. Do these steps there once.

## 1. Install
1. Node.js 24 or newer (https://nodejs.org). Check with `node -v`.
2. PostgreSQL 16 (https://www.postgresql.org/download/windows/). Remember the password you set for the `postgres` user. Keep the default port 5432.
3. Git (optional, for pulling the project).

## 2. Create the database
In a PowerShell window (the PostgreSQL `bin` folder must be on PATH):

```powershell
psql -U postgres -c "CREATE ROLE triptracker LOGIN PASSWORD 'choose-a-long-password'"
psql -U postgres -c "CREATE DATABASE triptracker OWNER triptracker"
```

## 3. Point the app at it
Copy `.env.example` to `.env.local` and set `DATABASE_URL=postgres://triptracker:choose-a-long-password@localhost:5432/triptracker`. Keep `.env.local` out of Git and out of OneDrive.

```powershell
npm install
npm run verify
npm run dev
```

Open http://localhost:3000. The migrations in `db/migrations` run automatically the first time. The red "Local test store" banner disappears when `DATABASE_URL` is set. **This path (real PostgreSQL) has not yet been run by the author; step 4 is the first-time proof.**

## 4. First-time proof (do this before entering real trips)
1. Create a trip named "Setup check", add a person, add an expense, approve it, record a payment. Open Health and press "Run consistency check": it must say OK.
2. Run a backup (below), then a backup with `-Verify`. Health must show "Last backup" and "Restore verified".
3. Delete the "Setup check" trip data only if you want a clean start (it is harmless to keep).

## 5. Backups (never optional)
Backups go to an external drive and to a Google Drive desktop folder on your personal Google account. Never to a company OneDrive.

```powershell
$env:DATABASE_URL = "postgres://triptracker:...@localhost:5432/triptracker"
.\scripts\backup.ps1 -Target "E:\TripTrackerBackups"
.\scripts\backup.ps1 -Target "E:\TripTrackerBackups" -Verify
```

To run them automatically (daily backup, weekly restore test):

```powershell
.\scripts\schedule-backup.ps1 -Target "E:\TripTrackerBackups" -DatabaseUrl "postgres://triptracker:...@localhost:5432/triptracker"
```

Copy the `.dump` files to Google Drive once a week. Restore with `pg_restore --clean --if-exists --no-owner --dbname=<url> <file>`.

## 6. Phone on home Wi-Fi
`npm run build` then `npm run start -- -H 0.0.0.0`, and open `http://<laptop-ip>:3000` on the phone. There is no login yet: only do this on a network you trust, and stop the server when you are done. Hosting online needs sign-in first (see `hosting-plan.md`).

## 7. Maintenance mode
Set `MAINTENANCE=1` before starting the app to make it read-only (use it while restoring a backup).
