import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { fcOf, mdy, tm, t24, type Fc } from '../lib/nts';

// Section 3 foreclosure details for an NTS opportunity (opportunities.data.fc). Saves on the Save button.
const TXT: [keyof Fc, string][] = [['place', 'Sale place'], ['trustor', 'Trustor'], ['owner', 'Owner'], ['trustee', 'Trustee'], ['trusteePh', 'Trustee phone'], ['saleNo', 'TS number'], ['bene', 'Beneficiary'], ['benePh', 'Beneficiary phone'], ['bk', 'BK #'], ['nod', 'NOD #'], ['nts', 'NTS #']];
const MONEY: [keyof Fc, string][] = [['loanBal', 'Loan balance'], ['minBid', 'Min bid (MB)'], ['openBid', 'Open bid (OB)'], ['defAmt', 'Default amount'], ['sr', 'Senior liens'], ['taxes', 'Back taxes'], ['liens', 'Other liens'], ['winBid', 'Winning bid (Radar)']];
export default function NtsCard({ oppId, data, canEdit, onSaved }: { oppId: string; data: Record<string, unknown> | null; canEdit: boolean; onSaved: () => void }) {
  const [f, setF] = useState<Fc>(fcOf(data)); const [edit, setEdit] = useState(false); const [err, setErr] = useState(''); const [open, setOpen] = useState(true);
  useEffect(() => { setF(fcOf(data)); setEdit(false); }, [oppId, data]);
  const orig = fcOf(data);
  const save = async () => {
    const next: Fc = { ...f };
    if (next.saleDate && orig.saleDate && (next.saleDate !== orig.saleDate || t24(next.saleTime) !== t24(orig.saleTime))) next.hist = [...(orig.hist ?? []), { d: orig.saleDate, t: orig.saleTime, at: new Date().toISOString().slice(0, 10) }];
    if (next.openBid && next.openBid !== orig.openBid) next.openBidDate = new Date().toISOString().slice(0, 10);
    const { error } = await supabase.from('opportunities').update({ data: { ...(data ?? {}), fc: next } }).eq('id', oppId);
    if (error) setErr(error.message); else { setErr(''); setEdit(false); onSaved(); }
  };
  const set = (k: keyof Fc, v: string) => setF({ ...f, [k]: v });
  const m = (v?: string) => { const n = Number(String(v ?? '').replace(/[^0-9.]/g, '')); return n ? '$' + Math.round(n).toLocaleString('en-US') : '—'; };
  return (
    <div className="sec"><div className="sech"><b>Foreclosure details (trustee sale)</b><span className="grow" />
      {canEdit && !edit && <button className="btn sm" onClick={() => setEdit(true)}>Edit</button>}
      {edit && <><button className="btn sm pri" onClick={() => void save()}>Save</button><button className="btn sm" onClick={() => { setF(orig); setEdit(false); }}>Cancel</button></>}
      <button className="btn sm" onClick={() => setOpen(!open)}>{open ? 'Hide' : 'Show'}</button></div>
      {open && <div className="pad stack">
        {err && <p className="err" style={{ margin: 0 }}>{err}</p>}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(210px,1fr))', gap: 12 }}>
          <label>Sale date{edit ? <input type="date" value={f.saleDate ?? ''} onChange={(e) => set('saleDate', e.target.value)} /> : <b>{mdy(f.saleDate) || '—'}</b>}</label>
          <label>Sale time{edit ? <input type="time" value={t24(f.saleTime)} onChange={(e) => set('saleTime', e.target.value)} /> : <b>{tm(f.saleTime)}</b>}</label>
          {TXT.map(([k, l]) => <label key={k}>{l}{edit ? <input value={(f[k] as string) ?? ''} onChange={(e) => set(k, e.target.value)} /> : <b>{(f[k] as string) || '—'}</b>}</label>)}
          <label>Loan position{edit ? <select value={f.loanPos ?? ''} onChange={(e) => set('loanPos', e.target.value)}><option value="">—</option>{['1', '2', '3', '4'].map((x) => <option key={x}>{x}</option>)}</select> : <b>{f.loanPos || '—'}</b>}</label>
          {MONEY.map(([k, l]) => <label key={k}>{l}{edit ? <input inputMode="decimal" value={(f[k] as string) ?? ''} onChange={(e) => set(k, e.target.value.replace(/[^0-9.]/g, ''))} /> : <b>{m(f[k] as string)}</b>}</label>)}
          {f.openBidDate && <label>Open bid received<b>{mdy(f.openBidDate)}</b></label>}
        </div>
        <span className="hint">Min bid is the foreclosing loan amount. The open bid is the published bid, often posted the day of the sale. Senior liens, back taxes and other liens are added to the cost in the Bid To number on the Auctions list.</span>
        {(f.hist ?? []).length > 0 && <div><b>Earlier sale dates</b><div className="row wrap" style={{ gap: 6, marginTop: 4 }}>{(f.hist ?? []).map((h, i) => <span key={i} className="tag">{mdy(h.d)}{h.t ? ' ' + tm(h.t) : ''} <span className="hint">moved {mdy(h.at)}</span></span>)}</div></div>}
      </div>}
    </div>);
}
