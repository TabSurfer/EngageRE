import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import { displayName } from '../lib/types';
import Underwriting from './Underwriting';
import { UW_DEFAULT, model, money as umoney, num, type UwInputs } from '../lib/underwriting';
import DealStages from './DealStages';
import { fmtDate, isIso } from '../lib/dates';
import DealTracker, { type Tracker } from './DealTracker';
import Messages from '../components/Messages';
import QuickContact from '../components/QuickContact';
import TitleData, { type DdInfo, type TitleInfo } from './TitleData';
import { stageIndex, type DsData } from '../lib/dealstages';
import '../property.css';

interface Prop { flag: 'none' | 'green' | 'yellow' | 'red'; id: string; street: string; unit: string | null; city: string; state: string; zip: string | null; apn: string | null; radar_id: string | null; county: string | null; owner_name: string | null; critical_note: string | null; access_notes: string | null; updated_at?: string; data: Record<string, string> }
interface Opp { data: { uw?: Partial<UwInputs>; ds?: DsData; dd?: DdInfo; trk?: Partial<Tracker> } | null; id: string; label: string; type: string; outcome: string; stage: string; lost_reason: string | null; purchase_price: number | null; purchase_date: string | null; lead_source: string | null; source_detail: string | null; property_situation: string | null; deal_details: Record<string, string>; referrer_name: string | null; referral_fee: number | null; created_at: string }
interface OC { id: string; opportunity_id: string; role: string; name: string; company: string | null; phone: string | null; email: string | null; is_primary: boolean }
interface Note { id: string; body: string; note_type: string | null; created_at: string; author_id: string | null; pin: 'None' | 'Alert' | 'Critical'; notify_profile: string | null; opportunity_id: string | null }
interface Drive { id: string; name: string; drive_date: string; driven_by: string | null; crew_on_site: boolean; time_driven: string; notes: string | null; photos_url: string | null; doc_url: string | null; opportunity_id: string | null }
interface Doc { id: string; name: string; url: string; doc_type: string | null; note: string | null; created_at: string }

const STAGES = ['Comp-ARV', 'Verbal Negotiation', 'Inspection', 'Offer Submitted', 'Acquisition Escrow'];
const INFO: [string, string][] = [['beds', 'Beds'], ['baths', 'Baths'], ['sqft', 'Sq Ft'], ['lot', 'Lot Sq'], ['built', 'Built'], ['garage', 'Parking'], ['stories', 'Stories'], ['pool', 'Pool'], ['use', 'Use'],
  ['ownerType', 'Owner type'], ['taxVal', 'Tax value'], ['taxYr', 'Tax year'], ['lastXfer', 'Last transfer'], ['xferAmt', 'Transfer amount'], ['legal', 'Legal description']];
const money = (n: number | null) => (n == null ? '—' : '$' + Math.round(n).toLocaleString('en-US'));
const when = (s: string) => new Date(s).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

const STATUS_OPTS: [string, string][] = [['open', 'Active'], ['purchased', 'Purchased'], ['rental', 'Purchased · Rental'], ['lost', 'Lost'], ['third_party', '3rd Party'], ['reverted', 'Reverted'], ['canceled', 'Canceled']];
const STATUS_LABEL: Record<string, string> = { purchased: 'Purchased', rental: 'Purchased · Rental', lost: 'Lost', third_party: '3rd Party', reverted: 'Reverted', canceled: 'Canceled' };
const FLAGS: Record<string, [string, string, string]> = { none: ['None', '#EEF1F6', '#98A2B3'], green: ['Green', '#E6F6EC', '#12A150'], yellow: ['Yellow', '#FFF6DB', '#E5A800'], red: ['Red', '#FEECEB', '#D92D20'] };
const mon = (v: string | undefined) => (num(v) > 0 ? umoney(num(v)) : '—');
const dash = (v: string | undefined | null) => (v && String(v).trim() ? v : '—');

