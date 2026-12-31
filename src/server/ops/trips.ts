import type { Db } from '../db.ts';
import { authorize, type Actor } from '../authorize.ts';
import { audit, idempotent } from '../audit.ts';
import { fail } from '../errors.ts';

/** Local single-user profile (hosting phase links profiles.auth_subject instead). */
export async function ensureProfile(db: Db, displayName: string): Promise<Actor> {
  const name = displayName.trim();
  if (!name) fail('VALIDATION_ERROR', 'Name is required');
  const [row] = await db.query<{ id: string }>('INSERT INTO profiles (display_name) VALUES ($1) RETURNING id', [name]);
  return { profileId: row.id };
}

export interface CreateTripInput { key: string; name: string; baseCurrency?: string; startDate?: string; endDate?: string; description?: string }

/** API-004 Create trip: trip + settings + owner membership + audit, one transaction. */
export async function createTrip(db: Db, actor: Actor, input: CreateTripInput) {
  const name = input.name?.trim();
  if (!name) fail('VALIDATION_ERROR', 'Trip name is required');
  if (input.startDate && input.endDate && input.endDate < input.startDate) fail('VALIDATION_ERROR', 'End date cannot be before start date');
  return db.tx(tx => idempotent(tx, 'createTrip', actor.profileId, input.key, input, async () => {
    const [p] = await tx.query<{ display_name: string }>('SELECT display_name FROM profiles WHERE id=$1', [actor.profileId]);
    if (!p) return fail('UNAUTHENTICATED', 'Unknown profile');
    const cur = input.baseCurrency ?? 'INR';
    const ok = await tx.query('SELECT 1 FROM currencies WHERE code=$1 AND enabled', [cur]);
    if (!ok.length) fail('VALIDATION_ERROR', `Currency ${cur} is not available`);
    const [t] = await tx.query<{ id: string }>(
      'INSERT INTO trips (name, description, start_date, end_date, base_currency, created_by) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id',
      [name, input.description ?? null, input.startDate ?? null, input.endDate ?? null, cur, actor.profileId]);
    await tx.query('INSERT INTO trip_settings (trip_id) VALUES ($1)', [t.id]);
    const [m] = await tx.query<{ id: string }>(
      `INSERT INTO trip_members (trip_id, profile_id, display_name, role, status, sort_order, joined_at) VALUES ($1,$2,$3,'owner','active',0, now()) RETURNING id`,
      [t.id, actor.profileId, p.display_name]);
    await tx.query(`INSERT INTO membership_events (trip_id, member_id, event_type, actor_id) VALUES ($1,$2,'joined',$3)`, [t.id, m.id, actor.profileId]);
    await audit(tx, { tripId: t.id, actorId: actor.profileId, entityType: 'trip', entityId: t.id, action: 'create', after: { name, base_currency: cur } });
    return { tripId: t.id, ownerMemberId: m.id };
  }));
}

/** draft -> active (state machine: Trip). */
export async function activateTrip(db: Db, actor: Actor, tripId: string) {
  return db.tx(async tx => {
    await authorize(tx, actor, tripId, 'changeTripStatus');
    const r = await tx.query(`UPDATE trips SET status='active', updated_at=now() WHERE id=$1 AND status='draft' RETURNING id`, [tripId]);
    if (!r.length) fail('CONFLICT', 'Only a draft trip can be activated');
    await audit(tx, { tripId, actorId: actor.profileId, entityType: 'trip', entityId: tripId, action: 'activate', before: { status: 'draft' }, after: { status: 'active' } });
    return { tripId, status: 'active' };
  });
}

