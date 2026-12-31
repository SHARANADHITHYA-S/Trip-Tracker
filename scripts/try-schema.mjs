import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
const db = new PGlite();
const sql = readFileSync(process.argv[2], 'utf8').replace(/CREATE EXTENSION[^;]*;/g, '');
try { await db.exec(sql); const r = await db.query("select count(*)::int n from information_schema.tables where table_schema='public'"); console.log('ok tables:', r.rows[0].n); }
catch (e) { console.log('ERROR:', e.message); }
