import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import { displayName } from '../lib/types';
import Underwriting from './Underwriting';
import type { UwInputs } from '../lib/underwriting';
import DealStages from './DealStages';
import { stageIndex, type DsData } from '../lib/dealstages';

interface Prop { flag: 'none' | 'green' | 'yellow' | 'red'; id: string; street: string; unit: string | null; city: string; state: string; zip: string | null; apn: string | null; radar_id: string | null; county: string | null; owner_name: string | null; critical_note: string | null; data: Record<string, string> }
interface Opp { data: { uw?: Partial<UwInputs>; ds?: DsData } | null; id: string; label: string; type: string; outcome: string; stage: string; lost_reason: string | null; purchase_price: number | null; purchase_date: string | null; lead_source: string | null; source_detail: string | null; property_situation: string | null; deal_details: Record<string, string>; referrer_name: string | null; referral_fee: number | null; created_at: string }
interface OC { id: string; opportunity_id: string; role: string; name: string; company: string | null; phone: string | null; email: string | null; is_primary: boolean }
interface Note { id: string; body: string; note_type: string | null; created_at: string; author_id: string | null; pin: 'None' | 'Alert' | 'Critical'; notify_profile: string | null; opportunity_id: string | null }
interface Drive { id: string; name: string; drive_date: string; driven_by: string | null; crew_on_site: boolean; time_driven: string; notes: string | null; photos_url: string | null; doc_url: string | null; opportunity_id: string | null }
interface Doc { id: string; name: string; url: string; doc_type: string | null; note: string | null; created_at: string }

const STAGES = ['Comp-ARV', 'Verbal Negotiation', 'Inspection', 'Offer Submitted', 'Acquisition Escrow'];
const INFO: [string, string][] = [['beds', 'Beds'], ['baths', 'Baths'], ['sqft', 'Sq Ft'], ['lot', 'Lot Sq'], ['built', 'Built'], ['garage', 'Parking'], ['stories', 'Stories'], ['pool', 'Pool'], ['use', 'Use'],
  ['taxVal', 'Tax value'], ['taxYr', 'Tax year'], ['lastXfer', 'Last transfer'], ['xferAmt', 'Transfer amount'], ['legal', 'Legal description']];
const money = (n: number | null) => (n == null ? '—' : '$' + Math.round(n).toLocaleString('en-US'));
const when = (s: string) => new Date(s).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

