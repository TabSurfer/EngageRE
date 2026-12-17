import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { fmtDate, localToday } from '../lib/dates';
import { bidDue, mdy } from '../lib/bids';

// Every repair bid across all rehabs. Sortable; Open means still waiting (requested or received).
interface Raw { id: string; code: string; scope: string | null; description: string; vendor_other: string | null; amount: number; days_to_complete: number | null; response_days: number | null; received_date: string | null; bid_date: string | null; status: 'requested' | 'received' | 'approved' | 'declined'; doc_url: string | null; repair_id: string | null; rehab_id: string;
  vendor: { name: string } | null; rehabs: { id: string; properties: { street: string; unit: string | null; city: string } | null } | null }
type Col = 'code' | 'rehab' | 'scope' | 'desc' | 'vendor' | 'amount' | 'days' | 'date' | 'due' | 'status';
const SL = { requested: 'Bid requested', received: 'Bid received', approved: 'Approved', declined: 'Not selected' };
const num = (c: string) => Number(c.replace(/\D/g, '')) || 0;
const money = (v: number) => v.toLocaleString('en-US', { style: 'currency', currency: 'USD' });

export default function BidsView() {
  const [raw, setRaw] = useState<Raw[]>([]); const [err, setErr] = useState(''); const [loading, setLoading] = useState(true);
  const [f, setF] = useState<'open' | 'overdue' | 'approved' | 'declined' | ''>('open'); const [q, setQ] = useState('');
  const [sort, setSort] = useState<{ c: Col; asc: boolean }>({ c: 'rehab', asc: true });
  useEffect(() => {
    void supabase.from('repair_bids').select('id,code,scope,description,vendor_other,amount,days_to_complete,response_days,received_date,bid_date,status,doc_url,repair_id,rehab_id,vendor:vendor_contact_id(name),rehabs(id,properties(street,unit,city))').limit(2000)
      .then(({ data, error }) => { setLoading(false); if (error) setErr(error.message.includes('repair_bids') ? 'Bids need the 0022 database update before they can be listed.' : error.message); else setRaw((data ?? []) as unknown as Raw[]); });
  }, []);
  const addr = (r: Raw) => r.rehabs?.properties ? `${r.rehabs.properties.street}${r.rehabs.properties.unit ? ' ' + r.rehabs.properties.unit : ''}` : '';
  const vend = (r: Raw) => r.vendor?.name ?? r.vendor_other ?? '';
  const open = (r: Raw) => r.status === 'requested' || r.status === 'received';
  const rows = useMemo(() => {
    const t = q.trim().toLowerCase();
    const list = raw.filter((r) => (f === '' || (f === 'open' ? open(r) : f === 'overdue' ? !!bidDue(r)?.overdue : r.status === f)) && (!t || `${r.code} ${addr(r)} ${r.rehabs?.properties?.city ?? ''} ${r.scope ?? ''} ${r.description} ${vend(r)}`.toLowerCase().includes(t)));
    const key = (r: Raw): string | number => sort.c === 'code' ? num(r.code) : sort.c === 'rehab' ? addr(r).toLowerCase() : sort.c === 'scope' ? (r.scope ?? '').toLowerCase() : sort.c === 'desc' ? r.description.toLowerCase() : sort.c === 'vendor' ? vend(r).toLowerCase() : sort.c === 'amount' ? Number(r.amount) : sort.c === 'days' ? r.days_to_complete ?? 99999 : sort.c === 'date' ? r.bid_date ?? '' : sort.c === 'due' ? (bidDue(r)?.received ? 'zzzz' : bidDue(r)?.due || 'zzzzz') : r.status;
    return [...list].sort((a, b) => { const x = key(a), y = key(b); const c = x < y ? -1 : x > y ? 1 : 0; return (sort.asc ? c : -c) || num(a.code) - num(b.code); });
  }, [raw, f, q, sort]); // eslint-disable-line react-hooks/exhaustive-deps
  const th = (c: Col, text: string, w?: number) => <th style={{ cursor: 'pointer', whiteSpace: 'nowrap', width: w }} onClick={() => setSort(sort.c === c ? { c, asc: !sort.asc } : { c, asc: true })} aria-sort={sort.c === c ? (sort.asc ? 'ascending' : 'descending') : 'none'}>{text} <span style={{ opacity: sort.c === c ? 1 : .3 }}>{sort.c === c && !sort.asc ? '▼' : '▲'}</span></th>;
  const cnt = (k: typeof f) => raw.filter((r) => k === '' ? true : k === 'open' ? open(r) : k === 'overdue' ? !!bidDue(r)?.overdue : r.status === k).length;
  const gotResponse = async (r: Raw) => { const { error } = await supabase.from('repair_bids').update({ status: 'received', received_date: localToday(), updated_at: new Date().toISOString() }).eq('id', r.id); if (error) setErr(error.message); else setRaw((o) => o.map((x) => x.id === r.id ? { ...x, status: 'received', received_date: localToday() } : x)); };
  const outstanding = raw.filter(open).reduce((a, r) => a + Number(r.amount), 0);
  return (
    <div className="stack">
      <div><h1 style={{ margin: 0 }}>Rehabs</h1><span className="hint">Bids across every rehab. Approve a bid on its rehab to turn it into a repair. Click a column heading to sort.</span></div>
      <div className="row"><Link className="chip" to="/rehabs">Rehabs overview</Link><Link className="chip" to="/rehabs/repairs">Repairs in progress</Link><span className="chip on">Bids</span></div>
      <div className="card pad row wrap">
        {([['open', 'Open'], ['overdue', 'Overdue'], ['approved', 'Approved'], ['declined', 'Not selected'], ['', 'All']] as const).map(([k, l]) => <button key={l} className={'chip' + (f === k ? ' on' : '')} onClick={() => setF(k)}>{l} ({cnt(k)})</button>)}
        <span className="hint">Outstanding {money(outstanding)}</span><span className="grow" /><input style={{ width: 280 }} placeholder="Search number, address, job, vendor" value={q} onChange={(e) => setQ(e.target.value)} /></div>
      {err && <p className="err" style={{ margin: 0 }}>{err}</p>}
      <div className="card pad" style={{ overflowX: 'auto' }}>
        <table className="grid" style={{ minWidth: 1280 }}><thead><tr>{th('code', 'Number', 90)}{th('rehab', 'Rehab name', 190)}{th('scope', 'Job / scope', 150)}{th('desc', 'Description')}{th('vendor', 'Vendor', 150)}{th('amount', 'Bid amount', 110)}{th('days', 'Days to complete', 100)}{th('date', 'Bid date', 110)}{th('due', 'Response due', 190)}{th('status', 'Status', 120)}</tr></thead><tbody>
          {rows.map((r) => <tr key={r.id} style={{ verticalAlign: 'top' }}>
            <td>{r.rehabs ? <Link to={`/rehabs/${r.rehabs.id}${r.status === 'approved' && r.repair_id ? '?repair=' + r.repair_id : ''}`} title={r.status === 'approved' ? 'Open the repair created from this bid' : 'Open this rehab'}><b>{r.code}</b></Link> : <b>{r.code}</b>}</td>
            <td>{r.rehabs ? <Link to={`/rehabs/${r.rehabs.id}`}><b>{addr(r)}</b></Link> : '—'}<div className="hint">{r.rehabs?.properties?.city}</div></td>
            <td>{r.scope || <span className="hint">—</span>}</td><td style={{ overflowWrap: 'anywhere' }}>{r.description}{r.doc_url && <> · <a href={r.doc_url} target="_blank" rel="noopener noreferrer">Bid file</a></>}</td><td>{vend(r) || '—'}</td>
            <td className="num"><b>{Number(r.amount) ? money(Number(r.amount)) : '—'}</b></td><td className="num">{r.days_to_complete ?? '—'}</td><td>{fmtDate(r.bid_date)}</td><td>{(() => { const d = bidDue(r); if (!d) return '—'; return d.received ? <span style={{ color: '#0B5A31' }}>Received {d.rec ? mdy(d.rec) : ''}</span> : <span style={d.overdue ? { color: '#B42318', fontWeight: 700 } : undefined}>{mdy(d.due)}{d.overdue && <> · overdue {d.late}d <button className="btn sm" onClick={() => void gotResponse(r)}>Got response</button></>}</span>; })()}</td>
            <td><span className={'tag' + (r.status === 'approved' ? ' st-purchased' : '')}>{SL[r.status]}</span></td></tr>)}
          {!rows.length && <tr><td colSpan={10} className="hint">{loading ? 'Loading…' : 'No bids match.'}</td></tr>}</tbody></table></div>
    </div>);
}