function Photo({ url }: { url: string }) {
  const [bad, setBad] = useState(false);
  useEffect(() => setBad(false), [url]);
  return bad ? <a href={url} target="_blank" rel="noreferrer" style={{ textAlign: 'center' }}>Open photo link ↗<br /><span className="hint">This link is a folder or page, not an image file</span></a> : <img src={url} alt="Property" onError={() => setBad(true)} />;
}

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
  const [sel, setSel] = useState('');
  const [pop, setPop] = useState(false);
  const [pf, setPf] = useState({ flag: 'none', note: '', ch2: '', status: 'open', price: '', date: '', by: '', reason: '' });
  const [pmsg, setPmsg] = useState('');
  const [valEdit, setValEdit] = useState(false);
  const [vf, setVf] = useState<Record<string, string>>({});
  const [photoIx, setPhotoIx] = useState(0);
  const [tab, setTab] = useState<'notes' | 'docs' | 'drives'>('notes');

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

  const d = p.data ?? {};
  const cur = opps.find((o) => o.id === sel) ?? opps.find((o) => o.outcome === 'purchased' || o.outcome === 'rental') ?? opps.find((o) => o.outcome === 'open') ?? opps[opps.length - 1] ?? null;
  const uwIn = { ...UW_DEFAULT, ...(cur?.data?.uw ?? {}) };
  const M = model({ ...uwIn, val: d.val ?? '', rehab: d.rehab ?? '' });
  const maxOk = num(d.val) > 0 && Number.isFinite(M.max) && M.max > 0;
  const ask = num(uwIn.ask);
  const gap = maxOk && ask > 0 ? ask - M.max : NaN;
  const ds = cur?.data?.ds?.v ?? {};
  const pins = notes.filter((n) => n.pin !== 'None');
  const photoLinks = docs.filter((x) => x.doc_type === 'Photo link');
  const mainPhoto = photoLinks[Math.min(photoIx, Math.max(photoLinks.length - 1, 0))];
  const latestDrive = notes.find((n) => n.note_type === 'Drive');
  const flag = FLAGS[p.flag] ?? FLAGS.none;
  const stageLabel = cur ? (cur.outcome === 'open' ? cur.stage : STATUS_LABEL[cur.outcome] ?? cur.outcome) : '—';
  const shortLabel = (o: Opp) => o.label.length > 22 ? o.label.slice(0, 21) + '…' : o.label;

  const startEdit = () => { setF({ street: p.street, unit: p.unit ?? '', city: p.city, zip: p.zip ?? '', apn: p.apn ?? '', radar_id: p.radar_id ?? '', county: p.county ?? '', owner_name: p.owner_name ?? '', ...Object.fromEntries(INFO.map(([k]) => [k, d[k] ?? ''])) }); setEdit(true); };
  async function save() {
    const { street, unit, city, zip, apn, radar_id, county, owner_name, ...rest } = f;
    if (!street.trim() || !city.trim() || !county) { setErr('Street, city and county are required.'); return; }
    const { error } = await supabase.from('properties').update({ street: street.trim(), unit: unit || null, city: city.trim(), zip: zip || null, apn: apn || null, radar_id: radar_id || null, county, owner_name: owner_name || null, data: { ...p!.data, ...rest } }).eq('id', p!.id);
    setErr(error ? (error.message.includes('duplicate') ? 'Another property already has that address or APN.' : error.message) : '');
    if (!error) { setEdit(false); void load(); }
  }
  const friendly = (m: string) => m.includes('one_purchase_per_property') ? 'Another opportunity on this property is already marked purchased. Select it with the Showing buttons in Section 1, or reopen it first.' : m;
  const op = async (fn: () => PromiseLike<{ error: { message: string } | null }>) => { const { error } = await fn(); setErr(error ? friendly(error.message) : ''); void load(); };
  const openVal = () => { setVf({ compBy: d.compBy ?? '', compDate: d.compDate ?? '', rehab: d.rehab ?? '', val: d.val ?? '', occ: d.occ ?? '', zillow: d.zillow ?? '', pr: d.pr ?? '', crr: d.crr ?? '', listed: d.listed ?? 'No', listPrice: d.listPrice ?? '', dom: d.dom ?? '', access: p.access_notes ?? '', compNotes: d.compNotes ?? '' }); setValEdit(true); };
  const saveVal = async () => { const { access, ...rest } = vf; await op(() => supabase.from('properties').update({ access_notes: access || null, data: { ...p.data, ...rest } }).eq('id', p.id)); setValEdit(false); };
  const openPop = () => { setPmsg(''); setPf({ flag: p.flag, note: d.s1note ?? '', ch2: d.ch2 ?? '', status: cur?.outcome ?? 'open', price: '', date: new Date().toISOString().slice(0, 10), by: '', reason: '' }); setPop(true); };
  async function savePop() {
    const patch = { flag: pf.flag, data: { ...p!.data, s1note: pf.note, ch2: pf.ch2 } };
    const e1 = (await supabase.from('properties').update(patch).eq('id', p!.id)).error;
    if (e1) { setPmsg(e1.message); return; }
    if (cur && cur.outcome === 'open' && pf.status !== 'open') {
      const price = Number(pf.price.replace(/[^0-9.]/g, ''));
      const sold = { ...(cur.data ?? {}), sold: { price: pf.price, date: pf.date, by: pf.by } };
      let error: { message: string } | null = null;
      if (pf.status === 'purchased' || pf.status === 'rental') {
        if (!price || !pf.date) { setPmsg('Enter the purchase price and date to mark this purchased.'); return; }
        error = (await supabase.rpc('mark_purchased', { p_opportunity: cur.id, p_price: price, p_date: pf.date, p_rental: pf.status === 'rental' })).error;
        if (!error) await supabase.from('opportunities').update({ data: sold }).eq('id', cur.id);
      } else if (pf.status === 'lost') {
        if (!pf.reason) { setPmsg('Choose a lost reason.'); return; }
        error = (await supabase.rpc('mark_lost', { p_opportunity: cur.id, p_reason: pf.reason })).error;
      } else {
        if (pf.status === 'third_party' && !price) { setPmsg('Enter the sale price for a 3rd party sale.'); return; }
        error = (await supabase.from('opportunities').update({ outcome: pf.status, outcome_date: pf.date || new Date().toISOString().slice(0, 10), data: sold }).eq('id', cur.id)).error;
      }
      if (error) { setPmsg(friendly(error.message)); return; }
      if (pf.status === 'purchased' || pf.status === 'rental') setSel(cur.id);
    }
    setPop(false); void load();
  }
  const addr = `${p.street}${p.unit ? ' ' + p.unit : ''}, ${p.city}, ${p.state} ${p.zip ?? ''}`;
  const mapUrl = 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(addr);
  const vset = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setVf({ ...vf, [k]: e.target.value });
  const rowsL: [string, string | null | undefined][] = [['APN', p.apn], ['Radar ID', p.radar_id], ['County', p.county], ['Use', d.use], ['Stories', d.stories], ['Pool', d.pool]];
  const rowsR: [string, string | null | undefined][] = [['Owner of record', p.owner_name], ['Owner type', d.ownerType], ['Tax value', d.taxVal], ['Tax year', d.taxYr], ['Last transfer', isIso(d.lastXfer) ? fmtDate(d.lastXfer) : d.lastXfer], ['Transfer amount', d.xferAmt]];

  return (
    <div className="pp">
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '10px 18px' }}>
        <div className="hint" style={{ fontSize: 13 }}><Link to="/properties">Properties</Link> › <b style={{ color: '#0F172A' }}>{addr}</b></div>
        <span style={{ flex: 1 }} /><Link className="btn pri" to="/new-opportunity" style={{ display: 'inline-flex', alignItems: 'center', textDecoration: 'none' }}>+ New opportunity</Link>
      </div>
      {err && <p className="err" style={{ margin: 0 }}>{err}</p>}
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 384px', gap: 14, alignItems: 'start' }}>
      <div className="pp">

      {/* SECTION 1: status flag, special notes, opportunity selector, summary bar */}
      <div className="sec" style={{ position: 'relative', zIndex: 8 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px 20px', padding: '10px 16px', borderBottom: '1px solid #E1E6F0' }}>
          <span className="no">1</span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}><span className="lbl">Status flag</span><span className="tagx" style={{ background: flag[1], color: '#0F172A', fontSize: 12, padding: '4px 11px' }}><span style={{ width: 8, height: 8, borderRadius: '50%', background: flag[2] }} />{flag[0]}</span></div>
          {p.updated_at && <div style={{ fontSize: 13, color: '#556070' }}>Last updated <b style={{ color: '#0F172A' }}>{when(p.updated_at)}</b></div>}
          <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 8, flex: '1 1 240px', minWidth: 0 }}><span className="lbl">Special notes</span>
            {d.s1note && <span className="tagx" style={{ background: '#EEF1F6' }}>{d.s1note}</span>}
            {pins.map((n) => <span key={n.id} className="tagx" style={n.pin === 'Critical' ? { background: '#FEECEB', color: '#7A1710', border: '1px solid #F6B8B3' } : { background: '#FFF8E6', color: '#7A5200', border: '1px solid #F4D58A' }}>⚠ {n.body.length > 60 ? n.body.slice(0, 59) + '…' : n.body}</span>)}
            {!pins.length && !d.s1note && <span style={{ fontSize: 13, color: '#667085' }}>None pinned</span>}</div>
          {opps.length > 0 && <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}><span className="lbl">Showing</span><div className="seg">{opps.map((o) => <button key={o.id} className={cur?.id === o.id ? 'on' : ''} onClick={() => setSel(o.id)}>{shortLabel(o)}</button>)}</div></div>}
          <button className="bt" onClick={openPop}>Edit</button>
        </div>
        <div className="sumbar" role="group" aria-label="Property summary">
          <div className="sc" style={{ background: '#D5E1FA' }}><span>Max offer</span><span style={{ color: '#1E3A8A' }}>{maxOk ? umoney(M.max) : '—'}</span></div>
          <div className="sc"><span>Ask</span><span>{ask > 0 ? umoney(ask) : '—'}</span></div>
          <div className="sc"><span>Offer</span><span>{mon(ds.oAmt)}</span></div>
          <div className="sc"><span>Occ</span><span>{dash(d.occ)}</span></div>
          <div className="sc"><span>Comp value</span><span>{mon(d.val)}</span></div>
          <div className="sc"><span>Est. rehab</span><span>{mon(d.rehab)}</span></div>
          <div className="sc"><span>County</span><span>{dash(p.county)}</span></div>
          <div className="sc"><span>Lead source</span><span>{dash(cur?.lead_source)}</span></div>
          <div className="sc"><span>CH2</span><span>{dash(d.ch2)}</span></div>
          <div className="sc"><span>Property status</span><span><b>{stageLabel}</b></span></div>
          <div className="sc"><span>Map</span><a href={mapUrl} target="_blank" rel="noreferrer" aria-label="Open in Google Maps" style={{ display: 'flex', height: 22, alignItems: 'center' }}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#1E3A8A" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z" /><circle cx="12" cy="10" r="2.5" /></svg></a></div>
        </div>
        {pins.filter((n) => n.pin === 'Critical' || n.pin === 'Alert').length > 0 && <div style={{ padding: '10px 16px' }}><PinnedBars notes={notes} people={people} onRemove={(nid) => op(() => supabase.from('notes').delete().eq('id', nid))} /></div>}
      </div>

      {pop && <div className="modal" onClick={() => setPop(false)}><div style={{ width: 'min(600px, 100%)', minWidth: 0 }} onClick={(e) => e.stopPropagation()}>
        <div className="mh"><b style={{ fontSize: 15 }}>{addr}</b>{cur && <span className="tagx" style={{ background: '#E6ECFA', color: '#1D4ED8' }}>{cur.label}</span>}<span style={{ flex: 1 }} /><button onClick={() => setPop(false)} aria-label="Close" style={{ border: 'none', background: 'none', color: '#fff', fontSize: 20, cursor: 'pointer' }}>×</button></div>
        <div className="mb">
          <div className="fld"><span className="lbl">Status flag</span><div className="seg" style={{ alignSelf: 'flex-start' }}>{(['none', 'green', 'yellow', 'red'] as const).map((c) => <button key={c} className={pf.flag === c ? 'on' : ''} onClick={() => setPf({ ...pf, flag: c })}><span style={{ display: 'inline-block', width: 9, height: 9, borderRadius: '50%', background: FLAGS[c][2], marginRight: 6 }} />{FLAGS[c][0]}</button>)}</div></div>
          <label>Special notes<input className="in" value={pf.note} onChange={(e) => setPf({ ...pf, note: e.target.value })} /><span className="hint" style={{ textTransform: 'none', letterSpacing: 0, fontWeight: 400 }}>A note for this section only. It is separate from the notes in Section 6.</span></label>
          <label style={{ maxWidth: 240 }}>CH2<input className="in" value={pf.ch2} onChange={(e) => setPf({ ...pf, ch2: e.target.value })} /></label>
          {cur ? <>
            <label>Property status · {cur.label}
              {cur.outcome === 'open' || cur.outcome === pf.status ? null : null}
              <select className="in" style={{ maxWidth: 260 }} value={pf.status} onChange={(e) => setPf({ ...pf, status: e.target.value })} disabled={cur.outcome !== 'open'}>
                {cur.outcome !== 'open' && <option value={cur.outcome}>{STATUS_LABEL[cur.outcome] ?? cur.outcome}</option>}
                {cur.outcome === 'open' && STATUS_OPTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
            {cur.outcome !== 'open' && <button className="bt" disabled={profile?.role !== 'manager'} title={profile?.role !== 'manager' ? 'Managers only' : ''} onClick={async () => { if (!window.confirm('Reopen this opportunity? A purchase will be undone and its rehab removed. This is blocked once a listing or rehab payments exist.')) return; const { error } = await supabase.rpc('reopen_opportunity', { p_opportunity: cur.id }); if (error) { setPmsg(error.message); return; } setPop(false); setSel(cur.id); void load(); }}>Reopen opportunity</button>}
            <span className="hint">{cur.outcome !== 'open' ? 'This opportunity is closed. A manager can reopen it, which undoes a purchase and removes its rehab (blocked once a listing or rehab payments exist).' : 'Purchased is normally set once the offer reaches Acquisition Escrow. Lost, 3rd Party, Reverted and Canceled end this opportunity.'}</span>
            {cur.outcome === 'open' && pf.status === 'lost' && <label>Lost reason<select className="in" style={{ maxWidth: 260 }} value={pf.reason} onChange={(e) => setPf({ ...pf, reason: e.target.value })}><option value="">Choose</option>{lost.map((r) => <option key={r}>{r}</option>)}</select></label>}
            {cur.outcome === 'open' && ['purchased', 'rental', 'third_party'].includes(pf.status) && <div className="fgrid">
              <label>{pf.status === 'third_party' ? 'Sale price' : 'Purchase price'}<input className="in" value={pf.price} onChange={(e) => setPf({ ...pf, price: e.target.value })} /></label>
              <label>{pf.status === 'third_party' ? 'Sale date' : 'Purchase date'}<input className="in" type="date" value={pf.date} onChange={(e) => setPf({ ...pf, date: e.target.value })} /></label>
              <label style={{ gridColumn: 'span 2' }}>{pf.status === 'third_party' ? '3rd party buyer' : 'Bought by'}<input className="in" value={pf.by} onChange={(e) => setPf({ ...pf, by: e.target.value })} /></label></div>}
          </> : <span className="hint">Add an opportunity to set a property status.</span>}
          {pmsg && <span className="err">{pmsg}</span>}
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}><button className="bt" onClick={() => setPop(false)}>Cancel</button><button className="bt pri" onClick={() => void savePop()}>Save</button></div>
        </div></div></div>}

      <QuickLinks notes={notes} docs={docs} drives={drives} people={people} profileId={profile?.id ?? null} propertyId={p.id} opps={opps} onAdd={(x) => op(() => supabase.from('drive_logs').insert({ property_id: p.id, ...x }))} />

      {/* SECTIONS 2 and 5: property profile (left) and valuation and bid (right) */}
      <div className="sec" style={{ overflow: 'visible' }}><div className="split">
        <div className="l">
          <div className="sech" style={{ borderRadius: '12px 0 0 0' }}><span className="no">2</span><b>Property profile</b><span style={{ flex: 1 }} />
            {!edit ? <button className="bt" onClick={startEdit}>Edit</button> : <><button className="bt" onClick={() => setEdit(false)}>Cancel</button><button className="bt pri" onClick={() => void save()}>Save</button></>}</div>
          <div className="sbody">
            <div style={{ fontSize: 13, fontWeight: 600 }}>{addr}</div>
            {!edit ? <>
              <div className="photo">{mainPhoto ? <Photo url={mainPhoto.url} /> : <div style={{ textAlign: 'center' }}>No photos yet<br /><span className="hint">Add photo links in Section 6 · Documents (type: Photo link)</span></div>}</div>
              {photoLinks.length > 1 && <div className="thumbs">{photoLinks.map((x, i) => <button key={x.id} className={i === photoIx ? 'on' : ''} onClick={() => setPhotoIx(i)} aria-label={x.name}><img src={x.url} alt={x.name} onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }} /></button>)}</div>}
              <div style={{ display: 'flex', gap: 10 }}>{[['Built', d.built], ['Beds', d.beds], ['Baths', d.baths], ['Sq Ft', d.sqft], ['Lot Sq', d.lot], ['Parking', d.garage]].map(([l, v]) => <div key={l} className="tile"><span className="lbl">{l}</span><b>{dash(v)}</b></div>)}</div>
              <div className="two"><div>{rowsL.map(([k, v]) => <div key={k} className="pk"><span className="k">{k}</span><span className="v">{dash(v)}</span></div>)}</div>
                <div>{rowsR.map(([k, v]) => <div key={k} className="pk"><span className="k">{k}</span><span className="v">{dash(v)}</span></div>)}</div></div>
              <div style={{ fontSize: 12, color: '#556070', lineHeight: 1.5 }}><b style={{ color: '#344054' }}>Legal</b> &nbsp;{dash(d.legal)}</div>
            </> : <div className="fgrid">
              <label>Street<input className="in" value={f.street} onChange={(e) => setF({ ...f, street: e.target.value })} /></label>
              <label>Unit<input className="in" value={f.unit} onChange={(e) => setF({ ...f, unit: e.target.value })} /></label>
              <label>City<input className="in" value={f.city} onChange={(e) => setF({ ...f, city: e.target.value })} /></label>
              <label>ZIP<input className="in" value={f.zip} onChange={(e) => setF({ ...f, zip: e.target.value })} /></label>
              <label>County<select className="in" value={f.county} onChange={(e) => setF({ ...f, county: e.target.value })}><option value="">Select</option>{counties.map((c) => <option key={c}>{c}</option>)}</select></label>
              <label>APN<input className="in" value={f.apn} onChange={(e) => setF({ ...f, apn: e.target.value })} /></label>
              <label>Radar ID<input className="in" value={f.radar_id} onChange={(e) => setF({ ...f, radar_id: e.target.value })} /></label>
              <label>Owner of record<input className="in" value={f.owner_name} onChange={(e) => setF({ ...f, owner_name: e.target.value })} /></label>
              {INFO.filter(([k]) => k !== 'legal').map(([k, l]) => <label key={k}>{l}<input className="in" type={k === 'lastXfer' ? 'date' : 'text'} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></label>)}
              <label style={{ gridColumn: 'span 2' }}>Legal description<textarea className="in" rows={2} value={f.legal} onChange={(e) => setF({ ...f, legal: e.target.value })} /></label>
            </div>}
          </div>
        </div>
        <div className="r">
          <div className="sech" style={{ borderRadius: '0 12px 0 0' }}><span className="no">5</span><b>Valuation and bid</b><span style={{ flex: 1 }} /><button className="bt" onClick={openVal}>Edit</button></div>
          <div className="sbody">
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                <div className="kv g"><span className="lbl">Est. value</span><b>{mon(d.val)}</b></div>
                <div className="kv a"><span className="lbl">Est. rehab</span><b>{mon(d.rehab)}</b></div>
                <div className="kv"><span className="lbl">Occupancy</span><b>{dash(d.occ)}</b></div>
                <div className="kv"><span className="lbl">Listed</span><b>{d.listed === 'Yes' ? <>{mon(d.listPrice)} <span className="s" style={{ fontWeight: 500 }}>DOM {dash(d.dom)}</span></> : 'No'}</b></div>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 18px', fontSize: 12, color: '#556070' }}><span>Zillow {mon(d.zillow)}</span><span>PR Est. value {mon(d.pr)}</span><span>CRR Est. value {mon(d.crr)}</span></div>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}><span className="lbl">Drive notes · {latestDrive ? `${when(latestDrive.created_at)} · ${latestDrive.author_id ? people[latestDrive.author_id] ?? '' : ''}` : '—'}</span>
              <div style={{ fontSize: 13, lineHeight: 1.5, color: '#1F2937' }}>{latestDrive ? latestDrive.body : 'Add a drive note under Notes in Section 6.'}</div></div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}><span className="lbl">Comp notes{d.compBy ? ` · ${d.compBy}` : ''}{d.compDate ? ` · ${d.compDate}` : ''}</span>
              <div style={{ height: 150, overflow: 'auto', padding: '10px 12px', fontSize: 13, lineHeight: 1.55, whiteSpace: 'pre-wrap', color: '#1F2937', border: '1px solid #CBD3E1', borderRadius: 10, background: '#fff' }}>{d.compNotes || <span className="hint">No comp notes yet. Use Edit to add them.</span>}</div></div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}><span className="lbl">Opportunities</span>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>{opps.map((o) => <button key={o.id} className={'ochip' + (cur?.id === o.id ? ' on' : '')} onClick={() => setSel(o.id)}><b>{o.label}</b><span>{o.outcome === 'open' ? o.stage : o.outcome}</span></button>)}
                {!opps.length && <span className="hint">None yet. Use + New opportunity.</span>}</div></div>
            {cur && cur.outcome === 'open' && <div className="box">
              <div className="pk hlg"><span className="k">Max offer · {cur.label}</span><span className="v">{maxOk ? umoney(M.max) : 'Enter est. value'}</span></div>
              <span className="hint">{maxOk ? `Reaches ${num(uwIn.ret)}% on the offer after every cost, ${num(uwIn.months) || 0} month hold.` : 'Set est. value, rehab and months to hold in ARV & Underwriting below.'}</span>
              {ask > 0 && maxOk && <span style={{ fontSize: 12.5, color: '#344054' }}><b>{gap > 0 ? `Ask is ${umoney(gap)} over the max offer.` : `Ask is ${umoney(-gap)} under the max offer.`}</b></span>}</div>}
            <div style={{ textAlign: 'center' }}><button className="link" onClick={() => document.getElementById('sec5')?.scrollIntoView({ behavior: 'smooth' })}>↓ See ARV &amp; Underwriting below</button></div>
          </div>
        </div>
      </div></div>

      {valEdit && <div className="modal" onClick={() => setValEdit(false)}><div onClick={(e) => e.stopPropagation()}>
        <div className="mh"><b style={{ fontSize: 15 }}>{addr}</b><span style={{ fontSize: 12, opacity: 0.85 }}>Comp Notes &amp; ARV</span><span style={{ flex: 1 }} /><button onClick={() => setValEdit(false)} aria-label="Close" style={{ border: 'none', background: 'none', color: '#fff', fontSize: 20, cursor: 'pointer' }}>×</button></div>
        <div className="mb">
          <div className="form5" style={{ gridTemplateColumns: 'repeat(5,minmax(0,1fr))' }}>
            <label>Comped by<input className="in" value={vf.compBy} onChange={vset('compBy')} /></label>
            <label>Date<input className="in" type="date" value={vf.compDate} onChange={vset('compDate')} /></label>
            <label>Est. rehab<input className="in" value={vf.rehab} onChange={vset('rehab')} /></label>
            <label>Est. value<input className="in" value={vf.val} onChange={vset('val')} /></label>
            <label>Occupancy<select className="in" value={vf.occ} onChange={vset('occ')}><option value="">—</option><option>Occupied</option><option>Vacant</option><option>Unknown</option></select></label>
          </div>
          <div className="form5" style={{ gridTemplateColumns: 'repeat(5,minmax(0,1fr))' }}>
            <label>Zillow<input className="in" value={vf.zillow} onChange={vset('zillow')} /></label>
            <label>PR Est. value<input className="in" value={vf.pr} onChange={vset('pr')} /></label>
            <label>CRR Est. value<input className="in" value={vf.crr} onChange={vset('crr')} /></label>
            <label>Listed<select className="in" value={vf.listed} onChange={vset('listed')}><option>No</option><option>Yes</option></select></label>
            <label>List price · DOM<span style={{ display: 'flex', gap: 6 }}><input className="in" value={vf.listPrice} onChange={vset('listPrice')} placeholder="Price" /><input className="in" style={{ maxWidth: 70 }} value={vf.dom} onChange={vset('dom')} placeholder="DOM" /></span></label>
          </div>
          <label>Access notes<input className="in" value={vf.access} onChange={vset('access')} placeholder="Access codes, gate codes, etc." /></label>
          <label>Comp notes<textarea className="in" rows={8} value={vf.compNotes} onChange={vset('compNotes')} /></label>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}><button className="bt" onClick={() => setValEdit(false)}>Cancel</button><button className="bt pri" onClick={() => void saveVal()}>Save</button></div>
        </div></div></div>}

      {/* SECTION 3: opportunity and contacts */}
      {cur ? <OppSection o={cur} contacts={ocs.filter((c) => c.opportunity_id === cur.id)} lost={lost} owner={people[(cur as unknown as { owner_id: string }).owner_id] ?? ''}
          onLost={(r) => op(() => supabase.rpc('mark_lost', { p_opportunity: cur.id, p_reason: r }))}
          onBought={(price, date) => { setSel(cur.id); void op(() => supabase.rpc('mark_purchased', { p_opportunity: cur.id, p_price: price, p_date: date })); }} reload={() => void load()} />
        : <div className="sec"><div className="sech"><span className="no">3</span><b>Opportunity &amp; contacts</b></div><div className="sbody"><span className="hint">No opportunities on this property yet. Use + New opportunity.</span></div></div>}

      {/* SECTION 4: title data (property) and deeds, insurance, utilities, HOA (this opportunity) */}
      <TitleData title={(p.data as unknown as { title?: TitleInfo }).title} dd={cur?.data?.dd} ddLabel={cur?.label ?? 'No opportunity'}
        onSaveTitle={(t) => op(() => supabase.from('properties').update({ data: { ...p.data, title: t } }).eq('id', p.id))}
        onSaveDd={(v) => cur ? op(() => supabase.from('opportunities').update({ data: { ...(cur.data ?? {}), dd: v } }).eq('id', cur.id)) : undefined} />

      {/* SECTION 5: ARV and underwriting, then the deal stages */}
      {cur && cur.outcome !== 'lost' && <div className="sec" id="sec5">
        <div className="sech"><span className="no">5</span><b>ARV &amp; Underwriting</b><span className="tagx op">This opportunity</span><span className="tagx sh">{cur.label}</span></div>
        <div className="sbody">
          <StageBar stage={cur.stage} outcome={cur.outcome} onStage={(st) => op(() => supabase.from('opportunities').update({ stage: st, data: { ...(cur.data ?? {}), stageAt: new Date().toISOString() } }).eq('id', cur.id))} />
          {<Underwriting saved={cur.data?.uw} val={d.val ?? ''} rehab={d.rehab ?? ''}
            onSaveOpp={(v) => op(() => supabase.from('opportunities').update({ data: { ...(cur.data ?? {}), uw: v } }).eq('id', cur.id))}
            onSaveShared={(v) => op(() => supabase.from('properties').update({ data: { ...p.data, val: v.val, rehab: v.rehab } }).eq('id', p.id))} />}
          <DealStages saved={cur.data?.ds} uw={cur.data?.uw} shared={{ val: d.val ?? '', rehab: d.rehab ?? '' }} cur={stageIndex(cur.stage, cur.outcome)}
            bought={cur.outcome === 'open' ? null : { price: cur.purchase_price, date: cur.purchase_date }} vendors={vendors} investors={investors}
            onSave={(v) => op(() => supabase.from('opportunities').update({ data: { ...(cur.data ?? {}), ds: v } }).eq('id', cur.id))}
            onUseBid={(v) => op(() => supabase.from('properties').update({ data: { ...p.data, rehab: v.replace(/[^0-9.,]/g, '') } }).eq('id', p.id))} />
        </div></div>}

      {/* SECTION 6: activity and records */}
      <div className="sec">
        <div className="sech" style={{ paddingBottom: 0, borderBottom: 'none' }}><span className="no">6</span><b>Activity &amp; records</b></div>
        <div style={{ display: 'flex', gap: 2, borderBottom: '1px solid #DDE3EE', padding: '0 12px' }}>
          {([['notes', `Notes (${notes.length})`], ['docs', `Documents & photo links (${docs.length})`], ['drives', `Drive Log (${drives.length})`]] as const).map(([k, l]) => <button key={k} className={'stab' + (tab === k ? ' on' : '')} onClick={() => setTab(k)}>{l}</button>)}</div>
        <div className="sbody">
          {tab === 'notes' && <Notes notes={notes} people={people} opps={opps} onAdd={(n) => op(() => supabase.from('notes').insert({ property_id: p.id, author_id: profile?.id, ...n }))} onRemove={(nid) => op(() => supabase.from('notes').delete().eq('id', nid))} />}
          {tab === 'docs' && <Docs docs={docs} types={docTypes} onAdd={(x) => op(() => supabase.from('documents').insert({ property_id: p.id, ...x }))} onDel={(did) => op(() => supabase.from('documents').delete().eq('id', did))} />}
          {tab === 'drives' && <DriveLogPanel drives={drives} people={people} profileId={profile?.id ?? null} opps={opps} onAdd={(x) => op(() => supabase.from('drive_logs').insert({ property_id: p.id, ...x }))} />}
        </div>
      </div>

      {/* SECTION 7: deal tracker */}
      {cur && cur.outcome !== 'lost' && <DealTracker label={cur.label} outcome={cur.outcome} price={cur.purchase_price} date={cur.purchase_date} county={p.county ?? ''} investors={investors} ds={cur.data?.ds} uw={cur.data?.uw} shared={{ val: d.val ?? '', rehab: d.rehab ?? '' }} saved={cur.data?.trk}
        onSave={(v, pr, dt) => op(() => supabase.from('opportunities').update({ data: { ...(cur.data ?? {}), trk: v }, ...(cur.outcome === 'purchased' || cur.outcome === 'rental' ? { purchase_price: pr, purchase_date: dt } : {}) }).eq('id', cur.id))} />}
      </div>
      <div className="pp" style={{ position: 'sticky', top: 12 }}><Messages propertyId={p.id} people={people} profileId={profile?.id ?? null} /></div>
      </div>
    </div>
  );
}

