import { useEffect, useState } from 'react';
import { UW_DEFAULT, model, money, num, pct, type UwInputs } from '../lib/underwriting';
import { fmtDate } from '../lib/dates';
import type { DsData } from '../lib/dealstages';
import CrmSelect from '../components/CrmSelect';
import { supabase } from '../lib/supabase';

export interface HistRow { agent?: string; co: string; start: string; end: string; status: 'Auto' | 'Not started' | 'In progress' | 'Done' }
export interface Tracker { sale: string; saleDate: string; sellOff: string; resc: string; hist: Record<string, HistRow>; pur: Record<string, string>; inv?: { n: string; p: string }[] }
// Account types that fit each stage (matched ignoring capitals), so each stage suggests the right companies first
const LISTCO: Record<string, string[]> = { Eviction: ['Eviction attorney', 'Attorney'], Rehab: ['Contractor', 'General contractor', 'Rehab contractor', 'Rehab'], Listing: ['Brokerage', 'Listing company', 'Listing brokerage', 'Listing agent', 'Agent'], Escrow: ['Escrow', 'Title', 'Escrow officer'], Hold: ['Property manager', 'Property management'] };
export const HIST_KEYS = ['Eviction', 'Rehab', 'Listing', 'Escrow', 'Hold'];
const emptyT = (): Tracker => ({ sale: '', saleDate: '', sellOff: '', resc: '', hist: {}, pur: {} });
const days = (a: string, b: string) => (a && b ? Math.max(Math.round((Date.parse(b) - Date.parse(a)) / 86400000), 0) : null);
const today = () => new Date().toISOString().slice(0, 10);
const m = (n: number) => (Number.isFinite(n) ? money(n) : '—');

