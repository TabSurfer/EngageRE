import { useEffect, useState } from 'react';
import { UW_DEFAULT, model, money, num, pct, type UwInputs } from '../lib/underwriting';
import { dsCalcs, type DsData } from '../lib/dealstages';

export interface HistRow { co: string; start: string; end: string; status: 'Auto' | 'Not started' | 'In progress' | 'Done' }
export interface Tracker { sale: string; saleDate: string; sellOff: string; resc: string; hist: Record<string, HistRow> }
export const HIST_KEYS = ['Eviction', 'Rehab', 'Listing', 'Escrow', 'Hold'];
const emptyT = (): Tracker => ({ sale: '', saleDate: '', sellOff: '', resc: '', hist: {} });
const days = (a: string, b: string) => (a && b ? Math.max(Math.round((Date.parse(b) - Date.parse(a)) / 86400000), 0) : null);
const fd = (v: string) => (v ? `${v.slice(5, 7)}/${v.slice(8, 10)}/${v.slice(2, 4)}` : '—');
const today = () => new Date().toISOString().slice(0, 10);

// Section 7: result of a purchased deal, investor split and stage history. Saved in opportunities.data.trk.
export default function DealTracker({ label, outcome, price, date, ds, uw, shared, saved, onSave }: {
  label: string; outcome: string; price: number | null; date: string | null; ds: DsData | undefined; uw: Partial<UwInputs> | undefined; shared: { val: string; rehab: string };
  saved: Partial<Tracker> | undefined; onSave: (t: Tracker) => void;
}) {
  const base: Tracker = { ...emptyT(), ...(saved ?? {}), hist: { ...(saved?.hist ?? {}) } };
  const [t, setT] = useState<Tracker>(base);
  const [edit, setEdit] = useState(false);
  useEffect(() => { setT({ ...emptyT(), ...(saved ?? {}), hist: { ...(saved?.hist ?? {}) } }); }, [saved]);
  const bought = outcome === 'purchased' || outcome === 'rental';
  const V: Record<string, string> = { ...(ds?.v ?? {}), bPrice: ds?.v?.bPrice || (price ? String(price) : ''), bDate: ds?.v?.bDate || (date ?? '') };
  const u = { ...UW_DEFAULT, ...(uw ?? {}) };
  const { calcs, invest, total } = dsCalcs(V, u, shared);
  const M = model({ ...u, ...shared });
  const P = num(V.bPrice), A = P > 0 ? M.at(P) : null;
  const sale = num(t.sale);
  const held = days(V.bDate, t.saleDate);
  const sellCost = sale > 0 ? num(u.sFlat) + (num(u.sPct) / 100) * sale + num(t.sellOff) : 0;
  const expenses = A ? total + num(shared.rehab) + sellCost + num(V.bTax) + num(V.bLien) + A.loanCosts : 0;
  const profit = sale > 0 && A ? sale - expenses : NaN;
  const roi = Number.isFinite(profit) && expenses > 0 ? profit / expenses : NaN;
  const inv = ds?.inv ?? [];
  const tag = t.resc ? ['RESCINDED', '#FEECEB', '#B42318'] : bought ? ['PURCHASED', '#E6F6EC', '#0B6B3A'] : outcome === 'lost' ? ['CLOSED', '#EEF1F6', '#344054'] : ['NOT PURCHASED', '#EEF1F6', '#344054'];
  const set = (k: 'sale' | 'saleDate' | 'sellOff') => (e: React.ChangeEvent<HTMLInputElement>) => setT({ ...t, [k]: e.target.value });
  const setH = (k: string, f: keyof HistRow, v: string) => setT({ ...t, hist: { ...t.hist, [k]: { ...({ co: '', start: '', end: '', status: 'Auto' } as HistRow), ...(t.hist[k] ?? {}), [f]: v } as HistRow } });
  const status = (r: HistRow | undefined) => { const s = r?.status ?? 'Auto'; if (s !== 'Auto') return s; return r?.end ? 'Done' : r?.start ? 'In progress' : 'Not started'; };
  return (
    <div className="sec">
      <div className="sech"><span className="no">7</span><b>Deal tracker</b><span className="tagx" style={{ background: tag[1], color: tag[2], fontSize: 12, padding: '4px 10px' }}>{tag[0]}</span><span className="tagx sh">{label}</span><span style={{ flex: 1 }} />
        {bought && (!edit ? <><button className="bt" onClick={() => setEdit(true)}>Edit</button>{!t.resc && <button className="bt" onClick={() => { const d = window.prompt('Purchase rescinded on (YYYY-MM-DD)', today()); if (d && /^\d{4}-\d{2}-\d{2}$/.test(d)) onSave({ ...t, resc: d }); }}>Rescinded</button>}</>
          : <><button className="bt" onClick={() => { setT(base); setEdit(false); }}>Cancel</button><button className="bt pri" onClick={() => { onSave(t); setEdit(false); }}>Save</button></>)}</div>
      {!bought ? <div className="sbody"><span className="hint">The deal tracker opens after this opportunity is marked purchased (Section 3 · Mark purchased). It then tracks the investor split, the result and the stage history.</span></div> : <div className="sbody">
        {t.resc && <div className="crit" style={{ background: '#FEECEB', border: '1px solid #F6B8B3', color: '#7A1710' }}><b>Rescinded.</b> Purchase rescinded on {fd(t.resc)}. This closes the record. Nothing is deleted; the purchase details stay on this opportunity. <button className="link" onClick={() => onSave({ ...t, resc: '' })}>Undo</button></div>}
        <div className="two"><div><div className="pk"><span className="k">Vesting</span><span className="v">{V.bVest || '—'}</span></div></div><div><div className="pk"><span className="k">Loan</span><span className="v">{calcs.bLoan}{V.bLender ? ` · ${V.bLender}` : ''}</span></div></div></div>

        <b style={{ fontSize: 13 }}>Investors</b>
        <table className="grid"><thead><tr><th>Investor</th><th>%</th><th>Amt</th><th>Profit</th><th>Proceeds</th></tr></thead><tbody>
          {inv.map((r, i) => { const sh = num(r.p) / 100, amt = invest * sh, pr = Number.isFinite(profit) ? profit * sh : NaN; return <tr key={i}><td>{r.n || '—'}</td><td>{r.p || '—'}</td><td>{P > 0 ? money(amt) : '—'}</td><td>{Number.isFinite(pr) ? money(pr) : '—'}</td><td>{Number.isFinite(pr) ? money(amt + pr) : '—'}</td></tr>; })}
          {!inv.length && <tr><td colSpan={5} className="hint">No investors assigned yet. Add them in Deal stages · Purchased.</td></tr>}
          {inv.length > 0 && <tr><td><b>Total</b></td><td><b>{inv.reduce((a, r) => a + num(r.p), 0)}</b></td><td><b>{P > 0 ? money(invest * inv.reduce((a, r) => a + num(r.p), 0) / 100) : '—'}</b></td><td /><td /></tr>}</tbody></table>

        <b style={{ fontSize: 13 }}>Purchase</b>
        <div className="form5" style={{ gridTemplateColumns: 'repeat(6,minmax(0,1fr))' }}>{[['Price paid', P > 0 ? money(P) : '—'], ['Purchase date', fd(V.bDate)], ['Closing / misc', num(V.bMisc) > 0 ? money(num(V.bMisc)) : '—'], ['Total price', calcs.bTotal], ['Rehab', calcs.bRehab], ['Sr lien', num(V.bLien) > 0 ? money(num(V.bLien)) : '—']].map(([l, v]) => <div key={l}><span className="hint">{l}</span><div style={{ fontWeight: 600 }}>{v}</div></div>)}</div>

        <b style={{ fontSize: 13 }}>Result</b>
        {edit ? <div className="form5" style={{ gridTemplateColumns: 'repeat(5,minmax(0,1fr))' }}>
          <label>Sale price<input className="in" value={t.sale} onChange={set('sale')} /></label>
          <label>Sale date (COE)<input className="in" type="date" value={t.saleDate} onChange={set('saleDate')} /></label>
          <label>Sell-off costs<input className="in" value={t.sellOff} onChange={set('sellOff')} /></label></div>
          : <div className="form5" style={{ gridTemplateColumns: 'repeat(5,minmax(0,1fr))' }}>{[['Sale price', sale > 0 ? money(sale) : '—'], ['Profit', Number.isFinite(profit) ? money(profit) : '—'], ['ROI', Number.isFinite(roi) ? pct(roi) : '—'], ['Days held', held == null ? '—' : String(held)], ['Sell-off costs', num(t.sellOff) > 0 ? money(num(t.sellOff)) : '—']].map(([l, v]) => <div key={l}><span className="hint">{l}</span><div style={{ fontWeight: 600 }}>{v}</div></div>)}</div>}
        <span className="hint">Profit is the sale price less total price, rehab, sales cost, taxes, senior lien and loan cost (estimated from the underwriting assumptions). A manager should review it before it is treated as final.</span>

        <b style={{ fontSize: 13 }}>Stage history</b>
        <table className="grid"><thead><tr><th>Stage</th><th>Company</th><th>Start</th><th>End</th><th>Days</th><th>Status</th></tr></thead><tbody>
          {HIST_KEYS.map((k) => { const r = t.hist[k]; const dd = days(r?.start ?? '', r?.end || (r?.start ? today() : '')); return <tr key={k}><td>{k}</td>
            <td>{edit ? <input className="in" style={{ height: 30 }} value={r?.co ?? ''} onChange={(e) => setH(k, 'co', e.target.value)} /> : r?.co || '—'}</td>
            <td>{edit ? <input className="in" style={{ height: 30 }} type="date" value={r?.start ?? ''} onChange={(e) => setH(k, 'start', e.target.value)} /> : fd(r?.start ?? '')}</td>
            <td>{edit ? <input className="in" style={{ height: 30 }} type="date" value={r?.end ?? ''} onChange={(e) => setH(k, 'end', e.target.value)} /> : fd(r?.end ?? '')}</td>
            <td>{dd == null ? '—' : dd}</td>
            <td>{edit ? <select className="in" style={{ height: 30 }} value={r?.status ?? 'Auto'} onChange={(e) => setH(k, 'status', e.target.value)}>{['Auto', 'Not started', 'In progress', 'Done'].map((s) => <option key={s}>{s}</option>)}</select> : status(r)}</td></tr>; })}</tbody></table>
      </div>}
    </div>);
}
