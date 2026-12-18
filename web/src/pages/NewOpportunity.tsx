import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { dealStart } from '../lib/nextSteps';
import { useAuth } from '../lib/auth';
import CrmSelect from '../components/CrmSelect';
import SalePlaceSelect from '../components/SalePlaceSelect';
import { t24, type Fc } from '../lib/nts';

/** NTS details typed on the New opportunity form become the Section 3 foreclosure details (opportunities.data.fc). */
export const ntsFc = (x: Record<string, string>): Fc => { const f: Record<string, string> = {}; Object.entries(x).forEach(([k, v]) => { const t = v.trim(); if (t) f[k] = k === 'saleTime' ? t24(t) : ['minBid', 'openBid'].includes(k) ? t.replace(/[^0-9.]/g, '') : t; }); if (f.openBid) f.openBidDate = new Date().toISOString().slice(0, 10); return f as Fc; };
import { displayName, type PropertyRow } from '../lib/types';

// Offer types drive which contact fields and deal details show. Lead source is a separate fact.
export type FieldKind = 't' | 's' | 'd' | 'tm' | 'm' | 'sp';
export const TYPES: Record<string, { label: string; db: string; prefix: string; lead: string; contactTitle: string; nameLabel: string; role: string; nts?: boolean; fields: [string, string, FieldKind, string[]?][] }> = {
  nts: { label: 'NTS (Notice of Trustee Sale)', db: 'nts', prefix: 'NTS', lead: 'Trustee sale (NTS)', contactTitle: 'Trustee or foreclosing contact (optional)', nameLabel: 'Contact name', role: 'Trustee', nts: true,
    fields: [['saleNo', 'TS number', 't'], ['saleDate', 'Sale date', 'd'], ['saleTime', 'Sale time', 'tm'], ['place', 'Sale place', 'sp'], ['trustee', 'Trustee', 't'], ['trusteePh', 'Trustee phone', 't'], ['trustor', 'Owner', 't'], ['loanPos', 'Foreclosing loan position', 's', ['1', '2', '3', '4', '5']], ['minBid', 'Min bid (MB)', 'm'], ['openBid', 'Open bid (OB)', 'm']] },
  mls: { label: 'MLS Offer', db: 'mls_offer', prefix: 'MLS Offer', lead: 'MLS listing', contactTitle: 'Listing agent', nameLabel: 'Agent name', role: 'Listing agent',
    fields: [] },
  agent: { label: 'Agent Direct', db: 'agent_direct', prefix: 'Agent Direct', lead: 'Agent direct', contactTitle: 'Agent contact', nameLabel: 'Agent name', role: 'Agent',
    fields: [['listing_status', 'Listing status', 's', ['Pocket listing', 'Off market', 'Expired listing', 'Other']]] },
  whole: { label: 'Wholesaler', db: 'wholesaler', prefix: 'Wholesaler', lead: 'Wholesaler', contactTitle: 'Wholesaler contact', nameLabel: 'Wholesaler name', role: 'Wholesaler',
    fields: [['deal_structure', 'Deal structure', 's', ['Assignment of contract', 'Double close', 'Direct purchase from wholesaler']], ['assignment_fee', 'Assignment fee', 't'], ['owner_of_record', 'Owner of record (if known)', 't']] },
  lead: { label: 'Marketing Lead', db: 'marketing_lead', prefix: 'Marketing Lead', lead: 'Marketing mailer', contactTitle: 'Owner / lead contact', nameLabel: 'Owner name', role: 'Owner of record',
    fields: [['campaign', 'Campaign / how contacted', 't'], ['owner_representative', 'Owner representative (heir, POA, attorney)', 't']] },
  direct: { label: 'Direct Offer', db: 'direct_offer', prefix: 'Direct Offer', lead: '', contactTitle: 'Owner contact', nameLabel: 'Owner of record', role: 'Owner of record',
    fields: [['how_contacted', 'How the owner was contacted', 't'], ['owner_representative', 'Owner representative (heir, POA, attorney)', 't']] }
};
export const SITUATIONS = ['REO / bank-owned', 'Probate / estate', 'Short sale', 'Tenant occupied', 'Other'];
const ROLES = ['Listing agent', 'Agent', 'Brokerage / broker', 'Owner of record', 'Co-owner / spouse', 'Representative (POA / attorney)', 'Heir / executor', 'REO asset manager', 'Wholesaler', 'Referrer (fee payee)', 'Property manager', 'Tenant', 'Other'];
interface Crm { id: string; name: string; email: string | null; phone: string | null; account_id: string | null }
interface Acct { id: string; name: string }
interface Extra { role: string; name: string; company: string; phone: string; email: string }
interface Opp { id: string; label: string; outcome: string }