export default function PropertyPage() {
  const { id } = useParams();
  const { profile } = useAuth();
  const [p, setP] = useState<Prop | null>(null);
  const [opps, setOpps] = useState<Opp[]>([]);
  const [ocs, setOcs] = useState<OC[]>([]);
  const [notes, setNotes] = useState<Note[]>([]);
  const [docs, setDocs] = useState<Doc[]>([]);
  const [drives, setDrives] = useState<Drive[]>([]);
  const [counties, setCounties] = useState<string[]>([]);
  const [lost, setLost] = useState<string[]>([]);
  const [docTypes, setDocTypes] = useState<string[]>([]);
  const [people, setPeople] = useState<Record<string, string>>({});
  const [vendors, setVendors] = useState<{ name: string; types: string[] }[]>([]);
  const [investors, setInvestors] = useState<string[]>([]);
  const [err, setErr] = useState('');
  const [edit, setEdit] = useState(false);
  const [f, setF] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    if (!id) return;
    const [a, b, c, d, g] = await Promise.all([
      supabase.from('properties').select('*').eq('id', id).maybeSingle(),
      supabase.from('opportunities').select('*').eq('property_id', id).order('created_at'),
      supabase.from('notes').select('*').eq('property_id', id).order('created_at', { ascending: false }),
      supabase.from('documents').select('*').eq('property_id', id).order('created_at', { ascending: false }),
      supabase.from('drive_logs').select('*').eq('property_id', id).order('drive_date', { ascending: false })
    ]);
    const e = a.error ?? b.error ?? c.error ?? d.error ?? g.error; if (e) setErr(e.message);
    setDrives((g.data ?? []) as Drive[]);
    setP((a.data as Prop | null) ?? null); setOpps((b.data ?? []) as Opp[]); setNotes((c.data ?? []) as Note[]); setDocs((d.data ?? []) as Doc[]);
    const ids = (b.data ?? []).map((o) => o.id as string);
    if (ids.length) { const r = await supabase.from('opportunity_contacts').select('*').in('opportunity_id', ids).order('sort'); setOcs((r.data ?? []) as OC[]); } else setOcs([]);
  }, [id]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    void supabase.from('list_items').select('kind,value').in('kind', ['county', 'lost_reason', 'document_type']).order('sort').then(({ data }) => {
      const by = (k: string) => (data ?? []).filter((i) => i.kind === k).map((i) => i.value as string);
      setCounties(by('county')); setLost(by('lost_reason')); setDocTypes(by('document_type'));
    });
    void supabase.from('accounts').select('name,types').order('name').then(({ data }) => setVendors((data ?? []) as { name: string; types: string[] }[]));
    void supabase.from('investors').select('name').order('name').then(({ data }) => setInvestors((data ?? []).map((x) => x.name as string)));
    void supabase.from('profiles').select('id,email,full_name').then(({ data }) => { const m: Record<string, string> = {}; (data ?? []).forEach((x) => { m[x.id as string] = displayName(x); }); setPeople(m); });
  }, []);

  if (!p) return <div className="stack"><Link to="/properties">← Properties</Link><p>{err || 'Loading…'}</p></div>;

  const startEdit = () => { setF({ street: p.street, unit: p.unit ?? '', city: p.city, zip: p.zip ?? '', apn: p.apn ?? '', county: p.county ?? '', owner_name: p.owner_name ?? '', ...Object.fromEntries(INFO.map(([k]) => [k, p.data?.[k] ?? ''])) }); setEdit(true); };
  async function save() {
    const { street, unit, city, zip, apn, county, owner_name, ...rest } = f;
    if (!street.trim() || !city.trim() || !county) { setErr('Street, city and county are required.'); return; }
    const { error } = await supabase.from('properties').update({ street: street.trim(), unit: unit || null, city: city.trim(), zip: zip || null, apn: apn || null, county, owner_name: owner_name || null, data: { ...p!.data, ...rest } }).eq('id', p!.id);
    setErr(error ? (error.message.includes('duplicate') ? 'Another property already has that address or APN.' : error.message) : '');
    if (!error) { setEdit(false); void load(); }
  }
  const op = async (fn: () => PromiseLike<{ error: { message: string } | null }>) => { const { error } = await fn(); setErr(error ? error.message : ''); void load(); };
  const addr = `${p.street}${p.unit ? ' ' + p.unit : ''}, ${p.city}, ${p.state} ${p.zip ?? ''}`;

  return (
    <div className="stack">
      <div className="hint"><Link to="/properties">Properties</Link> › {p.street}</div>
      <div className="row wrap"><h1>{addr}</h1><span className="tag">{p.county ?? 'No county'}</span><span className="grow" />
        {!edit ? <button className="btn" onClick={startEdit}>Edit</button> : <><button className="btn pri" onClick={() => void save()}>Save</button><button className="btn" onClick={() => setEdit(false)}>Cancel</button></>}
        <Link className="btn pri" to="/new-opportunity">+ New opportunity</Link></div>
      {err && <p className="err">{err}</p>}
      <div className="row wrap"><span className="hint">Flag</span>{(['none', 'green', 'yellow', 'red'] as const).map((c) => <button key={c} aria-label={`Flag ${c}`} title={c === 'none' ? 'No flag' : c} onClick={() => op(() => supabase.from('properties').update({ flag: c }).eq('id', p.id))} style={{ width: 22, height: 22, borderRadius: 999, cursor: 'pointer', border: p.flag === c ? '3px solid #1E3A8A' : '1px solid #98A2B3', background: c === 'none' ? '#fff' : c === 'green' ? '#2E9E5B' : c === 'yellow' ? '#E8B931' : '#D92D20' }} />)}</div>
      <QuickLinks notes={notes} docs={docs} drives={drives} people={people} profileId={profile?.id ?? null} propertyId={p.id} opps={opps} onAdd={(d) => op(() => supabase.from('drive_logs').insert({ property_id: p.id, ...d }))} />
      <PinnedBars notes={notes} people={people} onRemove={(nid) => op(() => supabase.from('notes').delete().eq('id', nid))} />

      <div className="card pad stack">
        <b>Property record</b>
        {!edit ? (
          <div className="form5">{[['APN', p.apn], ['Radar ID', p.radar_id], ['County', p.county], ['Owner of record', p.owner_name], ...INFO.map(([k, l]) => [l, p.data?.[k]])].map(([l, v]) => <div key={l as string}><span className="hint">{l}</span><div><b>{v || '—'}</b></div></div>)}</div>
        ) : (
          <div className="form5">
            <label>Street<input value={f.street} onChange={(e) => setF({ ...f, street: e.target.value })} /></label>
            <label>Unit<input value={f.unit} onChange={(e) => setF({ ...f, unit: e.target.value })} /></label>
            <label>City<input value={f.city} onChange={(e) => setF({ ...f, city: e.target.value })} /></label>
            <label>ZIP<input value={f.zip} onChange={(e) => setF({ ...f, zip: e.target.value })} /></label>
            <label>County<select value={f.county} onChange={(e) => setF({ ...f, county: e.target.value })}><option value="">Select</option>{counties.map((c) => <option key={c}>{c}</option>)}</select></label>
            <label>APN<input value={f.apn} onChange={(e) => setF({ ...f, apn: e.target.value })} /></label>
            <label>Owner of record<input value={f.owner_name} onChange={(e) => setF({ ...f, owner_name: e.target.value })} /></label>
            {INFO.map(([k, l]) => <label key={k}>{l}<input value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></label>)}
          </div>)}
      </div>

      <div className="stack">
        <b>Opportunities ({opps.length})</b>
        {!opps.length && <p className="hint">No opportunities yet. Use New opportunity to add one.</p>}
        {opps.map((o) => <OppCard key={o.id} o={o} contacts={ocs.filter((c) => c.opportunity_id === o.id)} lost={lost} owner={people[(o as unknown as { owner_id: string }).owner_id] ?? ''} shared={{ val: p.data?.val ?? '', rehab: p.data?.rehab ?? '' }}
          vendors={vendors} investors={investors} people={people} onDs={(v) => op(() => supabase.from('opportunities').update({ data: { ...(o.data ?? {}), ds: v } }).eq('id', o.id))}
          onUw={(v) => op(() => supabase.from('opportunities').update({ data: { ...(o.data ?? {}), uw: v } }).eq('id', o.id))}
          onShared={(v) => op(() => supabase.from('properties').update({ data: { ...p.data, val: v.val, rehab: v.rehab } }).eq('id', p.id))}
          onStage={(s) => op(() => supabase.from('opportunities').update({ stage: s }).eq('id', o.id))}
          onLost={(r) => op(() => supabase.rpc('mark_lost', { p_opportunity: o.id, p_reason: r }))}
          onBought={(price, date) => op(() => supabase.rpc('mark_purchased', { p_opportunity: o.id, p_price: price, p_date: date }))} />)}
      </div>

      <Notes notes={notes} people={people} opps={opps} onAdd={(n) => op(() => supabase.from('notes').insert({ property_id: p.id, author_id: profile?.id, ...n }))} onRemove={(nid) => op(() => supabase.from('notes').delete().eq('id', nid))} />
      <Docs docs={docs} types={docTypes} onAdd={(d) => op(() => supabase.from('documents').insert({ property_id: p.id, ...d }))} onDel={(did) => op(() => supabase.from('documents').delete().eq('id', did))} />
    </div>
  );
}

