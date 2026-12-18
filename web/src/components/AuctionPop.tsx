import { sureClose } from '../lib/ui';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { localToday } from '../lib/dates';
import { NTS_OUT, fcOf, mdy, t24, tm, type NtsRow } from '../lib/nts';

const FLAGS: [string, string, string][] = [['none', 'None', '#8C9AB5'], ['green', 'Green', '#12A150'], ['yellow', 'Yellow', '#E5A800'], ['red', 'Red', '#D92D20']];

/** Edit one auction from a list: sale date and time (old date is kept in the history), flag, special note and status. */
export default function AuctionPop({ row, onClose, onSaved }: { row: NtsRow; onClose: () => void; onSaved: () => void }) {
  const p = row.properties!, fc = fcOf(row.data);
  const [v, setV] = useState({ date: fc.saleDate ?? '', time: t24(fc.saleTime), flag: p.flag || 'none', note: p.data?.s1note ?? '', status: row.outcome, price: '', pdate: localToday(), by: '' });
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const pay = v.status === 'purchased' || v.status === 'third_party';
  const save = async () => {
    setErr('');
    const price = Number(v.price.replace(/[^0-9.]/g, ''));
    if (row.outcome === 'open' && pay && !(price > 0)) { setErr('Enter the price to mark this ' + (v.status === 'purchased' ? 'purchased.' : '3rd Party.')); return; }
    setBusy(true);
    const e1 = (await supabase.from('properties').update({ flag: v.flag, data: { ...(p.data ?? {}), s1note: v.note } }).eq('id', p.id)).error;
    if (e1) { setBusy(false); setErr(e1.message); return; }
    let data = { ...(row.data ?? {}) } as Record<string, unknown>;
    if (v.date !== (fc.saleDate ?? '') || v.time !== t24(fc.saleTime)) {
      const hist = [...(fc.hist ?? []), ...(fc.saleDate ? [{ d: fc.saleDate, t: fc.saleTime, at: localToday() }] : [])];
      data = { ...data, fc: { ...fc, saleDate: v.date, saleTime: v.time, hist } };
    }
    let error: { message: string } | null = null;
    if (row.outcome === 'open' && v.status !== 'open') {
      if (v.status === 'purchased') {
        error = (await supabase.rpc('mark_purchased', { p_opportunity: row.id, p_price: price, p_date: v.pdate })).error;
        if (!error) error = (await supabase.from('opportunities').update({ data: { ...data, sold: { price: v.price, date: v.pdate, by: v.by } } }).eq('id', row.id)).error;
      } else error = (await supabase.from('opportunities').update({ outcome: v.status, outcome_date: v.pdate, data: v.status === 'third_party' ? { ...data, sold: { price: v.price, date: v.pdate, by: v.by } } : data }).eq('id', row.id)).error;
    } else if (data !== row.data) error = (await supabase.from('opportunities').update({ data }).eq('id', row.id)).error;
    setBusy(false);
    if (error) { setErr(error.message.includes('one_purchase_per_property') ? 'Another opportunity on this property is already marked purchased.' : error.message); return; }
    onSaved();
  };
  const lab = { display: 'flex', flexDirection: 'column', gap: 4 } as const;
  return <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,.42)', zIndex: 60, display: 'flex', alignItems: 'flex-start', justifyContent: 'center', paddingTop: 90 }} onClick={() => { if (sureClose()) onClose(); }}>
    <div className="card" style={{ width: 560, maxWidth: '92%', maxHeight: '86vh', overflow: 'auto' }} onClick={(e) => e.stopPropagation()}>
      <div className="row" style={{ padding: '12px 16px', borderBottom: '1px solid #E6EAF2' }}><b>{p.street}, {p.city}</b><span className="tag">{row.label}</span><span className="hint">{mdy(fc.saleDate)} · {tm(fc.saleTime)}</span><span className="grow" /><button className="btn sm" onClick={onClose} aria-label="Close">×</button></div>
      <div className="stack" style={{ padding: 16, gap: 14 }}>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          <label style={lab}><span className="hint">Sale date</span><input type="date" value={v.date} onChange={(e) => setV({ ...v, date: e.target.value })} /></label>
          <label style={lab}><span className="hint">Sale time</span><input type="time" value={v.time} onChange={(e) => setV({ ...v, time: e.target.value })} /></label>
          {(fc.hist?.length ?? 0) > 0 && <span className="hint" style={{ gridColumn: '1 / -1' }}>Earlier sale dates: {fc.hist!.map((h) => mdy(h.d)).join(', ')}</span>}</div>
        <div className="stack" style={{ gap: 4 }}><span className="hint">Status flag</span><span style={{ display: 'inline-flex', border: '1px solid #CBD3E1', borderRadius: 9, overflow: 'hidden', alignSelf: 'flex-start' }}>
          {FLAGS.map(([k, l, c]) => <button key={k} type="button" title={l} aria-label={l} onClick={() => setV({ ...v, flag: k })} style={{ width: 40, height: 32, border: 'none', borderLeft: '1px solid #E1E6F0', background: v.flag === k ? '#DCE6FB' : '#fff', boxShadow: v.flag === k ? 'inset 0 -3px 0 #1D4ED8' : 'none', cursor: 'pointer' }}><i style={{ width: 16, height: 16, borderRadius: '50%', display: 'block', margin: '0 auto', background: c }} /></button>)}</span></div>
        <label style={lab}><span className="hint">Special notes</span><input value={v.note} onChange={(e) => setV({ ...v, note: e.target.value })} /><span className="hint">Shows in the Notes column. Same note as Section 1 on the property.</span></label>
        <label style={lab}><span className="hint">Status</span>
          {row.outcome === 'open' ? <select style={{ maxWidth: 240 }} value={v.status} onChange={(e) => setV({ ...v, status: e.target.value })}>{NTS_OUT.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select> : <span><b>{NTS_OUT.find((x) => x[0] === row.outcome)?.[1]}</b> <span className="hint">Closed. Open the property to reopen it.</span></span>}</label>
        {row.outcome === 'open' && v.status !== 'open' && <span className="hint">{v.status === 'purchased' ? 'Enter the price and date we purchased it. This creates the Rehab.' : v.status === '3rd Party' || v.status === 'third_party' ? 'Enter the 3rd party price, date and buyer.' : 'This closes the NTS opportunity.'}</span>}
        {row.outcome === 'open' && pay && <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          <label style={lab}><span className="hint">{v.status === 'purchased' ? 'Purchase price' : 'Sale price'}</span><input value={v.price} onChange={(e) => setV({ ...v, price: e.target.value })} /></label>
          <label style={lab}><span className="hint">{v.status === 'purchased' ? 'Purchase date' : 'Sale date'}</span><input type="date" value={v.pdate} onChange={(e) => setV({ ...v, pdate: e.target.value })} /></label>
          <label style={{ ...lab, gridColumn: '1 / -1' }}><span className="hint">{v.status === 'purchased' ? 'Bought by' : '3rd party buyer'}</span><input value={v.by} onChange={(e) => setV({ ...v, by: e.target.value })} /></label></div>}
        {err && <span className="err">{err}</span>}</div>
      <div className="row" style={{ padding: '10px 16px', borderTop: '1px solid #E6EAF2', background: '#FAFBFD' }}><Link className="btn sm" to={`/properties/${p.id}`} state={{ from: window.location.pathname.replace(/^.*\/(auctions.*)$/, '/$1'), fromLabel: 'Auctions', opp: row.id }}>Open property record</Link><span className="grow" /><button className="btn sm" onClick={onClose}>Cancel</button><button className="btn sm pri" disabled={busy} onClick={() => void save()}>{busy ? 'Saving…' : 'Save'}</button></div></div></div>;
}
