import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import ListingTabs from '../components/ListingTabs';
import { supabase } from '../lib/supabase';
import { fmtDate } from '../lib/dates';
import { mdy } from '../lib/bids';
import { counters, offerClock } from '../lib/offers';

// Every offer on every listing. Open = new or countered (still waiting on someone). Sortable.
interface Raw { id: string; listing_id: string; buyer_name: string; offer_date: string; amount: number; status: string; data: Record<string, unknown> | null;
  listings: { id: string; properties: { street: string; unit: string | null; city: string } | null } | null }
type Col = 'buyer' | 'addr' | 'date' | 'amount' | 'rounds' | 'status' | 'who' | 'due';
const SL: Record<string, string> = { new: 'New offer', countered: 'Countered', accepted: 'Accepted', rejected: 'Rejected', expired: 'Expired', withdrawn: 'Withdrawn' };
const money = (v: number) => v.toLocaleString('en-US', { style: 'currency', currency: 'USD' });
type Flt = 'open' | 'overdue' | 'accepted' | 'closed' | '';

export default function OffersView() {
  const [raw, setRaw] = useState<Raw[]>([]); const [err, setErr] = useState(''); const [loading, setLoading] = useState(true);
  const [f, setF] = useState<Flt>('open'); const [q, setQ] = useState('');
  const [sort, setSort] = useState<{ c: Col; asc: boolean }>({ c: 'due', asc: true });
  useEffect(() => {
    void supabase.from('listing_offers').select('id,listing_id,buyer_name,offer_date,amount,status,data,listings(id,properties(street,unit,city))').limit(2000)
      .then(({ data, error }) => { setLoading(false); if (error) setErr(error.message); else setRaw((data ?? []) as unknown as Raw[]); });
  }, []);
  const addr = (r: Raw) => r.listings?.properties ? `${r.listings.properties.street}${r.listings.properties.unit ? ' ' + r.listings.properties.unit : ''}` : '';
  const isOpen = (r: Raw) => r.status === 'new' || r.status === 'countered';
  const match = (r: Raw, k: Flt) => k === '' || (k === 'open' ? isOpen(r) : k === 'overdue' ? !!offerClock(r)?.overdue : k === 'accepted' ? r.status === 'accepted' : ['rejected', 'expired', 'withdrawn'].includes(r.status));
  const rows = useMemo(() => {
    const t = q.trim().toLowerCase();
    const list = raw.filter((r) => match(r, f) && (!t || `${r.buyer_name} ${addr(r)} ${r.listings?.properties?.city ?? ''}`.toLowerCase().includes(t)));
    const key = (r: Raw): string | number => { const c = offerClock(r); return sort.c === 'buyer' ? r.buyer_name.toLowerCase() : sort.c === 'addr' ? addr(r).toLowerCase() : sort.c === 'date' ? r.offer_date : sort.c === 'amount' ? Number(r.amount) : sort.c === 'rounds' ? counters(r.data).length : sort.c === 'status' ? r.status : sort.c === 'who' ? c?.who ?? 'zz' : c?.due ?? 'zzzz'; };
    return [...list].sort((a, b) => { const x = key(a), y = key(b); const c = x < y ? -1 : x > y ? 1 : 0; return (sort.asc ? c : -c) || (a.offer_date < b.offer_date ? 1 : -1); });
  }, [raw, f, q, sort]); // eslint-disable-line react-hooks/exhaustive-deps
  const th = (c: Col, text: string, w?: number) => <th style={{ cursor: 'pointer', whiteSpace: 'nowrap', width: w }} onClick={() => setSort(sort.c === c ? { c, asc: !sort.asc } : { c, asc: true })} aria-sort={sort.c === c ? (sort.asc ? 'ascending' : 'descending') : 'none'}>{text} <span style={{ opacity: sort.c === c ? 1 : .3 }}>{sort.c === c && !sort.asc ? '▼' : '▲'}</span></th>;
  const cnt = (k: Flt) => raw.filter((r) => match(r, k)).length;
  return (
    <div className="stack">
      <div><h1 style={{ margin: 0 }}>Listings</h1><span className="hint">Offers across every listing. An offer needs a response if we have not answered within 3 days; after a counter, the buyer's answer is due in the days you chose. Click a column heading to sort.</span></div>
      <ListingTabs active="offers" />
      <div className="card pad row wrap">
        {([['open', 'Open'], ['overdue', 'Needs response'], ['accepted', 'Accepted'], ['closed', 'Rejected / expired'], ['', 'All']] as const).map(([k, l]) => <button key={l} className={'chip' + (f === k ? ' on' : '')} onClick={() => setF(k)}>{l} ({cnt(k)})</button>)}
        <span className="grow" /><input style={{ width: 280 }} placeholder="Search buyer, address, city" value={q} onChange={(e) => setQ(e.target.value)} /></div>
      {err && <p className="err" style={{ margin: 0 }}>{err}</p>}
      <div className="card pad" style={{ overflowX: 'auto' }}>
        <table className="grid" style={{ minWidth: 1000 }}><thead><tr>{th('addr', 'Property', 200)}{th('buyer', 'Offer / buyer', 190)}{th('date', 'Offer date', 110)}{th('amount', 'Amount', 110)}{th('rounds', 'Counters', 90)}{th('status', 'Status', 120)}{th('who', 'Waiting on', 110)}{th('due', 'Response due', 190)}</tr></thead><tbody>
          {rows.map((r) => { const c = offerClock(r), n = counters(r.data).length; return <tr key={r.id}>
            <td>{r.listings ? <Link to={`/listings/${r.listings.id}`}><b>{addr(r)}</b></Link> : '—'}<div className="hint">{r.listings?.properties?.city}</div></td>
            <td><Link to={`/listings/${r.listing_id}/offers/${r.id}`}><b>{r.buyer_name}</b></Link></td>
            <td>{fmtDate(r.offer_date)}</td><td className="num"><b>{money(Number(r.amount))}</b></td><td className="num">{n || '—'}</td>
            <td><span className={'tag' + (r.status === 'accepted' ? ' st-purchased' : '')}>{SL[r.status] ?? r.status}</span></td>
            <td>{c ? (c.who === 'us' ? 'Us' : 'Buyer') : '—'}</td>
            <td>{c ? <span style={{ whiteSpace: 'nowrap' }}>{mdy(c.due)}{c.overdue && <> <b style={{ color: '#B42318' }} title={c.who === 'us' ? 'Needs our response' : 'Buyer response overdue'}>{c.late}d</b></>}</span> : '—'}</td></tr>; })}
          {!rows.length && <tr><td colSpan={8} className="hint">{loading ? 'Loading…' : 'No offers match.'}</td></tr>}</tbody></table></div>
    </div>);
}