function OppCard({ o, contacts, lost, owner, shared, vendors, investors, people, onStage, onLost, onBought, onUw, onDs, onShared }: { vendors: { name: string; types: string[] }[]; investors: string[]; people: Record<string, string>; onDs: (v: DsData) => void; shared: { val: string; rehab: string }; onUw: (v: UwInputs) => void; onShared: (v: { val: string; rehab: string }) => void; o: Opp; contacts: OC[]; lost: string[]; owner: string; onStage: (s: string) => void; onLost: (r: string) => void; onBought: (price: number, date: string) => void }) {
  const [mode, setMode] = useState<'' | 'lost' | 'bought'>('');
  const [reason, setReason] = useState('');
  const [price, setPrice] = useState('');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const open = o.outcome === 'open';
  const det = Object.entries(o.deal_details ?? {});
  return (
    <div className="card pad stack" style={open ? undefined : { opacity: 0.75 }}>
      <div className="row wrap"><b>{o.label}</b><span className={'tag' + (open ? '' : ' st-' + (o.outcome === 'purchased' ? 'purchased' : 'lost'))}>{o.outcome}</span>
        {open && <select value={o.stage} onChange={(e) => onStage(e.target.value)}>{STAGES.map((s) => <option key={s}>{s}</option>)}</select>}
        <span className="grow" /><span className="hint">Created {when(o.created_at)}{owner ? ` by ${owner}` : ''}</span></div>
      <div className="row wrap hint"><span>Lead source: <b>{o.lead_source ?? '—'}</b>{o.source_detail ? ` (${o.source_detail})` : ''}</span>{o.property_situation && <span>· {o.property_situation}</span>}
        {o.referrer_name && <span>· Referred by {o.referrer_name}{o.referral_fee ? ` (${money(o.referral_fee)} fee)` : ''}</span>}</div>
      {det.length > 0 && <div className="row wrap hint">{det.map(([k, v]) => <span key={k}>{k.replace(/_/g, ' ')}: <b>{v}</b></span>)}</div>}
      {contacts.length > 0 && <table className="grid"><thead><tr><th>Role</th><th>Name</th><th>Company</th><th>Phone</th><th>Email</th></tr></thead><tbody>{contacts.map((c) => (
        <tr key={c.id}><td>{c.role}{c.is_primary && <span className="tag"> primary</span>}</td><td>{c.name}</td><td>{c.company}</td><td>{c.phone}</td><td>{c.email}</td></tr>))}</tbody></table>}
      {open && <Underwriting saved={o.data?.uw} val={shared.val} rehab={shared.rehab} onSaveOpp={onUw} onSaveShared={onShared} />}
      {o.outcome !== 'lost' && <DealStages saved={o.data?.ds} uw={o.data?.uw} shared={shared} cur={stageIndex(o.stage, o.outcome)} bought={o.outcome === 'open' ? null : { price: o.purchase_price, date: o.purchase_date }} vendors={vendors} investors={investors} people={people} onSave={onDs} onUseBid={(v) => onShared({ ...shared, rehab: v.replace(/[^0-9.,]/g, '') })} />}
      {o.outcome === 'lost' && <span className="hint">Lost reason: <b>{o.lost_reason}</b></span>}
      {(o.outcome === 'purchased' || o.outcome === 'rental') && <span className="hint">Purchased {money(o.purchase_price)} on {o.purchase_date}</span>}
      {open && mode === '' && <div className="row"><button className="btn pri" onClick={() => setMode('bought')}>Mark purchased</button><button className="btn" onClick={() => setMode('lost')}>Mark lost</button></div>}
      {mode === 'lost' && <div className="row wrap"><select value={reason} onChange={(e) => setReason(e.target.value)}><option value="">Lost reason</option>{lost.map((r) => <option key={r}>{r}</option>)}</select>
        <button className="btn pri" disabled={!reason} onClick={() => { onLost(reason); setMode(''); }}>Save</button><button className="btn" onClick={() => setMode('')}>Cancel</button></div>}
      {mode === 'bought' && <div className="row wrap"><input style={{ maxWidth: 160 }} placeholder="Purchase price" value={price} onChange={(e) => setPrice(e.target.value)} /><input style={{ maxWidth: 160 }} type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        <button className="btn pri" disabled={!Number(price.replace(/[^0-9.]/g, ''))} onClick={() => { onBought(Number(price.replace(/[^0-9.]/g, '')), date); setMode(''); }}>Save</button><button className="btn" onClick={() => setMode('')}>Cancel</button></div>}
    </div>);
}


