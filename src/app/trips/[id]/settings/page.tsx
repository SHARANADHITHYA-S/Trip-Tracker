import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getActor, getDb } from '../../../../server/runtime.ts';
import { getSettings } from '../../../../server/ops/settings.ts';
import { AppError } from '../../../../server/errors.ts';
import { updateSettingsAction } from '../../../actions.ts';

const FLAGS: [string, string][] = [
  ['allowMemberExpenseEntry', 'Members may add expenses'], ['memberCanManageCategories', 'Members may manage categories'],
  ['memberCanCreateVendorBill', 'Members may create vendor bills and outside parties'], ['memberCanRecordFundContribution', 'Members may record their own fund contributions'],
  ['memberExportEnabled', 'Members may export reports'], ['memberCanViewAudit', 'Members may see the history of records'], ['newMemberSeesHistory', 'New members see earlier records'],
  ['selfApprovalAllowed', 'The owner may approve their own expenses'],
];
const snake = (s: string) => s.replace(/[A-Z]/g, c => '_' + c.toLowerCase());

export default async function SettingsPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string; saved?: string }> }) {
  const { id } = await params;
  const { error, saved } = await searchParams;
  let s;
  try { s = await getSettings(await getDb(), await getActor(), id); } catch (e) { if (e instanceof AppError && e.code === 'NOT_FOUND') notFound(); throw e; }
  const t = s.trip;
  const owner = s.role === 'owner';
  const editable = owner && ['draft', 'active'].includes(t.status);
  return (
    <>
      <p><Link href={`/trips/${id}`}>Back to {t.name}</Link></p>
      <h1>Trip settings</h1>
      {error && <p className="error" role="alert">{error}</p>}
      {saved && <p className="banner" role="status">Saved. Changes apply to future entries only.</p>}
      {!editable && <p className="card">{owner ? 'This trip can no longer be edited.' : 'Only the owner can change settings.'}</p>}
      <form action={updateSettingsAction} className="card">
        <input type="hidden" name="tripId" value={id} />
        <fieldset disabled={!editable} style={{ border: 0, padding: 0, margin: 0 }}>
          <label htmlFor="name">Trip name</label>
          <input id="name" name="name" required defaultValue={t.name} maxLength={120} />
          <label htmlFor="start">Start date</label>
          <input id="start" name="start" type="date" defaultValue={t.start_date ?? ''} />
          <label htmlFor="end">End date</label>
          <input id="end" name="end" type="date" defaultValue={t.end_date ?? ''} />
          <label htmlFor="currency">Reporting currency {s.currencyLocked && <span className="muted">(locked after the first approved expense)</span>}</label>
          <select id="currency" name="currency" defaultValue={t.base_currency} disabled={s.currencyLocked}>
            {['INR', 'USD', 'EUR', 'GBP', 'JPY', 'KWD'].map(c => <option key={c}>{c}</option>)}
          </select>
          <label htmlFor="approval">Expense approval</label>
          <select id="approval" name="expenseApprovalMode" defaultValue={s.settings.expense_approval_mode}>
            <option value="none">Not needed (approved when saved)</option>
            <option value="owner">Owner approves each expense</option>
          </select>
          <label htmlFor="confirm">Who confirms a settlement payment</label>
          <select id="confirm" name="settlementConfirmationMode" defaultValue={s.settings.settlement_confirmation_mode}>
            <option value="payer">The payer</option><option value="receiver">The receiver</option><option value="dual">Both</option>
          </select>
          <label htmlFor="max">Maximum members (1 to 30)</label>
          <input id="max" name="maxMembers" type="number" min={1} max={30} defaultValue={s.settings.max_members} />
          <fieldset style={{ border: 0, padding: 0, margin: '12px 0 0' }}>
            <legend style={{ fontWeight: 600 }}>Permissions</legend>
            {FLAGS.map(([k, label]) => (
              <div className="check" key={k}>
                <input id={k} type="checkbox" name={k} defaultChecked={s.settings[snake(k)] === true} />
                <label htmlFor={k} style={{ margin: 0, fontWeight: 400 }}>{label}</label>
              </div>
            ))}
          </fieldset>
          <p><button type="submit">Save settings</button></p>
        </fieldset>
      </form>
    </>
  );
}
