import { formatMinor } from '../../../../domain/money.ts';

interface Props {
  action: (f: FormData) => Promise<void>;
  tripId: string;
  currency: string;
  currencies: string[];
  funds: { id: string; name: string; balance: string }[];
  parties: { id: string; display_name: string }[];
  members: { id: string; display_name: string }[];
  categories: { id: string; name: string }[];
  formKey: string;
  submitLabel: string;
  expenseId?: string;
  version?: number;
  initial?: {
    currency: string; description: string; amountMinor: bigint; date: string; notes: string | null; categoryId: string | null;
    sponsor?: { partyId: string; amountMinor: bigint };
    items?: { name: string; amountMinor: bigint; members: string[] }[];
    payer: string; method: string; allocations: { memberId: string; amountMinor: bigint }[];
  };
}

/** Shared by Add expense and Edit draft. Amounts are typed in the trip reporting currency. */
export function ExpenseForm(p: Props) {
  const i = p.initial;
  const today = new Date().toISOString().slice(0, 10);
  const inSplit = (id: string) => (i ? i.allocations.some(a => a.memberId === id) : true);
  const amtOf = (id: string) => { const a = i?.allocations.find(x => x.memberId === id); return a && i?.method === 'custom' ? formatMinor(a.amountMinor, i?.currency ?? p.currency) : ''; };
  return (
    <form action={p.action} className="card">
      <input type="hidden" name="key" value={p.formKey} />
      <input type="hidden" name="tripId" value={p.tripId} />
      {p.expenseId && <input type="hidden" name="expenseId" value={p.expenseId} />}
      {p.version !== undefined && <input type="hidden" name="version" value={p.version} />}
      <label htmlFor="description">What was it for?</label>
      <input id="description" name="description" required maxLength={200} defaultValue={i?.description} />
      <label htmlFor="currency">Currency</label>
      <select id="currency" name="currency" defaultValue={i?.currency ?? p.currency}>{p.currencies.map(c => <option key={c} value={c}>{c}{c === p.currency ? ' (trip currency)' : ''}</option>)}</select>
      <label htmlFor="amount">Amount</label>
      <input id="amount" name="amount" inputMode="decimal" required pattern="[0-9]+(\.[0-9]+)?" placeholder="0.00" defaultValue={i ? formatMinor(i.amountMinor, i.currency) : undefined} />
      <label htmlFor="date">Date</label>
      <input id="date" name="date" type="date" defaultValue={i?.date ?? today} required />
      <label htmlFor="category">Category</label>
      <select id="category" name="category" defaultValue={i?.categoryId ?? ''}>
        <option value="">(none)</option>
        {p.categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
      </select>
      <label htmlFor="payer">Who paid?</label>
      <select id="payer" name="payer" required defaultValue={i?.payer}>
        {p.members.map(m => <option key={m.id} value={m.id}>{m.display_name}</option>)}
        {p.funds.map(f => <option key={f.id} value={`fund:${f.id}`}>From fund: {f.name} ({f.balance} available)</option>)}
      </select>
      <fieldset style={{ border: 0, padding: 0, margin: '10px 0 0' }}>
        <legend style={{ fontWeight: 600 }}>Split between</legend>
        {p.members.map(m => (
          <div className="check" key={m.id}>
            <input id={`w${m.id}`} type="checkbox" name="who" value={m.id} defaultChecked={inSplit(m.id)} />
            <label htmlFor={`w${m.id}`} style={{ margin: 0, fontWeight: 400 }}>{m.display_name}</label>
            <input className="amt" name={`amt_${m.id}`} inputMode="decimal" placeholder="amount if custom" aria-label={`Custom amount for ${m.display_name}`} defaultValue={amtOf(m.id)} />
          </div>
        ))}
      </fieldset>
      {p.parties.length > 0 && (
        <>
          <label htmlFor="sponsor">Someone outside the group is covering part (optional)</label>
          <select id="sponsor" name="sponsor" defaultValue={i?.sponsor?.partyId ?? ''}>
            <option value="">(nobody)</option>
            {p.parties.map(x => <option key={x.id} value={x.id}>{x.display_name}</option>)}
          </select>
          <label htmlFor="sponsorAmount">How much they cover</label>
          <input id="sponsorAmount" name="sponsorAmount" inputMode="decimal" placeholder="0.00" defaultValue={i?.sponsor ? formatMinor(i.sponsor.amountMinor, i.currency) : ''} />
          <p className="muted">The rest is split between the people ticked above.</p>
        </>
      )}
      <label htmlFor="method">How to split</label>
      <select id="method" name="method" defaultValue={i?.method === 'custom' ? 'custom' : i?.method === 'itemized' ? 'itemized' : 'equal'}>
        <option value="equal">Equally</option>
        <option value="custom">Custom amounts (fill the amount boxes; they must add up)</option>
        <option value="itemized">By item (fill the items below; ignore the ticks above)</option>
      </select>
      <fieldset style={{ border: 0, padding: 0, margin: '10px 0 0' }}>
        <legend style={{ fontWeight: 600 }}>Items (only for &quot;By item&quot;)</legend>
        <p className="muted">Each item is shared equally by the people ticked on that line. The items must add up to the amount (less any sponsor share).</p>
        {[0, 1, 2, 3, 4, 5].map(n => {
          const it = i?.items?.[n];
          return (
            <div key={n} style={{ marginBottom: 10 }}>
              <input name={`item_name_${n}`} aria-label={`Item ${n + 1} name`} placeholder="Item name" defaultValue={it?.name ?? ''} />
              <input name={`item_amt_${n}`} aria-label={`Item ${n + 1} amount`} inputMode="decimal" placeholder="Amount" defaultValue={it ? formatMinor(it.amountMinor, i!.currency) : ''} />
              {p.members.map(m => <label key={m.id} className="check" style={{ display: 'inline-flex', gap: 4, marginRight: 10 }}><input type="checkbox" name={`item_who_${n}`} value={m.id} defaultChecked={it ? it.members.includes(m.id) : false} />{m.display_name}</label>)}
            </div>
          );
        })}
      </fieldset>
      <label htmlFor="notes">Notes (optional)</label>
      <input id="notes" name="notes" maxLength={500} defaultValue={i?.notes ?? ''} />
      <p><button type="submit">{p.submitLabel}</button></p>
    </form>
  );
}