function PinnedBars({ notes, people, onRemove }: { notes: Note[]; people: Record<string, string>; onRemove: (id: string) => void }) {
  const pinned = notes.filter((n) => n.pin !== 'None').sort((a, b) => (a.pin === b.pin ? (a.created_at < b.created_at ? 1 : -1) : a.pin === 'Critical' ? -1 : 1));
  if (!pinned.length) return null;
  return (<div className="stack">{pinned.map((n) => (
    <div key={n.id} className="row wrap" style={{ padding: '10px 14px', borderRadius: 10, ...(n.pin === 'Critical' ? { background: '#FEECEB', border: '1px solid #F1A9A3', color: '#7A1710' } : { background: '#FFF8E6', border: '1px solid #F4D58A', color: '#7A5200' }) }}>
      <b>{n.pin}</b><span>{n.body}</span><span className="grow" /><span className="hint">{when(n.created_at)}{n.author_id && people[n.author_id] ? ' · ' + people[n.author_id] : ''}</span>
      <button className="link" onClick={() => onRemove(n.id)}>Remove</button></div>))}</div>);
}

function Notes({ notes, people, opps, onAdd, onRemove }: { notes: Note[]; people: Record<string, string>; opps: Opp[]; onAdd: (n: { body: string; note_type: string; pin: string; notify_profile: string | null; opportunity_id: string | null }) => void; onRemove: (id: string) => void }) {
  const [f, setF] = useState({ body: '', note_type: 'Other', pin: 'None', notify: '', opp: '' });
  const send = () => { if (!f.body.trim()) return; onAdd({ body: f.body.trim(), note_type: f.note_type, pin: f.pin, notify_profile: f.pin === 'Alert' && f.notify ? f.notify : null, opportunity_id: f.opp || null }); setF({ ...f, body: '', pin: 'None', notify: '' }); };
  return (<div className="card pad stack"><b>Notes ({notes.length})</b>
    <div className="row wrap">
      <select value={f.note_type} onChange={(e) => setF({ ...f, note_type: e.target.value })}>{['Drive', 'Inspection', 'Walked', 'Other'].map((t) => <option key={t}>{t}</option>)}</select>
      <select value={f.pin} onChange={(e) => setF({ ...f, pin: e.target.value })}><option value="None">No pin</option><option value="Alert">Alert</option><option value="Critical">Critical</option></select>
      {f.pin === 'Alert' && <select value={f.notify} onChange={(e) => setF({ ...f, notify: e.target.value })}><option value="">Also alert (Manager is always included)</option>{Object.entries(people).map(([id, n]) => <option key={id} value={id}>{n}</option>)}</select>}
      {opps.length > 0 && <select value={f.opp} onChange={(e) => setF({ ...f, opp: e.target.value })}><option value="">Whole property</option>{opps.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}</select>}
    </div>
    <div className="row"><input placeholder="Add a note" value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} onKeyDown={(e) => { if (e.key === 'Enter') send(); }} /><button className="btn pri" disabled={!f.body.trim()} onClick={send}>Add</button></div>
    <span className="hint">Critical shows in a red bar at the top of the record until someone removes it. Alert shows in an amber bar and records who should be told. Emailing alerts is not switched on yet.</span>
    {notes.map((n) => <div key={n.id} className="row wrap" style={{ alignItems: 'flex-start' }}>
      <span className="hint" style={{ minWidth: 150 }}>{when(n.created_at)} · {n.author_id ? people[n.author_id] ?? '' : ''}</span>
      <span className="tag">{n.note_type ?? 'Other'}</span>{n.pin !== 'None' && <span className="tag" style={{ ...(n.pin === 'Critical' ? { background: '#FEECEB', color: '#7A1710' } : { background: '#FFF8E6', color: '#7A5200' }) }}>{n.pin}{n.pin === 'Alert' && n.notify_profile ? ' → ' + (people[n.notify_profile] ?? '') : ''}</span>}
      {n.opportunity_id && <span className="hint">{opps.find((o) => o.id === n.opportunity_id)?.label}</span>}
      <span style={{ flex: 1 }}>{n.body}</span><button className="link" onClick={() => onRemove(n.id)}>Remove</button></div>)}</div>);
}

