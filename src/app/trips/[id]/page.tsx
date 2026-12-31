import Link from 'next/link';
import { getActor, getDb } from '../../../server/runtime.ts';
import { getTrip } from '../../../server/ops/trips.ts';
import { listExpenses } from '../../../server/ops/expenses.ts';
import { getBalances } from '../../../server/ops/balances.ts';
import { AppError } from '../../../server/errors.ts';
import { notFound } from 'next/navigation';
import { listSettlements } from '../../../server/ops/settlements.ts';
import { listObligations, getReminders } from '../../../server/ops/obligations.ts';
import { createObligationAction, extendObligationAction, cancelObligationAction } from '../../actions.ts';
import { listFunds } from '../../../server/ops/funds.ts';
import { listExternalParties, listSponsorships } from '../../../server/ops/sponsors.ts';
import { listDisputes } from '../../../server/ops/disputes.ts';
import { createPartyAction, receiveSponsorAction, reverseSponsorAction, raiseDisputeAction, updateDisputeAction } from '../../actions.ts';
import { listRefunds } from '../../../server/ops/refunds.ts';
import { createFundAction, distributeFundAction, contributeAction, withdrawAction, reverseFundTxAction, recordRefundAction, cancelRefundAction } from '../../actions.ts';
import { activateTripAction, addMemberAction, voidExpenseAction, submitExpenseAction, approveExpenseAction, rejectExpenseAction, changePhaseAction, recordSettlementAction, confirmSettlementAction, reverseSettlementAction } from '../../actions.ts';
import { money } from '../../fmt.ts';

