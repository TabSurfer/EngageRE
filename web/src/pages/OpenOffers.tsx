import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { displayName } from '../lib/types';
import { UW_DEFAULT, model, money, num, type UwInputs } from '../lib/underwriting';

const STAGES = ['Comp-ARV', 'Verbal Negotiation', 'Inspection', 'Offer Submitted', 'Acquisition Escrow'];
const TYPES: Record<string, string> = { mls_offer: 'MLS Offer', direct_offer: 'Direct Offer', agent_direct: 'Agent Direct', wholesaler: 'Wholesaler', marketing_lead: 'Marketing Lead' };
const NEXT: Record<string, string> = { 'Comp-ARV': 'Finish comps and max offer', 'Verbal Negotiation': 'Get a verbal price', Inspection: 'Inspect and get a rehab bid', 'Offer Submitted': 'Follow up on the offer', 'Acquisition Escrow': 'Close escrow' };
const FLAG: Record<string, string> = { none: '#CBD3E1', green: '#12A150', yellow: '#E5A800', red: '#D92D20' };

interface Raw { id: string; type: string; label: string; stage: string; owner_id: string | null; created_at: string; data: { uw?: Partial<UwInputs>; ds?: { v?: Record<string, string> }; stageAt?: string } | null;
  properties: { id: string; street: string; unit: string | null; city: string; county: string | null; flag: string; data: Record<string, string> | null } | null;
  opportunity_contacts: { name: string; is_primary: boolean; role: string }[] }
interface Row { id: string; propId: string; flag: string; address: string; city: string; county: string; type: string; typeKey: string; stage: string; owner: string; ownerId: string; ask: number; offer: number; max: number; vs: number; days: number; next: string; agent: string; attn: boolean }

const daysSince = (iso: string) => Math.max(Math.floor((Date.now() - Date.parse(iso)) / 86400000), 0);
const m = (n: number) => (Number.isFinite(n) && n !== 0 ? money(n) : '—');

