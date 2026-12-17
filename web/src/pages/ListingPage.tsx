import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { fmtDate } from '../lib/dates';
import { money } from '../lib/underwriting';
import { LST } from './Listings';
import QuickContact from '../components/QuickContact';
import { QuickLinksBar } from '../components/QuickLinks';
import CrmSelect from '../components/CrmSelect';
import ListingDocs from '../components/ListingDocs';
import ListingEscrow, { type EscData } from '../components/ListingEscrow';

const OSL: Record<string, string> = { new: 'New Offer', countered: 'Countered', accepted: 'Accepted', rejected: 'Rejected', expired: 'Expired', withdrawn: 'Withdrawn' };
const STAGES = ['coming_soon', 'active', 'pending', 'closed'] as const;
const OFFS = ['Hold', 'Expired', 'Withdrawn', 'Sale Fail'];
const EC4 = ['cp', 'ct', 'cd', 'ac']; // the four Escrow & Closing sections that use the plain heading-and-rows layout
const YN = ['Yes', 'No']; const RATE = ['Excellent', 'Good', 'Fair', 'Poor'];
interface L { id: string; opportunity_id: string; property_id: string; status: string; agent_contact_id: string | null; mls_number: string | null; list_date: string | null; pending_date: string | null; est_coe: string | null; actual_coe: string | null; closed_price: number | null; lockbox_notes: string | null; listing_notes: string | null; data: Record<string, string> }
interface P { id: string; price: number; effective_date: string }
interface O { id: string; buyer_name: string; buyer_agent_contact_id: string | null; offer_date: string; amount: number; seller_credit: number; emd: number; loan_type: string | null; escrow_days: number | null; status: string; data: Record<string, string> }
interface Ct { id: string; name: string; email: string | null; phone: string | null; kinds: string[]; account_id: string | null }
interface Ac { id: string; name: string; types: string[]; phone: string | null; default_agent_contact_id: string | null }
/** "28840 Goetz Rd" becomes "Goetz": drops the number, a leading direction and the street type */
const streetName = (st: string | undefined | null) => { const t = (st ?? '').replace(/^\d+[a-z]?\s+/i, '').split(/\s+/).filter(Boolean); if (t.length > 1 && /^(n|s|e|w|ne|nw|se|sw|north|south|east|west)\.?$/i.test(t[0])) t.shift(); if (t.length > 1 && /^(st|rd|dr|ave|blvd|ln|ct|way|pl|cir|ter|hwy|pkwy|trl|street|road|drive|avenue|boulevard|lane|court|place|circle|terrace)\.?$/i.test(t[t.length - 1])) t.pop(); return t.join(' '); };
const n = (v: unknown) => Number(String(v ?? '').replace(/[^0-9.-]/g, '')) || 0;
const iso = (d: Date) => d.toISOString().slice(0, 10);
const today = () => iso(new Date());
const dd = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
const addDays = (s: string, k: number) => iso(new Date(Date.parse(s) + k * 86400000));
const pct = (x: number) => x.toFixed(1) + '%';

type T = 'text' | 'date' | 'money' | 'num' | 'pct' | 'sel' | 'acct' | 'cont' | 'area';
type Fd = { k: string; l: string; t: T; o?: string[]; span?: number; big?: boolean; ph?: string; unit?: string; dflt?: string } | { bold: string; v: string } | { url: string; l: string } | { head: string } | { calc: string; v: string; note?: string } | { wide: string; v: string } | { lnk: string; href: string } | { gap: number };

