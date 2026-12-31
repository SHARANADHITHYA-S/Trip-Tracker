import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openPglite, migrate } from '../src/server/pglite.ts';
import { ensureProfile, createTrip, activateTrip, addMember } from '../src/server/ops/trips.ts';
import { createExpense, updateDraftExpense, getExpense } from '../src/server/ops/expenses.ts';
import { updateSettings, getSettings, listAudit } from '../src/server/ops/settings.ts';
import { runInvariantCheck, healthCheck } from '../src/server/health.ts';

const db = await openPglite();
await migrate(db);
const code = async (p: Promise<unknown>) => { try { await p; return 'OK'; } catch (e: any) { return e.code ?? e.message; } };
async function trip() {
  const me = await ensureProfile(db, 'Owner');
  const { tripId, ownerMemberId } = await createTrip(db, me, { key: crypto.randomUUID(), name: 'R1' });
  await activateTrip(db, me, tripId);
  const a = (await addMember(db, me, tripId, 'Asha')).memberId;
  return { me, tripId, owner: ownerMemberId, asha: a };
}
const base = (t: { owner: string; asha: string }, over: any = {}) => ({
  description: 'Lunch', amountMinor: 10000n, currency: 'INR', expenseDate: '2026-01-02',
  split: { method: 'equal' as const, members: [t.owner, t.asha] }, payments: [{ memberId: t.owner, amountMinor: 10000n }], ...over,
});

test('edit a draft: full replacement, version check, history kept', async () => {
  const t = await trip();
  await updateSettings(db, t.me, t.tripId, { expenseApprovalMode: 'owner' });
  const c = await createExpense(db, t.me, t.tripId, { key: crypto.randomUUID(), ...base(t) });
  assert.equal(c.status, 'draft');
  const before = await getExpense(db, t.me, t.tripId, c.expenseId);
  assert.equal(before.version_no, 1);
  const r = await updateDraftExpense(db, t.me, t.tripId, c.expenseId, 1, base(t, {
    description: 'Lunch + tip', amountMinor: 12000n, payments: [{ memberId: t.asha, amountMinor: 12000n }],
    split: { method: 'custom', members: [{ memberId: t.owner, amountMinor: 2000n }, { memberId: t.asha, amountMinor: 10000n }] },
  }));
  assert.equal(r.version, 2);
  const after = await getExpense(db, t.me, t.tripId, c.expenseId);
  assert.equal(after.description, 'Lunch + tip');
  assert.deepEqual(after.allocations.map((a: any) => a.amountMinor).sort((x: bigint, y: bigint) => (x < y ? -1 : 1)), [2000n, 10000n]);
  assert.equal(await code(updateDraftExpense(db, t.me, t.tripId, c.expenseId, 1, base(t))), 'CONFLICT'); // stale version
  const [v] = await db.query('SELECT count(*)::int n FROM expense_versions WHERE expense_id=$1', [c.expenseId]);
  assert.equal(v.n, 2);
  // a failed edit leaves the draft untouched
  assert.equal(await code(updateDraftExpense(db, t.me, t.tripId, c.expenseId, 2, base(t, { payments: [{ memberId: t.owner, amountMinor: 1n }] }))), 'FINANCIAL_INVARIANT_FAILED');
  assert.equal((await getExpense(db, t.me, t.tripId, c.expenseId)).allocations.length, 2);
});

test('approved expenses cannot be edited; their allocations cannot be deleted', async () => {
  const t = await trip();
  const c = await createExpense(db, t.me, t.tripId, { key: crypto.randomUUID(), ...base(t) });
  assert.equal(c.status, 'approved');
  assert.equal(await code(updateDraftExpense(db, t.me, t.tripId, c.expenseId, 1, base(t))), 'CONFLICT');
  await assert.rejects(db.query('DELETE FROM expense_allocations WHERE expense_id=$1', [c.expenseId]), /cannot be deleted/);
});