function StageBar({ stage, outcome, onStage }: { stage: string; outcome: string; onStage: (s: string) => void }) {
  const idx = stageIndex(stage, outcome), open = outcome === 'open';
  const steps = [...STAGES, outcome === 'rental' ? 'Purchased · Rental' : 'Purchased'];
  return (<div className="row wrap" style={{ gap: 6 }}><span className="lbl">Stage</span>
    {steps.map((t, i) => { const done = i < idx || (i === 5 && idx === 5), cur = i === idx && i < 5; return (
      <button key={t} disabled={!open || i === 5} onClick={() => onStage(t)} className="chip" style={{ cursor: open && i < 5 ? 'pointer' : 'default', ...(done ? { background: '#E6F6EC', borderColor: '#AEDDC0', color: '#0B6B3A' } : cur ? { background: '#1D4ED8', borderColor: '#1D4ED8', color: '#fff' } : {}) }}>
        {done ? '✓ ' : <span style={{ opacity: .7 }}>{i + 1} </span>}{t}</button>); })}</div>);
}

const ROLES = ['Listing agent', 'Agent', 'Brokerage / broker', 'Owner of record', 'Co-owner / spouse', 'Representative (POA / attorney)', 'Heir / executor', 'REO asset manager', 'Wholesaler', 'Referrer (fee payee)', 'Property manager', 'Tenant', 'Other'];
type CD = { id?: string; role: string; name: string; company: string; phone: string; email: string; is_primary: boolean; contact_id?: string | null };
function OppSection({ o, contacts, lost, owner, onLost, onBought, reload }: { o: Opp; contacts: OC[]; lost: string[]; owner: string; onLost: (r: string) => void; onBought: (price: number, date: string) => void; reload: () => void }) {
  const [mode, setMode] = useState<'' | 'lost' | 'bought'>('');
  const [reason, setReason] = useState(''); const [price, setPrice] = useState(''); const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [openS, setOpenS] = useState(true); const [edit, setEdit] = useState(false); const [err, setErr] = useState('');
  const [f, setF] = useState<Record<string, string>>({}); const [dd2, setDd2] = useState<Record<string, string>>({}); const [cs, setCs] = useState<CD[]>([]); const [crm, setCrm] = useState<{ id: string; name: string; phone: string | null; email: string | null; account_id: string | null; kinds: string[] }[]>([]);
  const [accts, setAccts] = useState<Record<string, string>>({}); const [leads, setLeads] = useState<string[]>([]); const [qc, setQc] = useState<number | null>(null);
  const open = o.outcome === 'open';
  const det = Object.entries(o.deal_details ?? {});
  const primary = contacts.find((c) => c.is_primary) ?? contacts[0];
  useEffect(() => {
    void supabase.from('contacts').select('id,name,phone,email,account_id,kinds').order('name').then(({ data }) => setCrm((data ?? []) as never));
    void supabase.from('accounts').select('id,name').then(({ data }) => { const m: Record<string, string> = {}; (data ?? []).forEach((a) => { m[a.id as string] = a.name as string; }); setAccts(m); });
    void supabase.from('list_items').select('value').eq('kind', 'lead_source').order('sort').then(({ data }) => setLeads((data ?? []).map((x) => x.value as string)));
  }, []);
  const startEdit = () => {
    setF({ lead_source: o.lead_source ?? '', source_detail: o.source_detail ?? '', property_situation: o.property_situation ?? '', referrer_name: o.referrer_name ?? '', referral_fee: o.referral_fee ? String(o.referral_fee) : '' });
    setDd2({ ...(o.deal_details ?? {}) }); setCs(contacts.map((c) => ({ id: c.id, role: c.role, name: c.name, company: c.company ?? '', phone: c.phone ?? '', email: c.email ?? '', is_primary: c.is_primary, contact_id: (c as unknown as { contact_id?: string | null }).contact_id ?? null }))); setErr(''); setEdit(true); setOpenS(true);
  };
  const save = async () => {
    if (cs.some((c) => !c.name.trim())) { setErr('Every contact needs a name.'); return; }
    const r1 = await supabase.from('opportunities').update({ lead_source: f.lead_source || null, source_detail: f.source_detail || null, property_situation: f.property_situation || null, referrer_name: f.referrer_name || null, referral_fee: f.referral_fee ? Number(f.referral_fee.replace(/[^0-9.]/g, '')) || null : null, deal_details: dd2 }).eq('id', o.id);
    if (r1.error) { setErr(r1.error.message); return; }
    const keep = new Set(cs.filter((c) => c.id).map((c) => c.id!));
    for (const c of contacts) if (!keep.has(c.id)) await supabase.from('opportunity_contacts').delete().eq('id', c.id);
    await supabase.from('opportunity_contacts').update({ is_primary: false }).eq('opportunity_id', o.id);
    let i = 0;
    for (const c of cs) {
      const row = { opportunity_id: o.id, role: c.role, name: c.name.trim(), company: c.company || null, phone: c.phone || null, email: c.email || null, is_primary: c.is_primary, contact_id: c.contact_id ?? null, sort: i++ };
      const r = c.id ? await supabase.from('opportunity_contacts').update(row).eq('id', c.id) : await supabase.from('opportunity_contacts').insert(row);
      if (r.error) { setErr(r.error.message); return; }
    }
    setEdit(false); setErr(''); reload();
  };
  const upd = (i: number, patch: Partial<CD>) => setCs(cs.map((c, j) => (j === i ? { ...c, ...patch } : patch.is_primary ? { ...c, is_primary: false } : c)));
  const pick = (i: number, cid: string) => { const c = crm.find((x) => x.id === cid); if (c) upd(i, { name: c.name, phone: c.phone ?? '', email: c.email ?? '', company: c.account_id ? accts[c.account_id] ?? '' : '', contact_id: c.id }); };
  const sel = (k: string, label: string, opts?: string[]) => <label>{label}{opts ? <select value={f[k] ?? ''} onChange={(e) => setF({ ...f, [k]: e.target.value })}><option value="">—</option>{opts.map((x) => <option key={x}>{x}</option>)}</select> : <input className="in" value={f[k] ?? ''} onChange={(e) => setF({ ...f, [k]: e.target.value })} />}</label>;
  return (
    <div className="sec">
      <div className="sech" style={{ padding: '7px 14px' }}><span className="no">3</span><b>Opportunity &amp; contacts</b><span className="tagx op">This opportunity</span><span className="tagx sh">{o.label}</span>
        <span className={'tagx'} style={o.outcome === 'lost' ? { background: '#FEECEB', color: '#7A1710' } : o.outcome === 'open' ? undefined : { background: '#E6F6EC', color: '#0B6B3A' }}>{o.outcome}</span>
        {primary && <><span style={{ fontSize: 12 }}><span className="k">{primary.role}:</span> <b>{primary.name}</b></span>{primary.phone && <span style={{ fontSize: 12 }}><span className="k">Phone:</span> <b>{primary.phone}</b></span>}</>}
        <span style={{ fontSize: 12 }}><span className="k">Status:</span> <b>{open ? o.stage : o.outcome}</b></span>
        <span style={{ flex: 1 }} />
        {open && !edit && mode === '' && <><button className="bt pri" onClick={() => setMode('bought')}>Mark purchased</button><button className="bt" onClick={() => setMode('lost')}>Mark lost</button></>}
        {!edit ? <button className="bt" onClick={startEdit}>Edit</button> : <><button className="bt" onClick={() => setEdit(false)}>Cancel</button><button className="bt pri" onClick={() => void save()}>Save</button></>}
        <button className="bt" aria-expanded={openS} aria-label="Expand or collapse Opportunity and contacts" style={{ width: 28, padding: 0 }} onClick={() => setOpenS(!openS)}>{openS ? '▾' : '▸'}</button></div>
      {openS && <div className="sbody">
        {err && <p className="err">{err}</p>}
        {mode === 'lost' && <div className="row wrap"><select value={reason} onChange={(e) => setReason(e.target.value)}><option value="">Lost reason</option>{lost.map((r) => <option key={r}>{r}</option>)}</select>
          <button className="bt pri" disabled={!reason} onClick={() => { onLost(reason); setMode(''); }}>Save</button><button className="bt" onClick={() => setMode('')}>Cancel</button></div>}
        {mode === 'bought' && <div className="row wrap"><input className="in" style={{ maxWidth: 160 }} placeholder="Purchase price" value={price} onChange={(e) => setPrice(e.target.value)} /><input className="in" style={{ maxWidth: 160 }} type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          <button className="bt pri" disabled={!Number(price.replace(/[^0-9.]/g, ''))} onClick={() => { onBought(Number(price.replace(/[^0-9.]/g, '')), date); setMode(''); }}>Save</button><button className="bt" onClick={() => setMode('')}>Cancel</button></div>}
        {!edit ? <>
          <div className="two"><div>
            <div className="pk"><span className="k">Opportunity owner</span><span className="v">{owner || '—'}</span></div>
            <div className="pk"><span className="k">Lead source</span><span className="v">{dash(o.lead_source)}{o.source_detail ? ` (${o.source_detail})` : ''}</span></div>
            <div className="pk"><span className="k">Property situation</span><span className="v">{dash(o.property_situation)}</span></div>
            <div className="pk"><span className="k">Referred by</span><span className="v">{o.referrer_name ? `${o.referrer_name}${o.referral_fee ? ' (' + money(o.referral_fee) + ' fee)' : ''}` : '—'}</span></div>
            <div className="hint">Created {when(o.created_at)}{owner ? ` by ${owner}` : ''}</div></div>
            <div>{det.map(([k, v]) => <div key={k} className="pk"><span className="k">{k.replace(/_/g, ' ')}</span><span className="v">{v}</span></div>)}
              {!det.length && <div className="pk"><span className="k">Deal details</span><span className="v">—</span></div>}
              {o.outcome === 'lost' && <div className="pk"><span className="k">Lost reason</span><span className="v">{o.lost_reason}</span></div>}
              {(o.outcome === 'purchased' || o.outcome === 'rental') && <div className="pk"><span className="k">Purchased</span><span className="v">{money(o.purchase_price)} on {fmtDate(o.purchase_date)}</span></div>}</div></div>
          {contacts.length > 0 ? <table className="grid"><thead><tr><th>Role</th><th>Name</th><th>Company</th><th>Phone</th><th>Email</th></tr></thead><tbody>{contacts.map((c) => (
            <tr key={c.id}><td>{c.role}{c.is_primary && <span className="tag"> primary</span>}</td><td>{c.name}</td><td>{c.company}</td><td>{c.phone}</td><td>{c.email}</td></tr>))}</tbody></table>
            : <span className="hint">No contacts on this opportunity.</span>}
        </> : <>
          <div className="form5" style={{ gridTemplateColumns: 'repeat(4,minmax(0,1fr))' }}>
            {sel('lead_source', 'Lead source', leads)}{sel('source_detail', 'Lead source detail')}{sel('property_situation', 'Property situation')}{sel('referrer_name', 'Referred by')}{sel('referral_fee', 'Referral fee')}
            {Object.keys(dd2).map((k) => <label key={k}>{k.replace(/_/g, ' ')}<input className="in" value={dd2[k]} onChange={(e) => setDd2({ ...dd2, [k]: e.target.value })} /></label>)}</div>
          <b style={{ fontSize: 13 }}>Contacts</b>
          {cs.map((c, i) => <div key={i} className="row wrap" style={{ alignItems: 'flex-end', gap: 8 }}>
            <label>Role<select value={c.role} onChange={(e) => upd(i, { role: e.target.value })}>{ROLES.map((r) => <option key={r}>{r}</option>)}</select></label>
            <label>From CRM<span className="row" style={{ gap: 4 }}><select value={c.contact_id ?? ''} onChange={(e) => pick(i, e.target.value)}><option value="">Choose…</option>{crm.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select><button className="bt" title="Add a new contact to the CRM" onClick={() => setQc(i)}>+</button></span></label>
            <label>Name<input className="in" value={c.name} onChange={(e) => upd(i, { name: e.target.value })} /></label><label>Company<input className="in" value={c.company} onChange={(e) => upd(i, { company: e.target.value })} /></label>
            <label>Phone<input className="in" value={c.phone} onChange={(e) => upd(i, { phone: e.target.value })} /></label><label>Email<input className="in" value={c.email} onChange={(e) => upd(i, { email: e.target.value })} /></label>
            <label className="row" style={{ gap: 4, flexDirection: 'row' }}><input type="radio" checked={c.is_primary} onChange={() => upd(i, { is_primary: true })} />Primary</label>
            <button className="link" onClick={() => setCs(cs.filter((_, j) => j !== i))}>Remove</button></div>)}
          <div><button className="bt" onClick={() => setCs([...cs, { role: cs.length ? 'Other' : 'Listing agent', name: '', company: '', phone: '', email: '', is_primary: !cs.length, contact_id: null }])}>+ Add contact</button></div>
          {qc !== null && <QuickContact kinds={[cs[qc]?.role === 'Owner of record' ? 'Owner / Seller' : 'Agent']} onClose={() => setQc(null)} onCreated={(c) => { setCrm([...crm, { id: c.id, name: c.name, phone: c.phone, email: c.email, account_id: null, kinds: [] }]); upd(qc, { name: c.name, phone: c.phone ?? '', email: c.email ?? '', contact_id: c.id }); setQc(null); }} />}
        </>}
      </div>}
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
  return (<div className="stack"><b>Notes ({notes.length})</b>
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
  return (<div className="stack"><b>Documents and photo links ({docs.length})</b>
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
  const attach = docs.filter((x) => x.doc_type !== 'Photo link');
  const photos = [...docs.filter((x) => x.doc_type === 'Photo link').map((x) => ({ k: x.id, name: x.name, url: x.url, from: 'Document' })), ...drives.filter((x) => x.photos_url).map((x) => ({ k: x.id, name: x.name, url: x.photos_url as string, from: 'Drive Log' }))];
  const tabs: [QL, string, number][] = [['notes', 'Notes', notes.length], ['attach', 'Attachments', attach.length], ['photos', 'Photo Links', photos.length], ['drives', 'Drive Log', drives.length]];
  return (<div className="card pad" style={{ position: 'relative' }} onMouseLeave={() => setHov('')}>
    <div className="row wrap"><b>Quick links</b>{tabs.map(([k, l, n]) => <button key={k} className={'chip' + (open === k ? ' on' : '')} onMouseEnter={() => setHov(k)} onClick={() => setPin(pin === k ? '' : k)}>{l} ({n})</button>)}
      {pin && <button className="link" onClick={() => { setPin(''); setHov(''); }}>× Close</button>}<span className="hint">{pin ? 'Pinned open' : 'Hover to preview, click to pin'}</span></div>
    {open && <div className="card pad stack" style={{ position: pin ? 'static' : 'absolute', left: 0, right: 0, top: '100%', zIndex: 20, marginTop: 0, boxShadow: '0 12px 32px rgba(16,24,40,.18)', maxHeight: 460, overflow: 'auto' }}>
    {open === 'notes' && <table className="grid"><thead><tr><th>Date</th><th>Type</th><th>Note</th></tr></thead><tbody>{notes.map((n) => <tr key={n.id}><td>{when(n.created_at)}</td><td>{n.note_type}{n.pin !== 'None' ? ' · ' + n.pin : ''}</td><td>{n.body}</td></tr>)}{!notes.length && <tr><td colSpan={3} className="hint">No notes.</td></tr>}</tbody></table>}
    {open === 'attach' && <table className="grid"><thead><tr><th>Name</th><th>Type</th><th>Added</th></tr></thead><tbody>{attach.map((x) => <tr key={x.id}><td><a href={x.url} target="_blank" rel="noreferrer">{x.name}</a></td><td>{x.doc_type}</td><td>{when(x.created_at)}</td></tr>)}{!attach.length && <tr><td colSpan={3} className="hint">No attachments.</td></tr>}</tbody></table>}
    {open === 'photos' && <table className="grid"><thead><tr><th>Name</th><th>From</th></tr></thead><tbody>{photos.map((x) => <tr key={x.k}><td><a href={x.url} target="_blank" rel="noreferrer">{x.name}</a></td><td>{x.from}</td></tr>)}{!photos.length && <tr><td colSpan={2} className="hint">No photo links.</td></tr>}</tbody></table>}
    {open === 'drives' && <DriveLogPanel drives={drives} people={people} profileId={profileId} opps={opps} onAdd={onAdd} onNew={() => setPin('drives')} />}
  </div>}
  </div>);
}


function DriveLogPanel({ drives, people, profileId, opps, onAdd, onNew }: { drives: Drive[]; people: Record<string, string>; profileId: string | null; opps: Opp[]; onAdd: (d: Record<string, unknown>) => void; onNew?: () => void }) {
  const [form, setForm] = useState(false);
  const [d, setD] = useState({ drive_date: new Date().toISOString().slice(0, 10), driven_by: profileId ?? '', crew: '', time_driven: '', notes: '', photos_url: '', doc_url: '', opportunity_id: '' });
  const [msg, setMsg] = useState('');
  function save() {
    if (!d.crew) { setMsg('Choose whether a crew was on site.'); return; }
    if (!d.time_driven.trim()) { setMsg('Enter the time driven.'); return; }
    if (d.photos_url && !/^https?:\/\//i.test(d.photos_url)) { setMsg('The photos link must start with http.'); return; }
    onAdd({ drive_date: d.drive_date, driven_by: d.driven_by || null, crew_on_site: d.crew === 'yes', time_driven: d.time_driven.trim(), notes: d.notes || null, photos_url: d.photos_url || null, doc_url: d.doc_url || null, opportunity_id: d.opportunity_id || null });
    setForm(false); setMsg(''); setD({ ...d, time_driven: '', notes: '', photos_url: '', doc_url: '', crew: '' });
  }
  return (
<div className="stack">
      <div className="row"><span className="hint">Every drive-by, with who drove, how long, and links to photos or documents.</span><span className="grow" /><button className="btn pri" onClick={() => { onNew?.(); setForm(!form); }}>New Drive Log</button></div>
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
        <tr key={x.id}><td>{x.name}</td><td>{fmtDate(x.drive_date)}</td><td>{x.driven_by ? people[x.driven_by] ?? '' : ''}</td><td>{x.crew_on_site ? 'Yes' : 'No'}</td><td>{x.time_driven}</td>
          <td>{x.photos_url && <a href={x.photos_url} target="_blank" rel="noreferrer">Photos</a>} {x.doc_url && <a href={x.doc_url} target="_blank" rel="noreferrer">Document</a>}</td><td>{x.notes}</td></tr>))}
        {!drives.length && <tr><td colSpan={7} className="hint">No drive logs yet.</td></tr>}</tbody></table></div>
  );
}