export default async function TripPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string }> }) {
  const { id } = await params;
  const { error } = await searchParams;
  const db = await getDb();
  const actor = await getActor();
  let data;
  try { data = await getTrip(db, actor, id); } catch (e) { if (e instanceof AppError && e.code === 'NOT_FOUND') notFound(); throw e; }
  const { trip, role, members, canAddExpense } = data;
  const cur = trip.base_currency;
  const expenses = await listExpenses(db, actor, id);
  const bal = await getBalances(db, actor, id);
  const payments = await listSettlements(db, actor, id);
  const funds = await listFunds(db, actor, id);
  const parties = await listExternalParties(db, actor, id);
  const obligations = await listObligations(db, actor, id);
  const reminders = await getReminders(db, actor, id);
  const sponsorships = await listSponsorships(db, actor, id);
  const disputes = await listDisputes(db, actor, id);
  const refunds = await listRefunds(db, actor, id);
  const open = ['active', 'settling'].includes(trip.status);
  const finished = ['closed', 'archived', 'cancelled'].includes(trip.status);
  const owner = role === 'owner';
  return (
    <>
      <p><Link href="/">All trips</Link></p>
      <div className="row"><h1>{trip.name}</h1><span className="chip">{trip.status}</span></div>
      <p className="row" style={{ justifyContent: 'flex-start', gap: 16 }}><Link href={`/trips/${id}/settings`}>Settings</Link><Link href={`/trips/${id}/rates`}>Exchange rates</Link><Link href={`/trips/${id}/vendors`}>Vendors and bills</Link><Link href={`/trips/${id}/reports`}>Reports</Link>{owner && <Link href={`/trips/${id}/closure`}>Closing</Link>}<Link href={`/trips/${id}/audit`}>History</Link><Link href="/health">Health</Link></p>
      {error && <p className="error" role="alert">{error}</p>}

      {reminders.length > 0 && (
        <section className="card" aria-labelledby="rem" role="status">
          <h2 id="rem">Reminders</h2>
          <ul className="plain">{reminders.map((r, i) => <li key={i} className={r.level === 'urgent' ? 'neg' : ''}>{r.text}</li>)}</ul>
        </section>
      )}

      {trip.status === 'draft' && owner && (
        <form action={activateTripAction} className="card">
          <input type="hidden" name="tripId" value={id} />
          <p>This trip is a draft. Add your members, then start the trip to record expenses.</p>
          <button type="submit">Start trip</button>
        </form>
      )}

      <section className="card" aria-labelledby="bal">
        <h2 id="bal">Balances</h2>
        {bal.positions.every(p => p.netMinor === '0') ? <p className="muted">Everyone is settled up.</p> : (
          <ul className="plain">
            {bal.positions.map(p => {
              const v = BigInt(p.netMinor);
              return (
                <li key={p.memberId} className="row">
                  <span>{p.name}</span>
                  <span className={v > 0n ? 'pos' : v < 0n ? 'neg' : ''}>{v > 0n ? 'is owed ' : v < 0n ? 'owes ' : 'settled '}{v === 0n ? '' : money(v < 0n ? -v : v, cur)}</span>
                </li>
              );
            })}
          </ul>
        )}
        {bal.suggestions.length > 0 && (
          <>
            <h2 style={{ marginTop: 14 }}>Suggested transfers</h2>
            <p className="muted">Suggestions only. Nothing has been paid.</p>
            {bal.suggestions.map((s, i) => <div className="sugg" key={i}>{s.from} pays {s.to} {money(s.amountMinor, cur)}</div>)}
          </>
        )}
        {bal.onHold.length > 0 && (
          <>
            <h2 style={{ marginTop: 14 }}>On hold (disputed)</h2>
            {bal.onHold.map((h, i) => <div className="sugg" key={i}>{h.from} to {h.to}: {money(h.amountMinor, cur)} is not in the suggestions above until the dispute is settled</div>)}
          </>
        )}
      </section>

      {open && (
        <section className="card" aria-labelledby="funds">
          <h2 id="funds">Shared funds</h2>
          <p className="muted">A fund is shared cash kept by one person. Put money in, then choose the fund as &quot;who paid&quot; on an expense.</p>
          {funds.length === 0 && <p className="muted">No funds yet.</p>}
          {funds.map(fd => (
            <div key={fd.id} style={{ marginBottom: 14 }}>
              <div className="row"><strong>{fd.name}</strong><span>{money(fd.balanceMinor, fd.currency)} <span className="muted">held by {fd.holder}</span></span></div>
              <ul className="plain">{fd.transactions.map((t: any) => (
                <li key={t.id} className="row"><span className={t.reversed ? 'voided' : ''}>{t.transaction_type}{t.member ? ' - ' + t.member : ''}</span><span>{money(t.amount_minor, fd.currency)}</span>
                  {owner && !t.reversed && ['contribution', 'withdrawal'].includes(t.transaction_type) && (
                    <details><summary>Undo</summary>
                      <form action={reverseFundTxAction}>
                        <input type="hidden" name="tripId" value={id} /><input type="hidden" name="transactionId" value={t.id} />
                        <label htmlFor={`u${t.id}`}>Reason (required)</label><input id={`u${t.id}`} name="reason" required />
                        <p><button className="danger" type="submit">Undo this</button></p>
                      </form>
                    </details>
                  )}
                </li>))}</ul>
              <form action={contributeAction}>
                <input type="hidden" name="tripId" value={id} /><input type="hidden" name="fundId" value={fd.id} /><input type="hidden" name="key" value={crypto.randomUUID()} /><input type="hidden" name="currency" value={fd.currency} />
                <label htmlFor={`cm${fd.id}`}>Who put money in</label>
                <select id={`cm${fd.id}`} name="member">{members.map(m => <option key={m.id} value={m.id}>{m.display_name}</option>)}</select>
                <label htmlFor={`ca${fd.id}`}>Amount ({fd.currency})</label>
                <input id={`ca${fd.id}`} name="amount" inputMode="decimal" required />
                <p><button className="secondary" type="submit">Add money to fund</button></p>
              </form>
              {owner && ['settling', 'active'].includes(trip.status) && BigInt(fd.balanceMinor) >= 0n && fd.status !== 'closed' && (
                <form action={distributeFundAction}>
                  <input type="hidden" name="tripId" value={id} /><input type="hidden" name="fundId" value={fd.id} />
                  <label htmlFor={`dm${fd.id}`}>Hand back what is left and close the fund</label>
                  <select id={`dm${fd.id}`} name="method"><option value="contribution">In proportion to what each person put in</option><option value="equal">Equally between the people who put money in</option></select>
                  <p><button className="secondary" type="submit">Hand back and close</button></p>
                </form>
              )}
              {owner && (
                <details><summary>Pay someone back from this fund</summary>
                  <form action={withdrawAction}>
                    <input type="hidden" name="tripId" value={id} /><input type="hidden" name="fundId" value={fd.id} /><input type="hidden" name="key" value={crypto.randomUUID()} /><input type="hidden" name="currency" value={fd.currency} />
                    <label htmlFor={`wm${fd.id}`}>Who gets the money</label>
                    <select id={`wm${fd.id}`} name="member">{members.map(m => <option key={m.id} value={m.id}>{m.display_name}</option>)}</select>
                    <label htmlFor={`wa${fd.id}`}>Amount ({fd.currency})</label>
                    <input id={`wa${fd.id}`} name="amount" inputMode="decimal" required />
                    <p><button type="submit">Pay back</button></p>
                  </form>
                </details>
              )}
            </div>
          ))}
          {owner && trip.status === 'active' && (
            <form action={createFundAction}>
              <input type="hidden" name="tripId" value={id} /><input type="hidden" name="key" value={crypto.randomUUID()} />
              <label htmlFor="fname">New fund name</label><input id="fname" name="name" required maxLength={80} placeholder="Kitty, Food fund" />
              <label htmlFor="fhold">Who holds the cash</label>
              <select id="fhold" name="holder">{members.map(m => <option key={m.id} value={m.id}>{m.display_name}</option>)}</select>
              <p><button className="secondary" type="submit">Create fund</button></p>
            </form>
          )}
        </section>
      )}

      {refunds.length > 0 && (
        <section className="card" aria-labelledby="refs">
          <h2 id="refs">Refunds</h2>
          <ul className="plain">{refunds.map((r: any) => (
            <li key={r.id}>
              <div className="row"><span className={r.status === 'cancelled' ? 'voided' : ''}>{r.description} - received by {r.received_by}</span><span>{money(r.amount_minor, r.currency)} <span className="chip">{r.status}</span></span></div>
              {owner && r.status !== 'cancelled' && (
                <details><summary>Cancel refund</summary>
                  <form action={cancelRefundAction}>
                    <input type="hidden" name="tripId" value={id} /><input type="hidden" name="refundId" value={r.id} />
                    <label htmlFor={`cr${r.id}`}>Reason (required)</label><input id={`cr${r.id}`} name="reason" required />
                    <p><button className="danger" type="submit">Cancel this refund</button></p>
                  </form>
                </details>
              )}
            </li>))}</ul>
        </section>
      )}

      {open && (
        <section className="card" aria-labelledby="prom">
          <h2 id="prom">Payment promises</h2>
          <p className="muted">&quot;Asha will pay Me 500 by 5 Jan.&quot; Payments recorded against a promise tick it off. Overdue ones show as reminders.</p>
          {obligations.length === 0 && <p className="muted">No promises yet.</p>}
          <ul className="plain">{obligations.map((o: any) => (
            <li key={o.id}>
              <div className="row"><span className={o.status === 'cancelled' ? 'voided' : ''}>{o.from_name} to pay {o.to_name}{o.due ? <span className="muted"> by {o.due}</span> : null}</span><span>{money(o.paid, o.currency)} of {money(o.amount_minor, o.currency)} <span className="chip">{o.status.replace('_', ' ')}</span></span></div>
              {['open', 'partially_paid'].includes(o.status) && (
                <>
                  <form action={recordSettlementAction}>
                    <input type="hidden" name="tripId" value={id} /><input type="hidden" name="key" value={crypto.randomUUID()} /><input type="hidden" name="currency" value={o.currency} /><input type="hidden" name="obligationId" value={o.id} />
                    <input type="hidden" name="from" value={o.from_member_id} /><input type="hidden" name="to" value={o.to_member_id} />
                    <label htmlFor={`oa${o.id}`}>Amount paid now ({o.currency})</label>
                    <input id={`oa${o.id}`} name="amount" inputMode="decimal" required />
                    <p><button type="submit">Record payment</button></p>
                  </form>
                  {owner && (
                    <details><summary>Change or cancel</summary>
                      <form action={extendObligationAction}>
                        <input type="hidden" name="tripId" value={id} /><input type="hidden" name="obligationId" value={o.id} />
                        <label htmlFor={`od${o.id}`}>New due date</label><input id={`od${o.id}`} name="due" type="date" />
                        <label htmlFor={`or${o.id}`}>Reason (required)</label><input id={`or${o.id}`} name="reason" required />
                        <p className="row" style={{ justifyContent: 'flex-start', gap: 8 }}><button className="secondary" type="submit">Move the date</button><button className="danger" type="submit" formAction={cancelObligationAction}>Cancel promise</button></p>
                      </form>
                    </details>
                  )}
                </>
              )}
            </li>))}</ul>
          {owner && (
            <form action={createObligationAction}>
              <input type="hidden" name="tripId" value={id} /><input type="hidden" name="currency" value={cur} />
              <label htmlFor="ofrom">Who will pay</label><select id="ofrom" name="from">{members.map(m => <option key={m.id} value={m.id}>{m.display_name}</option>)}</select>
              <label htmlFor="oto">Who gets it</label><select id="oto" name="to" defaultValue={members[0]?.id}>{members.map(m => <option key={m.id} value={m.id}>{m.display_name}</option>)}</select>
              <label htmlFor="oamt">Amount ({cur})</label><input id="oamt" name="amount" inputMode="decimal" required />
              <label htmlFor="odue">Due date (optional)</label><input id="odue" name="due" type="date" />
              <p><button className="secondary" type="submit">Add promise</button></p>
            </form>
          )}
        </section>
      )}

      {(parties.length > 0 || owner) && (
        <section className="card" aria-labelledby="spons">
          <h2 id="spons">Sponsors and outside people</h2>
          <p className="muted">Someone outside the group who pays part of an expense. Add them here, then pick them on the expense form.</p>
          {parties.length > 0 && <p>{parties.map(x => x.display_name).join(', ')}</p>}
          <ul className="plain">{sponsorships.map((s: any) => (
            <li key={s.id}>
              <div className="row"><span>{s.sponsor} covers {s.description}</span><span>{money(s.amount_minor, s.currency)} <span className="chip">{s.payment_status === 'expected' ? 'waiting for payment' : s.payment_status}</span></span></div>
              {owner && s.payment_status === 'expected' && s.expense_status === 'approved' && (
                <form action={receiveSponsorAction}>
                  <input type="hidden" name="tripId" value={id} /><input type="hidden" name="sponsorshipId" value={s.id} />
                  <label htmlFor={`sr${s.id}`}>Who received the money</label>
                  <select id={`sr${s.id}`} name="member">{members.map(m => <option key={m.id} value={m.id}>{m.display_name}</option>)}</select>
                  <p><button className="secondary" type="submit">Money received</button></p>
                </form>
              )}
              {owner && s.payment_status === 'received' && (
                <details><summary>Undo (received by {s.received_by})</summary>
                  <form action={reverseSponsorAction}>
                    <input type="hidden" name="tripId" value={id} /><input type="hidden" name="sponsorshipId" value={s.id} />
                    <label htmlFor={`su${s.id}`}>Reason (required)</label><input id={`su${s.id}`} name="reason" required />
                    <p><button className="danger" type="submit">Undo</button></p>
                  </form>
                </details>
              )}
            </li>))}</ul>
          {owner && !finished && (
            <form action={createPartyAction}>
              <input type="hidden" name="tripId" value={id} />
              <label htmlFor="pname">Add an outside person or company</label>
              <input id="pname" name="name" required maxLength={80} />
              <p><button className="secondary" type="submit">Add</button></p>
            </form>
          )}
        </section>
      )}

      {disputes.length > 0 && (
        <section className="card" aria-labelledby="disp">
          <h2 id="disp">Disputes</h2>
          <ul className="plain">{disputes.map((d: any) => (
            <li key={d.id}>
              <div className="row"><span>{d.about}: {d.reason} <span className="muted">(raised by {d.raised_by_name ?? 'someone'})</span></span><span>{money(d.disputed_amount_minor, cur)} <span className="chip">{d.status}</span></span></div>
              {d.resolution_note && <p className="muted">{d.resolution_note}</p>}
              {owner && ['open', 'under_review'].includes(d.status) && (
                <form action={updateDisputeAction}>
                  <input type="hidden" name="tripId" value={id} /><input type="hidden" name="disputeId" value={d.id} />
                  <label htmlFor={`dn${d.id}`}>Note (needed to resolve or reject)</label><input id={`dn${d.id}`} name="note" />
                  <p className="row" style={{ justifyContent: 'flex-start', gap: 8 }}>
                    {d.status === 'open' && <button className="secondary" type="submit" name="act" value="review">Start review</button>}
                    <button type="submit" name="act" value="resolve">Resolve</button>
                    <button className="danger" type="submit" name="act" value="reject">Reject</button>
                  </p>
                </form>
              )}
              {['open', 'under_review'].includes(d.status) && !owner && (
                <form action={updateDisputeAction}><input type="hidden" name="tripId" value={id} /><input type="hidden" name="disputeId" value={d.id} /><button className="secondary" type="submit" name="act" value="withdraw">Withdraw</button></form>
              )}
            </li>))}</ul>
        </section>
      )}

      <section className="card" aria-labelledby="exp">
        <div className="row">
          <h2 id="exp">Expenses</h2>
          {canAddExpense && trip.status === 'active' && <Link className="btn" href={`/trips/${id}/expenses/new`}>Add expense</Link>}
        </div>
        {expenses.length === 0 && <p className="muted">No expenses yet.</p>}
        <ul className="plain">
          {expenses.map((e: any) => (
            <li key={e.id}>
              <div className="row">
                <span className={e.status === 'voided' ? 'voided' : ''}><strong>{e.description}</strong> <span className="muted">{e.expense_date}</span></span>
                <span>{money(e.original_amount_minor, e.original_currency)} <span className="chip">{e.status}</span></span>
              </div>
              {(e.status === 'draft' || e.status === 'rejected') && (
                <div className="row" style={{ justifyContent: 'flex-start', gap: 8 }}>
                  <Link href={`/trips/${id}/expenses/${e.id}/edit`}>Edit</Link>
                  <form action={submitExpenseAction}><input type="hidden" name="tripId" value={id} /><input type="hidden" name="expenseId" value={e.id} /><button className="secondary" type="submit">Submit for approval</button></form>
                </div>
              )}
              {owner && e.status === 'pending' && (
                <form action={approveExpenseAction}><input type="hidden" name="tripId" value={id} /><input type="hidden" name="expenseId" value={e.id} /><button type="submit">Approve</button></form>
              )}
              {owner && open && e.status === 'approved' && (
                <details>
                  <summary>Record a refund</summary>
                  <form action={recordRefundAction}>
                    <input type="hidden" name="tripId" value={id} /><input type="hidden" name="expenseId" value={e.id} /><input type="hidden" name="key" value={crypto.randomUUID()} /><input type="hidden" name="currency" value={e.original_currency} />
                    <label htmlFor={`ra${e.id}`}>Money received back ({e.original_currency})</label>
                    <input id={`ra${e.id}`} name="amount" inputMode="decimal" required />
                    <label htmlFor={`rc${e.id}`}>Cancellation fee kept by the seller (optional)</label>
                    <input id={`rc${e.id}`} name="charge" inputMode="decimal" />
                    <label htmlFor={`rr${e.id}`}>Who received it</label>
                    <select id={`rr${e.id}`} name="receiver">{members.map(m => <option key={m.id} value={m.id}>{m.display_name}</option>)}{funds.filter(x => x.status === 'active').map(x => <option key={x.id} value={`fund:${x.id}`}>Fund: {x.name}</option>)}</select>
                    <label htmlFor={`rd${e.id}`}>Date</label>
                    <input id={`rd${e.id}`} name="date" type="date" defaultValue={new Date().toISOString().slice(0, 10)} required />
                    <label htmlFor={`rz${e.id}`}>Reason (optional)</label>
                    <input id={`rz${e.id}`} name="reason" />
                    <p><button type="submit">Record refund</button></p>
                  </form>
                </details>
              )}
              {e.status === 'approved' && trip.status !== 'closed' && (
                <details>
                  <summary>Something looks wrong</summary>
                  <form action={raiseDisputeAction}>
                    <input type="hidden" name="tripId" value={id} /><input type="hidden" name="expenseId" value={e.id} /><input type="hidden" name="currency" value={cur} />
                    <label htmlFor={`da${e.id}`}>Amount you disagree with ({cur}, can be 0)</label>
                    <input id={`da${e.id}`} name="amount" inputMode="decimal" />
                    <label htmlFor={`dr${e.id}`}>What is wrong (required)</label>
                    <input id={`dr${e.id}`} name="reason" required />
                    <p><button className="secondary" type="submit">Raise a dispute</button></p>
                  </form>
                </details>
              )}
              {owner && e.status === 'pending' && (
                <details>
                  <summary>Reject</summary>
                  <form action={rejectExpenseAction}>
                    <input type="hidden" name="tripId" value={id} /><input type="hidden" name="expenseId" value={e.id} />
                    <label htmlFor={`j${e.id}`}>Reason (required)</label>
                    <input id={`j${e.id}`} name="reason" required />
                    <p><button className="danger" type="submit">Reject this expense</button></p>
                  </form>
                </details>
              )}
              {owner && !['voided', 'rejected'].includes(e.status) && (
                <details>
                  <summary>Void</summary>
                  <form action={voidExpenseAction}>
                    <input type="hidden" name="tripId" value={id} /><input type="hidden" name="expenseId" value={e.id} />
                    <label htmlFor={`r${e.id}`}>Reason (required)</label>
                    <input id={`r${e.id}`} name="reason" required />
                    <p><button className="danger" type="submit">Void this expense</button></p>
                  </form>
                </details>
              )}
            </li>
          ))}
        </ul>
      </section>

      {['active', 'settling'].includes(trip.status) && (
        <section className="card" aria-labelledby="pay">
          <h2 id="pay">Payments between people</h2>
          <p className="muted">Record money one person actually paid another. Balances update straight away.</p>
          {payments.length === 0 && <p className="muted">No payments recorded.</p>}
          <ul className="plain">
            {payments.map((p: any) => (
              <li key={p.id}>
                <div className="row">
                  <span className={p.status === 'reversed' ? 'voided' : ''}>{p.from_name} paid {p.to_name}</span>
                  <span>{money(p.amount_minor, p.currency)} <span className="chip">{p.status}</span></span>
                </div>
                {p.status === 'recorded' && (
                  <form action={confirmSettlementAction}><input type="hidden" name="tripId" value={id} /><input type="hidden" name="settlementId" value={p.id} /><button className="secondary" type="submit">Confirm received</button></form>
                )}
                {owner && p.status !== 'reversed' && (
                  <details>
                    <summary>Reverse</summary>
                    <form action={reverseSettlementAction}>
                      <input type="hidden" name="tripId" value={id} /><input type="hidden" name="settlementId" value={p.id} />
                      <label htmlFor={`v${p.id}`}>Reason (required)</label>
                      <input id={`v${p.id}`} name="reason" required />
                      <p><button className="danger" type="submit">Reverse this payment</button></p>
                    </form>
                  </details>
                )}
              </li>
            ))}
          </ul>
          <form action={recordSettlementAction}>
            <input type="hidden" name="tripId" value={id} /><input type="hidden" name="key" value={crypto.randomUUID()} /><input type="hidden" name="currency" value={cur} />
            <label htmlFor="pfrom">Who paid</label>
            <select id="pfrom" name="from">{members.map(m => <option key={m.id} value={m.id}>{m.display_name}</option>)}</select>
            <label htmlFor="pto">Who received</label>
            <select id="pto" name="to" defaultValue={members[1]?.id}>{members.map(m => <option key={m.id} value={m.id}>{m.display_name}</option>)}</select>
            <label htmlFor="pamt">Amount ({cur})</label>
            <input id="pamt" name="amount" inputMode="decimal" required />
            <label htmlFor="pmeth">How (optional)</label>
            <input id="pmeth" name="method" maxLength={40} placeholder="Cash, UPI, bank transfer" />
            <p><button type="submit">Record payment</button></p>
          </form>
        </section>
      )}

      {owner && ['active', 'settling', 'reconciling'].includes(trip.status) && (
        <form action={changePhaseAction} className="card">
          <input type="hidden" name="tripId" value={id} /><input type="hidden" name="from" value={trip.status} />
          {trip.status === 'active' && <><p>When the trip is over, move to settling. New expenses stop and everyone can pay each other.</p><button className="secondary" type="submit" name="to" value="settling">Start settling up</button></>}
          {trip.status === 'settling' && <><p>Settling: no new expenses. Pay each other back, then move on to the final checks. You can go back to active if something was missed.</p>
            <p className="row" style={{ justifyContent: 'flex-start', gap: 8 }}><button type="submit" name="to" value="reconciling">Move to final checks</button><button className="secondary" type="submit" name="to" value="active">Back to active</button></p></>}
          {trip.status === 'reconciling' && <><p>Final checks: <Link href={`/trips/${id}/closure`}>open the closing page</Link> to run the checks, issue the statement and close the trip.</p><button className="secondary" type="submit" name="to" value="settling">Back to settling</button></>}
        </form>
      )}

      <section className="card" aria-labelledby="mem">
        <h2 id="mem">Members</h2>
        <ul className="plain">{members.map(m => <li key={m.id} className="row"><span>{m.display_name}</span>{m.role === 'owner' && <span className="chip">owner</span>}</li>)}</ul>
        {owner && !finished && (
          <form action={addMemberAction}>
            <input type="hidden" name="tripId" value={id} />
            <label htmlFor="mname">Add a person</label>
            <input id="mname" name="name" required maxLength={80} />
            <p><button className="secondary" type="submit">Add person</button></p>
          </form>
        )}
      </section>
    </>
  );
}
