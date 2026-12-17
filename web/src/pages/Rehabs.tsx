import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { fmtDate } from '../lib/dates';
import { money } from '../lib/underwriting';

type St = 'Not started' | 'In progress' | 'Late' | 'Complete';
interface Raw { id: string; start_date: string | null; orig_end_date: string | null; ext_end_date: string | null; actual_end_date: string | null;
  manager: { name: string } | null; crew: { name: string } | null;
  opportunities: { label: string; est_rehab: number | null } | null;
  properties: { id: string; street: string; unit: string | null; city: string; county: string | null; data: Record<string, string> | null } | null }
interface Tot { rehab_id: string; approved: number; paid: number; balance: number; open_repairs: number }
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
const today = () => new Date().toISOString().slice(0, 10);
const status = (r: Raw): St => r.actual_end_date ? 'Complete' : !r.start_date ? 'Not started' : (r.ext_end_date ?? r.orig_end_date) && (r.ext_end_date ?? r.orig_end_date)! < today() ? 'Late' : 'In progress';
const ORDER: St[] = ['Late', 'In progress', 'Not started', 'Complete'];

export default function Rehabs() {
  const [raw, setRaw] = useState<Raw[]>([]);
  const [tot, setTot] = useState<Record<string, Tot>>({});
  const [error, setError] = useState('');
  const [county, setCounty] = useState(''); const [mgr, setMgr] = useState(''); const [crew, setCrew] = useState('');
  const [attn, setAttn] = useState(false); const [q, setQ] = useState(''); const [st, setSt] = useState<'' | St>(''); const [group, setGroup] = useState(true);
  useEffect(() => {
    void supabase.from('rehabs').select('id,start_date,orig_end_date,ext_end_date,actual_end_date,manager:manager_contact_id(name),crew:crew_contact_id(name),opportunities(label,est_rehab),properties(id,street,unit,city,county,data)')
      .then(({ data, error: e }) => { if (e) setError(e.message); else setRaw((data ?? []) as unknown as Raw[]); });
    void supabase.from('rehab_totals').select('*').then(({ data }) => { const x: Record<string, Tot> = {}; (data ?? []).forEach((t) => { x[(t as Tot).rehab_id] = t as Tot; }); setTot(x); });
  }, []);
  const rows = useMemo(() => raw.filter((r) => r.properties).map((r) => {
    const t = tot[r.id] ?? { approved: 0, paid: 0, balance: 0, open_repairs: 0 } as Tot, s = status(r);
    const days = r.start_date ? daysBetween(r.start_date, r.actual_end_date ?? today()) : null;
    return { r, s, t, days, addr: `${r.properties!.street}${r.properties!.unit ? ' ' + r.properties!.unit : ''}`, attn: s === 'Late' || t.balance > 0 && s === 'Complete' };
  }), [raw, tot]);
  const base = rows.filter((x) => (!county || x.r.properties!.county === county) && (!mgr || x.r.manager?.name === mgr) && (!crew || x.r.crew?.name === crew) && (!attn || x.attn) &&
    (!q.trim() || `${x.addr} ${x.r.properties!.city} ${x.r.opportunities?.label ?? ''}`.toLowerCase().includes(q.trim().toLowerCase())));
  const shown = base.filter((x) => !st || x.s === st);
  const uniq = (f: (x: (typeof rows)[number]) => string | undefined) => [...new Set(rows.map(f).filter(Boolean) as string[])].sort();
  const sum = (k: 'approved' | 'paid' | 'balance') => shown.reduce((a, x) => a + Number(x.t[k]), 0);
  const line = (x: (typeof rows)[number]) => (
    <tr key={x.r.id}>
      <td><Link to={`/rehabs/${x.r.id}`}><b>{x.addr}</b></Link></td><td>{x.r.opportunities?.label}</td><td>{x.r.properties!.city}</td><td>{x.r.properties!.county}</td>
      <td>{x.r.manager?.name ?? '—'}</td><td>{x.r.crew?.name ?? '—'}</td>
      <td><span className={'tag' + (x.s === 'Late' ? ' st-lost' : x.s === 'Complete' ? ' st-purchased' : '')}>{x.s}</span></td>
      <td>{fmtDate(x.r.start_date ?? '')}</td><td>{fmtDate(x.r.orig_end_date ?? '')}</td>
      <td style={x.r.ext_end_date && x.r.orig_end_date && x.r.ext_end_date > x.r.orig_end_date ? { color: '#B45309', fontWeight: 700 } : undefined}>{fmtDate(x.r.ext_end_date ?? '')}</td>
      <td>{fmtDate(x.r.actual_end_date ?? '')}</td><td>{x.days ?? '—'}</td>
      <td>{(() => { const v = Number(String(x.r.properties?.data?.rehab ?? '').replace(/[^0-9.]/g, '')) || x.r.opportunities?.est_rehab || 0; return v ? money(v) : '—'; })()}</td><td>{money(x.t.approved)}</td><td>{money(x.t.paid)}</td>
      <td style={x.t.balance > 0 ? { color: '#B42318', fontWeight: 700 } : undefined}>{money(x.t.balance)}</td><td>{x.t.open_repairs}</td></tr>);
  const cols = 17;
  return (
    <div className="stack">
      <div><h1 style={{ margin: 0 }}>Rehabs</h1><span className="hint">One rehab per opportunity, created when it is marked Purchased. Click an address to open the full rehab record.</span></div>
      <div className="row"><span className="chip on">Rehabs overview</span><Link className="chip" to="/rehabs/repairs">Repairs in progress</Link><Link className="chip" to="/rehabs/bids">Bids</Link></div>
      <div className="card pad row wrap" style={{ gap: 24 }}>
        {[['Rehabs', String(rows.length)], ['Late', String(rows.filter((x) => x.s === 'Late').length)], ['Approved', money(sum('approved'))], ['Paid', money(sum('paid'))], ['Balance owed', money(sum('balance'))]].map(([l, v]) =>
          <div key={l}><div className="hint">{l}</div><b style={{ fontSize: 20 }}>{v}</b></div>)}
      </div>
      <div className="card pad" style={{ display: 'grid', gridTemplateColumns: 'repeat(5, minmax(0, 1fr))', gap: 12 }}>
        <label>County<select value={county} onChange={(e) => setCounty(e.target.value)}><option value="">All counties</option>{uniq((x) => x.r.properties!.county ?? undefined).map((c) => <option key={c}>{c}</option>)}</select></label>
        <label>Rehab manager<select value={mgr} onChange={(e) => setMgr(e.target.value)}><option value="">All</option>{uniq((x) => x.r.manager?.name).map((c) => <option key={c}>{c}</option>)}</select></label>
        <label>Rehab crew<select value={crew} onChange={(e) => setCrew(e.target.value)}><option value="">All</option>{uniq((x) => x.r.crew?.name).map((c) => <option key={c}>{c}</option>)}</select></label>
        <label>Needs attention<select value={attn ? 'y' : ''} onChange={(e) => setAttn(e.target.value === 'y')}><option value="">All</option><option value="y">Needs attention</option></select></label>
        <label>Search<input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Address, city, opportunity" /></label>
      </div>
      <div className="card pad row wrap">
        <span className="hint">STATUS</span>
        <button className={'chip' + (!st ? ' on' : '')} onClick={() => setSt('')}>All ({base.length})</button>
        {ORDER.map((s) => <button key={s} className={'chip' + (st === s ? ' on' : '')} onClick={() => setSt(s)}>{s} ({base.filter((x) => x.s === s).length})</button>)}
        <span className="grow" /><span className="hint">{shown.length} rehabs</span>
        <label className="row" style={{ gap: 6, flexDirection: 'row' }}><input type="checkbox" style={{ width: 16, height: 16 }} checked={group} onChange={(e) => setGroup(e.target.checked)} />Group by status</label>
      </div>
      {error && <p className="err">{error}</p>}
      <table className="grid">
        <thead><tr>{['Address', 'Opportunity', 'City', 'County', 'Rehab manager', 'Rehab crew', 'Status', 'Start', 'Original', 'Extended', 'Actual', 'Days', 'Est.', 'Approved', 'Paid', 'Balance', 'Open'].map((h) => <th key={h}>{h}</th>)}</tr></thead>
        <tbody>
          {group ? ORDER.filter((s) => shown.some((x) => x.s === s)).map((s) => [
            <tr key={'h' + s}><td colSpan={cols} style={{ background: '#F3F6FB', fontWeight: 700 }}>{s} <span className="hint">({shown.filter((x) => x.s === s).length})</span></td></tr>,
            ...shown.filter((x) => x.s === s).map(line)]) : shown.map(line)}
          {!shown.length && <tr><td colSpan={cols} className="hint">No rehabs match these filters.</td></tr>}
        </tbody>
      </table>
      <p className="hint">Est. is from Section 5 on the property. Approved, Paid and Open repairs are totals from the repair requests on the rehab record. Extended is the moved completion date, amber when it is later than Original. Days is days since start (or total days once complete). Late means the completion date has passed without an actual completion.</p>
    </div>);
}
