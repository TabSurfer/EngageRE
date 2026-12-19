import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { fcOf, mdy, tm, t24, ORD, type Fc, type Td } from '../lib/nts';

// Section 3 foreclosure details for an NTS opportunity (opportunities.data.fc). Saves on the Save button.
const TXT: [keyof Fc, string][] = [['place', 'Sale place'], ['trustor', 'Trustor'], ['owner', 'Owner'], ['trustee', 'Trustee'], ['trusteePh', 'Trustee phone'], ['saleNo', 'TS number'], ['bene', 'Beneficiary'], ['benePh', 'Beneficiary phone'], ['bk', 'BK #'], ['priorSale', 'Prior sale date(s)'], ['nod', 'NOD #'], ['nts', 'NTS #']];
const MONEY: [keyof Fc, string][] = [['loanBal', 'Loan balance'], ['minBid', 'Min bid (MB)'], ['openBid', 'Open bid (OB)'], ['defAmt', 'Default amount'], ['sr', 'Senior liens'], ['taxes', 'Back taxes'], ['liens', 'Other liens'], ['winBid', 'Winning bid (Radar)']];
export default function NtsCard({ oppId, data, canEdit, onSaved }: { oppId: string; data: Record<string, unknown> | null; canEdit: boolean; onSaved: () => void }) {
  const [f, setF] = useState<Fc>(fcOf(data)); const [edit, setEdit] = useState(false); const [err, setErr] = useState(''); const [open, setOpen] = useState(false);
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
    <div className="sec"><div className="sech" style={{ padding: '7px 14px', flexWrap: 'wrap' }}><span className="no">3</span><b>Foreclosure details</b>
      {([['Sale date', mdy(orig.saleDate)], ['Time', orig.saleTime ? tm(orig.saleTime) : ''], ['Place', orig.place], ['Loan position', orig.loanPos], ['Opening bid', orig.openBid ? m(orig.openBid) : '']] as [string, string | undefined][]).map(([k, v]) => <span key={k} style={{ fontSize: 12 }}><span className="k">{k}:</span> <b>{v || '—'}</b></span>)}<span className="grow" style={{ flex: 1 }} />
      {canEdit && !edit && <button className="btn sm" onClick={() => { setOpen(true); setEdit(true); }}>Edit</button>}
      {edit && <><button className="btn sm pri" onClick={() => void save()}>Save</button><button className="btn sm" onClick={() => { setF(orig); setEdit(false); }}>Cancel</button></>}
      <button className="bt" aria-expanded={open} aria-label="Expand or collapse Foreclosure details" style={{ width: 28, padding: 0 }} onClick={() => setOpen(!open)}>{open ? '▾' : '▸'}</button></div>
      {open && <div className="pad stack">
        {err && <p className="err" style={{ margin: 0 }}>{err}</p>}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(210px,1fr))', gap: 12 }}>
          <label>Sale date{edit ? <input type="date" value={f.saleDate ?? ''} onChange={(e) => set('saleDate', e.target.value)} /> : <b>{mdy(f.saleDate) || '—'}</b>}</label>
          <label>Sale time{edit ? <input type="time" value={t24(f.saleTime)} onChange={(e) => set('saleTime', e.target.value)} /> : <b>{tm(f.saleTime)}</b>}</label>
          {TXT.map(([k, l]) => <label key={k}>{l}{edit ? <input value={(f[k] as string) ?? ''} onChange={(e) => set(k, e.target.value)} /> : <b>{(f[k] as string) || '—'}</b>}</label>)}
          <label>Foreclosing loan position{edit ? <select value={f.loanPos ?? ''} onChange={(e) => set('loanPos', e.target.value)}><option value="">—</option>{['1', '2', '3', '4'].map((x) => <option key={x}>{x}</option>)}</select> : <b>{f.loanPos || '—'}</b>}</label>
          {MONEY.map(([k, l]) => <label key={k}>{l}{edit ? <input inputMode="decimal" value={(f[k] as string) ?? ''} onChange={(e) => set(k, e.target.value.replace(/[^0-9.]/g, ''))} /> : <b>{m(f[k] as string)}</b>}</label>)}
          {f.openBidDate && <label>Open bid received<b>{mdy(f.openBidDate)}</b></label>}
        </div>
        <div className="stack" style={{ gap: 6 }}><b>Trust deeds ({(f.tds ?? []).length} of 5)</b>
          <div style={{ display: 'grid', gridTemplateColumns: '70px 40px 140px 150px auto', gap: 8, alignItems: 'center' }}>
            {(f.tds ?? []).length > 0 && <>{['Pos', 'P', 'Amount', 'Recorded', ''].map((h) => <span key={h} className="hint"><b>{h}</b></span>)}</>}
            {(f.tds ?? []).map((t, i) => { const up = (patch: Partial<Td>) => setF({ ...f, tds: (f.tds ?? []).map((x, k) => k === i ? { ...x, ...patch } : patch.p ? { ...x, p: false } : x) });
              return <span key={i} style={{ display: 'contents' }}>
                {edit ? <select value={t.pos} onChange={(e) => up({ pos: e.target.value })}>{ORD.map((o) => <option key={o}>{o}</option>)}</select> : <b>{t.pos}</b>}
                {edit ? <input type="checkbox" checked={t.p} title="Loan going to sale" onChange={(e) => up({ p: e.target.checked })} /> : <span title={t.p ? 'Loan going to sale' : ''} style={{ color: '#D97706', fontSize: 16 }}>{t.p ? '★' : ''}</span>}
                {edit ? <input inputMode="decimal" value={t.amt} onChange={(e) => up({ amt: e.target.value.replace(/[^0-9.]/g, '') })} /> : <span>{m(t.amt)}</span>}
                {edit ? <input type="date" value={t.date} onChange={(e) => up({ date: e.target.value })} /> : <span>{t.date ? `${t.date.slice(5, 7)}/${t.date.slice(8, 10)}/${t.date.slice(2, 4)}` : '—'}</span>}
                {edit ? <button className="btn sm" onClick={() => setF({ ...f, tds: (f.tds ?? []).filter((_, k) => k !== i) })}>Remove</button> : <span />}</span>; })}</div>
          {edit && (f.tds ?? []).length < 5 && <button className="btn sm" style={{ alignSelf: 'flex-start' }} onClick={() => setF({ ...f, tds: [...(f.tds ?? []), { pos: ORD[(f.tds ?? []).length], amt: '', date: '', p: false }] })}>+ Add trust deed</button>}
          {!(f.tds ?? []).length && !edit && <span className="hint">None yet. The ★ marks the loan going to sale.</span>}</div>
        {(f.hist ?? []).length > 0 && <div><b>Earlier sale dates</b><div className="row wrap" style={{ gap: 6, marginTop: 4 }}>{(f.hist ?? []).map((h, i) => <span key={i} className="tag">{mdy(h.d)}{h.t ? ' ' + tm(h.t) : ''} <span className="hint">moved {mdy(h.at)}</span></span>)}</div></div>}
      </div>}
    </div>);
}
