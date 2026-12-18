import { useEffect, useState } from 'react';
import { UW_DEFAULT, model, money, num, pct, type UwInputs } from '../lib/underwriting';
import { fmtDate } from '../lib/dates';
import type { DsData } from '../lib/dealstages';
import CrmSelect from '../components/CrmSelect';
import { supabase } from '../lib/supabase';
import { sureClose } from '../lib/ui';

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
export default function DealTracker({ oppId, addr, label, outcome, price, date, county, ds, uw, shared, saved, investors, onSave, soldDate, soldBy, onSold }: {
  oppId: string; addr: string; soldDate: string | null; soldBy: string; onSold: (t: Tracker, price: number | null, date: string | null, sold: string | null) => void;
  label: string; outcome: string; price: number | null; date: string | null; county: string; ds: DsData | undefined; uw: Partial<UwInputs> | undefined; shared: { val: string; rehab: string };
  saved: Partial<Tracker> | undefined; investors: string[]; onSave: (t: Tracker, price: number | null, date: string | null) => void;
}) {
  const mk = (): Tracker => ({ ...emptyT(), ...(saved ?? {}), hist: { ...(saved?.hist ?? {}) }, pur: { ...(saved?.pur ?? {}) } });
  const [t, setT] = useState<Tracker>(mk);
  const [pp, setPp] = useState({ price: price ? String(price) : '', date: date ?? '' });
  const [edit, setEdit] = useState(false);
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
  const fld = (l: string, el: React.ReactNode) => <label key={l}>{l}{el}</label>;
  const inp = (k: string, ph?: string) => <input className="in" value={pur[k] ?? ''} onChange={sp(k)} placeholder={ph} />;
  const save = () => { onSave(t, num(pp.price) || null, pp.date || null); setEdit(false); };
  const cancel = () => { setT(mk()); setPp({ price: price ? String(price) : '', date: date ?? '' }); setEdit(false); };
  const dirty = JSON.stringify([t, pp]) !== JSON.stringify([mk(), { price: price ? String(price) : '', date: date ?? '' }]);
  // the listing's list price and date, for the Result summary
  const [listed, setListed] = useState<{ price: number | null; date: string | null } | null>(null);
  useEffect(() => { void (async () => { const l = await supabase.from('listings').select('id,list_date').eq('opportunity_id', oppId).maybeSingle(); if (!l.data) { setListed(null); return; } const pr = await supabase.from('listing_prices_current').select('price').eq('listing_id', l.data.id).maybeSingle(); setListed({ price: pr.data ? Number((pr.data as { price: number }).price) : null, date: (l.data.list_date as string | null) ?? null }); })(); }, [oppId]);
  // the six stages: Acquisition (purchase date), Eviction, Rehab, Listing, Escrow (Stage history), Sold (sale date)
  const sd = (v: string | null | undefined) => { if (!v) return ''; const [, mm, dd] = v.split('-'); return `${+mm}/${+dd}`; };
  const COL = ['#3B5BDB', '#C2410C', '#1D4ED8', '#15803D', '#7C3AED', '#475467'];
  const stages = [{ k: 'Acquisition', start: date ?? '', end: date ?? '' }, ...['Eviction', 'Rehab', 'Listing', 'Escrow'].map((k) => ({ k, start: t.hist[k]?.start ?? '', end: t.hist[k]?.end ?? '' })), { k: 'Sold', start: soldDate ?? t.saleDate ?? '', end: '' }]
    .map((x, n) => ({ ...x, col: COL[n], on: !!x.start || (n === 5 && !!soldDate), d: n === 5 ? null : days(x.start, x.end || (x.start ? today() : '')) }));
  const dots = (big: boolean) => <span style={{ display: 'inline-flex', alignItems: 'center' }}>{stages.map((x, n) => <span key={x.k} style={{ display: 'inline-flex', alignItems: 'center' }}>{n > 0 && <span style={{ width: big ? 'clamp(24px,5vw,70px)' : 8, height: 2, background: x.on ? '#B8C0CC' : '#E1E6F0' }} />}<span title={x.k} style={{ width: big ? 13 : 9, height: big ? 13 : 9, borderRadius: '50%', background: x.on ? x.col : '#fff', border: x.on ? 'none' : '2px solid #CBD3E1', display: 'inline-block', outline: n === 5 && x.on ? '2px solid #CBD3E1' : 'none' }} /></span>)}</span>;
  const saleCost = num(u.sFlat) + (num(u.sPct) / 100) * sale + num(t.sellOff);
  const closingAll = A ? base - P - num(shared.rehab) - num(pur.tax) - num(pur.lien) + saleCost : NaN;
  const annRoi = Number.isFinite(roi) && held ? roi * 365 / held : NaN;
  const kv = (k: string, v: string, o?: { b?: boolean; g?: boolean }) => <div key={k} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, fontSize: 13, padding: '1.5px 0', fontWeight: o?.b ? 700 : 400, color: o?.g ? '#13683A' : undefined }}><span>{k}</span><span style={{ whiteSpace: 'nowrap' }}>{v}</span></div>;
  const sold = bought && !soldDate && num(t.sale) > 0 && !!t.saleDate;
  const doSold = () => { if (window.confirm(`Close ${label} as purchased and sold on ${fmtDate(t.saleDate)} for ${money(num(t.sale))}?`)) onSold(t, num(pp.price) || price, pp.date || date, t.saleDate); };
  const grp = (title: string, body: React.ReactNode) => <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}><b style={{ fontSize: 12, letterSpacing: '.05em', textTransform: 'uppercase', borderBottom: '1px solid #E1E6F0', paddingBottom: 4 }}>{title}</b>{body}</div>;
  const f2 = (c: number) => ({ display: 'grid', gridTemplateColumns: `repeat(${c},minmax(0,1fr))`, gap: 8 } as const);
  return (
    <div className="sec">
      <div className="sech"><span className="no">7</span><b>Deal tracker</b>
        {bought && !t.resc && <button className="bt" onClick={() => setEdit(true)}>✎ Edit</button>}
        <span className="tagx" style={{ background: tag[1], color: tag[2], fontSize: 12, padding: '4px 10px' }}>{tag[0]}</span>{soldDate && <span style={{ fontSize: 12.5, color: '#344054' }}>since {fmtDate(soldDate)}</span>}
        {bought && dots(false)}<span className="tagx sh">{label}</span><span style={{ flex: 1 }} />
        {soldDate && <><span className="hint">{soldBy ? `Closed by ${soldBy}` : ''}</span><button className="link" onClick={() => { if (window.confirm('Reopen this opportunity as purchased, not sold?')) onSold(t, price, date, null); }}>Reopen</button></>}
        {bought && !soldDate && !t.resc && <button className="bt" disabled={!sold} title={sold ? 'Closes this opportunity as purchased and sold' : 'Enter the sale price and the sale date (COE) first, using Edit'} onClick={doSold}>Mark sold &amp; close</button>}</div>
      {!bought ? <div className="sbody"><span className="hint">The purchase section fills in after Acquisition Escrow, once this opportunity is marked purchased (click Purchased in the Stage bar in Section 1).</span></div> : <div className="sbody">
        {t.resc && <div className="crit" style={{ background: '#FEECEB', border: '1px solid #F6B8B3', color: '#7A1710' }}><b>Rescinded.</b> Purchase rescinded on {fmtDate(t.resc)}. This closes the record. Nothing is deleted; the purchase details stay on this opportunity. <button className="link" onClick={() => onSave({ ...t, resc: '' }, price, date)}>Undo</button></div>}
        <div style={{ fontSize: 13 }}><b>VESTING:</b> {vest || '—'}</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(250px,1fr))', gap: 22, alignItems: 'start' }}>
          <div style={{ gridColumn: 'span 2', minWidth: 0 }}><b style={{ fontSize: 13 }}>Investors</b>
            <table className="grid" style={{ marginTop: 6 }}><thead><tr><th>Investor</th><th style={{ textAlign: 'right' }}>%</th><th style={{ textAlign: 'right' }}>Amt</th><th style={{ textAlign: 'right' }}>Profit</th><th style={{ textAlign: 'right' }}>Proceeds</th></tr></thead><tbody>
              {inv.map((r, i) => { const sh = num(r.p) / 100, amt = Math.max(purchNet, 0) * sh, pr = Number.isFinite(profit) ? profit * sh : NaN; return <tr key={i}><td>{r.n || '—'}</td><td style={{ textAlign: 'right' }}>{r.p || '—'}</td><td style={{ textAlign: 'right' }}>{Number.isFinite(purchNet) ? money(amt) : '—'}</td><td style={{ textAlign: 'right' }}>{Number.isFinite(pr) ? money(pr) : '—'}</td><td style={{ textAlign: 'right' }}>{Number.isFinite(pr) ? money(amt + pr) : '—'}</td></tr>; })}
              {!inv.length && <tr><td colSpan={5} className="hint">No investors assigned yet. Use Edit.</td></tr>}
              {inv.length > 0 && invSum !== 100 && <tr><td colSpan={5} className="err">Percentages add to {invSum}, should be 100</td></tr>}</tbody></table></div>
          <div><b style={{ fontSize: 13 }}>Purchase</b><div style={{ marginTop: 6 }}>
            {kv('Purchased', fmtDate(date))}{kv('Price Paid', m(price ?? NaN))}{kv('Rec / Other / Misc', [pur.credit, pur.rehabFunds, pur.loanPmts].some((x) => num(x) > 0) ? '' : '- / - / -')}
            {kv('Total Price', m(base - num(shared.rehab) - num(pur.tax) - num(pur.lien) - (A ? A.loanCosts : 0)), { b: true })}{kv('Rehab', m(num(shared.rehab)))}{kv('Taxes', m(num(pur.tax)))}{kv('Sr Lien', m(num(pur.lien)))}{kv('Est Profit', m(estProfit), { g: true })}</div></div>
          <div><b style={{ fontSize: 13 }}>Result</b><div style={{ marginTop: 6 }}>
            {kv('Sale price', sale > 0 ? money(sale) : '—')}{kv('− Investment', m(P))}{kv('− Rehab (actual)', m(num(shared.rehab)))}{kv('− Closing cost', m(closingAll))}{kv('− Taxes · Sr lien', m(num(pur.tax) + num(pur.lien)))}
            <div style={{ borderTop: '1px solid #CBD3E1', margin: '4px 0' }} />{kv('Net proceeds', m(profit), { b: true, g: Number.isFinite(profit) && profit > 0 })}
            {kv('ROI', Number.isFinite(roi) ? pct(roi) : '—')}{kv('Annualized ROI', Number.isFinite(annRoi) ? pct(annRoi) : '—')}
            {kv('Listed', listed?.price ? `${money(listed.price)} · ${fmtDate(listed.date)}` : '—')}{kv('Closed', sale > 0 ? `${money(sale)} · ${fmtDate(t.saleDate)}` : '—')}{kv('Days Held', held == null ? '—' : String(held))}</div></div>
          <div style={{ gridColumn: 'span 2', minWidth: 0 }}><b style={{ fontSize: 13 }}>Stage History</b>
            <table className="grid" style={{ marginTop: 6 }}><thead><tr><th>Stage</th><th>Company</th><th>Start</th><th style={{ textAlign: 'right' }}>Days</th></tr></thead><tbody>
              {HIST_KEYS.filter((k) => k !== 'Hold' || t.hist.Hold?.co || t.hist.Hold?.start).map((k) => { const r = t.hist[k]; const dd = days(r?.start ?? '', r?.end || (r?.start ? today() : '')); return <tr key={k}><td><b>{k}</b></td><td>{cname(r?.co) || '—'}</td><td>{fmtDate(r?.start)}</td><td style={{ textAlign: 'right' }}>{dd == null ? '—' : dd}</td></tr>; })}</tbody></table></div>
        </div>
      </div>}

      {edit && <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,.5)', zIndex: 70, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }} onClick={() => { if (sureClose()) cancel(); }}>
        <div style={{ background: '#fff', borderRadius: 12, width: 'min(1180px,100%)', maxHeight: '94vh', display: 'flex', flexDirection: 'column', overflow: 'hidden' }} onClick={(e) => e.stopPropagation()}>
          <div className="row" style={{ padding: '14px 20px', display: 'flex', alignItems: 'center', gap: 10, borderBottom: '1px solid #E1E6F0' }}><b style={{ fontSize: 18 }}>{addr}</b><span className="tagx" style={{ background: tag[1], color: tag[2] }}>{tag[0]}</span><span style={{ flex: 1 }} /><span className="hint">Section 7 · Deal tracker</span><button className="bt" onClick={() => { if (!dirty || window.confirm('Close without saving your changes?')) cancel(); }}>×</button></div>
          <div style={{ padding: '12px 20px', background: '#F3F6FB', display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap', borderBottom: '1px solid #E1E6F0' }}>
            <div style={{ fontSize: 12.5 }}>Purchased {fmtDate(date)}<br /><span className="hint">{days(date ?? '', soldDate || t.saleDate || today()) ?? '—'}d held</span></div>
            <div style={{ flex: 1, display: 'flex', justifyContent: 'space-between', minWidth: 420 }}>{stages.map((x) => <div key={x.k} style={{ textAlign: 'center', flex: 1 }}><div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}><span style={{ width: 13, height: 13, borderRadius: '50%', background: x.on ? x.col : '#fff', border: x.on ? 'none' : '2px solid #CBD3E1', display: 'inline-block' }} /></div><div style={{ fontSize: 12.5, fontWeight: x.k === 'Sold' && x.on ? 700 : 500, marginTop: 3 }}>{x.k}</div><div className="hint" style={{ fontSize: 11 }}>{x.on ? `${sd(x.start)}${x.d != null ? ' · ' + x.d + 'd' : ''}` : '—'}</div></div>)}</div>
            {!t.resc && <button className="bt" onClick={() => { const d = window.prompt('Purchase rescinded on (YYYY-MM-DD)', today()); if (d && /^\d{4}-\d{2}-\d{2}$/.test(d)) { onSave({ ...t, resc: d }, price, date); setEdit(false); } }}>Rescinded</button>}</div>
          <div style={{ padding: '16px 20px', overflowY: 'auto', display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(300px,1fr))', gap: 22, alignItems: 'start' }}>
            <div className="stack" style={{ gap: 16 }}>
              {grp('Purchase', <div style={f2(2)}>
                {fld('Purchase', <input className="in" value={pp.price} onChange={(e) => setPp({ ...pp, price: e.target.value })} />)}
                {fld('Purch Date', <input className="in" type="date" value={pp.date} onChange={(e) => setPp({ ...pp, date: e.target.value })} />)}
                {fld('Total Debt', inp('debt', A ? `UW loan ${money(A.L)}` : ''))}{fld('Escrow Credit', inp('credit'))}{fld('Rehab Funds to Oak', inp('rehabFunds'))}{fld("Loan PMT's to Oak", inp('loanPmts'))}{fld('EMD Funds to Oak', inp('emd'))}{fld('FCS Uploaded', <input className="in" type="date" value={pur.fcs ?? ''} onChange={sp('fcs')} />)}
                {fld('Closing costs', inp('closing'))}{fld('Taxes', inp('tax'))}{fld('Sr lien', inp('lien'))}</div>)}
              {grp('Vesting', fld('Vesting Final', inp('vest', ds?.v?.bVest)))}
              {grp('Investors', <div className="stack" style={{ gap: 6 }}>{inv.map((r, i) => <div key={i} style={{ display: 'grid', gridTemplateColumns: '1fr 70px auto', gap: 6, alignItems: 'center' }}>
                <select className="in" style={{ height: 30 }} value={r.n} onChange={(e) => setT({ ...t, inv: inv.map((y, k) => k === i ? { ...y, n: e.target.value } : y) })}><option value="">Choose</option>{investors.map((n) => <option key={n}>{n}</option>)}</select>
                <input className="in" style={{ height: 30 }} placeholder="%" value={r.p} onChange={(e) => setT({ ...t, inv: inv.map((y, k) => k === i ? { ...y, p: e.target.value } : y) })} /><button className="link" onClick={() => setT({ ...t, inv: inv.filter((_, k) => k !== i) })}>Remove</button></div>)}
                <div className="row" style={{ display: 'flex', gap: 10, alignItems: 'center' }}><button className="bt" onClick={() => setT({ ...t, inv: [...inv, { n: '', p: '' }] })}>Add investor</button><span className={invSum === 100 ? 'hint' : 'err'}>Total {invSum}%{invSum !== 100 ? ', should be 100' : ''}</span></div></div>)}</div>
            <div style={{ gridColumn: 'span 1' }}>{grp('Vendors · stage history', <div className="stack" style={{ gap: 10 }}>{HIST_KEYS.map((k) => { const r = t.hist[k]; return <div key={k} style={{ border: '1px solid #E1E6F0', borderRadius: 8, padding: 8, display: 'flex', flexDirection: 'column', gap: 5 }}>
              <div className="row" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}><b style={{ fontSize: 13 }}>{k}</b><select className="in" style={{ height: 26, width: 120 }} value={r?.status ?? 'Auto'} onChange={(e) => setH(k, 'status', e.target.value)}>{['Auto', 'Not started', 'In progress', 'Done'].map((x) => <option key={x}>{x}</option>)}</select></div>
              <CrmSelect kind="account" tags={LISTCO[k]} county={county} value={names[r?.co ?? ''] ? r!.co : ''} onChange={(id) => setH(k, 'co', id)} onCreated={loadCrm} />
              {k === 'Listing' && r?.co && names[r.co] && <select className="in" style={{ height: 30 }} value={r.agent ?? ''} onChange={(e) => setH(k, 'agent', e.target.value)}><option value="">Agent: {cons.find((c) => c.id === names[r.co].def)?.name ?? 'default (none set)'}</option>{cons.filter((c) => c.account_id === r.co).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>}
              <div style={f2(2)}><label>Start<input className="in" style={{ height: 30 }} type="date" value={r?.start ?? ''} onChange={(e) => setH(k, 'start', e.target.value)} /></label><label>Done<input className="in" style={{ height: 30 }} type="date" value={r?.end ?? ''} onChange={(e) => setH(k, 'end', e.target.value)} /></label></div></div>; })}</div>)}</div>
            <div className="stack" style={{ gap: 16 }}>
              {grp('Closing', <><div style={f2(2)}>{fld('Sale price', <input className="in" value={t.sale} onChange={set('sale')} />)}{fld('Sale date (COE)', <input className="in" type="date" value={t.saleDate} onChange={set('saleDate')} />)}{fld('Sell-off costs', <input className="in" value={t.sellOff} onChange={set('sellOff')} />)}</div>
                <div style={{ fontSize: 13 }}>{kv('Net proceeds', m(profit), { b: true, g: Number.isFinite(profit) && profit > 0 })}{kv('ROI', Number.isFinite(roi) ? pct(roi) : '—')}{kv('Days held', held == null ? '—' : String(held))}</div>
                {!soldDate ? <button className="bt" disabled={!sold || dirty} title={dirty ? 'Save your changes first' : sold ? 'Closes this opportunity as purchased and sold' : 'Enter the sale price and the sale date (COE) first'} onClick={doSold}>Mark sold &amp; close</button> : <span className="hint">Sold {fmtDate(soldDate)}{soldBy ? ` · closed by ${soldBy}` : ''}. Use Reopen in the section header to undo.</span>}</>)}
              {grp('Estimate at purchase', <div>{kv('Purch Net', m(purchNet))}{kv('Est Profit', m(estProfit), { g: true })}{kv('Est ROI %', Number.isFinite(estRoi) ? pct(estRoi) : '—', { g: true })}{kv('County', county || '—')}<span className="hint">Profit is the sale price less purchase, closing, rehab, sales cost, taxes, senior lien and loan cost (estimated from the underwriting assumptions). A manager should review it before it is treated as final.</span></div>)}</div>
          </div>
          <div className="row" style={{ padding: '12px 20px', borderTop: '1px solid #E1E6F0', display: 'flex', alignItems: 'center', gap: 10 }}><span className="hint">{dirty ? '● Unsaved changes' : '● No changes'}</span><span style={{ flex: 1 }} /><button className="bt" onClick={() => { if (!dirty || window.confirm('Close without saving your changes?')) cancel(); }}>Cancel</button><button className="bt pri" disabled={!dirty} onClick={save}>Save Changes</button></div>
        </div></div>}
    </div>);
}
