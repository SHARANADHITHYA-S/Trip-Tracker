import { fail } from './errors.ts';
import type { Tx } from './db.ts';

// Permission rows from Permission Matrix v1.1 that exist in R1/R2.
// owner: always allowed? member: false = deny, true = allow, string = trip flag that must be true, 'own' = own record only.
type MemberRule = boolean | 'own' | { flag: string };
interface Rule { owner: boolean; member: MemberRule }
export const RULES: Record<string, Rule> = {
  viewTrip: { owner: true, member: true },
  editSettings: { owner: true, member: false },
  changeTripStatus: { owner: true, member: false },
  manageMembers: { owner: true, member: false },
  manageCategories: { owner: true, member: { flag: 'member_can_manage_categories' } },
  createExpense: { owner: true, member: { flag: 'allow_member_expense_entry' } },
  editOwnDraft: { owner: true, member: 'own' },
  submitExpense: { owner: true, member: 'own' },
  approveExpense: { owner: true, member: false },
  correctExpense: { owner: true, member: false },
  voidExpense: { owner: true, member: false },
  exportData: { owner: true, member: { flag: 'member_export_enabled' } },
  reconcile: { owner: true, member: false },
  closeTrip: { owner: true, member: false },
  reopenTrip: { owner: true, member: false },
  archiveTrip: { owner: true, member: false },
  manageExternalParties: { owner: true, member: false },
  manageVendors: { owner: true, member: false },
  createVendorBill: { owner: true, member: { flag: 'member_can_create_vendor_bill' } },
  raiseDispute: { owner: true, member: true },
  resolveDispute: { owner: true, member: false },
  manageBudgets: { owner: true, member: false },
  manageObligations: { owner: true, member: false },
  manageFunds: { owner: true, member: false },
  recordFundContribution: { owner: true, member: { flag: 'member_can_record_fund_contribution' } },
  manageRates: { owner: true, member: false },
  recordRefund: { owner: true, member: false },
  rejectExpense: { owner: true, member: false },
  recordSettlement: { owner: true, member: true },
  reverseSettlement: { owner: true, member: false },
  viewBalances: { owner: true, member: true },
  viewAudit: { owner: true, member: { flag: 'member_can_view_audit' } },
};

const READ_OPS = new Set(['viewTrip', 'viewBalances', 'viewAudit', 'exportData']);

export interface Actor { profileId: string }
export interface Access { memberId: string; role: 'owner' | 'member'; settings: Record<string, any>; tripStatus: string }

/** authorize(): the single place where access is decided. Returns the actor's membership or throws. */
export async function authorize(tx: Tx, actor: Actor, tripId: string, op: keyof typeof RULES, opts: { createdBy?: string } = {}): Promise<Access> {
  const rule = RULES[op];
  if (!rule) return fail('INTERNAL_ERROR', `No permission rule for ${op}`);
  const rows = await tx.query(
    `SELECT m.id AS member_id, m.role, t.status AS trip_status, row_to_json(s) AS settings
       FROM trips t
       JOIN trip_members m ON m.trip_id = t.id AND m.profile_id = $2 AND m.status = 'active'
       JOIN trip_settings s ON s.trip_id = t.id
      WHERE t.id = $1`, [tripId, actor.profileId]);
  if (!rows.length) return fail('NOT_FOUND', 'Trip not found'); // does not reveal whether the trip exists
  const r = rows[0];
  const access: Access = { memberId: r.member_id, role: r.role, settings: r.settings, tripStatus: r.trip_status };
  // a finished trip is read-only; only the owner can reopen a closed trip or archive it (HARD-01)
  if (['closed', 'archived', 'cancelled'].includes(r.trip_status) && !READ_OPS.has(op)) {
    const allowed = (r.trip_status === 'closed' && (op === 'reopenTrip' || op === 'archiveTrip')) && r.role === 'owner';
    if (!allowed) return fail('CONFLICT', `This trip is ${r.trip_status} and can no longer be changed`);
  }
  if (r.role === 'owner') { if (!rule.owner) fail('FORBIDDEN', 'Not allowed'); return access; }
  const m = rule.member;
  if (m === true) return access;
  if (m === 'own') { if (opts.createdBy === actor.profileId) return access; return fail('FORBIDDEN', 'Only the creator can do this'); }
  if (typeof m === 'object') { if (access.settings[m.flag] === true) return access; return fail('FORBIDDEN', 'Not allowed by trip settings'); }
  return fail('FORBIDDEN', 'Not allowed');
}