export default function NewOpportunity() {
  const { profile } = useAuth();
  const [props, setProps] = useState<PropertyRow[]>([]);
  const [counties, setCounties] = useState<string[]>([]);
  const [leads, setLeads] = useState<string[]>([]);
  const [contacts, setContacts] = useState<Crm[]>([]);
  const [accts, setAccts] = useState<Acct[]>([]);
  const [q, setQ] = useState('');
  const [sp] = useSearchParams();
  const [pick, setPick] = useState<PropertyRow | null>(null);
  const [open, setOpen] = useState<Opp[]>([]);
  const [confirmed, setConfirmed] = useState(false);
  const [np, setNp] = useState({ street: '', city: '', state: 'CA', zip: '', apn: '', county: '' });
  const [type, setType] = useState('');
  const [lead, setLead] = useState('');
  const [leadD, setLeadD] = useState('');
  const [sit, setSit] = useState('');
  const [x, setX] = useState<Record<string, string>>({}); const [askP, setAskP] = useState(''); const [dep, setDep] = useState('');
  const [ref, setRef] = useState({ name: '', fee: '' });
  const [acct, setAcct] = useState('');
  const [ccId, setCcId] = useState('');
  const [ct, setCt] = useState({ name: '', company: '', phone: '', email: '' });
  const [extra, setExtra] = useState<Extra[]>([]);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ label: string; addr: string } | null>(null);

  const loadProps = async () => { const { data } = await supabase.from('property_overview').select('*').order('street'); setProps((data ?? []) as PropertyRow[]); };
  const loadCrm = async () => {
    const [c, a] = await Promise.all([supabase.from('contacts').select('id,name,email,phone,account_id').order('name'), supabase.from('accounts').select('id,name').order('name')]);
    const cl = (c.data ?? []) as Crm[]; setContacts(cl); setAccts((a.data ?? []) as Acct[]); return { cl, al: (a.data ?? []) as Acct[] };
  };
  useEffect(() => {
    void loadProps();
    void supabase.from('list_items').select('kind,value').in('kind', ['county', 'lead_source']).order('sort').then(({ data }) => {
      setCounties((data ?? []).filter((i) => i.kind === 'county').map((i) => i.value as string));
      setLeads((data ?? []).filter((i) => i.kind === 'lead_source').map((i) => i.value as string));
    });
    void supabase.from('contacts').select('id,name,email,phone,account_id').order('name').then(({ data }) => setContacts((data ?? []) as Crm[]));
    void supabase.from('accounts').select('id,name').order('name').then(({ data }) => setAccts((data ?? []) as Acct[]));
  }, []);

  useEffect(() => { const id = sp.get('property'); if (id && !pick && props.length) { const f = props.find((x) => x.id === id); if (f) { void choose(f).then(() => setConfirmed(true)); } } }, [props]); // eslint-disable-line react-hooks/exhaustive-deps

  const hits = useMemo(() => {
    const t = q.trim().toLowerCase();
    return t.length < 3 ? [] : props.filter((p) => `${p.street} ${p.city} ${p.apn ?? ''} ${p.owner_name ?? ''}`.toLowerCase().includes(t)).slice(0, 6);
  }, [q, props]);

  async function choose(p: PropertyRow) {
    setPick(p); setConfirmed(false); setErr('');
    const { data } = await supabase.from('opportunities').select('id,label,outcome').eq('property_id', p.id);
    setOpen(((data ?? []) as Opp[]).filter((o) => o.outcome === 'open'));
  }
  async function createProperty() {
    if (!np.street.trim() || !np.city.trim() || !np.county) { setErr('Enter a street address, a city and a county.'); return; }
    const { data, error } = await supabase.rpc('add_property', { p_street: np.street.trim(), p_city: np.city.trim(), p_state: np.state, p_zip: np.zip || null, p_apn: np.apn || null, p_county: np.county });
    if (error) { setErr(error.message); return; }
    await loadProps();
    const r = data as { status: string; property_id: string };
    const { data: row } = await supabase.from('property_overview').select('*').eq('id', r.property_id).maybeSingle();
    if (row) { await choose(row as PropertyRow); if (r.status === 'exists') setErr('That property already exists, so it was selected instead of creating a duplicate.'); }
  }

  const T = TYPES[type];
  const onType = (v: string) => { setType(v); setX({}); setErr(''); if (v && !lead && TYPES[v].lead && leads.includes(TYPES[v].lead)) setLead(TYPES[v].lead); };
  const pickCrm = (id: string, lists?: { cl: Crm[]; al: Acct[] }) => {
    setCcId(id); const c = (lists?.cl ?? contacts).find((k) => k.id === id); if (!c) return;
    const a = (lists?.al ?? accts).find((k) => k.id === c.account_id);
    setCt({ name: c.name, company: a?.name ?? ct.company, phone: c.phone ?? '', email: c.email ?? '' });
    if (a && !acct) setAcct(a.id);
  };
  const needConfirm = open.length > 0 && !confirmed;
  const refNeeded = lead === 'Referral' && !T?.nts;

  async function create() {
    const errs: string[] = [];
    if (!pick) errs.push('Select a property first.');
    if (!type) errs.push('Choose an offer type.');
    if (type && !lead && !T?.nts) errs.push('Choose a lead source.');
    if (type && !T.nts && !ct.name.trim()) errs.push('Enter the contact name.');
    if (T?.nts && !x.saleDate) errs.push('Enter the sale date.');
    if (extra.some((r) => !r.name.trim())) errs.push('Each additional contact needs a name, or remove the row.');
    if (needConfirm) errs.push('This property has open opportunities. Confirm you want to add another.');
    if (errs.length) { setErr(errs.join(' ')); return; }
    setBusy(true); setErr('');
    const { count } = await supabase.from('opportunities').select('id', { count: 'exact', head: true }).eq('property_id', pick!.id).eq('type', T.db);
    const label = `${T.prefix} ${(count ?? 0) + 1}`;
    const details: Record<string, string> = {};
    Object.entries(x).forEach(([k, v]) => { if (v.trim()) details[k] = v.trim(); });
    const { data: opp, error } = await supabase.from('opportunities').insert({
      property_id: pick!.id, type: T.db, label, lead_source: T.nts ? T.lead : lead, source_detail: T.nts ? null : leadD.trim() || null, property_situation: T.nts ? null : sit || null,
      deal_details: T.nts ? {} : details, ...(T.nts ? { data: { fc: ntsFc(x) } } : dealStart(askP, dep) ? { data: dealStart(askP, dep) } : {}), referrer_name: refNeeded && ref.name.trim() ? ref.name.trim() : null, referral_fee: refNeeded && ref.fee.trim() ? Number(ref.fee.replace(/[^0-9.]/g, '')) || null : null
    }).select('id').single();
    if (error || !opp) { setBusy(false); setErr(error?.message ?? 'Could not create the opportunity.'); return; }
    // the primary contact is saved to the CRM too, so the lead can be tracked by contact
    let contactId = ccId || null;
    if (!contactId && ct.name.trim()) {
      const { data: c } = await supabase.from('contacts').insert({ name: ct.name.trim(), phone: ct.phone || null, email: ct.email || null, account_id: acct || null, counties: pick!.county ? [pick!.county] : [], kinds: [] }).select('id').single();
      contactId = c?.id ?? null;
    }
    if (T.nts && !ct.name.trim()) { setBusy(false); setDone({ label, addr: `${pick!.street}, ${pick!.city}` }); return; }
    const rows = [{ opportunity_id: opp.id, contact_id: contactId, role: T.role, name: ct.name.trim(), company: ct.company || null, phone: ct.phone || null, email: ct.email || null, is_primary: true, sort: 0 },
      ...extra.map((r, i) => ({ opportunity_id: opp.id, contact_id: null, role: r.role, name: r.name.trim(), company: r.company || null, phone: r.phone || null, email: r.email || null, is_primary: false, sort: i + 1 }))];
    const { error: e2 } = await supabase.from('opportunity_contacts').insert(rows);
    setBusy(false);
    if (e2) { setErr('The opportunity was created, but its contacts were not saved: ' + e2.message); return; }
    setDone({ label, addr: `${pick!.street}, ${pick!.city}` });
  }
  const reset = () => { setPick(null); setOpen([]); setQ(''); setType(''); setLead(''); setLeadD(''); setSit(''); setX({}); setRef({ name: '', fee: '' }); setAcct(''); setCcId(''); setCt({ name: '', company: '', phone: '', email: '' }); setExtra([]); setDone(null); setErr(''); void loadProps(); };

  if (done) return (
    <div className="stack"><h1>New opportunity</h1>
      <div className="ok card pad stack"><b>Opportunity created: {done.label}</b><span>{done.addr} · starting stage Comp-ARV · lead source {lead}{leadD ? ` (${leadD})` : ''}</span>
        <div className="row"><button className="btn pri" onClick={reset}>Create another</button><Link className="btn" to="/properties">Back to Properties</Link></div></div></div>
  );

  return (
    <div className="stack">
      <div><h1>New opportunity</h1><span className="hint">Step 1: find the property. Step 2: add the opportunity to it. Every opportunity starts at Comp-ARV.</span></div>
      <div className="card pad stack">
        <b>1 · Find the property</b>
        {pick ? (
          <div className="row wrap"><span className="tag st-purchased">Selected</span><b>{pick.street}, {pick.city} {pick.state} {pick.zip}</b><span className="hint">{pick.county} · {pick.opportunities.length} opportunities</span><span className="grow" /><button className="btn" onClick={() => { setPick(null); setOpen([]); }}>Change property</button></div>
        ) : (<>
          <input className="search" placeholder="Search by address, APN or owner (3+ characters)" value={q} onChange={(e) => setQ(e.target.value)} />
          {hits.map((p) => <div key={p.id} className="row wrap"><b>{p.street}</b><span className="hint">{p.city} · {p.county} · {p.apn}</span><span className="grow" /><button className="btn pri" onClick={() => void choose(p)}>Select</button></div>)}
          {q.trim().length >= 3 && !hits.length && <span className="hint">No match in engageRE. Add the property below.</span>}
          <details><summary className="link">Add a new property</summary>
            <div className="form5" style={{ marginTop: 10 }}>
              <label>Street address<input value={np.street} onChange={(e) => setNp({ ...np, street: e.target.value })} /></label>
              <label>City<input value={np.city} onChange={(e) => setNp({ ...np, city: e.target.value })} /></label>
              <label>State<input value={np.state} onChange={(e) => setNp({ ...np, state: e.target.value })} /></label>
              <label>County<select value={np.county} onChange={(e) => setNp({ ...np, county: e.target.value })}><option value="">Select</option>{counties.map((c) => <option key={c}>{c}</option>)}</select></label>
              <label>ZIP<input value={np.zip} onChange={(e) => setNp({ ...np, zip: e.target.value })} /></label>
              <label>APN<input value={np.apn} onChange={(e) => setNp({ ...np, apn: e.target.value })} /></label>
            </div>
            <div style={{ marginTop: 10 }}><button className="btn pri" onClick={() => void createProperty()}>Create record and continue</button></div>
          </details>
        </>)}
        {pick && open.length > 0 && <div className="warn"><b>{open.length === 1 ? `There is an open ${open[0].label} opportunity on this property.` : `There are ${open.length} open opportunities on this property (${open.map((o) => o.label).join(', ')}).`}</b>
          {!confirmed && <div className="row" style={{ marginTop: 8 }}><button className="btn pri" onClick={() => setConfirmed(true)}>Continue</button><button className="btn" onClick={() => { setPick(null); setOpen([]); }}>Cancel</button></div>}</div>}
      </div>

      {pick && !needConfirm && (<>
        <div className="card pad stack">
          <b>2 · Offer type</b>
          <div className="form5">
            <label>Offer type<select value={type} onChange={(e) => onType(e.target.value)}><option value="">Select an offer type</option>{Object.entries(TYPES).map(([k, t]) => <option key={k} value={k}>{t.label}</option>)}</select></label>
            {!T?.nts && <label>Lead source<select value={lead} onChange={(e) => setLead(e.target.value)}><option value="">Select a lead source</option>{leads.map((l) => <option key={l}>{l}</option>)}</select></label>}
            {!T?.nts && <label>Source detail<input placeholder="Campaign, MLS #, who referred it" value={leadD} onChange={(e) => setLeadD(e.target.value)} /></label>}
            {!T?.nts && <label>Property situation<select value={sit} onChange={(e) => setSit(e.target.value)}><option value="">Standard sale</option>{SITUATIONS.map((s) => <option key={s}>{s}</option>)}</select></label>}
            <label>Opportunity owner<input readOnly value={displayName(profile)} /></label>
            <label>Starting stage<input readOnly value="Comp-ARV" /></label>
          </div>
        </div>

        <div className="card pad stack">
          <b>3 · {T ? (T.nts ? 'Foreclosure details' : T.contactTitle) : 'Opportunity contacts'}</b>
          {!T && <span className="hint">Choose an offer type above to see its contact fields.</span>}
          {T && (<>
            {!T.nts && <><div className="form5">
              <label>Account<CrmSelect kind="account" value={acct} onChange={(id, n) => { setAcct(id); setCcId(''); if (id) setCt({ ...ct, company: n ?? '' }); }} onCreated={() => void loadCrm()} /></label>
              <label>Contact from CRM<CrmSelect kind="contact" value={ccId} onChange={(id) => { if (!id) { setCcId(''); return; } void loadCrm().then((lists) => pickCrm(id, lists)); }} onCreated={() => void loadCrm()} /></label>
            </div>
            <div className="form5">
              <label>{T.nameLabel}<input value={ct.name} onChange={(e) => { setCt({ ...ct, name: e.target.value }); setCcId(''); }} /></label>
              <label>Company<input value={ct.company} onChange={(e) => setCt({ ...ct, company: e.target.value })} /></label>
              <label>Phone<input value={ct.phone} onChange={(e) => setCt({ ...ct, phone: e.target.value })} /></label>
              <label>Email<input value={ct.email} onChange={(e) => setCt({ ...ct, email: e.target.value })} /></label>
            </div>
            </>}
            {!T.nts && <b className="hint">{T.label} details</b>}
            <div className="form5">
              {!T.nts && <><label>Asking price<input placeholder="$" value={askP} onChange={(e) => setAskP(e.target.value)} /></label><label>Deposit amount required<input placeholder="$" value={dep} onChange={(e) => setDep(e.target.value)} /></label></>}
              {T.fields.map(([k, l, kind, opts]) => <label key={k}>{l}{kind === 'sp' ? <SalePlaceSelect county={pick?.county} value={x[k] ?? ''} onChange={(v) => setX({ ...x, [k]: v })} /> : kind === 'd' ? <input type="date" value={x[k] ?? ''} onChange={(e) => setX({ ...x, [k]: e.target.value })} /> : kind === 'tm' ? <input type="time" value={x[k] ?? ''} onChange={(e) => setX({ ...x, [k]: e.target.value })} /> : kind === 's'
                ? <select value={x[k] ?? ''} onChange={(e) => setX({ ...x, [k]: e.target.value })}><option value="">—</option>{(opts ?? []).map((o) => <option key={o}>{o}</option>)}</select>
                : <input value={x[k] ?? ''} onChange={(e) => setX({ ...x, [k]: e.target.value })} />}</label>)}
              {refNeeded && <><label>Referrer name<input value={ref.name} onChange={(e) => setRef({ ...ref, name: e.target.value })} /></label><label>Referral fee<input value={ref.fee} onChange={(e) => setRef({ ...ref, fee: e.target.value })} /></label></>}
            </div>
            {!T.nts && <>
            {(sit === 'REO / bank-owned' || sit === 'Probate / estate') && <div className="warn">{sit === 'REO / bank-owned' ? 'REO sales usually have a listing agent and an asset manager. Add the asset manager or REO agent below as an additional contact.' : 'Probate sales usually involve an executor or administrator and an attorney. Add them below as additional contacts.'}</div>}
            <div className="row"><b>Additional contacts</b><span className="hint">Each has a role.</span><span className="grow" /><button className="btn" onClick={() => setExtra(extra.concat({ role: 'Agent', name: '', company: '', phone: '', email: '' }))}>+ Add contact</button></div>
            {extra.map((r, i) => {
              const set = (k: keyof Extra) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setExtra(extra.map((z, j) => (j === i ? { ...z, [k]: e.target.value } : z)));
              return (<div key={i} className="form5 card pad">
                <label>Role<select value={r.role} onChange={set('role')}>{ROLES.map((o) => <option key={o}>{o}</option>)}</select></label>
                <label>Name<input value={r.name} onChange={set('name')} /></label><label>Company<input value={r.company} onChange={set('company')} /></label>
                <label>Phone<input value={r.phone} onChange={set('phone')} /></label><label>Email<input value={r.email} onChange={set('email')} /></label>
                <label>&nbsp;<button className="btn" onClick={() => setExtra(extra.filter((_, j) => j !== i))}>Remove</button></label></div>);
            })}
            </>}
          </>)}
        </div>
      </>)}
      {err && <p className="err">{err}</p>}
      {pick && !needConfirm && <div className="row"><span className="grow" /><button className="btn pri" disabled={busy} onClick={() => void create()}>{busy ? 'Creating…' : 'Create opportunity'}</button></div>}
    </div>
  );
}
