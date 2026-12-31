import type { Db } from '../db.ts';
import { authorize, type Actor } from '../authorize.ts';
import { audit } from '../audit.ts';
import { fail } from '../errors.ts';

export interface SettingsInput {
  name?: string; description?: string | null; startDate?: string | null; endDate?: string | null; baseCurrency?: string;
  expenseApprovalMode?: 'none' | 'owner'; selfApprovalAllowed?: boolean; settlementConfirmationMode?: 'payer' | 'receiver' | 'dual';
  allowMemberExpenseEntry?: boolean; memberCanCreateVendorBill?: boolean; memberCanRecordFundContribution?: boolean;
  memberExportEnabled?: boolean; memberCanViewAudit?: boolean; newMemberSeesHistory?: boolean; memberCanManageCategories?: boolean; maxMembers?: number;
}
const FLAGS: [keyof SettingsInput, string][] = [
  ['expenseApprovalMode', 'expense_approval_mode'], ['selfApprovalAllowed', 'self_approval_allowed'], ['settlementConfirmationMode', 'settlement_confirmation_mode'],
  ['allowMemberExpenseEntry', 'allow_member_expense_entry'], ['memberCanCreateVendorBill', 'member_can_create_vendor_bill'],
  ['memberCanRecordFundContribution', 'member_can_record_fund_contribution'], ['memberExportEnabled', 'member_export_enabled'],
  ['memberCanViewAudit', 'member_can_view_audit'], ['newMemberSeesHistory', 'new_member_sees_history'], ['memberCanManageCategories', 'member_can_manage_categories'], ['maxMembers', 'max_members'],
];

/** API-007 Update trip details and settings. Changes apply to future entries; existing expenses and snapshots are untouched. */
export async function updateSettings(db: Db, actor: Actor, tripId: string, input: SettingsInput) {
  return db.tx(async tx => {
    const a = await authorize(tx, actor, tripId, 'editSettings');
    if (!['draft', 'active'].includes(a.tripStatus)) fail('CONFLICT', 'This trip can no longer be edited');
    const [t] = await tx.query<any>('SELECT name, description, start_date::text, end_date::text, base_currency FROM trips WHERE id=$1', [tripId]);
    const before = { ...t, ...a.settings };
    const name = input.name !== undefined ? input.name.trim() : t.name;
    if (!name) fail('VALIDATION_ERROR', 'Trip name is required');
    const start = input.startDate !== undefined ? input.startDate : t.start_date;
    const end = input.endDate !== undefined ? input.endDate : t.end_date;
    if (start && end && end < start) fail('VALIDATION_ERROR', 'End date cannot be before start date');
    const cur = input.baseCurrency ?? t.base_currency;
    if (cur !== t.base_currency) {
      const ok = await tx.query('SELECT 1 FROM currencies WHERE code=$1 AND enabled', [cur]);
      if (!ok.length) fail('VALIDATION_ERROR', `Currency ${cur} is not available`);
      const used = await tx.query(`SELECT 1 FROM expenses WHERE trip_id=$1 AND status='approved' LIMIT 1`, [tripId]);
      if (used.length) fail('CONFLICT', 'The reporting currency is locked after the first approved expense');
    }
    if (input.maxMembers !== undefined) {
      const [c] = await tx.query<{ n: number }>(`SELECT count(*)::int n FROM trip_members WHERE trip_id=$1 AND status='active'`, [tripId]);
      if (!Number.isInteger(input.maxMembers) || input.maxMembers < Math.max(1, c.n) || input.maxMembers > 30) fail('VALIDATION_ERROR', `Member limit must be between ${Math.max(1, c.n)} and 30`);
    }
    await tx.query('UPDATE trips SET name=$2, description=$3, start_date=$4, end_date=$5, base_currency=$6, updated_at=now() WHERE id=$1',
      [tripId, name, input.description !== undefined ? input.description : t.description, start, end, cur]);
    for (const [k, col] of FLAGS) {
      if (input[k] === undefined) continue;
      try { await tx.query(`UPDATE trip_settings SET ${col}=$2, updated_at=now() WHERE trip_id=$1`, [tripId, input[k]]); }
      catch { fail('VALIDATION_ERROR', `Invalid value for ${col}`); }
    }
    const [s] = await tx.query<any>('SELECT * FROM trip_settings WHERE trip_id=$1', [tripId]);
    const [t2] = await tx.query<any>('SELECT name, description, start_date::text, end_date::text, base_currency FROM trips WHERE id=$1', [tripId]);
    await audit(tx, { tripId, actorId: actor.profileId, entityType: 'trip', entityId: tripId, action: 'update_settings', before, after: { ...t2, ...s } });
    return { tripId };
  });
}

export async function getSettings(db: Db, actor: Actor, tripId: string) {
  return db.tx(async tx => {
    const a = await authorize(tx, actor, tripId, 'viewTrip');
    const [t] = await tx.query<any>('SELECT name, description, start_date::text, end_date::text, base_currency, status FROM trips WHERE id=$1', [tripId]);
    const locked = (await tx.query(`SELECT 1 FROM expenses WHERE trip_id=$1 AND status='approved' LIMIT 1`, [tripId])).length > 0;
    return { trip: t, settings: a.settings, role: a.role, currencyLocked: locked };
  });
}

/** API-052 Read audit history (Owner, or Member with member_can_view_audit). Newest first. */
export async function listAudit(db: Db, actor: Actor, tripId: string, limit = 100) {
  return db.tx(async tx => {
    await authorize(tx, actor, tripId, 'viewAudit');
    const n = Math.min(Math.max(Math.trunc(limit), 1), 500);
    return tx.query<{ id: string; created_at: string; action: string; entity_type: string; entity_id: string; actor_name: string | null; reason: string | null }>(
      `SELECT a.id, a.created_at::text, a.action, a.entity_type, a.entity_id, p.display_name AS actor_name, a.reason
         FROM audit_events a LEFT JOIN profiles p ON p.id = a.actor_id
        WHERE a.trip_id=$1 ORDER BY a.created_at DESC, a.id DESC LIMIT ${n}`, [tripId]);
  });
}
