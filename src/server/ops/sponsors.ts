import type { Db } from '../db.ts';
import { big } from '../db.ts';
import { authorize, type Actor } from '../authorize.ts';
import { audit } from '../audit.ts';
import { fail } from '../errors.ts';

const TYPES = ['individual', 'family', 'company', 'other'];

/** An outside person or company (sponsor, vendor contact, someone who treated the group). Not a trip member; has no login. */
export async function createExternalParty(db: Db, actor: Actor, tripId: string, input: { name: string; type?: string; notes?: string }) {
  const name = input.name?.trim();
  if (!name) fail('VALIDATION_ERROR', 'Name is required');
  const type = input.type ?? 'other';
  if (!TYPES.includes(type)) fail('VALIDATION_ERROR', 'Unknown type');
  return db.tx(async tx => {
    await authorize(tx, actor, tripId, 'manageExternalParties');
    const [p] = await tx.query<{ id: string }>('INSERT INTO external_parties (trip_id, display_name, party_type, notes) VALUES ($1,$2,$3,$4) RETURNING id', [tripId, name, type, input.notes ?? null]);
    await audit(tx, { tripId, actorId: actor.profileId, entityType: 'external_party', entityId: p.id, action: 'create', after: { name, type } });
    return { partyId: p.id };
  });
}

export async function listExternalParties(db: Db, actor: Actor, tripId: string) {
  return db.tx(async tx => {
    await authorize(tx, actor, tripId, 'viewTrip');
    return tx.query<{ id: string; display_name: string; party_type: string }>('SELECT id, display_name, party_type FROM external_parties WHERE trip_id=$1 ORDER BY display_name', [tripId]);
  });
}

/** Sponsorships with their status: who promised how much, and whether the money reached a member. */
export async function listSponsorships(db: Db, actor: Actor, tripId: string) {
  return db.tx(async tx => {
    await authorize(tx, actor, tripId, 'viewBalances');
    const rows = await tx.query<any>(
      `SELECT s.id, s.amount_minor, s.currency, s.payment_status, p.display_name AS sponsor, e.description, e.status AS expense_status, m.display_name AS received_by
         FROM sponsorships s JOIN external_parties p ON p.id=s.external_party_id JOIN expenses e ON e.id=s.expense_id LEFT JOIN trip_members m ON m.id=s.received_by_member_id
        WHERE s.trip_id=$1 AND s.payment_status <> 'cancelled' ORDER BY s.created_at`, [tripId]);
    return rows.map((r: any) => ({ ...r, amount_minor: big(r.amount_minor).toString() }));
  });
}

/** A member received the sponsor's money. From now on that member holds the cash on behalf of the group. */
export async function receiveSponsorPayment(db: Db, actor: Actor, tripId: string, sponsorshipId: string, receivedByMemberId: string) {
  return db.tx(async tx => {
    const a = await authorize(tx, actor, tripId, 'manageExternalParties');
    if (!['active', 'settling', 'reconciling'].includes(a.tripStatus)) fail('CONFLICT', 'Trip is not open');
    const [s] = await tx.query<any>('SELECT s.payment_status, e.status AS expense_status FROM sponsorships s JOIN expenses e ON e.id=s.expense_id WHERE s.id=$1 AND s.trip_id=$2 FOR UPDATE OF s', [sponsorshipId, tripId]);
    if (!s) fail('NOT_FOUND', 'Sponsorship not found');
    if (s.payment_status !== 'expected') fail('CONFLICT', 'This sponsorship is not waiting for payment');
    if (s.expense_status !== 'approved') fail('CONFLICT', 'The expense must be approved first');
    if (!(await tx.query(`SELECT 1 FROM trip_members WHERE id=$1 AND trip_id=$2 AND status='active'`, [receivedByMemberId, tripId])).length) fail('VALIDATION_ERROR', 'Unknown member');
    await tx.query(`UPDATE sponsorships SET payment_status='received', received_at=now(), received_by_member_id=$2 WHERE id=$1`, [sponsorshipId, receivedByMemberId]);
    await audit(tx, { tripId, actorId: actor.profileId, entityType: 'sponsorship', entityId: sponsorshipId, action: 'receive', after: { member: receivedByMemberId } });
    return { sponsorshipId, status: 'received' };
  });
}

/** Undo a sponsor payment recorded by mistake. */
export async function reverseSponsorPayment(db: Db, actor: Actor, tripId: string, sponsorshipId: string, reason: string) {
  if (!reason?.trim()) fail('VALIDATION_ERROR', 'A reason is required');
  return db.tx(async tx => {
    await authorize(tx, actor, tripId, 'manageExternalParties');
    const r = await tx.query(`UPDATE sponsorships SET payment_status='expected', received_at=NULL, received_by_member_id=NULL WHERE id=$1 AND trip_id=$2 AND payment_status='received' RETURNING id`, [sponsorshipId, tripId]);
    if (!r.length) fail('CONFLICT', 'Only a received sponsor payment can be reversed');
    await audit(tx, { tripId, actorId: actor.profileId, entityType: 'sponsorship', entityId: sponsorshipId, action: 'reverse_receive', reason: reason.trim() });
    return { sponsorshipId, status: 'expected' };
  });
}