test('member can edit only own draft', async () => {
  const t = await trip();
  await updateSettings(db, t.me, t.tripId, { expenseApprovalMode: 'owner' });
  const asha = await ensureProfile(db, 'Asha');
  await db.query('UPDATE trip_members SET profile_id=$1 WHERE id=$2', [asha.profileId, t.asha]);
  const mine = await createExpense(db, asha, t.tripId, { key: crypto.randomUUID(), ...base(t) });
  const owners = await createExpense(db, t.me, t.tripId, { key: crypto.randomUUID(), ...base(t, { description: 'Owner item' }) });
  assert.equal((await updateDraftExpense(db, asha, t.tripId, mine.expenseId, 1, base(t, { description: 'Mine edited' }))).version, 2);
  assert.equal(await code(updateDraftExpense(db, asha, t.tripId, owners.expenseId, 1, base(t))), 'FORBIDDEN');
});

test('settings: owner only, validation, currency lock, audited', async () => {
  const t = await trip();
  const asha = await ensureProfile(db, 'Asha');
  await db.query('UPDATE trip_members SET profile_id=$1 WHERE id=$2', [asha.profileId, t.asha]);
  assert.equal(await code(updateSettings(db, asha, t.tripId, { name: 'Hack' })), 'FORBIDDEN');
  assert.equal(await code(updateSettings(db, t.me, t.tripId, { name: '  ' })), 'VALIDATION_ERROR');
  assert.equal(await code(updateSettings(db, t.me, t.tripId, { startDate: '2026-02-02', endDate: '2026-02-01' })), 'VALIDATION_ERROR');
  assert.equal(await code(updateSettings(db, t.me, t.tripId, { maxMembers: 1 })), 'VALIDATION_ERROR'); // 2 members already
  await updateSettings(db, t.me, t.tripId, { name: 'Renamed', baseCurrency: 'USD', memberCanViewAudit: true });
  const s = await getSettings(db, t.me, t.tripId);
  assert.equal(s.trip.name, 'Renamed');
  assert.equal(s.trip.base_currency, 'USD');
  assert.equal(s.currencyLocked, false);
  await createExpense(db, t.me, t.tripId, { key: crypto.randomUUID(), ...base(t, { currency: 'USD' }) });
  assert.equal(await code(updateSettings(db, t.me, t.tripId, { baseCurrency: 'INR' })), 'CONFLICT');
  assert.equal((await getSettings(db, t.me, t.tripId)).currencyLocked, true);
  assert.ok((await listAudit(db, t.me, t.tripId)).some(l => l.action === 'update_settings'));
});

test('audit visibility follows member_can_view_audit', async () => {
  const t = await trip();
  const asha = await ensureProfile(db, 'Asha');
  await db.query('UPDATE trip_members SET profile_id=$1 WHERE id=$2', [asha.profileId, t.asha]);
  assert.equal(await code(listAudit(db, asha, t.tripId)), 'FORBIDDEN');
  await updateSettings(db, t.me, t.tripId, { memberCanViewAudit: true });
  assert.ok((await listAudit(db, asha, t.tripId)).length > 0);
});

test('invariant check passes on good data and catches corruption; health reports it', async () => {
  const t = await trip();
  await createExpense(db, t.me, t.tripId, { key: crypto.randomUUID(), ...base(t) });
  const ok = await runInvariantCheck(db);
  assert.equal(ok.ok, true, ok.problems.join('; '));
  await db.query(`UPDATE expense_allocations SET amount_minor = amount_minor + 1 WHERE expense_id = (SELECT id FROM expenses WHERE trip_id=$1 LIMIT 1) AND member_id=$2`, [t.tripId, t.asha]);
  const bad = await runInvariantCheck(db);
  assert.equal(bad.ok, false);
  assert.ok(bad.problems.some(p => p.startsWith('INV-01')));
  const h = await healthCheck(db);
  assert.equal(h.database, 'ok');
  assert.equal(h.lastInvariantCheck?.ok, false);
  assert.equal(h.lastBackup, null);
  assert.match(h.migration ?? '', /^0005/);
});