function Docs({ docs, types, onAdd, onDel }: { docs: Doc[]; types: string[]; onAdd: (d: { name: string; url: string; doc_type: string | null }) => void; onDel: (id: string) => void }) {
  const [d, setD] = useState({ name: '', url: '', doc_type: 'Document' });
  const ok = d.name.trim() && /^https?:\/\//i.test(d.url.trim());
  return (<div className="card pad stack"><b>Documents and photo links ({docs.length})</b>
    <span className="hint">Paste a link to the file or photo folder. Choose the type Photo link for photos; those feed the Photo Links quick link.</span>
    <div className="row wrap"><input style={{ maxWidth: 220 }} placeholder="Name" value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} /><input style={{ maxWidth: 320 }} placeholder="https://…" value={d.url} onChange={(e) => setD({ ...d, url: e.target.value })} />
      <select value={d.doc_type} onChange={(e) => setD({ ...d, doc_type: e.target.value })}>{types.map((t) => <option key={t}>{t}</option>)}</select>
      <button className="btn pri" disabled={!ok} onClick={() => { onAdd({ name: d.name.trim(), url: d.url.trim(), doc_type: d.doc_type }); setD({ ...d, name: '', url: '' }); }}>Add</button></div>
    {docs.map((x) => <div key={x.id} className="row wrap"><span className="tag">{x.doc_type}</span><a href={x.url} target="_blank" rel="noreferrer">{x.name}</a><span className="grow" /><span className="hint">{when(x.created_at)}</span><button className="link" onClick={() => onDel(x.id)}>Remove</button></div>)}</div>);
}

