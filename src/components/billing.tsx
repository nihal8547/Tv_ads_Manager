'use client';

import { useState } from 'react';
import { addPayment, removePayment, setPrice } from '@/app/actions';
import type { Payment } from '@/server/billing';
import { covers, dayWords, money, payState, type Billing } from '@/shared/billing';
import { ErrorLine, Sheet, Stepper, useAct } from './act';
import { PayChip } from './pay-chip';

export function BillingCard({ tenant, billing, payments, day }: { tenant: number; billing: Billing; payments: Payment[]; day: string }) {
  const { busy, error, run, setError } = useAct();
  const [sheet, setSheet] = useState<'' | 'price' | 'pay' | 'remove'>('');
  const [price, setPriceText] = useState('');
  const [currency, setCurrency] = useState('');
  const [months, setMonths] = useState(1);
  const [amount, setAmount] = useState('');
  const [paidOn, setPaidOn] = useState('');
  const [note, setNote] = useState('');
  const close = () => setSheet('');
  const total = billing.price;
  const state = payState(billing, day);
  const last = payments[0];
  const forMonths = (n: number) => (total ? String(Math.round(total * n * 100) / 100) : '');
  const open = (what: typeof sheet) => {
    setError('');
    setPriceText(billing.price === null ? '' : String(billing.price));
    setCurrency(billing.currency);
    setMonths(1);
    setAmount(forMonths(1));
    setPaidOn(new Date(Date.now() - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 10));
    setNote('');
    setSheet(what);
  };
  return (
    <>
      <h2 style={{ margin: '8px 4px 0' }}>Monthly price</h2>
      <div className="card lines">
        <div className="fact"><span>Price</span><span>{total === null ? 'Not set' : `${money(total, billing.currency)} a month`}</span></div>
        <div className="fact"><span>Payment</span><span><PayChip state={state} /></span></div>
        {billing.paidUntil && <div className="fact"><span>Paid until</span><span>{dayWords(billing.paidUntil)}</span></div>}
      </div>
      <div className="row">
        <button type="button" className="btn small" onClick={() => open('price')}>{billing.price === null ? 'Set price' : 'Change price'}</button>
        {total !== null && total > 0 && <button type="button" className="btn small" onClick={() => open('pay')}>Mark as paid</button>}
      </div>
      {payments.length > 0 && (
        <details className="card">
          <summary style={{ padding: '14px 16px', fontWeight: 650, cursor: 'pointer' }}>Payments received ({payments.length})</summary>
          <div className="lines" style={{ borderTop: '1px solid var(--line)' }}>
            {payments.map((p, i) => (
              <div key={p.id} className="between" style={{ padding: '12px 16px' }}>
                <div className="grow"><div className="name">{money(p.amount, p.currency)}</div><div className="note">Paid {dayWords(p.paidOn)}<br />{dayWords(p.from)} to {dayWords(p.to)}{p.note && <><br />{p.note}</>}</div></div>
                {i === 0 && <button type="button" className="link" style={{ color: 'var(--red)' }} onClick={() => open('remove')}>Remove</button>}
              </div>
            ))}
          </div>
        </details>
      )}

      <Sheet open={sheet === 'price'} onClose={close} title="Monthly price">
        <div className="row">
          <div className="field" style={{ flex: 2 }}><label htmlFor="price">Price for one month</label><input id="price" className="input" inputMode="decimal" value={price} onChange={(e) => setPriceText(e.target.value)} /></div>
          <div className="field"><label htmlFor="currency">Currency</label><input id="currency" className="input" maxLength={3} autoCapitalize="characters" value={currency} onChange={(e) => setCurrency(e.target.value.toUpperCase())} /></div>
        </div>
        <p className="note">One price for the whole restaurant. Enter 0 if it is free.</p>
        <ErrorLine>{error}</ErrorLine>
        <button type="button" className="btn main" disabled={busy} onClick={async () => { if (await run(() => setPrice(tenant, { price, currency }))) close(); }}>Save price</button>
        <button type="button" className="btn" onClick={close}>Cancel</button>
      </Sheet>

      <Sheet open={sheet === 'pay'} onClose={close} title="Mark as paid">
        <Stepper value={months} min={1} max={36} unit={['month', 'months']} onChange={(n) => { setMonths(n); setAmount(forMonths(n)); }} />
        <div className="field"><label htmlFor="amount">Amount received ({billing.currency})</label><input id="amount" className="input" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} /></div>
        <div className="field"><label htmlFor="paidOn">Paid on</label><input id="paidOn" className="input" type="date" value={paidOn} onChange={(e) => setPaidOn(e.target.value)} /></div>
        <div className="field"><label htmlFor="note">Note (optional)</label><input id="note" className="input" maxLength={200} placeholder="Cash, bank transfer, receipt number" value={note} onChange={(e) => setNote(e.target.value)} /></div>
        {paidOn && <p className="good">Paid until {dayWords(covers(billing.paidUntil, paidOn, months).to)}</p>}
        <ErrorLine>{error}</ErrorLine>
        <button type="button" className="btn main" disabled={busy} onClick={async () => { if (await run(() => addPayment(tenant, { amount, months, paidOn, note, last: last?.id ?? 0 }))) close(); }}>Save payment</button>
        <button type="button" className="btn" onClick={close}>Cancel</button>
      </Sheet>

      <Sheet open={sheet === 'remove' && Boolean(last)} onClose={close} title="Remove this payment?">
        {last && <p>{money(last.amount, last.currency)}, paid {dayWords(last.paidOn)}. "Paid until" goes back to what it was before.</p>}
        <ErrorLine>{error}</ErrorLine>
        <button type="button" className="btn main danger" disabled={busy} onClick={async () => { if (await run(() => removePayment(tenant, last.id))) close(); }}>Remove payment</button>
        <button type="button" className="btn" onClick={close}>Keep it</button>
      </Sheet>
    </>
  );
}
