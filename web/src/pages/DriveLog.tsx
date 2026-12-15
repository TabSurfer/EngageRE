import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { fmtDate, fmtTime } from '../lib/dates';
import { displayName } from '../lib/types';
import { useAuth } from '../lib/auth';
import { DriveEmailButtons } from '../components/QuickLinks';

interface D { id: string; name: string; drive_date: string; driven_by: string | null; crew_on_site: boolean; time_driven: string; notes: string | null; photos_url: string | null; doc_url: string | null; opportunity_id: string | null; properties: { id: string; street: string; city: string; county: string | null } | null }
const today = () => new Date().toISOString().slice(0, 10);

export default function DriveLog() {
  const { profile } = useAuth();
  const [rows, setRows] = useState<D[]>([]); const [people, setPeople] = useState<Record<string, string>>({});
  const [props, setProps] = useState<{ id: string; street: string; city: string }[]>([]);
  const [who, setWho] = useState(''); const [from, setFrom] = useState(''); const [q, setQ] = useState('');
  const [form, setForm] = useState<Record<string, string> | null>(null); const [err, setErr] = useState('');
  const load = useCallback(async () => {
    const { data, error } = await supabase.from('drive_logs').select('id,name,drive_date,driven_by,crew_on_site,time_driven,notes,photos_url,doc_url,opportunity_id,properties(id,street,city,county)').order('drive_date', { ascending: false }).order('created_at', { ascending: false }).limit(500);
    if (error) setErr(error.message); else setRows((data ?? []) as unknown as D[]);
  }, []);
  useEffect(() => {
    void load();
    void supabase.from('profiles').select('id,email,full_name').then(({ data }) => { const x: Record<string, string> = {}; (data ?? []).forEach((p) => { x[p.id as string] = displayName(p); }); setPeople(x); });
    void supabase.from('properties').select('id,street,city').order('street').then(({ data }) => setProps((data ?? []) as never));
  }, [load]);
  const shown = useMemo(() => rows.filter((r) => (!who || r.driven_by === who) && (!from || r.drive_date >= from) &&
    (!q.trim() || `${r.properties?.street ?? ''} ${r.properties?.city ?? ''} ${r.notes ?? ''} ${r.name}`.toLowerCase().includes(q.trim().toLowerCase()))), [rows, who, from, q]);
  const save = async () => {
    if (!form?.property || !form.time.trim() || !form.crew) { setErr('Choose a property, whether a crew was on site, and the time driven.'); return; }
    const { error } = await supabase.from('drive_logs').insert({ property_id: form.property, drive_date: form.date || today(), driven_by: form.by || profile?.id || null, crew_on_site: form.crew === 'Yes', time_driven: form.time.trim(), notes: form.notes || null, photos_url: form.photos || null, doc_url: form.doc || null });
    if (error) { setErr(error.message); return; }
    setForm(null); setErr(''); await load();
  };
  const f = (k: string, label: string, type = 'text') => <label>{label}<input type={type} value={form?.[k] ?? ''} onChange={(e) => setForm({ ...form!, [k]: e.target.value })} /></label>;
  return (
    <div className="stack">
      <div className="row"><div><h1 style={{ margin: 0 }}>Drive Log</h1><span className="hint">Every drive-by across all properties. Each property's own log is in Section 6 of its page.</span></div><span className="grow" />
        <button className="btn pri" onClick={() => setForm({ property: '', date: today(), by: profile?.id ?? '', crew: '', time: '', notes: '', photos: '', doc: '' })}>+ New drive log</button></div>
      {err && <p className="err">{err}</p>}
      {form && <div className="card pad stack" style={{ border: '2px solid #1E3A8A' }}><b>New drive log</b>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 12 }}>
          <label>Property<select value={form.property} onChange={(e) => setForm({ ...form, property: e.target.value })}><option value="">— choose —</option>{props.map((p) => <option key={p.id} value={p.id}>{p.street}, {p.city}</option>)}</select></label>
          {f('date', 'Driven date', 'date')}
          <label>Driven by<select value={form.by} onChange={(e) => setForm({ ...form, by: e.target.value })}><option value="">—</option>{Object.entries(people).map(([id, n]) => <option key={id} value={id}>{n}</option>)}</select></label>
          <label>Crew on site?<select value={form.crew} onChange={(e) => setForm({ ...form, crew: e.target.value })}><option value="">— none —</option><option>Yes</option><option>No</option></select></label>
          {f('time', 'Time driven', 'time')}{f('photos', 'Link to photos')}{f('doc', 'Link to document')}</div>
        <label>Drive notes<textarea rows={3} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></label>
        <div className="row"><button className="btn pri" onClick={() => void save()}>Save</button><button className="btn" onClick={() => setForm(null)}>Cancel</button></div></div>}
      <div className="card pad" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 12 }}>
        <label>Driven by<select value={who} onChange={(e) => setWho(e.target.value)}><option value="">Everyone</option>{Object.entries(people).map(([id, n]) => <option key={id} value={id}>{n}</option>)}</select></label>
        <label>Since<input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
        <label>Search<input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Address, notes, drive name" /></label>
      </div>
      <span className="hint">{shown.length} drives</span>
      <table className="grid"><thead><tr><th>Drive</th><th>Date</th><th>Property</th><th>Driven by</th><th>Crew</th><th>Time</th><th>Notes</th><th>Links</th><th>Send update</th></tr></thead><tbody>
        {shown.map((r) => <tr key={r.id}><td>{r.name}</td><td>{fmtDate(r.drive_date)}</td><td>{r.properties ? <Link to={`/properties/${r.properties.id}`}><b>{r.properties.street}</b>, {r.properties.city}</Link> : '—'}</td>
          <td>{r.driven_by ? people[r.driven_by] ?? '' : '—'}</td><td>{r.crew_on_site ? 'Yes' : 'No'}</td><td>{fmtTime(r.time_driven)}</td><td>{r.notes}</td>
          <td>{r.photos_url && <a href={r.photos_url} target="_blank" rel="noreferrer">Photos</a>}{r.photos_url && r.doc_url ? ' · ' : ''}{r.doc_url && <a href={r.doc_url} target="_blank" rel="noreferrer">Doc</a>}</td>
          <td><DriveEmailButtons drive={r} propertyId={r.properties?.id} drivenByName={r.driven_by ? people[r.driven_by] ?? '' : ''} /></td></tr>)}
        {!shown.length && <tr><td colSpan={9} className="hint">No drives match.</td></tr>}
      </tbody></table>
    </div>);
}