// Section 7: the purchase (after Acquisition Escrow), investors, result and stage history. Saved in opportunities.data.trk;
// price and date also go to the opportunity's purchase_price / purchase_date.
export default function DealTracker({ label, outcome, price, date, county, ds, uw, shared, saved, investors, onSave, soldDate, soldBy, onSold }: {
  soldDate: string | null; soldBy: string; onSold: (t: Tracker, price: number | null, date: string | null, sold: string | null) => void;
  label: string; outcome: string; price: number | null; date: string | null; county: string; ds: DsData | undefined; uw: Partial<UwInputs> | undefined; shared: { val: string; rehab: string };
  saved: Partial<Tracker> | undefined; investors: string[]; onSave: (t: Tracker, price: number | null, date: string | null) => void;
}) {
  const mk = (): Tracker => ({ ...emptyT(), ...(saved ?? {}), hist: { ...(saved?.hist ?? {}) }, pur: { ...(saved?.pur ?? {}) } });
  const [t, setT] = useState<Tracker>(mk);
  const [pp, setPp] = useState({ price: price ? String(price) : '', date: date ?? '' });
  const [edit, setEdit] = useState(false);
  const [open, setOpen] = useState(true);
  // CRM names for the stage-history companies and the listing agent (stored as ids; older free-text entries still show as typed)
  const [names, setNames] = useState<Record<string, { name: string; def: string | null }>>({}); const [cons, setCons] = useState<{ id: string; name: string; account_id: string | null }[]>([]);
  const loadCrm = () => { void supabase.from('accounts').select('id,name,default_agent_contact_id').then(({ data }) => { const m: Record<string, { name: string; def: string | null }> = {}; (data ?? []).forEach((a) => { m[a.id as string] = { name: a.name as string, def: a.default_agent_contact_id as string | null }; }); setNames(m); }); void supabase.from('contacts').select('id,name,account_id').order('name').then(({ data }) => setCons((data ?? []) as never)); };
  useEffect(loadCrm, []);
  const cname = (v: string | undefined) => (v ? names[v]?.name ?? v : '');
  useEffect(() => { setT(mk()); setPp({ price: price ? String(price) : '', date: date ?? '' }); }, [saved, price, date]); // eslint-disable-line react-hooks/exhaustive-deps
  const bought = outcome === 'purchased' || outcome === 'rental';
  const pur = t.pur;
  const vest = pur.vest || ds?.v?.bVest || '';
  const P = edit ? num(pp.price) : price ?? 0;
  const u = { ...UW_DEFAULT, ...(uw ?? {}) };
  const M = model({ ...u, ...shared });
  const A = P > 0 ? M.at(P) : null;
  const debt = num(pur.debt) > 0 ? num(pur.debt) : A ? A.L : 0;
  const purchNet = P > 0 ? P - num(pur.credit) - debt + num(pur.rehabFunds) + num(pur.loanPmts) + num(pur.emd) : NaN;
  const base = P + num(pur.closing) + num(shared.rehab) + num(pur.tax) + num(pur.lien) + (A ? A.loanCosts : 0);
  const estProfit = A && num(shared.val) > 0 ? num(shared.val) - base - M.sale : NaN;
  const estRoi = Number.isFinite(estProfit) && purchNet > 0 ? estProfit / purchNet : NaN;
  const sale = num(t.sale);
  const profit = A && sale > 0 ? sale - base - (num(u.sFlat) + (num(u.sPct) / 100) * sale + num(t.sellOff)) : NaN;
  const roi = Number.isFinite(profit) && purchNet > 0 ? profit / purchNet : NaN;
  const held = days(date ?? '', t.saleDate);
  const inv = t.inv ?? ds?.inv ?? [];
  const invSum = inv.reduce((a, r) => a + num(r.p), 0);
  const tag = t.resc ? ['RESCINDED', '#FEECEB', '#B42318'] : soldDate ? ['SOLD', '#344054', '#fff'] : bought ? ['PURCHASED', '#E6F6EC', '#0B6B3A'] : outcome === 'lost' ? ['CLOSED', '#EEF1F6', '#344054'] : ['NOT PURCHASED', '#EEF1F6', '#344054'];
  const sp = (k: string) => (e: React.ChangeEvent<HTMLInputElement>) => setT({ ...t, pur: { ...t.pur, [k]: e.target.value } });
  const set = (k: 'sale' | 'saleDate' | 'sellOff') => (e: React.ChangeEvent<HTMLInputElement>) => setT({ ...t, [k]: e.target.value });
  const setH = (k: string, f: keyof HistRow, v: string) => setT({ ...t, hist: { ...t.hist, [k]: { ...({ co: '', start: '', end: '', status: 'Auto' } as HistRow), ...(t.hist[k] ?? {}), [f]: v } as HistRow } });
  const status = (r: HistRow | undefined) => { const s = r?.status ?? 'Auto'; if (s !== 'Auto') return s; return r?.end ? 'Done' : r?.start ? 'In progress' : 'Not started'; };
  const mv = (k: string) => (num(pur[k]) > 0 ? money(num(pur[k])) : '$0.00');
  const row = (k: string, v: string, hl?: boolean) => <div key={k} className="pk"><span className="k">{k}</span><span className="v" style={hl ? { color: '#0B6B3A' } : undefined}>{v}</span></div>;
  const fld = (l: string, el: React.ReactNode) => <label key={l}>{l}{el}</label>;
  const inp = (k: string, ph?: string) => <input className="in" value={pur[k] ?? ''} onChange={sp(k)} placeholder={ph} />;
  const save = () => { onSave(t, num(pp.price) || null, pp.date || null); setEdit(false); };
  const cancel = () => { setT(mk()); setPp({ price: price ? String(price) : '', date: date ?? '' }); setEdit(false); };
  return (
    <div className="sec">
      <div className="sech"><span className="no">7</span><b>Deal tracker</b><span className="tagx" style={{ background: tag[1], color: tag[2], fontSize: 12, padding: '4px 10px' }}>{tag[0]}</span>{soldDate && <><span style={{ fontSize: 12.5, color: '#344054' }}>since {fmtDate(soldDate)}</span><span title="Every stage completed: purchased and sold" style={{ display: 'inline-flex', alignItems: 'center', gap: 0 }}>{['#3B5BDB', '#C2410C', '#1D4ED8', '#15803D', '#7C3AED', '#475467'].map((c, k) => <span key={k} style={{ display: 'inline-flex', alignItems: 'center' }}>{k > 0 && <span style={{ width: 8, height: 2, background: '#B8C0CC' }} />}<span style={{ width: 9, height: 9, borderRadius: '50%', background: c, display: 'inline-block', outline: k === 5 ? '2px solid #CBD3E1' : 'none' }} /></span>)}</span></>}<span className="tagx sh">{label}</span><span style={{ flex: 1 }} />
        {bought && (!edit ? <>{!t.resc && <button className="bt" onClick={() => { const d = window.prompt('Purchase rescinded on (YYYY-MM-DD)', today()); if (d && /^\d{4}-\d{2}-\d{2}$/.test(d)) onSave({ ...t, resc: d }, price, date); }}>Rescinded</button>}</>
          : <><button className="bt" onClick={cancel}>Cancel</button><button className="bt pri" onClick={save}>Save</button></>)}</div>
      {!bought ? <div className="sbody"><span className="hint">The purchase section fills in after Acquisition Escrow, once this opportunity is marked purchased (click Purchased in the Stage bar in Section 1).</span></div> : <div className="sbody">
        {t.resc && <div className="crit" style={{ background: '#FEECEB', border: '1px solid #F6B8B3', color: '#7A1710' }}><b>Rescinded.</b> Purchase rescinded on {fmtDate(t.resc)}. This closes the record. Nothing is deleted; the purchase details stay on this opportunity. <button className="link" onClick={() => onSave({ ...t, resc: '' }, price, date)}>Undo</button></div>}

        <div style={{ border: '1px solid #E1E6F0', borderRadius: 10, overflow: 'hidden' }}>
          <div className="row" style={{ padding: '9px 14px', background: '#F3F6FB', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 8 }} onClick={() => setOpen(!open)}><b style={{ fontSize: 13 }}>{open ? '▾' : '▸'} Purchase details</b><span style={{ flex: 1 }} />
            {!edit && <button className="bt" onClick={(e) => { e.stopPropagation(); setEdit(true); setOpen(true); }}>Edit</button>}</div>
          {open && <div style={{ padding: '10px 16px 14px' }}>
            {!edit ? <div className="two"><div>
              {row('Purchase', m(price ?? NaN))}{row('Total Debt', m(debt))}{row('Escrow Credit', mv('credit'))}{row('Rehab Funds to Oak', mv('rehabFunds'))}{row("Loan PMT's to Oak", mv('loanPmts'))}{row('EMD Funds to Oak', mv('emd'))}</div>
              <div>{row('Purch Date', fmtDate(date))}{row('Vesting Final', vest || '—')}{row('Purch Net', m(purchNet))}{row('Est Profit', m(estProfit), true)}{row('Est ROI %', Number.isFinite(estRoi) ? pct(estRoi) : '—', true)}{row('FCS Uploaded', fmtDate(pur.fcs))}{row('County', county || '—')}</div></div>
              : <div className="stack">
                <div className="form5" style={{ gridTemplateColumns: 'repeat(3,minmax(0,1fr))' }}>
                  {fld('Purchase', <input className="in" value={pp.price} onChange={(e) => setPp({ ...pp, price: e.target.value })} />)}
                  {fld('Purch Date', <input className="in" type="date" value={pp.date} onChange={(e) => setPp({ ...pp, date: e.target.value })} />)}
                  {fld('Vesting Final', inp('vest', ds?.v?.bVest))}
                  {fld('Total Debt', inp('debt', A ? `Underwriting loan ${money(A.L)}` : ''))}
                  {fld('Escrow Credit', inp('credit'))}
                  {fld('Rehab Funds to Oak', inp('rehabFunds'))}
                  {fld("Loan PMT's to Oak", inp('loanPmts'))}
                  {fld('EMD Funds to Oak', inp('emd'))}
                  {fld('FCS Uploaded', <input className="in" type="date" value={pur.fcs ?? ''} onChange={sp('fcs')} />)}</div>
                <span className="lbl">Other purchase costs (used in the profit estimate)</span>
                <div className="form5" style={{ gridTemplateColumns: 'repeat(3,minmax(0,1fr))' }}>{fld('Closing costs', inp('closing'))}{fld('Taxes', inp('tax'))}{fld('Sr lien', inp('lien'))}</div>
                <span className="hint">County comes from the property (Section 2). Purch Net = Purchase − Escrow Credit − Total Debt + Rehab Funds + Loan PMT's + EMD Funds. Est Profit uses the comp value, rehab and the underwriting assumptions; Est ROI % = Est Profit ÷ Purch Net.</span></div>}
          </div>}
        </div>

        <b style={{ fontSize: 13 }}>Investors</b>
        <table className="grid"><thead><tr><th>Investor</th><th>%</th><th>Amt</th><th>Profit</th><th>Proceeds</th>{edit && <th />}</tr></thead><tbody>
          {inv.map((r, i) => { const sh = num(r.p) / 100, amt = Math.max(purchNet, 0) * sh, pr = Number.isFinite(profit) ? profit * sh : NaN; return <tr key={i}>
            <td>{edit ? <select className="in" style={{ height: 30 }} value={r.n} onChange={(e) => setT({ ...t, inv: inv.map((y, k) => k === i ? { ...y, n: e.target.value } : y) })}><option value="">Choose</option>{investors.map((n) => <option key={n}>{n}</option>)}</select> : r.n || '—'}</td>
            <td>{edit ? <input className="in" style={{ height: 30, maxWidth: 80 }} value={r.p} onChange={(e) => setT({ ...t, inv: inv.map((y, k) => k === i ? { ...y, p: e.target.value } : y) })} /> : r.p || '—'}</td>
            <td>{Number.isFinite(purchNet) ? money(amt) : '—'}</td><td>{Number.isFinite(pr) ? money(pr) : '—'}</td><td>{Number.isFinite(pr) ? money(amt + pr) : '—'}</td>
            {edit && <td><button className="link" onClick={() => setT({ ...t, inv: inv.filter((_, k) => k !== i) })}>Remove</button></td>}</tr>; })}
          {!inv.length && <tr><td colSpan={edit ? 6 : 5} className="hint">No investors assigned yet.</td></tr>}
          {inv.length > 0 && <tr><td><b>Total</b></td><td><b>{invSum}</b>{invSum !== 100 && <span className="err"> (should be 100)</span>}</td><td><b>{Number.isFinite(purchNet) ? money(Math.max(purchNet, 0) * invSum / 100) : '—'}</b></td><td /><td />{edit && <td />}</tr>}</tbody></table>
        {edit && <div><button className="bt" onClick={() => setT({ ...t, inv: [...inv, { n: '', p: '' }] })}>Add investor</button></div>}

        <div className="row" style={{ gap: 8 }}><b style={{ fontSize: 13 }}>Result</b><span className="grow" />
          {bought && !soldDate && <button className="bt" disabled={!(num(t.sale) > 0 && t.saleDate)} title={num(t.sale) > 0 && t.saleDate ? 'Closes this opportunity as purchased and sold' : 'Enter the sale price and the sale date (COE) first'} onClick={() => { if (window.confirm(`Close ${label} as purchased and sold on ${fmtDate(t.saleDate)} for ${money(num(t.sale))}?`)) onSold(t, num(pp.price) || price, pp.date || date, t.saleDate); }}>Mark sold &amp; close</button>}
          {soldDate && <><span className="hint">Sold {fmtDate(soldDate)}{soldBy ? ` · closed by ${soldBy}` : ''}</span><button className="link" onClick={() => { if (window.confirm('Reopen this opportunity as purchased, not sold?')) onSold(t, price, date, null); }}>Reopen</button></>}</div>
        {edit ? <div className="form5" style={{ gridTemplateColumns: 'repeat(5,minmax(0,1fr))' }}>
          <label>Sale price<input className="in" value={t.sale} onChange={set('sale')} /></label>
          <label>Sale date (COE)<input className="in" type="date" value={t.saleDate} onChange={set('saleDate')} /></label>
          <label>Sell-off costs<input className="in" value={t.sellOff} onChange={set('sellOff')} /></label></div>
          : <div className="form5" style={{ gridTemplateColumns: 'repeat(5,minmax(0,1fr))' }}>{[['Sale price', sale > 0 ? money(sale) : '—'], ['Profit', m(profit)], ['ROI', Number.isFinite(roi) ? pct(roi) : '—'], ['Days held', held == null ? '—' : String(held)], ['Sell-off costs', num(t.sellOff) > 0 ? money(num(t.sellOff)) : '—']].map(([l, v]) => <div key={l}><span className="hint">{l}</span><div style={{ fontWeight: 600 }}>{v}</div></div>)}</div>}
        <span className="hint">Profit is the sale price less purchase, closing, rehab, sales cost, taxes, senior lien and loan cost (estimated from the underwriting assumptions). A manager should review it before it is treated as final.</span>

        <b style={{ fontSize: 13 }}>Stage history</b>
        <table className="grid"><thead><tr><th>Stage</th><th>Company</th><th>Start</th><th>End</th><th>Days</th><th>Status</th></tr></thead><tbody>
          {HIST_KEYS.map((k) => { const r = t.hist[k]; const dd = days(r?.start ?? '', r?.end || (r?.start ? today() : '')); return <tr key={k}><td>{k}</td>
            <td>{edit ? <div className="stack" style={{ gap: 4 }}><CrmSelect kind="account" tags={LISTCO[k]} county={county} value={names[r?.co ?? ''] ? r!.co : ''} onChange={(id) => setH(k, 'co', id)} onCreated={loadCrm} />
                {k === 'Listing' && r?.co && names[r.co] && <select className="in" style={{ height: 30 }} value={r.agent ?? ''} onChange={(e) => setH(k, 'agent', e.target.value)}><option value="">Agent: {cons.find((c) => c.id === names[r.co].def)?.name ?? 'default (none set)'}</option>{cons.filter((c) => c.account_id === r.co).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>}</div>
              : <>{cname(r?.co) || '—'}{k === 'Listing' && r?.co && names[r.co] && <div className="hint">Agent: {cons.find((c) => c.id === (r.agent || names[r.co].def))?.name ?? '—'}</div>}</>}</td>
            <td>{edit ? <input className="in" style={{ height: 30 }} type="date" value={r?.start ?? ''} onChange={(e) => setH(k, 'start', e.target.value)} /> : fmtDate(r?.start)}</td>
            <td>{edit ? <input className="in" style={{ height: 30 }} type="date" value={r?.end ?? ''} onChange={(e) => setH(k, 'end', e.target.value)} /> : fmtDate(r?.end)}</td>
            <td>{dd == null ? '—' : dd}</td>
            <td>{edit ? <select className="in" style={{ height: 30 }} value={r?.status ?? 'Auto'} onChange={(e) => setH(k, 'status', e.target.value)}>{['Auto', 'Not started', 'In progress', 'Done'].map((s) => <option key={s}>{s}</option>)}</select> : status(r)}</td></tr>; })}</tbody></table>
      </div>}
    </div>);
}
