import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { fmtDate } from '../lib/dates';
import { money } from '../lib/underwriting';
import { QuickLinksBar } from '../components/QuickLinks';
import CrmSelect from '../components/CrmSelect';

const RS = ['requested', 'approved', 'in_progress', 'complete', 'complete_paid'] as const;
const RSL: Record<string, string> = { requested: 'Requested', approved: 'Approved', in_progress: 'In progress', complete: 'Complete', complete_paid: 'Complete – Inv. sent to Acc' };
interface Rehab { id: string; property_id: string; opportunity_id: string; manager_contact_id: string | null; crew_contact_id: string | null; start_date: string | null; orig_end_date: string | null; ext_end_date: string | null; actual_end_date: string | null; notes_for_listing_agent: string | null }
interface Repair { id: string; code: string; description: string; category: string | null; vendor_contact_id: string | null; status: string; approved_amount: number; from_plan: boolean }
interface Adj { id: string; repair_id: string; amount: number; note: string | null; adj_date: string | null }
interface Pay { id: string; repair_id: string; amount: number; paid_date: string; note: string | null }
interface Contact { id: string; name: string; kinds: string[] }
const n = (v: unknown) => Number(v) || 0;

export default function RehabPage() {
  const { id } = useParams();
  const [rh, setRh] = useState<Rehab | null>(null);
  const [prop, setProp] = useState<{ id: string; street: string; city: string; state: string; zip: string; access_codes: string | null; access_notes: string | null; data: Record<string, string> | null } | null>(null);
  const [opp, setOpp] = useState<{ label: string; est_rehab: number | null } | null>(null);
  const [reps, setReps] = useState<Repair[]>([]); const [adjs, setAdjs] = useState<Adj[]>([]); const [pays, setPays] = useState<Pay[]>([]);
  const [people, setPeople] = useState<Contact[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [edit, setEdit] = useState(false); const [f, setF] = useState<Record<string, string>>({});
  const [nr, setNr] = useState<{ desc: string; cat: string; vendor: string; amt: string } | null>(null);
  const [err, setErr] = useState('');

  const load = useCallback(async () => {
    const { data: r, error: e } = await supabase.from('rehabs').select('*').eq('id', id!).maybeSingle();
    if (e || !r) { setErr(e?.message ?? 'Rehab not found'); return; }
    setRh(r as Rehab);
    const [p, o, rr, c] = await Promise.all([
      supabase.from('properties').select('id,street,city,state,zip,access_codes,access_notes,data').eq('id', r.property_id).maybeSingle(),
      supabase.from('opportunities').select('label,est_rehab').eq('id', r.opportunity_id).maybeSingle(),
      supabase.from('repair_requests').select('*').eq('rehab_id', r.id).order('code'),
      supabase.from('contacts').select('id,name,kinds').order('name')]);
    setProp(p.data as never); setOpp(o.data as never); const reps2 = (rr.data ?? []) as Repair[]; setReps(reps2); setPeople((c.data ?? []) as Contact[]);
    const ids = reps2.map((x) => x.id);
    if (ids.length) {
      const [a, pa] = await Promise.all([supabase.from('repair_adjustments').select('*').in('repair_id', ids), supabase.from('rehab_payments').select('*').in('repair_id', ids)]);
      setAdjs((a.data ?? []) as Adj[]); setPays((pa.data ?? []) as Pay[]);
    } else { setAdjs([]); setPays([]); }
  }, [id]);
  useEffect(() => { void load(); }, [load]);
  const run = async (p: PromiseLike<{ error: { message: string } | null }>) => { const { error } = await p; setErr(error?.message ?? ''); await load(); };

  if (!rh) return <div className="card pad">{err || 'Loading…'}</div>;
  const nm = (cid: string | null) => people.find((p) => p.id === cid)?.name ?? '—';
  const adjOf = (rid: string) => adjs.filter((a) => a.repair_id === rid), payOf = (rid: string) => pays.filter((a) => a.repair_id === rid);
  const apr = (x: Repair) => n(x.approved_amount) + adjOf(x.id).reduce((a, b) => a + n(b.amount), 0), paid = (x: Repair) => payOf(x.id).reduce((a, b) => a + n(b.amount), 0);
  const tA = reps.reduce((a, x) => a + apr(x), 0), tP = reps.reduce((a, x) => a + paid(x), 0);
  const today = new Date().toISOString().slice(0, 10);
  const end = rh.ext_end_date ?? rh.orig_end_date;
  const status = rh.actual_end_date ? 'Complete' : !rh.start_date ? 'Not started' : end && end < today ? 'Late' : 'In progress';
  const since = rh.start_date ? Math.round((Date.parse(rh.actual_end_date ?? today) - Date.parse(rh.start_date)) / 86400000) : null;
  const addr = prop ? `${prop.street}, ${prop.city}, ${prop.state} ${prop.zip}` : '';
  const startEdit = () => { setF({ mgr: rh.manager_contact_id ?? '', crew: rh.crew_contact_id ?? '', start: rh.start_date ?? '', orig: rh.orig_end_date ?? '', ext: rh.ext_end_date ?? '', act: rh.actual_end_date ?? '', codes: prop?.access_codes ?? '', lnotes: rh.notes_for_listing_agent ?? '' }); setEdit(true); };
  const saveEdit = async () => {
    const d = (v: string) => v || null;
    await run(supabase.from('rehabs').update({ manager_contact_id: d(f.mgr), crew_contact_id: d(f.crew), start_date: d(f.start), orig_end_date: d(f.orig), ext_end_date: d(f.ext) ?? d(f.orig), actual_end_date: d(f.act), notes_for_listing_agent: d(f.lnotes) }).eq('id', rh.id));
    if (prop && f.codes !== (prop.access_codes ?? '')) await run(supabase.from('properties').update({ access_codes: d(f.codes) }).eq('id', prop.id));
    setEdit(false);
  };
  const nextCode = () => 'RR-' + String(Math.max(0, ...reps.map((x) => Number(x.code.replace(/\D/g, '')) || 0)) + 1).padStart(4, '0');
  const addRepair = async () => {
    if (!nr?.desc.trim()) return;
    await run(supabase.from('repair_requests').insert({ rehab_id: rh.id, code: nextCode(), description: nr.desc.trim(), category: nr.cat || null, vendor_contact_id: nr.vendor || null, approved_amount: n(nr.amt), status: n(nr.amt) > 0 ? 'approved' : 'requested' }));
    setNr(null);
  };
  const addAdj = async (rid: string) => { const a = window.prompt('Adjustment amount (negative to reduce)'); if (a === null || !n(a)) return; await run(supabase.from('repair_adjustments').insert({ repair_id: rid, amount: n(a), note: window.prompt('Note (optional)') || null })); };
  const addPay = async (x: Repair) => {
    const a = window.prompt(`Payment / draw amount (balance ${money(apr(x) - paid(x))})`); if (a === null || n(a) <= 0) return;
    await run(supabase.from('rehab_payments').insert({ repair_id: x.id, amount: n(a), note: window.prompt('Note (optional)') || null }));
  };
  const fld = (k: string, label: string, type = 'text') => <label>{label}<input type={type} value={f[k] ?? ''} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></label>;
  const sel = (k: string, label: string, tags: string[]) => <label>{label}<CrmSelect kind="contact" tags={tags} value={f[k] ?? ''} onChange={(x) => setF({ ...f, [k]: x })} onCreated={() => void load()} /></label>;
  const kv = (l: string, v: string, sub?: string) => <div><div className="hint">{l}</div><b>{v}</b>{sub && <div className="hint">{sub}</div>}</div>;

  return (
    <div className="stack">
      <div className="hint"><Link to="/rehabs">← Rehabs</Link> / {prop && <Link to={`/properties/${prop.id}`}>{addr}</Link>} / Rehab</div>
      <div className="row"><h1 style={{ margin: 0 }}>Rehab</h1><span className="tag">{opp?.label}</span><span className={'tag' + (status === 'Late' ? ' st-lost' : '')}>{status}</span><span className="grow" /><button className="btn" onClick={startEdit}>Edit rehab</button></div>
      {err && <p className="err">{err}</p>}
      <QuickLinksBar propertyId={rh.property_id} opportunityId={rh.opportunity_id} />
      <div className="card pad" style={{ display: 'grid', gridTemplateColumns: 'repeat(6, minmax(0, 1fr))', gap: 14 }}>
        {kv('Est. rehab', opp?.est_rehab ? money(opp.est_rehab) : '—', 'From Section 5 on the property')}
        {kv('Rehab crew', nm(rh.crew_contact_id), 'Shows on the Admin Dashboard')}
        {kv('Start', fmtDate(rh.start_date ?? ''))}
        {kv('Actual cost', money(tA), `Paid ${money(tP)} · balance ${money(tA - tP)}`)}
        {kv('Completion', fmtDate(rh.actual_end_date ?? rh.ext_end_date ?? rh.orig_end_date ?? ''), 'Actual completion starts the Listing day count')}
        {kv('Rehab manager', nm(rh.manager_contact_id))}
      </div>
      <div className="card pad" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 18 }}>
        <div className="stack"><b>Team and access</b>
          {kv('Access codes', prop?.access_codes || '—', 'Same field as the Admin Dashboard')}
          {kv('Access notes', prop?.access_notes || '—', 'From the property page')}</div>
        <div className="stack"><b>Schedule</b>
          {kv('Original completion', fmtDate(rh.orig_end_date ?? ''))}
          {kv('Original completion extended to', fmtDate(rh.ext_end_date ?? ''))}
          {kv('Actual completion', fmtDate(rh.actual_end_date ?? ''))}
          {kv('Days since start date', since === null ? '—' : String(since))}
          <span className="hint">Original completion never changes, so you can see how much longer the job took than we were told. Days are counted from the start date.</span></div>
      </div>
      <div className="card pad"><b>Rehab notes for listing agent</b><p>{rh.notes_for_listing_agent || <span className="hint">None yet. Add them with Edit rehab; they show on the Listing page.</span>}</p></div>

      {edit && <div className="card pad stack" style={{ border: '2px solid #1E3A8A' }}><b>Edit rehab</b>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 12 }}>
          {sel('mgr', 'Rehab manager', ['Staff'])}{sel('crew', 'Rehab crew', ['Contractor'])}{fld('codes', 'Access codes')}
          {fld('start', 'Start date', 'date')}{fld('orig', 'Original completion', 'date')}{fld('ext', 'Extended completion', 'date')}{fld('act', 'Actual completion', 'date')}</div>
        <label>Rehab notes for listing agent<textarea rows={3} value={f.lnotes ?? ''} onChange={(e) => setF({ ...f, lnotes: e.target.value })} /></label>
        <div className="row"><button className="btn pri" onClick={() => void saveEdit()}>Save</button><button className="btn" onClick={() => setEdit(false)}>Cancel</button></div></div>}

      <div className="row"><h2 style={{ margin: 0 }}>Repairs in progress / Tasks</h2><span className="tag">{reps.filter((x) => x.status !== 'complete_paid').length}</span><span className="grow" /><button className="btn pri" onClick={() => setNr({ desc: '', cat: '', vendor: '', amt: '' })}>+ New repair</button></div>
      {nr && <div className="card pad row wrap" style={{ gap: 10, alignItems: 'flex-end' }}>
        <label className="grow">Description<input value={nr.desc} onChange={(e) => setNr({ ...nr, desc: e.target.value })} /></label>
        <label>Category<input value={nr.cat} onChange={(e) => setNr({ ...nr, cat: e.target.value })} /></label>
        <label>Vendor<CrmSelect kind="contact" tags={['Contractor', 'Vendor']} value={nr.vendor} onChange={(x) => setNr({ ...nr, vendor: x })} onCreated={() => void load()} /></label>
        <label>Approved amount<input value={nr.amt} onChange={(e) => setNr({ ...nr, amt: e.target.value })} /></label>
        <button className="btn pri" onClick={() => void addRepair()}>Add</button><button className="btn" onClick={() => setNr(null)}>Cancel</button></div>}
      <table className="grid">
        <thead><tr><th /><th>Repair · description · vendor</th><th>Status</th><th>Approved</th><th>Paid</th><th>Balance</th></tr></thead>
        <tbody>
          {reps.map((x) => [
            <tr key={x.id} onClick={() => setOpen(open === x.id ? null : x.id)} style={{ cursor: 'pointer' }}>
              <td>{open === x.id ? '▾' : '▸'}</td><td><b>{x.code}</b> {x.description}<div className="hint">{x.category ?? ''} {nm(x.vendor_contact_id) !== '—' ? '· ' + nm(x.vendor_contact_id) : ''} {x.from_plan ? '· From Section 6 plan' : ''}</div></td>
              <td><span className="tag">{RSL[x.status]}</span></td><td>{money(apr(x))}</td><td>{money(paid(x))}</td><td style={apr(x) - paid(x) > 0 ? { color: '#B42318', fontWeight: 700 } : undefined}>{money(apr(x) - paid(x))}</td></tr>,
            open === x.id && <tr key={x.id + 'd'}><td /><td colSpan={5}><div className="stack">
              <div className="row wrap" style={{ gap: 12 }}>
                <label>Status<select value={x.status} onChange={(e) => void run(supabase.from('repair_requests').update({ status: e.target.value }).eq('id', x.id))}>{RS.map((s) => <option key={s} value={s}>{RSL[s]}</option>)}</select></label>
                <label>Vendor<CrmSelect kind="contact" tags={['Contractor', 'Vendor']} value={x.vendor_contact_id ?? ''} onChange={(v) => void run(supabase.from('repair_requests').update({ vendor_contact_id: v || null }).eq('id', x.id))} onCreated={() => void load()} /></label>
                <label>Approved amount<input defaultValue={x.approved_amount} onBlur={(e) => { if (n(e.target.value) !== n(x.approved_amount)) void run(supabase.from('repair_requests').update({ approved_amount: n(e.target.value) }).eq('id', x.id)); }} /></label>
                <span className="grow" /><button className="btn" onClick={() => { if (window.confirm('Delete this repair and its adjustments and payments?')) void run(supabase.from('repair_requests').delete().eq('id', x.id)); }}>Delete</button></div>
              <div className="row"><b>Adjustments</b><span className="tag">{adjOf(x.id).length}</span><span className="grow" /><button className="btn" onClick={() => void addAdj(x.id)}>+ New adjustment</button></div>
              {adjOf(x.id).map((a) => <div key={a.id} className="row"><span>{fmtDate(a.adj_date ?? '')}</span><span className="grow">{a.note}</span><b>{money(n(a.amount))}</b><button className="btn" onClick={() => void run(supabase.from('repair_adjustments').delete().eq('id', a.id))}>Del</button></div>)}
              <div className="row"><b>Payments / draws</b><span className="tag">{payOf(x.id).length}</span><span className="grow" /><button className="btn" onClick={() => void addPay(x)}>+ New payment / draw</button></div>
              {payOf(x.id).map((a) => <div key={a.id} className="row"><span>{fmtDate(a.paid_date)}</span><span className="grow">{a.note}</span><b>{money(n(a.amount))}</b><button className="btn" onClick={() => void run(supabase.from('rehab_payments').delete().eq('id', a.id))}>Del</button></div>)}
              <div className="row"><span className="grow" /><span>Total paid <b>{money(paid(x))}</b></span></div>
            </div></td></tr>])}
          {!reps.length && <tr><td colSpan={6} className="hint">No repairs yet.</td></tr>}
        </tbody>
      </table>
      <p className="hint">Scope planned in Section 6 is copied in at purchase. Payments here are not yet posted to Accounting; that arrives with the Accounting release.</p>
    </div>);
}
