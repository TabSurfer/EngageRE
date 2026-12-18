import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { fmtDate } from '../lib/dates';
import { money } from '../lib/underwriting';
import ListingTabs from '../components/ListingTabs';
import PreListStage, { type PreRehab } from '../components/PreListStage';
import { localToday } from '../lib/dates';

export const LST: Record<string, string> = { coming_soon: 'Coming Soon', active: 'Active', pending: 'Pending', closed: 'Closed', off_market: 'Off market' };
const ORDER = ['coming_soon', 'active', 'pending', 'closed', 'off_market'];
interface Raw { id: string; status: string; list_date: string | null; pending_date: string | null; est_coe: string | null; actual_coe: string | null; closed_price: number | null; mls_number: string | null; data: Record<string, string> | null;
  agent: { name: string } | null; properties: { id: string; street: string; unit: string | null; city: string; county: string | null; flag: string } | null;
  listing_offers: { status: string }[] }
interface Pr { listing_id: string; original_price: number | null; current_price: number | null; days_on_market: number | null }
interface Pending { tplId?: string; id: string; label: string; purchase_date: string | null; data: Record<string, unknown> | null; rehabs: PreRehab | PreRehab[] | null; properties: { id: string; street: string; city: string } | null }
const today = () => new Date().toISOString().slice(0, 10);
const FLAG: Record<string, string> = { none: '#CBD3E1', green: '#12A150', yellow: '#E5A800', red: '#D92D20' };