export default function OpenOffers() {
  const [raw, setRaw] = useState<Raw[]>([]);
  const [people, setPeople] = useState<Record<string, string>>({});
  const [counties, setCounties] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [county, setCounty] = useState('');
  const [owner, setOwner] = useState('');
  const [type, setType] = useState('');
  const [attn, setAttn] = useState(false);
  const [q, setQ] = useState('');
  const [stage, setStage] = useState('');
  const [group, setGroup] = useState(true);
  const [sort, setSort] = useState<{ k: keyof Row; dir: 1 | -1 }>({ k: 'days', dir: -1 });

  useEffect(() => {
    void supabase.from('opportunities').select('id,type,label,stage,owner_id,created_at,data,properties(id,street,unit,city,county,flag,data),opportunity_contacts(name,is_primary,role)').eq('outcome', 'open').neq('type', 'nts')
      .then(({ data, error: e }) => { if (e) setError(e.message); else setRaw((data ?? []) as unknown as Raw[]); });
    void supabase.from('profiles').select('id,email,full_name').then(({ data }) => { const x: Record<string, string> = {}; (data ?? []).forEach((p) => { x[p.id as string] = displayName(p); }); setPeople(x); });
    void supabase.from('list_items').select('value').eq('kind', 'county').order('sort').then(({ data }) => setCounties((data ?? []).map((i) => i.value as string)));
  }, []);

  const rows: Row[] = useMemo(() => raw.filter((o) => o.properties).map((o) => {
    const p = o.properties!, d = p.data ?? {}, uw = { ...UW_DEFAULT, ...(o.data?.uw ?? {}) };
    const M = model({ ...uw, val: d.val ?? '', rehab: d.rehab ?? '' });
    const max = num(d.val) > 0 && Number.isFinite(M.max) && M.max > 0 ? M.max : NaN;
    const offer = num(o.data?.ds?.v?.oAmt);
    const days = daysSince(o.data?.stageAt ?? o.created_at);
    const agent = (o.opportunity_contacts.find((c) => c.is_primary) ?? o.opportunity_contacts[0])?.name ?? '';
    return { id: o.id, propId: p.id, flag: p.flag, address: `${p.street}${p.unit ? ' ' + p.unit : ''}`, city: p.city, county: p.county ?? '', type: TYPES[o.type] ?? o.type, typeKey: o.type, stage: o.stage,
      owner: o.owner_id ? people[o.owner_id] ?? '' : '', ownerId: o.owner_id ?? '', ask: num(uw.ask), offer, max, vs: offer > 0 && Number.isFinite(max) ? offer - max : NaN, days, next: NEXT[o.stage] ?? '', agent,
      attn: days > 7 || p.flag === 'red' };
  }), [raw, people]);

  const base = rows.filter((r) => (!county || r.county === county) && (!owner || r.ownerId === owner) && (!type || r.typeKey === type) && (!attn || r.attn) &&
    (!q.trim() || `${r.address} ${r.city} ${r.agent}`.toLowerCase().includes(q.trim().toLowerCase())));
  const shown = base.filter((r) => !stage || r.stage === stage);
  const sorted = (list: Row[]) => list.slice().sort((a, b) => { const x = a[sort.k], y = b[sort.k]; const nx = typeof x === 'number' && !Number.isFinite(x), ny = typeof y === 'number' && !Number.isFinite(y); if (nx !== ny) return nx ? 1 : -1; return (x < y ? -1 : x > y ? 1 : 0) * sort.dir; });
  const head = (k: keyof Row, label: string) => <th key={k} style={{ cursor: 'pointer' }} onClick={() => setSort({ k, dir: sort.k === k ? (sort.dir === 1 ? -1 : 1) : 1 })}>{label}{sort.k === k ? (sort.dir === 1 ? ' ↑' : ' ↓') : ''}</th>;
  const line = (r: Row) => (
    <tr key={r.id}>
      <td><span title={r.flag} style={{ display: 'inline-block', width: 10, height: 10, borderRadius: '50%', background: FLAG[r.flag] ?? FLAG.none }} /></td>
      <td><Link to={`/properties/${r.propId}`}><b>{r.address}</b></Link></td><td>{r.city}</td><td>{r.county}</td><td>{r.type}</td><td>{r.stage}</td><td>{r.owner || '—'}</td>
      <td>{m(r.ask)}</td><td>{m(r.offer)}</td><td>{m(r.max)}</td>
      <td style={{ color: Number.isFinite(r.vs) ? (r.vs > 0 ? '#B42318' : '#0B6B3A') : undefined, fontWeight: 600 }}>{Number.isFinite(r.vs) ? (r.vs > 0 ? '+' : '−') + money(Math.abs(r.vs)) : '—'}</td>
      <td style={r.days > 7 ? { color: '#B45309', fontWeight: 700 } : undefined}>{r.days}</td><td>{r.next}</td><td>{r.agent || '—'}</td></tr>);
  const cols = 14;
  return (
    <div className="stack">
      <div><h1 style={{ margin: 0 }}>ACQ Dash</h1><span className="hint">MLS and Direct opportunities with no foreclosure information, by stage. Filter by county or owner.</span></div>
      <div className="card pad" style={{ display: 'grid', gridTemplateColumns: 'repeat(5, minmax(0, 1fr))', gap: 12 }}>
        <label>County<select value={county} onChange={(e) => setCounty(e.target.value)}><option value="">All counties</option>{counties.map((c) => <option key={c}>{c}</option>)}</select></label>
        <label>Owner<select value={owner} onChange={(e) => setOwner(e.target.value)}><option value="">All owners</option>{Object.entries(people).map(([id, n]) => <option key={id} value={id}>{n}</option>)}</select></label>
        <label>Type<select value={type} onChange={(e) => setType(e.target.value)}><option value="">All types</option>{Object.entries(TYPES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <label>Needs attention<select value={attn ? 'y' : ''} onChange={(e) => setAttn(e.target.value === 'y')}><option value="">All</option><option value="y">Needs attention</option></select></label>
        <label>Search<input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Address, city, agent" /></label>
      </div>
      <div className="card pad row wrap">
        <span className="hint">STAGE</span>
        <button className={'chip' + (!stage ? ' on' : '')} onClick={() => setStage('')}>All ({base.length})</button>
        {STAGES.map((s) => <button key={s} className={'chip' + (stage === s ? ' on' : '')} onClick={() => setStage(s)}>{s} ({base.filter((r) => r.stage === s).length})</button>)}
        <span className="grow" /><span className="hint">{shown.length} opportunities</span>
        <label className="row" style={{ gap: 6, flexDirection: "row" }}><input type="checkbox" style={{ width: 16, height: 16 }} checked={group} onChange={(e) => setGroup(e.target.checked)} />Group by stage</label>
      </div>
      {error && <p className="err">{error}</p>}
      <table className="grid">
        <thead><tr>{head('flag', 'Flag')}{head('address', 'Address')}{head('city', 'City')}{head('county', 'County')}{head('type', 'Type')}{head('stage', 'Stage')}{head('owner', 'Owner')}{head('ask', 'Seller ask')}{head('offer', 'Offer')}{head('max', 'Max offer')}{head('vs', 'Offer vs max')}{head('days', 'Days')}{head('next', 'Next step')}{head('agent', 'Source agent')}</tr></thead>
        <tbody>
          {group ? STAGES.filter((s) => shown.some((r) => r.stage === s)).map((s) => [
            <tr key={'h' + s}><td colSpan={cols} style={{ background: '#F3F6FB', fontWeight: 700 }}>{s} <span className="hint">({shown.filter((r) => r.stage === s).length})</span></td></tr>,
            ...sorted(shown.filter((r) => r.stage === s)).map(line)])
            : sorted(shown).map(line)}
          {!shown.length && <tr><td colSpan={cols} className="hint">No opportunities match these filters.</td></tr>}
        </tbody>
      </table>
      <p className="hint">Click a column heading to sort; sorting works inside each stage while grouping is on. Max offer comes from Section 5. "Days" turns amber after 7 days in the same stage. The dot is the Section 1 status flag: green, yellow or red. Needs attention means more than 7 days in a stage, or a red flag.</p>
    </div>);
}
