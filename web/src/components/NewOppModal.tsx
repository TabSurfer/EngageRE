import { sureClose } from '../lib/ui';
import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { dealStart } from '../lib/nextSteps';
import { TYPES, SITUATIONS, ntsFc } from '../pages/NewOpportunity';
import CrmSelect from './CrmSelect';
import SalePlaceSelect from './SalePlaceSelect';

/** Popup on the property page: pick the opportunity type and create it for this property. */
export default function NewOppModal({ propertyId, address, county, onClose, onCreated }: { propertyId: string; address: string; county: string | null; onClose: () => void; onCreated: (id: string) => void }) {
  const [leads, setLeads] = useState<string[]>([]);
  const [type, setType] = useState(''); const [lead, setLead] = useState(''); const [detail, setDetail] = useState(''); const [sit, setSit] = useState('');
  const [cid, setCid] = useState(''); const [cname, setCname] = useState(''); const [ref, setRef] = useState({ name: '', fee: '' });
  const [x, setX] = useState<Record<string, string>>({}); const [askP, setAskP] = useState(''); const [dep, setDep] = useState(''); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  useEffect(() => { void supabase.from('list_items').select('value').eq('kind', 'lead_source').order('sort').then(({ data }) => setLeads((data ?? []).map((i) => i.value as string))); }, []);
  const T = type ? TYPES[type] : null;
  const onType = (v: string) => { setType(v); setX({}); if (v && !lead && TYPES[v].lead && leads.includes(TYPES[v].lead)) setLead(TYPES[v].lead); };
  async function create() {
    if (!T) { setErr('Choose an opportunity type.'); return; }
    const leadV = T.nts ? T.lead : lead;   // an NTS is always the Trustee sale (NTS) lead source
    if (!leadV) { setErr('Choose a lead source.'); return; }
    if (T.nts && !x.saleDate) { setErr('Enter the sale date.'); return; }
    setBusy(true); setErr('');
    const { count } = await supabase.from('opportunities').select('id', { count: 'exact', head: true }).eq('property_id', propertyId).eq('type', T.db);
    const label = `${T.prefix} ${(count ?? 0) + 1}`;
    const details: Record<string, string> = {}; Object.entries(x).forEach(([k, v]) => { if (v.trim()) details[k] = v.trim(); });
    const isRef = !T.nts && lead === 'Referral';
    const { data: opp, error } = await supabase.from('opportunities').insert({ property_id: propertyId, type: T.db, label, lead_source: leadV, source_detail: T.nts ? null : detail.trim() || null, property_situation: T.nts ? null : sit || null, deal_details: T.nts ? {} : details, ...(T.nts ? { data: { fc: ntsFc(x) } } : dealStart(askP, dep) ? { data: dealStart(askP, dep) } : {}),
      referrer_name: isRef && ref.name.trim() ? ref.name.trim() : null, referral_fee: isRef && ref.fee.trim() ? Number(ref.fee.replace(/[^0-9.]/g, '')) || null : null }).select('id').single();
    if (error || !opp) { setBusy(false); setErr(error?.message ?? 'Could not create the opportunity.'); return; }
    if (cid) await supabase.from('opportunity_contacts').insert({ opportunity_id: opp.id, contact_id: cid, role: T.role, name: cname, is_primary: true, sort: 0 });
    setBusy(false); onCreated(opp.id);
  }
  return (
    <div className="modal" onClick={() => { if (sureClose()) onClose(); }}><div style={{ width: 'min(620px, 100%)', minWidth: 0 }} onClick={(e) => e.stopPropagation()}>
      <div className="card pad stack" style={{ background: '#fff' }}>
        <div className="row"><b style={{ fontSize: 16 }}>Create opportunity</b><span className="hint">for {address}</span><span className="grow" /><button className="btn" onClick={onClose}>✕</button></div>
        <label>Opportunity type<select value={type} onChange={(e) => onType(e.target.value)}><option value="">Select a type</option>{Object.entries(TYPES).map(([k, t]) => <option key={k} value={k}>{t.label}</option>)}</select></label>
        {!T?.nts && <div className="form5">
          <label>Lead source<select value={lead} onChange={(e) => setLead(e.target.value)}><option value="">Select</option>{leads.map((l) => <option key={l}>{l}</option>)}</select></label>
          <label>Source detail<input placeholder="Campaign, MLS #, who referred it" value={detail} onChange={(e) => setDetail(e.target.value)} /></label>
          <label>Property situation<select value={sit} onChange={(e) => setSit(e.target.value)}><option value="">Standard sale</option>{SITUATIONS.map((s) => <option key={s}>{s}</option>)}</select></label>
        </div>}
        {T && <>
          {T.nts && <b style={{ fontSize: 13 }}>Foreclosure details</b>}
          {!T.nts && <label>{T.contactTitle} (from CRM, optional)<CrmSelect kind="contact" value={cid} onChange={(id, n) => { setCid(id); setCname(n ?? ''); }} /></label>}
          <div className="form5">{!T.nts && <><label>Asking price<input placeholder="$" value={askP} onChange={(e) => setAskP(e.target.value)} /></label><label>Deposit amount required<input placeholder="$" value={dep} onChange={(e) => setDep(e.target.value)} /></label></>}{T.fields.map(([k, l, kind, opts]) => <label key={k}>{l}{kind === 'sp' ? <SalePlaceSelect county={county} value={x[k] ?? ''} onChange={(v) => setX({ ...x, [k]: v })} /> : kind === 'd' ? <input type="date" value={x[k] ?? ''} onChange={(e) => setX({ ...x, [k]: e.target.value })} /> : kind === 'tm' ? <input type="time" value={x[k] ?? ''} onChange={(e) => setX({ ...x, [k]: e.target.value })} /> : kind === 's'
            ? <select value={x[k] ?? ''} onChange={(e) => setX({ ...x, [k]: e.target.value })}><option value="">—</option>{(opts ?? []).map((o) => <option key={o}>{o}</option>)}</select>
            : <input value={x[k] ?? ''} onChange={(e) => setX({ ...x, [k]: e.target.value })} />}</label>)}
            {!T.nts && lead === 'Referral' && <><label>Referrer name<input value={ref.name} onChange={(e) => setRef({ ...ref, name: e.target.value })} /></label><label>Referral fee<input value={ref.fee} onChange={(e) => setRef({ ...ref, fee: e.target.value })} /></label></>}</div>
        </>}
        <span className="hint">Starts at Comp-ARV. More contacts can be added in Section 3.</span>
        {err && <p className="err">{err}</p>}
        <div className="row"><span className="grow" /><button className="btn" onClick={onClose}>Cancel</button><button className="btn pri" disabled={busy} onClick={() => void create()}>{busy ? 'Creating…' : 'Create opportunity'}</button></div>
      </div></div></div>);
}