export default function ListingPage() {
  const { id } = useParams(); const nav = useNavigate();
  const [l, setL] = useState<L | null>(null); const [prices, setPrices] = useState<P[]>([]); const [offers, setOffers] = useState<O[]>([]);
  const [prop, setProp] = useState<{ unit: string | null; owner_name: string | null; id: string; street: string; city: string; state: string; zip: string; county: string | null; apn: string | null; data: Record<string, string> | null; access_codes: string | null; access_notes: string | null } | null>(null);
  const [opp, setOpp] = useState<{ purchase_price: number | null; purchase_date: string | null; label: string; type: string; data: Record<string, unknown> | null } | null>(null);
  const [cts, setCts] = useState<Ct[]>([]); const [acs, setAcs] = useState<Ac[]>([]);
  const [crit, setCrit] = useState<string[]>([]); const [rehab, setRehab] = useState<{ id: string; t: string; done: string | null; start: string | null; orig: string | null; ext: string | null } | null>(null);
  const [open, setOpen] = useState<Record<string, boolean>>({}); const [edit, setEdit] = useState<string | null>(null); const [draft, setDraft] = useState<Record<string, string>>({});
  const [np, setNp] = useState<{ d: string; p: string } | null>(null); const [no, setNo] = useState<Record<string, string> | null>(null); const [qc, setQc] = useState(false);
  const [err, setErr] = useState(''); const [ln, setLn] = useState<string | null>(null); const [psMore, setPsMore] = useState(true); const [ue, setUe] = useState<{ k: string; v: string } | null>(null); const [noteTick, setNoteTick] = useState(0);

  const load = useCallback(async () => {
    const { data: r, error: e } = await supabase.from('listings').select('*').eq('id', id!).maybeSingle();
    if (e || !r) { setErr(e?.message ?? 'Listing not found'); return; }
    setL(r as L);
    const [p, pr, of, c, a, nt, rh, op] = await Promise.all([
      supabase.from('properties').select('id,unit,owner_name,street,city,state,zip,county,apn,data,access_codes,access_notes').eq('id', r.property_id).maybeSingle(),
      supabase.from('listing_prices').select('*').eq('listing_id', r.id).order('effective_date').order('id'),
      supabase.from('listing_offers').select('*').eq('listing_id', r.id).order('offer_date', { ascending: false }),
      supabase.from('contacts').select('id,name,email,phone,kinds,account_id').order('name'), supabase.from('accounts').select('id,name,types,phone,default_agent_contact_id').order('name'),
      supabase.from('notes').select('body').eq('property_id', r.property_id).eq('pin', 'Critical'),
      supabase.from('rehabs').select('id,notes_for_listing_agent,actual_end_date,start_date,orig_end_date,ext_end_date').eq('opportunity_id', r.opportunity_id).maybeSingle(),
      supabase.from('opportunities').select('purchase_price,purchase_date,label,type,data').eq('id', r.opportunity_id).maybeSingle()]);
    setProp(p.data as never); setPrices((pr.data ?? []) as P[]); setOffers((of.data ?? []) as O[]); setCts((c.data ?? []) as Ct[]); setAcs((a.data ?? []) as Ac[]); setOpp(op.data as never);
    setCrit(((nt.data ?? []) as { body: string }[]).map((x) => x.body));
    const R = rh.data as { id: string; notes_for_listing_agent: string | null; actual_end_date: string | null; start_date: string | null; orig_end_date: string | null; ext_end_date: string | null } | null; setRehab(R ? { id: R.id, t: R.notes_for_listing_agent ?? '', done: R.actual_end_date, start: R.start_date, orig: R.orig_end_date, ext: R.ext_end_date } : null);
  }, [id]);
  useEffect(() => { void load(); }, [load]);
  if (!l) return <div className="card pad">{err || 'Loading…'}</div>;

  const run = async (p: PromiseLike<{ error: { message: string } | null }>) => { const { error } = await p; setErr(error?.message ?? ''); await load(); };
  const acc = offers.find((o) => o.status === 'accepted');
  const addr = prop ? `${prop.street}, ${prop.city}, ${prop.state} ${prop.zip}` : '';
  const orig = prices[0]?.price ?? 0, cur = prices[prices.length - 1]?.price ?? 0;
  const high = Math.max(0, ...offers.map((o) => o.amount));

  // stored values: listing columns first, then the data blob, then defaults taken from the accepted offer
  const col: Record<string, string> = { mls: l.mls_number ?? '', listdate: l.list_date ?? '', pending: l.pending_date ?? '', ec: l.est_coe ?? '', act: l.actual_coe ?? '', sold: l.closed_price ? String(l.closed_price) : '', lbnotes: l.lockbox_notes ?? '', agent: l.agent_contact_id ?? '' };
  // Section 7 / Section 2 values that feed the Property Profile and Summary
  const trk = (opp?.data?.trk ?? {}) as { pur?: Record<string, string>; hist?: Record<string, { co?: string; agent?: string }> }; const dsv = ((opp?.data?.ds ?? {}) as { v?: Record<string, string> }).v ?? {};
  const client = trk.pur?.vest || dsv.bVest || '';
  const lh = trk.hist?.Listing; const lcAcct = acs.find((a) => a.id === lh?.co); const listCo = lcAcct?.name ?? lh?.co ?? '';
  const s7Agent = lh?.agent || lcAcct?.default_agent_contact_id || '';
  const def: Record<string, string> = { pname: streetName(prop?.street), agent: s7Agent, ...(acc ? { buyers: acc.data?.buyer || acc.buyer_name, offerdate: acc.offer_date, loan: acc.loan_type ?? '', deposit: String(acc.emd || ''), contract: String(acc.amount), credit: String(acc.seller_credit || ''), bagent: acc.buyer_agent_contact_id ?? '', lender: acc.data?.lender ?? '', lagent: acc.data?.lagent ?? '' } : {}) };
  const V = (k: string) => (draft[k] !== undefined && edit ? draft[k] : (col[k] || l.data?.[k] || '')); // saved
  const g = (k: string) => (edit && draft[k] !== undefined ? draft[k] : (col[k] || l.data?.[k] || def[k] || ''));
  const fromOffer = (k: string) => !(col[k] || l.data?.[k]) && !!def[k];
  void V;
  const accDays = acc?.escrow_days ?? 30;
  const cc = g('cc') || (g('pending') ? addDays(g('pending'), accDays) : '');
  const coe = g('act') || g('ext') || cc || g('ec');
  const sold = n(g('sold')), cn = n(g('contract')), cr = n(g('credit')), comm = cn * n(g('commpct')) / 100, hasC = cn > 0, hasS = sold > 0;
  const dom = g('listdate') ? dd(g('listdate'), g('pending') || today()) : null;
  const buyPrice = n(opp?.purchase_price), buyDate = opp?.purchase_date ?? '';
  const finalClose = g('finalclose') || g('act');
  const ct = (cid: string) => cts.find((c) => c.id === cid), ac = (aid: string) => acs.find((a) => a.id === aid);
  const eo = ct(g('escofficer')), bag = ct(g('bagent'));
  const lastChange = prices[prices.length - 1]?.effective_date ?? '';
  const DASH = '—';

    const offSt = l.status === 'off_market' ? (l.data?.offSt ?? '') : '';
  const pd = (prop?.data ?? {}) as Record<string, string>;
  const cards: { id: string; title: string; sub: string; fields: Fd[]; bg?: string; bd?: string; pre?: React.ReactNode; hdr?: React.ReactNode }[] = [
    { id: 'ld', title: 'Listing Details & Price History', bg: '#FFFBEA', bd: '#EBD48A', sub: `MLS# ${g('mls') || DASH} · listed ${g('listdate') ? fmtDate(g('listdate')) : DASH}`, fields: [
      { k: 'prevl', l: 'Previously listed', t: 'sel', o: YN }, { k: 'mls', l: 'MLS number', t: 'text' }, { k: 'listdate', l: 'List date', t: 'date' }, { k: 'expdate', l: 'Expiration date', t: 'date' },
      { calc: 'Original list price', v: orig ? money(orig) : DASH }, { calc: 'Current list price', v: cur ? money(cur) : DASH }, { k: 'tdr', l: 'TDR date', t: 'date' }, { calc: 'TDR + 90', v: g('tdr') ? fmtDate(addDays(g('tdr'), 90)) : DASH }, { k: 'supra', l: 'Supra serial', t: 'text' }] },
    { id: 'cp', title: 'Contract & proceeds', sub: hasC ? money(cn) + (g('buyers') ? ' · ' + g('buyers') : '') : 'No contract yet', fields: [
      { calc: 'Property status', v: offSt || LST[l.status], note: 'from Property Profile' }, { k: 'buyers', l: 'Buyer(s)', t: 'text' }, { k: 'offerdate', l: 'Offer date', t: 'date' }, { k: 'loan', l: 'Loan type', t: 'sel', o: ['Conventional', 'FHA', 'VA', 'Cash', 'Other'] },
      { k: 'deposit', l: 'Deposit / EMD', t: 'money' }, { k: 'pending', l: 'Sale pending date', t: 'date' }, { k: 'cp', l: 'Contingency period', t: 'num', ph: 'e.g. 17 days', unit: 'days' }, { k: 'scp', l: 'Seller contingency period', t: 'num', ph: 'e.g. 10 days', unit: 'days' },
      { k: 'contract', l: 'Contract price', t: 'money' }, { k: 'credit', l: 'Seller credit', t: 'money' }, { calc: 'Net to seller', v: hasC ? money(cn - cr) : DASH, note: 'calculated' }] },
    { id: 'ac', title: 'Agent compensation', sub: g('commpct') ? g('commpct') + '%' : '', fields: [
      { k: 'commpct', l: 'Sales commission', t: 'pct' }, { calc: 'Commission amount', v: hasC ? money(comm) : DASH, note: 'calculated' }, { calc: 'Est. net after commission', v: hasC ? money(cn - cr - comm) : DASH, note: 'calculated' }] },
    { id: 'ct', title: 'Escrow / closing contacts', sub: [ac(g('closeco'))?.name, eo?.name].filter(Boolean).join(' · ') || 'No closing company yet', fields: [
      { k: 'closeco', l: 'Closing company', t: 'acct', o: ['Escrow', 'Title'] }, { k: 'escno', l: 'Escrow #', t: 'text' }, { k: 'escofficer', l: 'Escrow officer', t: 'cont', o: ['Escrow officer'] }, { k: 'tc', l: 'Transaction coordinator', t: 'cont', o: ['Transaction coordinator'] },
      { head: 'Buyer side (from accepted offer)' },
      { k: 'bagents', l: 'Buyer agent(s)', t: 'area', ph: 'Name · phone · email — one agent per line', dflt: bag ? [bag.name, bag.phone, bag.email].filter(Boolean).join(' · ') : '' },
      { k: 'lenderinfo', l: 'Lender', t: 'area', ph: 'Company · lending agent · phone · email', dflt: [ac(g('lender'))?.name, ct(g('lagent'))?.name, ct(g('lagent'))?.phone, ct(g('lagent'))?.email].filter(Boolean).join(' · ') }] },
    { id: 'cd', title: 'Contract & estimated closing dates', sub: coe ? 'Close ' + fmtDate(coe) : 'No close date set', fields: [
      { k: 'open', l: 'Escrow opened', t: 'date' }, { k: 'ec', l: 'Est. close', t: 'date' }, { calc: 'Contract close', v: cc ? fmtDate(cc) : DASH, note: 'pending date + escrow days' },
      { k: 'ext', l: 'COE extension date', t: 'date' }, { k: 'act', l: 'COE date (actual)', t: 'date' }] },
    { id: 'fc', title: 'Final close & sale result', sub: hasS ? 'Sold ' + money(sold) : 'Not sold yet', fields: [
      { k: 'finalclose', l: 'Final close date', t: 'date' }, { k: 'sold', l: 'Sold price', t: 'money' }, { k: 'lo', l: 'Listing office rating', t: 'sel', o: RATE }, { k: 'ba', l: 'Buyer agent rating', t: 'sel', o: RATE },
      { head: 'From the property record (Section 7)' }, { calc: 'Price paid', v: buyPrice ? money(buyPrice) : DASH }, { calc: 'Purchase date', v: buyDate ? fmtDate(buyDate) : DASH }, { calc: 'Days held to close', v: finalClose && buyDate ? String(Math.max(0, dd(buyDate, finalClose))) : DASH },
      { head: 'Calculated' }, { calc: 'Sold vs list price', v: hasS && cur ? pct(sold / cur * 100) : DASH }, { calc: 'Days listed to close', v: g('listdate') && finalClose ? String(Math.max(0, dd(g('listdate'), finalClose))) : DASH },
      { calc: 'Net after commission & credit', v: hasS ? money(sold - cr - sold * n(g('commpct')) / 100) : DASH }, { calc: 'Gross vs price paid', v: hasS && buyPrice ? money(sold - cr - sold * n(g('commpct')) / 100 - buyPrice) : DASH }] },
    { id: 'pr', title: 'Property Profile', bg: '#EAF1FF', bd: '#BCD0F5', sub: client ? 'Client: ' + client : '', fields: [
      { k: 'pname', l: 'Property name', t: 'text', big: true }, { bold: 'Important Information', v: crit.join(' · ') || '—' },
      { calc: 'Property Status', v: offSt || LST[l.status] }, { calc: 'Client', v: client || DASH },
      { calc: 'Street Address', v: [prop?.street, prop?.unit].filter(Boolean).join(' ') || DASH }, { calc: 'List Company', v: listCo || DASH },
      { calc: 'City', v: prop?.city || DASH }, { k: 'agent', l: 'Agent', t: 'cont', o: ['Agent'] },
      { calc: 'State', v: prop?.state || DASH }, { k: 'signname', l: 'Name on “For Sale” sign', t: 'text' },
      { calc: 'Zip', v: prop?.zip || DASH }, { k: 'saletype', l: 'Sale Type', t: 'sel', o: ['Investor', 'Owner-occupant', 'Other'] },
      { calc: 'County', v: prop?.county || DASH }, { calc: 'Acquisition Type', v: ({ nts: 'Trustee sale', mls_offer: 'MLS offer', direct_offer: 'Direct offer' } as Record<string, string>)[opp?.type ?? ''] ?? DASH },
      { head: 'Links' }, { url: 'urlStd', l: 'Standard Photos' }, { url: 'urlLst', l: 'Listing Photos' }, { url: 'urlBox', l: 'Professional Photos' }, { lnk: 'Google map to property', href: 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(addr) }] },
    { id: 'ps', title: 'Property Summary', bg: '#E8F7EE', bd: '#AEDDC0', sub: [pd.beds && pd.beds + ' bd', pd.baths && pd.baths + ' ba', pd.sqft && pd.sqft + ' sf', pd.built && 'built ' + pd.built].filter(Boolean).join(' · '),
      hdr: <span style={{ display: 'inline-flex', flexWrap: 'wrap', gap: '2px 18px', fontSize: 16, fontWeight: 800 }}>{([['Built', pd.built], ['Beds', pd.beds], ['Baths', pd.baths], ['Sq Ft', pd.sqft], ['Lot Sq', pd.lot], ['Parking', pd.garage]] as [string, string | undefined][]).map(([k, v]) => <span key={k}><span className="hint" style={{ fontWeight: 500, fontSize: 12 }}>{k} </span>{v || '—'}</span>)}</span>,
      pre: <div className="stack" style={{ gap: 8 }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(96px, 1fr))', gap: '8px 16px' }}>{([['APN', prop?.apn], ['County', prop?.county], ['HOA', g('hoa')], ['Built', pd.built], ['Beds', pd.beds], ['Baths', pd.baths], ['SqFt', pd.sqft], ['Lot', pd.lot ? pd.lot + (/sf|sq/i.test(pd.lot) ? '' : ' sf') : ''], ['Garage', pd.garage]] as [string, string | null | undefined][]).map(([k, v]) => <div key={k}><div className="hint" style={{ fontSize: 11, letterSpacing: '.04em', textTransform: 'uppercase' }}>{k}</div><b style={{ overflowWrap: 'anywhere' }}>{v || '—'}</b></div>)}</div>
        <div style={{ fontSize: 12 }}><span className="hint" style={{ textTransform: 'uppercase', letterSpacing: '.04em', fontSize: 11 }}>Legal description </span>{pd.legal || '—'}</div>
        <div style={{ borderTop: '1px solid #CFE6D6', paddingTop: 8 }}><button className="link" style={{ fontWeight: 700 }} onClick={() => setPsMore(!psMore)}>{psMore ? '▾' : '▸'} More Property Details</button></div></div>,
      fields: [
      { calc: 'Address', v: [prop?.street, prop?.unit].filter(Boolean).join(' ') || DASH }, { calc: 'Square Footage', v: pd.sqft || DASH },
      { calc: 'City / State / Zip', v: prop ? `${prop.city}, ${prop.state} ${prop.zip ?? ''}` : DASH }, { calc: 'Bed / Bath', v: pd.beds || pd.baths ? `${pd.beds || DASH} / ${pd.baths || DASH}` : DASH },
      { calc: 'County', v: prop?.county || DASH }, { calc: 'Year Built', v: pd.built || DASH },
      { calc: 'Property Status', v: offSt || LST[l.status] }, { calc: 'Lot Size', v: pd.lot || DASH },
      { calc: 'APN', v: prop?.apn || DASH }, { calc: 'Garage', v: pd.garage || DASH },
      { calc: 'County Use Code', v: pd.use || DASH }, { calc: 'Legal Description', v: pd.legal || DASH },
      { gap: 14 },
      { k: 'school', l: 'School District', t: 'text' }, { calc: 'Stories', v: pd.stories || DASH },
      { k: 'otherimp', l: 'Other Improvements', t: 'text' }, { k: 'proptype', l: 'Type of Property', t: 'text' },
      { k: 'usedesc', l: 'County Use Code (description)', t: 'text' }, { k: 'units', l: 'Number of Units', t: 'text' },
      { k: 'ulu', l: 'Universal Land Use', t: 'text' }, { k: 'garagetype', l: 'Garage Type', t: 'text' },
      { k: 'hoa', l: 'HOA', t: 'sel', o: YN }] },
    { id: 'mk', bg: '#FFF6F6', bd: '#F2C9C9', title: 'Marketing & sign', sub: g('signneeded') === 'Yes' ? 'Sign needed' : '', fields: [
      { k: 'signneeded', l: 'Sign needed', t: 'sel', o: YN }, { k: 'signup', l: 'Sign up', t: 'date' }, { k: 'signdown', l: 'Sign down', t: 'date' }, { calc: 'Days sign up', v: g('signup') ? String(Math.max(0, dd(g('signup'), g('signdown') || today()))) + (g('signdown') ? '' : ' (still up)') : DASH },
      { k: 'signvendor', l: 'Sign vendor', t: 'acct', o: ['Sign vendor'] }, { k: 'signname', l: 'Name on “For Sale” sign', t: 'text', span: 2 }] },
    { id: 'hoa', bg: '#FFF6F6', bd: '#F2C9C9', title: 'HOA', sub: g('hoamonthly') ? money(n(g('hoamonthly'))) + ' / month' : '', fields: [
      { k: 'hoa', l: 'HOA', t: 'sel', o: YN }, { k: 'hoaname', l: 'HOA name', t: 'acct', o: ['HOA'] }, { k: 'hoamgmt', l: 'HOA management', t: 'acct', o: ['HOA management'] }, { k: 'hoacontact', l: 'HOA contact', t: 'cont', o: ['HOA contact'] },
      { calc: 'Contact phone', v: ct(g('hoacontact'))?.phone || DASH }, { k: 'hoamonthly', l: 'HOA monthly', t: 'money' }, { calc: 'HOA annual', v: g('hoamonthly') ? money(n(g('hoamonthly')) * 12) : DASH }, { k: 'hoanotes', l: 'HOA notes', t: 'text', span: 2 }] },
    { id: 'ut', bg: '#FFF6F6', bd: '#F2C9C9', title: 'Utilities, solar, lockbox & access', sub: '', fields: [
      { head: 'Utilities' }, { k: 'util', l: 'Utilities status', t: 'sel', o: ['Not started', 'Requested', 'On', 'Off'] },
      { head: 'Solar' }, { k: 'solar', l: 'Solar', t: 'sel', o: YN }, { k: 'solarrem', l: 'Solar remaining on property', t: 'sel', o: YN }, { k: 'solarprov', l: 'Solar provider', t: 'acct', o: ['Solar'] }, { k: 'solarct', l: 'Solar contract type', t: 'sel', o: ['Own', 'Lease'] }, { k: 'solarnotes', l: 'Solar notes', t: 'text', span: 2 },
      { head: 'Lockbox & access' }, { k: 'combo', l: 'Combo', t: 'text' }, { k: 'lbnotes', l: 'Lockbox notes', t: 'text', span: 2 }, { calc: 'Access codes (property)', v: prop?.access_codes || DASH }, { calc: 'Access notes (property)', v: prop?.access_notes || DASH }] },
  ];

  // quiet saves for the escrow checklist: write the data blob and keep the local copy in step, no reload
  const saveData = async (patch: Record<string, unknown>) => {
    const data = { ...(l.data ?? {}), ...patch } as L['data']; setL({ ...l, data });
    const { error } = await supabase.from('listings').update({ data }).eq('id', l.id); setErr(error?.message ?? '');
  };
  const startEdit = (cid: string) => { setEdit(cid); setDraft({}); setOpen({ ...open, [cid]: true }); };
  const saveCard = async () => {
    const keys = Object.keys(draft); if (!keys.length) { setEdit(null); return; }
    const data = { ...(l.data ?? {}) }; const upd: Record<string, unknown> = {};
    keys.forEach((k) => {
      const v = draft[k]; data[k] = v;
      if (k === 'mls') upd.mls_number = v || null; if (k === 'listdate') upd.list_date = v || null; if (k === 'pending') upd.pending_date = v || null; if (k === 'ec') upd.est_coe = v || null;
      if (k === 'act') upd.actual_coe = v || null; if (k === 'sold') upd.closed_price = v ? n(v) : null; if (k === 'lbnotes') upd.lockbox_notes = v || null; if (k === 'agent') upd.agent_contact_id = v || null;
    });
    await run(supabase.from('listings').update({ ...upd, data }).eq('id', l.id)); setEdit(null); setDraft({});
  };
  const setStage = (s: string) => run(supabase.from('listings').update({ status: s, ...(s === 'active' && !l.list_date ? { list_date: today() } : {}), data: { ...(l.data ?? {}), offSt: '' } }).eq('id', l.id));
  const setOff = (s: string) => run(supabase.from('listings').update({ status: s ? 'off_market' : 'active', data: { ...(l.data ?? {}), offSt: s } }).eq('id', l.id));

  const savePrice = async () => { if (!np?.d || !n(np.p)) { setErr('Enter a date and a price.'); return; } await run(supabase.from('listing_prices').insert({ listing_id: l.id, price: n(np.p), effective_date: np.d })); setNp(null); };
  const saveOffer = async () => {
    if (!no?.name.trim() || !n(no.amount)) { setErr('Enter an offer name and an amount.'); return; }
    const { data, error } = await supabase.from('listing_offers').insert({ listing_id: l.id, buyer_name: no.name.trim(), buyer_agent_contact_id: no.agent || null, offer_date: no.date || today(), amount: n(no.amount), seller_credit: n(no.credit), emd: n(no.emd), loan_type: no.loan || null, escrow_days: no.days ? Math.round(n(no.days)) : null, data: { name: no.name.trim() } }).select('id').single();
    if (error) { setErr(error.message); return; }
    setNo(null); setErr(''); nav(`/listings/${l.id}/offers/${(data as { id: string }).id}`);
  };
  const newOffer = () => setNo({ name: '', date: today(), amount: '', credit: '', emd: '', loan: '', days: '30', agent: '' });
  const agentList = cts.filter((c) => c.kinds.includes('Agent') || c.kinds.includes('Outside agent')); const agents = agentList.length ? agentList : cts;

  const renderField = (f: Fd, i: number) => {
    if ('gap' in f) return <div key={i} style={{ gridColumn: '1 / -1', height: f.gap }} />;
    if ('head' in f) return <div key={i} style={{ gridColumn: '1 / -1', fontWeight: 700, fontSize: 12, letterSpacing: '.06em', textTransform: 'uppercase', color: '#5B6784', borderBottom: '2px solid #E7EBF3', padding: '8px 0 4px' }}>{f.head}</div>;
    const inl = openId === 'ld' || openId === 'ps' || openId === 'pr' || EC4.includes(openId); const rowSt: React.CSSProperties = { display: 'grid', gridTemplateColumns: 'minmax(120px, 42%) minmax(0, 1fr)', alignItems: 'center', columnGap: 10, borderBottom: '1px solid ' + (openId === 'ps' ? '#CFE6D6' : openId === 'pr' ? '#D3DEF3' : EC4.includes(openId) ? '#D7EEF1' : '#EBD9A0'), minHeight: 40, padding: '4px 2px' };
    if ('wide' in f) return <div key={i} style={{ gridColumn: '1 / -1' }}><div className="hint">{f.wide}</div><b style={{ fontWeight: 800, overflowWrap: 'anywhere' }}>{f.v}</b></div>;
    const rt: React.CSSProperties | undefined = (openId === 'ld' || EC4.includes(openId)) && edit !== openId ? { textAlign: 'right' } : undefined; // Listing Details: values sit against the right edge
    if ('bold' in f) return <div key={i} style={rowSt}><b>{f.bold}</b><b style={{ overflowWrap: 'anywhere' }}>{f.v}</b></div>;
    if ('url' in f) { const cur = g(f.url); const editing = ue?.k === f.url; return <div key={i} style={{ ...rowSt, gridColumn: '1 / -1' }}><span className="hint">{f.l}</span>
      {editing ? <span className="row" style={{ gap: 6 }}><input style={{ flex: 1 }} autoFocus placeholder="https://…" value={ue!.v} onChange={(e) => setUe({ k: f.url, v: e.target.value })} /><button className="btn pri sm" onClick={() => { const v = ue!.v.trim(); if (v && !/^https?:\/\//i.test(v)) { setErr('The link must start with https://'); return; } setErr(''); void saveData({ [f.url]: v }); setUe(null); }}>Save</button><button className="btn sm" onClick={() => setUe(null)}>Cancel</button></span>
        : <span className="row" style={{ gap: 8, flexWrap: 'nowrap' }}>{cur ? <a href={cur} target="_blank" rel="noopener noreferrer" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 'min(420px, 60%)' }}>{cur}</a> : <span className="hint">—</span>}<button className="btn sm" onClick={() => setUe({ k: f.url, v: cur })}>Edit</button></span>}</div>; }
    if ('lnk' in f) return <div key={i} style={{ ...rowSt, gridColumn: '1 / -1' }}><span className="hint">Google Map to Property</span><a href={f.href} target="_blank" rel="noopener noreferrer">Open in Google Maps</a></div>;
    if ('calc' in f) return inl ? <div key={i} style={rowSt}><span className="hint">{f.calc}</span><span style={{ textAlign: 'right' }}><b style={rt}>{f.v}</b>{f.note && <span className="hint" style={{ fontSize: 11, marginLeft: 6 }}>{f.note}</span>}</span></div> : <div key={i}><div className="hint">{f.calc}</div><b style={{ color: '#4C1D95' }}>{f.v}</b></div>;
    const span = f.span ? { gridColumn: `span ${f.span}` } : undefined; const val = g(f.k) || (f.dflt ?? '');
    if (f.t === 'area') return <div key={i} style={{ gridColumn: '1 / -1', padding: '6px 2px' }}><div className="hint" style={{ marginBottom: 4 }}>{f.l}</div>{edit === openId ? <textarea rows={3} style={{ width: '100%' }} placeholder={f.ph} value={val} onChange={(e) => setDraft({ ...draft, [f.k]: e.target.value })} /> : val ? <div style={{ whiteSpace: 'pre-wrap', fontWeight: 700, overflowWrap: 'anywhere' }}>{val}</div> : <span className="hint">—</span>}</div>;
    if (edit !== openId && f.big) return <div key={i} style={{ fontWeight: 800, fontSize: 17, padding: '4px 2px', borderBottom: '1px solid #D3DEF3' }}>{val || '—'}</div>;
    if (edit !== openId) { // read-only view
      let show: string = val;
      if (f.t === 'date') show = val ? fmtDate(val) : ''; else if (f.t === 'money') show = val ? money(n(val)) : ''; else if (f.t === 'pct') show = val ? val + '%' : ''; else if (f.unit && val) show = val + ' ' + f.unit;
      else if (f.t === 'cont') show = ct(val)?.name ?? ''; else if (f.t === 'acct') show = ac(val)?.name ?? '';
      if (inl) return <div key={i} style={rowSt}><span className="hint">{f.l}</span><span style={rt}>{show ? <b style={{ overflowWrap: 'anywhere' }}>{show}</b> : <span className="hint">—</span>}</span></div>;
      return <div key={i} style={span}><div className="hint">{f.l}</div>{show ? <b style={{ overflowWrap: 'anywhere' }}>{show}</b> : <span className="hint">—</span>}{fromOffer(f.k) && show && <span className="hint"> · {f.k === 'agent' ? 'default from Section 7' : 'from accepted offer'}</span>}</div>;
    }
    const set = (x: string) => setDraft({ ...draft, [f.k]: x });
    let inp: React.ReactNode;
    if (f.t === 'sel') inp = <select value={val} onChange={(e) => set(e.target.value)}><option value="" />{f.o!.map((x) => <option key={x}>{x}</option>)}</select>;
    else if (f.t === 'cont') inp = <CrmSelect kind="contact" tags={f.o} value={val} onChange={(x) => set(x)} onCreated={() => void load()} />;
    else if (f.t === 'acct') inp = <CrmSelect kind="account" tags={f.o} value={val} onChange={(x) => set(x)} onCreated={() => void load()} />;
    else if (f.k === 'expdate') inp = <span className="row" style={{ gap: 6, flexWrap: 'nowrap' }}><select title="Add days to the list date (today if there is no list date)" style={{ width: 78 }} value="" onChange={(e) => { if (e.target.value) set(addDays(g('listdate') || today(), Number(e.target.value))); }}><option value="">+ days</option>{[30, 60, 90, 120].map((d) => <option key={d} value={d}>+ {d}</option>)}</select><input type="date" value={val} onChange={(e) => set(e.target.value)} /></span>;
    else inp = <input type={f.t === 'date' ? 'date' : 'text'} placeholder={f.ph} value={val} onChange={(e) => set(e.target.value)} />;
    if (inl) return <div key={i} style={rowSt}><span className="hint">{f.l}</span>{inp}</div>;
    return <div key={i} style={span}><label>{f.l}{inp}</label></div>;
  };
  let openId = '';

  const tile = (label: string, v: string, note: string, tone = '') => <div className="card pad" style={{ background: tone }}><div className="hint">{label}</div><b style={{ fontSize: 20 }}>{v}</b><div className="hint">{note}</div></div>;
  const offersQuick = { label: 'Offers', count: offers.length, content: (
    <div className="stack" style={{ gap: 6 }}>
      <div className="row"><b>Offers on this listing</b><span className="hint">{offers.length ? `High ${money(high)}` : ''}{acc ? ` · Accepted: ${acc.buyer_name}` : ' · None accepted'}</span></div>
      <table className="grid"><thead><tr><th>Offer</th><th>Date</th><th>Amount</th><th>% list</th><th>Concessions</th><th>Net offer</th><th>Loan</th><th>Buyer agent</th><th>Status</th></tr></thead><tbody>
        {offers.map((o) => <tr key={o.id}><td><Link to={`/listings/${l.id}/offers/${o.id}`}><b>{o.buyer_name}</b></Link></td><td>{fmtDate(o.offer_date)}</td><td>{money(o.amount)}</td><td>{cur ? pct(o.amount / cur * 100) : DASH}</td><td>{money(o.seller_credit)}</td><td><b>{money(o.amount - o.seller_credit)}</b></td><td>{o.loan_type ?? DASH}</td><td>{ct(o.buyer_agent_contact_id ?? '')?.name ?? DASH}</td><td><span className={'tag' + (o.status === 'accepted' ? ' st-purchased' : '')}>{OSL[o.status]}</span></td></tr>)}
        {!offers.length && <tr><td colSpan={9} className="hint">No offers yet.</td></tr>}</tbody></table></div>) };
  const OffersCard = (
    <div className="card pad stack">
      <div className="row" style={{ cursor: 'pointer' }} onClick={() => setOpen({ ...open, of: !(open.of ?? true) })}><b>{(open.of ?? true) ? '▾' : '▸'} Offers</b><span className="hint">{offers.length ? `${offers.length} ${offers.length === 1 ? 'offer' : 'offers'} · high ${money(high)}` : 'No offers yet'} · {acc ? 'Accepted: ' + acc.buyer_name : 'None accepted'}</span><span className="grow" />
        <button className="btn pri" onClick={(e) => { e.stopPropagation(); newOffer(); setOpen({ ...open, of: true }); }}>+ New offer</button></div>
      {(open.of ?? true) && <>
        {no && <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,.45)', zIndex: 50, display: 'flex', alignItems: 'center', justifyContent: 'center' }} onClick={() => setNo(null)}>
          <div className="card pad stack" style={{ width: 460, background: '#fff' }} onClick={(e) => e.stopPropagation()}><b>New offer</b><span className="hint">Enter the basics. You will go straight to the full Offer page to finish it.</span>
            <label>Buyer / offer name<input autoFocus value={no.name} onChange={(e) => setNo({ ...no, name: e.target.value })} /></label>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <label>Offer date<input type="date" value={no.date} onChange={(e) => setNo({ ...no, date: e.target.value })} /></label>
              <label>Offer amount<input value={no.amount} onChange={(e) => setNo({ ...no, amount: e.target.value })} /></label>
              <label>Seller credit<input value={no.credit} onChange={(e) => setNo({ ...no, credit: e.target.value })} /></label>
              <label>Deposit (EMD)<input value={no.emd} onChange={(e) => setNo({ ...no, emd: e.target.value })} /></label>
              <label>Loan type<select value={no.loan} onChange={(e) => setNo({ ...no, loan: e.target.value })}><option value="" />{['Conventional', 'FHA', 'VA', 'Cash', 'Other'].map((x) => <option key={x}>{x}</option>)}</select></label>
              <label>Escrow days<input value={no.days} onChange={(e) => setNo({ ...no, days: e.target.value })} /></label></div>
            <label>Buyer agent (from CRM)<div className="row"><select style={{ flex: 1 }} value={no.agent} onChange={(e) => setNo({ ...no, agent: e.target.value })}><option value="">— none —</option>{agents.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select><button className="btn" title="Add a new agent to the CRM" onClick={() => setQc(true)}>+</button></div></label>
            {err && <p className="err">{err}</p>}
            <div className="row"><button className="btn pri" onClick={() => void saveOffer()}>Save and open offer</button><button className="btn" onClick={() => setNo(null)}>Cancel</button></div></div>
          {qc && <QuickContact kinds={['Agent']} title="Add buyer agent to CRM" onClose={() => setQc(false)} onCreated={(c) => { setCts([...cts, { id: c.id, name: c.name, phone: c.phone, email: c.email, kinds: ['Agent'], account_id: null }]); setNo({ ...no, agent: c.id }); setQc(false); }} />}
        </div>}
        <table className="grid"><thead><tr><th>Offer</th><th>Date</th><th>Amount</th><th>% list</th><th>Concessions</th><th>Net offer</th><th>Loan</th><th>Buyer agent</th><th>Status</th><th /></tr></thead><tbody>
          {offers.map((o) => <tr key={o.id}><td><Link to={`/listings/${l.id}/offers/${o.id}`}><b>{o.buyer_name}</b></Link>{o.escrow_days ? <div className="hint">{o.escrow_days}-day escrow</div> : null}</td><td>{fmtDate(o.offer_date)}</td><td>{money(o.amount)}</td><td>{cur ? pct(o.amount / cur * 100) : DASH}</td><td>{money(o.seller_credit)}</td><td><b>{money(o.amount - o.seller_credit)}</b></td><td>{o.loan_type ?? DASH}</td><td>{ct(o.buyer_agent_contact_id ?? '')?.name ?? DASH}</td>
            <td><span className={'tag' + (o.status === 'accepted' ? ' st-purchased' : '')}>{OSL[o.status]}</span></td>
            <td style={{ whiteSpace: 'nowrap' }}>{o.status === 'accepted' ? <button className="btn" onClick={() => void run(supabase.rpc('undo_accepted_offer', { p_offer: o.id }))}>Undo accept</button> : <select value="" onChange={(e) => { const v = e.target.value; if (v === 'accept') void run(supabase.rpc('accept_offer', { p_offer: o.id })); else if (v) void run(supabase.from('listing_offers').update({ status: v === 'counter' ? 'countered' : 'rejected' }).eq('id', o.id)); }}><option value="">Respond…</option><option value="counter">Counter</option><option value="accept">Accept</option><option value="reject">Reject</option></select>} <button className="btn" onClick={() => nav(`/listings/${l.id}/offers/${o.id}`)}>Open</button></td></tr>)}
          {!offers.length && <tr><td colSpan={10} className="hint">No offers yet. Use New offer when one comes in.</td></tr>}</tbody></table></>}
    </div>);
  const ESC_IDS = ['cp', 'ct', 'cd', 'ac', 'fc']; const TOP_IDS = ['pr', 'ps']; const RED_IDS = ['mk', 'hoa', 'ut'];
  const prCard = (c: (typeof cards)[number], cols = 4) => {
    const isEdit = edit === c.id, isOpen = open[c.id] ?? (ESC_IDS.includes(c.id) || TOP_IDS.includes(c.id) || RED_IDS.includes(c.id) || c.id === 'ld'), real = c.fields.filter((f): f is Extract<Fd, { k: string }> => 'k' in f), filled = real.filter((f) => g(f.k)).length;
    openId = c.id;
    if (EC4.includes(c.id)) return <div key={c.id} style={{ display: 'flex', flexDirection: 'column' }}>
      <div className="row" style={{ borderBottom: '2px solid #9FD3DA', paddingBottom: 3, marginBottom: 2 }}><b style={{ textTransform: 'uppercase', fontSize: 12, letterSpacing: '.05em', color: '#0E7C8A' }}>{c.title}</b><span className="grow" />{!isEdit && <button className="btn sm" onClick={() => startEdit(c.id)}>Edit</button>}</div>
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)' }}>{c.fields.map(renderField)}</div>
      {isEdit && <div className="row" style={{ marginTop: 8 }}><button className="btn pri" onClick={() => void saveCard()}>Save</button><button className="btn" onClick={() => { setEdit(null); setDraft({}); }}>Cancel</button></div>}</div>;
    return <div key={c.id} className="card pad stack" style={{ ...(c.bg ? { background: c.bg, borderColor: c.bd } : {}), ...(isEdit ? { border: '2px solid #1E3A8A' } : {}) }}>
      <div className="row" style={{ cursor: 'pointer' }} onClick={() => setOpen({ ...open, [c.id]: !isOpen })}><b>{isOpen || isEdit ? '▾' : '▸'} {c.title}</b>{c.id === 'ps' && (isOpen || isEdit) ? null : (c.hdr ?? <span className="hint">{c.sub}</span>)}<span className="grow" />{real.length > 0 && <span className="hint">{filled} of {real.length} filled</span>}
        {isOpen && !isEdit && <button className="btn" onClick={(e) => { e.stopPropagation(); startEdit(c.id); }}>Edit</button>}</div>
      {(isOpen || isEdit) && <>
        {isEdit && <div className="hint">Editing. Save keeps your changes, Cancel puts back what was there.</div>}
        {c.pre}
        {c.id === 'ps' && !psMore && !isEdit ? null : c.id === 'ld' ? <div className="esc-cols"><div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: '10px' }}>{c.fields.map(renderField)}</div>
          <div className="stack"><div className="row"><b>Price history</b><span className="grow" /><button className="btn" onClick={() => setNp({ d: today(), p: '' })}>+ Price change</button></div>
          {np && <div className="row wrap" style={{ alignItems: 'flex-end' }}><label>Change date<input type="date" value={np.d} onChange={(e) => setNp({ ...np, d: e.target.value })} /></label><label>New list price<input value={np.p} onChange={(e) => setNp({ ...np, p: e.target.value })} /></label><button className="btn pri" onClick={() => void savePrice()}>Save</button><button className="btn" onClick={() => setNp(null)}>Cancel</button></div>}
          <table className="grid"><thead><tr><th>Date</th><th>Event</th><th>Price</th><th>Change</th><th /></tr></thead><tbody>
            {prices.map((p, i) => <tr key={p.id}><td>{fmtDate(p.effective_date)}</td><td>{i === 0 ? 'Listed' : p.price < prices[i - 1].price ? 'Price reduction' : 'Price increase'}</td><td>{money(p.price)}</td><td>{i ? money(p.price - prices[i - 1].price) : DASH}</td><td>{i > 0 && <button className="btn" onClick={() => void run(supabase.from('listing_prices').delete().eq('id', p.id))}>×</button>}</td></tr>)}</tbody></table></div></div>
          : <div style={{ display: 'grid', gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gap: c.id === 'ps' || c.id === 'pr' ? '0 56px' : '12px 16px' }}>{c.fields.map(renderField)}</div>}
        {c.id === 'ld' && <div className="stack"><b>Listing notes</b><textarea rows={9} value={ln ?? l.listing_notes ?? ''} onChange={(e) => setLn(e.target.value)} placeholder="Paste or type the full property description / notes for everyone working this listing" />
          <div className="row"><span className="hint">{(ln ?? l.listing_notes ?? '').length.toLocaleString()} characters{ln !== null && ln !== (l.listing_notes ?? '') ? ' · unsaved changes' : ''}</span><span className="grow" /><button className="btn pri" disabled={ln === null || ln === (l.listing_notes ?? '')} onClick={() => { void run(supabase.from('listings').update({ listing_notes: ln || null }).eq('id', l.id)).then(() => setLn(null)); }}>Save notes</button></div>
          <div className="row hint" style={{ borderTop: '1px solid #EBD48A', paddingTop: 8 }}><span>Created {fmtDate(String((l as unknown as { created_at?: string }).created_at ?? '').slice(0, 10))}</span><span className="grow" /><span>Last modified {fmtDate(String((l as unknown as { updated_at?: string }).updated_at ?? '').slice(0, 10))}</span></div></div>}
        {isEdit && <div className="row"><button className="btn pri" onClick={() => void saveCard()}>Save</button><button className="btn" onClick={() => { setEdit(null); setDraft({}); }}>Cancel</button></div>}
      </>}</div>;
  };

  return (
    <div className="stack">
      <div className="hint"><Link to="/listings">← Listings</Link> / {prop && <Link to={`/properties/${prop.id}`}>{addr}</Link>} / Listing</div>
      <div className="row"><h1 style={{ margin: 0 }}>{addr}</h1><span className="tag">{offSt || LST[l.status]}</span><span className="grow" /><button className="btn" onClick={newOffer}>+ New offer</button></div>
      {err && <p className="err">{err}</p>}
      {prCard(cards.find((c) => c.id === 'pr')!, 2)}
      {prCard(cards.find((c) => c.id === 'ps')!, 2)}
      <div className="card pad stack" style={{ background: '#FFF8DC', borderColor: '#EBD48A' }}>
        <div className="row wrap"><b style={{ fontSize: 17 }}>Listing Information</b><span className="tag">Agent workspace</span><span className="hint">Section 6 · Sales</span><span className="grow" />
          <button className="btn" onClick={() => setNoteTick((x) => x + 1)}>New note</button><button className="btn pri" onClick={() => startEdit('ld')}>Edit listing</button></div>
        <div className="row wrap"><b>{addr}</b><span className="tag">{offSt || LST[l.status]}</span></div>
        {(() => {
          // the stage between purchase and listing: Eviction, Rehab or Hold, with its end date and a countdown to listing
          const hist = ((opp?.data?.trk as { hist?: Record<string, { start?: string; end?: string; status?: string }> } | undefined)?.hist ?? {});
          const items: { k: string; st: string; end: string; lab: string; link?: string }[] = [];
          if (rehab && (rehab.start || rehab.orig || rehab.ext || rehab.done)) items.push({ k: 'Rehab', st: rehab.done ? 'Done' : rehab.start ? 'In progress' : 'Not started', end: rehab.done ?? rehab.ext ?? rehab.orig ?? '', lab: rehab.done ? 'Completed' : rehab.ext ? 'Extended to' : 'Original end', link: `/rehabs/${rehab.id}` });
          for (const k of ['Eviction', 'Hold']) { const h = hist[k]; if (!h || (!h.start && !h.end)) continue; const st = h.status && h.status !== 'Auto' ? h.status : h.end ? 'Done' : h.start ? 'In progress' : 'Not started'; items.push({ k, st, end: h.end ?? '', lab: st === 'Done' ? 'Completed' : 'Est. end' }); }
          return <div className="row wrap" style={{ gap: 10, alignItems: 'center' }}><span className="hint">Purchased {opp?.purchase_date ? fmtDate(opp.purchase_date) : ''} →</span>
            {!items.length && <span className="hint">no Eviction, Rehab or Hold stage set</span>}
            {items.map((x) => { const live = x.st !== 'Done' && !!x.end, left = live ? dd(today(), x.end) : null, flag = left !== null && left <= 7;
              return <span key={x.k} className="row" style={{ gap: 8, border: '1px solid ' + (flag ? '#F4B4AE' : '#E7EBF3'), background: flag ? '#FEF3F2' : '#fff', borderRadius: 8, padding: '4px 10px' }}>
                {x.link ? <Link to={x.link}><b>{x.k}</b></Link> : <b>{x.k}</b>}<span className={'tag' + (x.st === 'Done' ? ' st-purchased' : '')}>{x.st}</span>
                {x.end && <span className="hint">{x.lab} {fmtDate(x.end)}</span>}
                {left !== null && <span>Est. days to list <b style={flag ? { color: '#B42318' } : undefined}>{left}</b>{flag && <b style={{ color: '#B42318' }} title="One week or less (or past due)"> ⚑</b>}</span>}</span>; })}</div>;
        })()}
        <div className="row wrap"><div className="lpipe">{STAGES.map((s2, i) => { const on = l.status === s2, done = STAGES.indexOf(l.status as (typeof STAGES)[number]) > i; return <div key={s2} className={'st' + (done ? ' done' : on ? ' on' : '')} onClick={() => void setStage(s2)}>{done ? '✓ ' : ''}{LST[s2]}{(() => { const dt = s2 === 'active' ? l.list_date : s2 === 'pending' ? l.pending_date : s2 === 'closed' ? l.actual_coe : null; return dt && (done || on) ? <div style={{ fontSize: 10.5, fontWeight: 400 }}>{fmtDate(dt)}</div> : null; })()}</div>; })}</div>
          {OFFS.map((s2) => <button key={s2} className={'chip' + (offSt === s2 ? ' on' : '')} style={offSt === s2 ? { background: '#FEECEB', borderColor: '#F4B4AE', color: '#B42318' } : undefined} onClick={() => void setOff(offSt === s2 ? '' : s2)}>{s2}</button>)}</div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: 10 }}>
        {tile('List price', cur ? money(cur) : DASH, orig ? 'Original ' + money(orig) : '')}{tile('Days on market', dom === null ? DASH : String(dom), g('pending') ? 'list date to pending' : 'since list date')}{tile('List date', g('listdate') ? fmtDate(g('listdate')) : DASH, 'MLS# ' + (g('mls') || DASH))}
        {tile('Days since price change', lastChange ? String(Math.max(0, dd(lastChange, today()))) : DASH, lastChange ? 'last change ' + fmtDate(lastChange) : '')}{tile('Offers', String(offers.length), offers.length ? 'High ' + money(high) : 'None yet')}{tile('Contract price', hasC ? money(cn) : DASH, hasC && cur ? pct(cn / cur * 100) + ' of list' : 'No contract yet', hasC ? '#E8F7EE' : '')}
        {tile('Days since rehab done', rehab?.done ? String(Math.max(0, dd(rehab.done, today()))) : DASH, rehab?.done ? 'completed ' + fmtDate(rehab.done) : 'Rehab not complete yet')}</div>
      <QuickLinksBar propertyId={l.property_id} opportunityId={l.opportunity_id} openNotes={noteTick} area="listing" extra={offersQuick} />
        {prCard(cards.find((c) => c.id === 'ld')!, 4)}
      </div>
      {rehab?.t && <div className="card pad"><b>Rehab notes for listing agent</b> <span className="hint">From Rehab</span><p style={{ margin: '4px 0' }}>{rehab.t}</p><Link to={`/rehabs/${rehab.id}`}>Edit on Rehab page</Link></div>}
      {OffersCard}
      <ListingEscrow key={l.id} esc={(l.data as unknown as { esc?: EscData })?.esc} opened={g('open')} cp={g('cp')} scp={g('scp')} contractClose={cc} stageLabel={offSt || LST[l.status]} onSave={(e) => void saveData({ esc: e })} onOpened={(d) => void saveData({ open: d })}
        top={<div className="esc-cols" style={{ columnGap: 40 }}><div className="stack" style={{ gap: 18 }}>{prCard(cards.find((c) => c.id === 'cp')!, 2)}{prCard(cards.find((c) => c.id === 'cd')!, 2)}</div><div className="stack" style={{ gap: 18 }}>{prCard(cards.find((c) => c.id === 'ct')!, 2)}{prCard(cards.find((c) => c.id === 'ac')!, 2)}</div></div>}
        bottom={prCard(cards.find((c) => c.id === 'fc')!, 4)} />
      <div className="card pad stack" style={{ background: '#FDECEC', borderColor: '#F2C9C9' }}>
        <div className="row wrap"><b style={{ fontSize: 17 }}>Property, Agent &amp; Marketing</b><span className="tag">Property fields pull from the property record</span><span className="grow" />
          {prop && <Link to={`/properties/${prop.id}`}>Open property record →</Link>}<Link to="/admin">Open Admin Dashboard →</Link></div>
        <div className="esc-cols"><div className="stack">{prCard(cards.find((c) => c.id === 'mk')!, 2)}{prCard(cards.find((c) => c.id === 'hoa')!, 2)}</div><div className="stack">{prCard(cards.find((c) => c.id === 'ut')!, 2)}</div></div>
      </div>
      <ListingDocs propertyId={l.property_id} opportunityId={l.opportunity_id} />
      <p className="hint">Listing agent, status and dates also feed the Listings list. The sale result sends price, close date and sold price to Section 7 for manager review once those are entered. The transaction checklist is not built yet.</p>
    </div>);
}