export default function Listings() {
  const [raw, setRaw] = useState<Raw[]>([]); const [pr, setPr] = useState<Record<string, Pr>>({}); const [todo, setTodo] = useState<Pending[]>([]);
  const [error, setError] = useState('');
  const [county, setCounty] = useState(''); const [agent, setAgent] = useState(''); const [attn, setAttn] = useState(false); const [q, setQ] = useState(''); const [st, setSt] = useState(''); const [group, setGroup] = useState(true);
  const load = useCallback(async () => {
    const a = await supabase.from('listings').select('id,status,list_date,pending_date,est_coe,actual_coe,closed_price,mls_number,data,agent:agent_contact_id(name),properties(id,street,unit,city,county,flag),listing_offers(status)');
    if (a.error) setError(a.error.message); else setRaw((a.data ?? []) as unknown as Raw[]);
    const p = await supabase.from('listing_prices_current').select('*'); const x: Record<string, Pr> = {}; (p.data ?? []).forEach((r) => { x[(r as Pr).listing_id] = r as Pr; }); setPr(x);
    const o = await supabase.from('opportunities').select('id,label,purchase_date,data,properties(id,street,city),rehabs(id,start_date,orig_end_date,ext_end_date,actual_end_date),listings(id,status,list_date,mls_number,agent_contact_id)').in('outcome', ['purchased', 'rental']).is('sold_date', null);
    // a purchase gets its listing template automatically; until it has a list date, agent, MLS # or price it stays in this box with a link to it
    type L = { id: string; status: string; list_date: string | null; mls_number: string | null; agent_contact_id: string | null };
    setTodo(((o.data ?? []) as unknown as (Pending & { listings: L[] | L | null })[]).map((r) => { const ls = r.listings ? (Array.isArray(r.listings) ? r.listings : [r.listings]) : []; const l = ls[0]; return { ...r, tplId: l && l.status === 'coming_soon' && !l.list_date && !l.mls_number && !l.agent_contact_id ? l.id : l ? 'done' : undefined }; }).filter((r) => r.tplId !== 'done'));
  }, []);
  useEffect(() => { void load(); }, [load]);
  const create = async (o: Pending) => {
    const price = window.prompt(`List price for ${o.properties?.street ?? ''}? (leave a list date blank next to keep it Coming Soon)`); if (!price || !Number(price.replace(/[^0-9.]/g, ''))) return;
    const { error: e } = await supabase.rpc('create_listing', { p_opportunity: o.id, p_price: Number(price.replace(/[^0-9.]/g, '')) });
    if (e) setError(e.message); else await load();
  };
  const tplIds = new Set(todo.map((t) => t.tplId).filter(Boolean));
  const rows = useMemo(() => raw.filter((r) => r.properties && !tplIds.has(r.id)).map((r) => {
    const p = pr[r.id], coe = r.est_coe && !r.actual_coe ? r.est_coe : null, late = !!coe && coe < today() && r.status === 'pending';
    const exp = r.status === 'active' ? r.data?.expdate ?? '' : '', expLeft = exp ? Math.round((Date.parse(exp) - Date.parse(localToday())) / 86400000) : null;
    return { r, p, exp, expLeft, expSoon: expLeft !== null && expLeft <= 10, addr: `${r.properties!.street}${r.properties!.unit ? ' ' + r.properties!.unit : ''}`, late, offers: r.listing_offers.length, newOffers: r.listing_offers.filter((o) => o.status === 'new' || o.status === 'countered').length };
  }), [raw, pr, todo]); // eslint-disable-line react-hooks/exhaustive-deps
  const base = rows.filter((x) => (!county || x.r.properties!.county === county) && (!agent || x.r.agent?.name === agent) && (!attn || x.late || x.expSoon) &&
    (!q.trim() || `${x.addr} ${x.r.properties!.city} ${x.r.mls_number ?? ''}`.toLowerCase().includes(q.trim().toLowerCase())));
  const shown = base.filter((x) => !st || x.r.status === st);
  const uniq = (f: (x: (typeof rows)[number]) => string | undefined) => [...new Set(rows.map(f).filter(Boolean) as string[])].sort();
  const line = (x: (typeof rows)[number]) => (
    <tr key={x.r.id}>
      <td><span style={{ display: 'inline-block', width: 10, height: 10, borderRadius: '50%', background: FLAG[x.r.properties!.flag] ?? FLAG.none }} /></td>
      <td><Link to={`/listings/${x.r.id}`}><b>{x.addr}</b></Link></td><td>{x.r.properties!.city}</td><td>{x.r.properties!.county}</td><td>{LST[x.r.status]}</td><td>{x.r.agent?.name ?? '—'}</td>
      <td>{x.p?.original_price ? money(x.p.original_price) : '—'}</td><td>{x.p?.current_price ? money(x.p.current_price) : '—'}</td>
      <td style={x.p?.original_price && x.p.current_price && x.p.current_price < x.p.original_price ? { color: '#B42318' } : undefined}>{x.p?.original_price && x.p.current_price && x.p.current_price !== x.p.original_price ? money(x.p.current_price - x.p.original_price) : '—'}</td>
      <td>{x.p?.days_on_market ?? '—'}</td><td>{x.offers}{x.newOffers ? <span className="tag" style={{ marginLeft: 6 }}>{x.newOffers} open</span> : null}</td>
      <td style={{ whiteSpace: 'nowrap' }}>{x.exp ? <>{fmtDate(x.exp)}{x.expSoon && <> <b style={{ color: '#B42318' }} title={x.expLeft! < 0 ? 'Listing expired' : 'Listing expires within 10 days'}>{x.expLeft}d</b></>}</> : '—'}</td><td>{fmtDate(x.r.pending_date ?? '')}</td><td style={x.late ? { color: '#B42318', fontWeight: 700 } : undefined}>{fmtDate(x.r.actual_coe ?? x.r.est_coe ?? '')}</td>
      <td>{x.r.closed_price ? money(x.r.closed_price) : '—'}</td></tr>);
  const cols = 15;
  return (
    <div className="stack">
      <div><h1 style={{ margin: 0 }}>Listings</h1><span className="hint">By stage. Coming Soon is any property assigned to an agent that is not listed yet. Click an address to open the full listing.</span></div>
      <ListingTabs active="overview" />
      {todo.length > 0 && <div className="card pad stack"><b>Purchased, not listed yet</b>
        {todo.map((o) => <div key={o.id} className="row wrap"><Link to={`/properties/${o.properties?.id}`}>{o.properties?.street}, {o.properties?.city}</Link><span className="hint">{o.label}</span><PreListStage compact data={o.data} rehab={Array.isArray(o.rehabs) ? o.rehabs[0] ?? null : o.rehabs} /><span className="grow" />{o.tplId ? <Link className="btn pri" to={`/listings/${o.tplId}`}>Open listing</Link> : <button className="btn pri" onClick={() => void create(o)}>Create listing</button>}</div>)}</div>}
      <div className="card pad" style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 12 }}>
        <label>County<select value={county} onChange={(e) => setCounty(e.target.value)}><option value="">All counties</option>{uniq((x) => x.r.properties!.county ?? undefined).map((c) => <option key={c}>{c}</option>)}</select></label>
        <label>Agent<select value={agent} onChange={(e) => setAgent(e.target.value)}><option value="">All agents</option>{uniq((x) => x.r.agent?.name).map((c) => <option key={c}>{c}</option>)}</select></label>
        <label>Needs attention<select value={attn ? 'y' : ''} onChange={(e) => setAttn(e.target.value === 'y')}><option value="">All</option><option value="y">COE passed or listing expiring</option></select></label>
        <label>Search<input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Address, city, MLS #" /></label>
      </div>
      <div className="card pad row wrap">
        <span className="hint">STAGE</span>
        <button className={'chip' + (!st ? ' on' : '')} onClick={() => setSt('')}>All ({base.length})</button>
        {ORDER.map((s) => <button key={s} className={'chip' + (st === s ? ' on' : '')} onClick={() => setSt(s)}>{LST[s]} ({base.filter((x) => x.r.status === s).length})</button>)}
        <span className="grow" /><span className="hint">{shown.length} listings</span>
        <label className="row" style={{ gap: 6, flexDirection: 'row' }}><input type="checkbox" style={{ width: 16, height: 16 }} checked={group} onChange={(e) => setGroup(e.target.checked)} />Group by stage</label>
      </div>
      {error && <p className="err">{error}</p>}
      <table className="grid">
        <thead><tr>{['Flag', 'Address', 'City', 'County', 'Stage', 'Agent', 'Original price', 'List price', 'Change', 'DOM', 'Offers', 'Expires', 'Pending', 'COE', 'Closed price'].map((h) => <th key={h}>{h}</th>)}</tr></thead>
        <tbody>
          {group ? ORDER.filter((s) => shown.some((x) => x.r.status === s)).map((s) => [
            <tr key={'h' + s}><td colSpan={cols} style={{ background: '#F3F6FB', fontWeight: 700 }}>{LST[s]} <span className="hint">({shown.filter((x) => x.r.status === s).length})</span></td></tr>,
            ...shown.filter((x) => x.r.status === s).map(line)]) : shown.map(line)}
          {!shown.length && <tr><td colSpan={cols} className="hint">No listings match these filters.</td></tr>}
        </tbody>
      </table>
      <p className="hint">A red number next to an Expires date is the days left on the listing agreement (10 or fewer; negative means expired). Red COE dates have passed without the listing closing. DOM is days on market (to the pending date once an offer is accepted). The dot is the Section 1 status flag.</p>
    </div>);
}
