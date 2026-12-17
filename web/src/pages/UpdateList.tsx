import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import AuctionTabs from '../components/AuctionTabs';
import AuctionPop from '../components/AuctionPop';
import { supabase } from '../lib/supabase';
import { localToday } from '../lib/dates';
import { addrOf, fcOf, loadNts, mdy, tm, t24, type NtsRow } from '../lib/nts';

// Active NTS whose sale date has passed with no result. From here: move the sale date (the old one is kept in the history) or set the status.
export default function UpdateList() {
  const [rows, setRows] = useState<NtsRow[]>([]); const [err, setErr] = useState(''); const [loading, setLoading] = useState(true);
  const [pop, setPop] = useState<NtsRow | null>(null); const [ed, setEd] = useState<{ id: string; d: string; t: string } | null>(null);
  const load = useCallback(async () => { setLoading(true); const r = await loadNts({ before: localToday(), outcomes: ['open'] }); setRows(r.rows.filter((x) => x.properties).sort((a, b) => (fcOf(a.data).saleDate ?? '') < (fcOf(b.data).saleDate ?? '') ? -1 : 1)); setErr(r.error); setLoading(false); }, []);
  useEffect(() => { void load(); }, [load]);
  const saveDate = async (r: NtsRow) => {
    if (!ed || !ed.d) { setErr('Choose the new sale date.'); return; }
    const f = fcOf(r.data), hist = [...(f.hist ?? []), ...(f.saleDate ? [{ d: f.saleDate, t: f.saleTime, at: localToday() }] : [])];
    const { error } = await supabase.from('opportunities').update({ data: { ...(r.data ?? {}), fc: { ...f, saleDate: ed.d, saleTime: ed.t || f.saleTime, hist } } }).eq('id', r.id);
    if (error) setErr(error.message); else { setEd(null); setErr(''); void load(); }
  };
  return (
    <div className="stack">
      <div><h1 style={{ margin: 0 }}>Master Property List</h1><span className="hint">Update list: sales whose date has passed with no result. Set a new sale date (it was postponed) or set the status (purchased, 3rd party, reverted or canceled).</span></div>
      <AuctionTabs active="update" />
      {err && <p className="err" style={{ margin: 0 }}>{err}</p>}
      <div className="card pad" style={{ overflowX: 'auto' }}>
        <table className="grid" style={{ minWidth: 1000 }}><thead><tr><th>Sale date</th><th>Days ago</th><th>Address</th><th>City</th><th>Trustee</th><th>Radar winning bid</th><th>Notes</th><th>Update</th></tr></thead><tbody>
          {rows.map((r) => { const f = fcOf(r.data), p = r.properties!, ago = Math.round((Date.parse(localToday()) - Date.parse(f.saleDate ?? '')) / 86400000); const editing = ed?.id === r.id;
            return <tr key={r.id} style={{ verticalAlign: 'top' }}>
              <td style={{ whiteSpace: 'nowrap' }}>{mdy(f.saleDate)} <span className="hint">{tm(f.saleTime)}</span></td><td><b style={{ color: '#B42318' }}>{ago}d</b></td>
              <td><Link to={`/properties/${p.id}`} state={{ from: '/auctions/update', fromLabel: 'Auctions · Update list', opp: r.id }}><b>{addrOf(p)}</b></Link>{r.label !== 'NTS 1' && <span className="tag" style={{ marginLeft: 6 }}>{r.label}</span>}</td><td>{p.city}</td><td>{f.trustee}</td>
              <td>{f.winBid ? '$' + Number(f.winBid).toLocaleString('en-US') : <span className="hint">—</span>}</td><td style={{ maxWidth: 220 }}>{p.data?.s1note}</td>
              <td>{editing ? <span className="row wrap" style={{ gap: 6 }}><input type="date" value={ed!.d} onChange={(e) => setEd({ ...ed!, d: e.target.value })} /><input type="time" value={ed!.t} onChange={(e) => setEd({ ...ed!, t: e.target.value })} /><button className="btn sm pri" onClick={() => void saveDate(r)}>Save</button><button className="btn sm" onClick={() => setEd(null)}>Cancel</button></span>
                : <span className="row wrap" style={{ gap: 6 }}><button className="btn sm" onClick={() => setEd({ id: r.id, d: '', t: t24(f.saleTime) })}>New sale date</button><button className="btn sm" onClick={() => setPop(r)}>Set status</button></span>}</td></tr>; })}
          {!rows.length && <tr><td colSpan={8} className="hint">{loading ? 'Loading…' : 'Nothing to update. Every Active sale is still ahead.'}</td></tr>}</tbody></table></div>
      {pop && <AuctionPop row={pop} onClose={() => setPop(null)} onSaved={() => { setPop(null); void load(); }} />}
    </div>);
}
