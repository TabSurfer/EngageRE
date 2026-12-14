import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import type { AddPropertyResult, PropertyRow, PropertyStatus } from '../lib/types';

const STATUS: Record<PropertyStatus, string> = {
  no_opportunity: 'No opportunity', active_opportunity: 'Active opportunity', purchased: 'Purchased', sold: 'Sold', lost: 'Lost'
};

export default function Properties() {
  const [rows, setRows] = useState<PropertyRow[]>([]);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<'all' | PropertyStatus>('all');
  const [error, setError] = useState('');
  const [open, setOpen] = useState(false);

  const load = useCallback(async () => {
    const { data, error: e } = await supabase.from('property_overview').select('*').order('street');
    if (e) setError(e.message); else setRows((data ?? []) as PropertyRow[]);
  }, []);
  useEffect(() => { void load(); }, [load]);

  const shown = useMemo(() => {
    const term = q.trim().toLowerCase();
    return rows.filter((r) => (status === 'all' || r.status === status) &&
      (!term || `${r.street} ${r.city} ${r.apn ?? ''} ${r.owner_name ?? ''}`.toLowerCase().includes(term)));
  }, [rows, q, status]);

  return (
    <div className="stack">
      <div className="row"><h1>Properties</h1><span className="grow" /><button className="btn pri" onClick={() => setOpen(!open)}>+ Add property</button></div>
      {open && <AddProperty onDone={() => { void load(); }} onClose={() => setOpen(false)} />}
      <div className="card pad stack">
        <input className="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by address, city, APN or owner" />
        <div className="row wrap">
          {(['all', ...Object.keys(STATUS)] as const).map((s) => (
            <button key={s} className={'chip' + (status === s ? ' on' : '')} onClick={() => setStatus(s as 'all' | PropertyStatus)}>
              {s === 'all' ? 'All' : STATUS[s as PropertyStatus]} ({rows.filter((r) => s === 'all' || r.status === s).length})
            </button>
          ))}
          <span className="grow" /><span className="hint">{shown.length} properties</span>
        </div>
      </div>
      {error && <p className="err">{error}</p>}
      <table className="grid">
        <thead><tr><th>Address</th><th>City</th><th>County</th><th>APN</th><th>Owner</th><th>Opportunities</th><th>Status</th></tr></thead>
        <tbody>
          {shown.map((r) => (
            <tr key={r.id}><td><Link to={`/properties/${r.id}`}><b>{r.street}{r.unit ? ` ${r.unit}` : ''}</b></Link><div className="hint">{r.zip}</div></td><td>{r.city}</td><td>{r.county}</td><td>{r.apn}</td><td>{r.owner_name}</td>
              <td>{r.opportunities.length ? r.opportunities.map((o, i) => <span key={i} className="tag">{o}</span>) : <span className="hint">None yet</span>}</td>
              <td><span className={'tag st-' + r.status}>{STATUS[r.status]}</span></td></tr>
          ))}
          {!shown.length && <tr><td colSpan={7} className="hint">No properties match. Try a shorter search, or add the property.</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

function AddProperty({ onDone, onClose }: { onDone: () => void; onClose: () => void }) {
  const [f, setF] = useState({ street: '', city: '', state: 'CA', zip: '', apn: '', county: '' });
  const [counties, setCounties] = useState<string[]>([]);
  useEffect(() => { void supabase.from('list_items').select('value').eq('kind', 'county').order('sort').then(({ data }) => setCounties((data ?? []).map((x) => x.value as string))); }, []);
  const [res, setRes] = useState<AddPropertyResult | null>(null);
  const [err, setErr] = useState('');
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => { setF({ ...f, [k]: e.target.value }); setRes(null); setErr(''); };

  async function go() {
    if (!f.street.trim() || !f.city.trim() || !f.county) { setErr('Enter a street address, a city and a county.'); return; }
    const { data, error } = await supabase.rpc('add_property', { p_street: f.street.trim(), p_city: f.city.trim(), p_state: f.state, p_zip: f.zip || null, p_apn: f.apn || null, p_county: f.county });
    if (error) { setErr(error.message); return; }
    setRes(data as AddPropertyResult);
    if ((data as AddPropertyResult).status === 'created') onDone();
  }

  return (
    <div className="card pad stack">
      <b>Add a property</b>
      <div className="form5">
        <label>Street address<input value={f.street} onChange={set('street')} /></label>
        <label>City<input value={f.city} onChange={set('city')} /></label>
        <label>State<input value={f.state} onChange={set('state')} /></label>
        <label>County<select value={f.county} onChange={set('county')}><option value="">Select</option>{counties.map((c) => <option key={c} value={c}>{c}</option>)}</select></label>
        <label>ZIP<input value={f.zip} onChange={set('zip')} /></label>
        <label>APN<input value={f.apn} onChange={set('apn')} /></label>
      </div>
      {err && <p className="err">{err}</p>}
      {res?.status === 'exists' && <div className="warn"><b>This property already exists.</b> It matches on {res.matched_on}. A property exists only once, so nothing was added. You can create an opportunity on the existing property instead.</div>}
      {res?.status === 'created' && <div className="ok"><b>Property added.</b> It has no opportunity yet.</div>}
      <div className="row"><button className="btn pri" onClick={go}>Check and add</button><button className="btn" onClick={onClose}>Close</button></div>
    </div>
  );
}