/** active -> settling (no new expenses; settlement payments allowed) or settling -> active (resume). */
export async function changeTripPhase(db: Db, actor: Actor, tripId: string, to: 'settling' | 'active' | 'reconciling', backFrom?: 'reconciling') {
  const from = to === 'settling' ? (backFrom ?? 'active') : to === 'reconciling' ? 'settling' : 'settling';
  return db.tx(async tx => {
    await authorize(tx, actor, tripId, 'changeTripStatus');
    if (to === 'settling' && from === 'active' || to === 'reconciling') {
      const [p] = await tx.query<{ n: number }>(`SELECT count(*)::int AS n FROM expenses WHERE trip_id=$1 AND status IN ('draft','pending','rejected','correction_pending')`, [tripId]);
      if (p.n > 0) fail('CONFLICT', `${p.n} expense(s) are not approved yet. Approve, void or finish them first.`);
    }
    const r = await tx.query(`UPDATE trips SET status=$2, updated_at=now() WHERE id=$1 AND status=$3 RETURNING id`, [tripId, to, from]);
    if (!r.length) fail('CONFLICT', `Trip must be ${from} to move to ${to}`);
    await audit(tx, { tripId, actorId: actor.profileId, entityType: 'trip', entityId: tripId, action: `phase_${to}`, before: { status: from }, after: { status: to } });
    return { tripId, status: to };
  });
}

/** Add a named member (contact) to the trip. Single-user build: no login. */
export async function addMember(db: Db, actor: Actor, tripId: string, displayName: string) {
  const name = displayName?.trim();
  if (!name) fail('VALIDATION_ERROR', 'Member name is required');
  return db.tx(async tx => {
    const a = await authorize(tx, actor, tripId, 'manageMembers');
    if (['closed', 'archived', 'cancelled'].includes(a.tripStatus)) fail('CONFLICT', 'Trip is not open for changes');
    const [c] = await tx.query<{ n: number }>(`SELECT count(*)::int AS n FROM trip_members WHERE trip_id=$1 AND status='active'`, [tripId]);
    if (c.n >= Number(a.settings.max_members)) fail('VALIDATION_ERROR', 'Member limit reached');
    const [m] = await tx.query<{ id: string }>(
      `INSERT INTO trip_members (trip_id, display_name, sort_order, status, joined_at)
       VALUES ($1,$2,(SELECT COALESCE(MAX(sort_order),0)+1 FROM trip_members WHERE trip_id=$1),'active', now()) RETURNING id`, [tripId, name]);
    await tx.query(`INSERT INTO membership_events (trip_id, member_id, event_type, actor_id) VALUES ($1,$2,'joined',$3)`, [tripId, m.id, actor.profileId]);
    await audit(tx, { tripId, actorId: actor.profileId, entityType: 'trip_member', entityId: m.id, action: 'add', after: { name } });
    return { memberId: m.id };
  });
}

export async function listCategories(db: Db, actor: Actor, tripId: string) {
  return db.tx(async tx => {
    await authorize(tx, actor, tripId, 'viewTrip');
    return tx.query<{ id: string; name: string }>('SELECT id, name FROM expense_categories WHERE (trip_id IS NULL OR trip_id=$1) AND is_active ORDER BY name', [tripId]);
  });
}

/** API-005 List accessible trips. */
export async function listTrips(db: Db, actor: Actor) {
  return db.query<{ id: string; name: string; status: string; base_currency: string; start_date: string | null; end_date: string | null }>(
    `SELECT t.id, t.name, t.status, t.base_currency, t.start_date::text, t.end_date::text
       FROM trips t JOIN trip_members m ON m.trip_id = t.id AND m.profile_id = $1 AND m.status = 'active'
      ORDER BY t.created_at DESC`, [actor.profileId]);
}

/** API-006 Get trip overview (trip, my role, members). */
export async function getTrip(db: Db, actor: Actor, tripId: string) {
  return db.tx(async tx => {
    const a = await authorize(tx, actor, tripId, 'viewTrip');
    const [t] = await tx.query<{ id: string; name: string; status: string; base_currency: string; start_date: string | null; end_date: string | null }>(
      'SELECT id, name, status, base_currency, start_date::text, end_date::text FROM trips WHERE id=$1', [tripId]);
    const members = await tx.query<{ id: string; display_name: string; role: string }>(
      `SELECT id, display_name, role FROM trip_members WHERE trip_id=$1 AND status='active' ORDER BY sort_order`, [tripId]);
    return { trip: t, role: a.role, members, canAddExpense: a.role === 'owner' || a.settings.allow_member_expense_entry === true };
  });
}