type QL = '' | 'notes' | 'attach' | 'photos' | 'drives';
function QuickLinks({ notes, docs, drives, people, profileId, opps, onAdd }: { notes: Note[]; docs: Doc[]; drives: Drive[]; people: Record<string, string>; profileId: string | null; propertyId: string; opps: Opp[]; onAdd: (d: Record<string, unknown>) => void }) {
  const [pin, setPin] = useState<QL>('');
  const [hov, setHov] = useState<QL>('');
  const open: QL = pin || hov;
  const [form, setForm] = useState(false);
  const [d, setD] = useState({ drive_date: new Date().toISOString().slice(0, 10), driven_by: profileId ?? '', crew: '', time_driven: '', notes: '', photos_url: '', doc_url: '', opportunity_id: '' });
  const [msg, setMsg] = useState('');
  const attach = docs.filter((x) => x.doc_type !== 'Photo link');
  const photos = [...docs.filter((x) => x.doc_type === 'Photo link').map((x) => ({ k: x.id, name: x.name, url: x.url, from: 'Document' })), ...drives.filter((x) => x.photos_url).map((x) => ({ k: x.id, name: x.name, url: x.photos_url as string, from: 'Drive Log' }))];
  const tabs: [QL, string, number][] = [['notes', 'Notes', notes.length], ['attach', 'Attachments', attach.length], ['photos', 'Photo Links', photos.length], ['drives', 'Drive Log', drives.length]];
  function save() {
    if (!d.crew) { setMsg('Choose whether a crew was on site.'); return; }
    if (!d.time_driven.trim()) { setMsg('Enter the time driven.'); return; }
    if (d.photos_url && !/^https?:\/\//i.test(d.photos_url)) { setMsg('The photos link must start with http.'); return; }
    onAdd({ drive_date: d.drive_date, driven_by: d.driven_by || null, crew_on_site: d.crew === 'yes', time_driven: d.time_driven.trim(), notes: d.notes || null, photos_url: d.photos_url || null, doc_url: d.doc_url || null, opportunity_id: d.opportunity_id || null });
    setForm(false); setMsg(''); setD({ ...d, time_driven: '', notes: '', photos_url: '', doc_url: '', crew: '' });
  }
  return (<div className="card pad" style={{ position: 'relative' }} onMouseLeave={() => { if (!form) setHov(''); }}>
    <div className="row wrap"><b>Quick links</b>{tabs.map(([k, l, n]) => <button key={k} className={'chip' + (open === k ? ' on' : '')} onMouseEnter={() => setHov(k)} onClick={() => setPin(pin === k ? '' : k)}>{l} ({n})</button>)}
      {pin && <button className="link" onClick={() => { setPin(''); setHov(''); setForm(false); }}>× Close</button>}<span className="hint">{pin ? 'Pinned open' : 'Hover to preview, click to pin'}</span></div>
    {open && <div className="card pad stack" style={{ position: pin ? 'static' : 'absolute', left: 0, right: 0, top: '100%', zIndex: 20, marginTop: 0, boxShadow: '0 12px 32px rgba(16,24,40,.18)', maxHeight: 460, overflow: 'auto' }}>
    {open === 'notes' && <table className="grid"><thead><tr><th>Date</th><th>Type</th><th>Note</th></tr></thead><tbody>{notes.map((n) => <tr key={n.id}><td>{when(n.created_at)}</td><td>{n.note_type}{n.pin !== 'None' ? ' · ' + n.pin : ''}</td><td>{n.body}</td></tr>)}{!notes.length && <tr><td colSpan={3} className="hint">No notes.</td></tr>}</tbody></table>}
    {open === 'attach' && <table className="grid"><thead><tr><th>Name</th><th>Type</th><th>Added</th></tr></thead><tbody>{attach.map((x) => <tr key={x.id}><td><a href={x.url} target="_blank" rel="noreferrer">{x.name}</a></td><td>{x.doc_type}</td><td>{when(x.created_at)}</td></tr>)}{!attach.length && <tr><td colSpan={3} className="hint">No attachments.</td></tr>}</tbody></table>}
    {open === 'photos' && <table className="grid"><thead><tr><th>Name</th><th>From</th></tr></thead><tbody>{photos.map((x) => <tr key={x.k}><td><a href={x.url} target="_blank" rel="noreferrer">{x.name}</a></td><td>{x.from}</td></tr>)}{!photos.length && <tr><td colSpan={2} className="hint">No photo links.</td></tr>}</tbody></table>}
    {open === 'drives' && <div className="stack">
      <div className="row"><span className="hint">Every drive-by, with who drove, how long, and links to photos or documents.</span><span className="grow" /><button className="btn pri" onClick={() => { setPin('drives'); setForm(!form); }}>New Drive Log</button></div>
      {form && <div className="card pad stack">
        <div className="form5">
          <label>Date<input type="date" value={d.drive_date} onChange={(e) => setD({ ...d, drive_date: e.target.value })} /></label>
          <label>Driven by<select value={d.driven_by} onChange={(e) => setD({ ...d, driven_by: e.target.value })}><option value="">—</option>{Object.entries(people).map(([id, n]) => <option key={id} value={id}>{n}</option>)}</select></label>
          <label>Crew on site? (required)<select value={d.crew} onChange={(e) => setD({ ...d, crew: e.target.value })}><option value="">Choose</option><option value="yes">Yes</option><option value="no">No</option></select></label>
          <label>Time driven (required)<input placeholder="e.g. 20 min" value={d.time_driven} onChange={(e) => setD({ ...d, time_driven: e.target.value })} /></label>
          {opps.length > 0 && <label>Opportunity<select value={d.opportunity_id} onChange={(e) => setD({ ...d, opportunity_id: e.target.value })}><option value="">Whole property</option>{opps.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}</select></label>}
          <label>Link to photos<input placeholder="https://…" value={d.photos_url} onChange={(e) => setD({ ...d, photos_url: e.target.value })} /></label>
          <label>Link to document<input placeholder="https://…" value={d.doc_url} onChange={(e) => setD({ ...d, doc_url: e.target.value })} /></label>
        </div>
        <label>Notes<input value={d.notes} onChange={(e) => setD({ ...d, notes: e.target.value })} /></label>
        {msg && <span className="err">{msg}</span>}
        <div className="row"><button className="btn pri" onClick={save}>Save</button><button className="btn" onClick={() => setForm(false)}>Cancel</button></div>
      </div>}
      <table className="grid"><thead><tr><th>Drive</th><th>Date</th><th>Driven by</th><th>Crew</th><th>Time</th><th>Links</th><th>Notes</th></tr></thead><tbody>{drives.map((x) => (
        <tr key={x.id}><td>{x.name}</td><td>{x.drive_date}</td><td>{x.driven_by ? people[x.driven_by] ?? '' : ''}</td><td>{x.crew_on_site ? 'Yes' : 'No'}</td><td>{x.time_driven}</td>
          <td>{x.photos_url && <a href={x.photos_url} target="_blank" rel="noreferrer">Photos</a>} {x.doc_url && <a href={x.doc_url} target="_blank" rel="noreferrer">Document</a>}</td><td>{x.notes}</td></tr>))}
        {!drives.length && <tr><td colSpan={7} className="hint">No drive logs yet.</td></tr>}</tbody></table></div>}
  </div>}
  </div>);
}
