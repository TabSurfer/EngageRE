import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';

/** Section 6 "Rehab" and "Sales" tabs: a summary of this opportunity's rehab and listing, with a link to each page.
 *  Follows the Section 6 tabs in the Property Page V2 model. */

export interface OppLite { id: string; label: string; outcome: string }
const m2 = (v: number) => (v < 0 ? '-' : '') + '$' + Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const m0 = (v: number | null | undefined) => (v == null ? '—' : '$' + Math.round(v).toLocaleString('en-US'));
const fd = (d: string | null | undefined) => (d ? `${d.slice(5, 7)}/${d.slice(8, 10)}/${d.slice(0, 4)}` : '—');
const n = (v: unknown) => Number(v) || 0;
const today = () => new Date().toISOString().slice(0, 10);
const days = (a: string, b: string) => Math.round((new Date(b + 'T00:00:00').getTime() - new Date(a + 'T00:00:00').getTime()) / 86400000);
const isBought = (o: OppLite) => o.outcome === 'purchased' || o.outcome === 'rental';

const note = (title: string, text: string) => (
  <div style={{ padding: '20px 18px', borderRadius: 12, background: '#F3F5F9', border: '1px dashed #CBD3E1', display: 'flex', flexDirection: 'column', gap: 6, color: '#475467' }}>
    <b style={{ fontSize: 14, color: '#1F2937' }}>{title}</b><span style={{ fontSize: 13 }}>{text}</span></div>);
const Tile = ({ l, v, e }: { l: string; v: string; e?: boolean }) => <div className="tile" style={e ? { opacity: .7 } : undefined}><span className="lbl">{l}</span><b>{v}</b></div>;
const Tag = ({ t, bg, fg }: { t: string; bg: string; fg: string }) => <span style={{ padding: '2px 9px', borderRadius: 999, fontSize: 12, fontWeight: 600, background: bg, color: fg }}>{t}</span>;
const Head = ({ title, tag, to, link }: { title: string; tag: React.ReactNode; to: string; link: string }) => (
  <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}><h3 style={{ margin: 0, fontSize: 14 }}>{title}</h3>{tag}<span style={{ flex: 1 }} /><Link to={to} style={{ fontSize: 13, fontWeight: 600 }}>{link}</Link></div>);

interface Rh { id: string; start_date: string | null; orig_end_date: string | null; ext_end_date: string | null; actual_end_date: string | null; manager: { name: string } | null; crew: { name: string } | null }
interface Rep { id: string; code: string; description: string; vendor_contact_id: string | null; status: string; approved_amount: number }

export function RehabTab({ opp }: { opp: OppLite }) {
  const [rh, setRh] = useState<Rh | null | undefined>(undefined); const [reps, setReps] = useState<Rep[]>([]); const [adj, setAdj] = useState<Record<string, number>>({}); const [paid, setPaid] = useState<Record<string, number>>({});
  const [vend, setVend] = useState<Record<string, string>>({}); const [est, setEst] = useState<number | null>(null);
  const load = useCallback(async () => {
    setRh(undefined);
    const { data: r } = await supabase.from('rehabs').select('id,start_date,orig_end_date,ext_end_date,actual_end_date,manager:manager_contact_id(name),crew:crew_contact_id(name)').eq('opportunity_id', opp.id).maybeSingle();
    const o = await supabase.from('opportunities').select('est_rehab').eq('id', opp.id).maybeSingle();
    setEst((o.data as { est_rehab: number | null } | null)?.est_rehab ?? null);
    if (!r) { setRh(null); setReps([]); return; }
    const rr = await supabase.from('repair_requests').select('id,code,description,vendor_contact_id,status,approved_amount').eq('rehab_id', (r as unknown as Rh).id).order('code');
    const list = (rr.data ?? []) as Rep[]; setReps(list);
    const ids = list.map((x) => x.id);
    const a: Record<string, number> = {}, p: Record<string, number> = {};
    if (ids.length) {
      const [aa, pp] = await Promise.all([supabase.from('repair_adjustments').select('repair_id,amount').in('repair_id', ids), supabase.from('rehab_payments').select('repair_id,amount').in('repair_id', ids)]);
      (aa.data ?? []).forEach((x) => { a[x.repair_id as string] = (a[x.repair_id as string] ?? 0) + n(x.amount); });
      (pp.data ?? []).forEach((x) => { p[x.repair_id as string] = (p[x.repair_id as string] ?? 0) + n(x.amount); });
    }
    setAdj(a); setPaid(p);
    const vids = [...new Set(list.map((x) => x.vendor_contact_id).filter(Boolean) as string[])];
    if (vids.length) { const { data: v } = await supabase.from('contacts').select('id,name').in('id', vids); setVend(Object.fromEntries(((v ?? []) as { id: string; name: string }[]).map((c) => [c.id, c.name]))); } else setVend({});
    setRh(r as unknown as Rh);
  }, [opp.id]);
  useEffect(() => { void load(); }, [load]);

  if (rh === undefined) return <span className="hint">Loading…</span>;
  if (!rh) return note(isBought(opp) ? 'No rehab has been created for this opportunity yet' : 'No rehab started, the property is not marked Purchased',
    isBought(opp) ? 'Nothing to show here until a rehab record exists for this opportunity.' : 'Mark this opportunity Purchased in the Outcome bar above. The rehab record is created automatically at purchase.');
  const end = rh.ext_end_date ?? rh.orig_end_date, t = today();
  const st = rh.actual_end_date ? ['Completed', '#E6F6EC', '#0B6B3A'] : !rh.start_date || rh.start_date > t ? ['Not started', '#FFF3E0', '#8A4300'] : end && end < t ? ['Late', '#FDE7E7', '#9B1C1C'] : ['In progress', '#E6ECFA', '#1D4ED8'];
  const apr = (x: Rep) => n(x.approved_amount) + (adj[x.id] ?? 0);
  const scope = reps.reduce((a, x) => a + apr(x), 0), actual = reps.reduce((a, x) => a + (paid[x.id] ?? 0), 0);
  const since = rh.start_date && rh.start_date <= t ? days(rh.start_date, t) : null;
  const total = rh.start_date && rh.actual_end_date ? days(rh.start_date, rh.actual_end_date) : null;
  const SL: Record<string, string> = { requested: 'Open', approved: 'Open', in_progress: 'Open', complete: 'Complete', complete_paid: 'Complete - Inv Sent' };
  return (<div className="stack" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
    <Head title="Rehab summary" tag={<Tag t={st[0]} bg={st[1]} fg={st[2]} />} to={`/rehabs/${rh.id}`} link="Open Rehab page →" />
    <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}><Tile l="Est. rehab" v={m0(est)} /><Tile l="Approved scope" v={m0(scope)} /><Tile l="Start" v={fd(rh.start_date)} /><Tile l="Actual cost (paid)" v={m0(actual)} /><Tile l="Completion" v={fd(rh.actual_end_date ?? end)} /></div>
    <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}><Tile l="Rehab manager" v={rh.manager?.name ?? '—'} /><Tile l="Rehab crew" v={rh.crew?.name ?? '—'} /><Tile l="Days since start date" v={since == null ? '—' : String(since)} /><Tile l="Total days to complete" v={total == null ? '—' : String(total)} /></div>
    <div><div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}><span className="lbl">Repairs / tasks</span><span className="hint">{reps.length}</span></div>
      <table className="grid"><thead><tr><th>Repair</th><th>Description</th><th>Vendor</th><th>Status</th><th style={{ textAlign: 'right' }}>Approved</th><th style={{ textAlign: 'right' }}>Balance</th></tr></thead><tbody>
        {reps.map((x) => <tr key={x.id}><td><b>{x.code}</b></td><td>{x.description}</td><td>{x.vendor_contact_id ? vend[x.vendor_contact_id] ?? '—' : '—'}</td><td>{SL[x.status] ?? x.status}</td><td style={{ textAlign: 'right' }}>{m2(apr(x))}</td><td style={{ textAlign: 'right' }}>{m2(Math.round((apr(x) - (paid[x.id] ?? 0)) * 100) / 100)}</td></tr>)}
        {!reps.length && <tr><td colSpan={6} className="hint">No repairs yet. Add them on the Rehab page.</td></tr>}</tbody></table></div>
  </div>);
}

interface Ls { id: string; status: string; mls_number: string | null; list_date: string | null; est_coe: string | null; agent: { name: string } | null }
interface Pc { price: number; effective_date: string }
interface Off { id: string; buyer_name: string; offer_date: string; amount: number; seller_credit: number; emd: number; loan_type: string | null; escrow_days: number | null; status: string }
const LST: Record<string, [string, string, string]> = { coming_soon: ['Coming soon', '#EEF1F6', '#475467'], active: ['Active', '#E6F6EC', '#0B6B3A'], pending: ['Pending', '#FFF3E0', '#8A4300'], closed: ['Closed', '#EEF1F6', '#475467'], off_market: ['Off market', '#EEF1F6', '#475467'] };

export function SalesTab({ opp }: { opp: OppLite }) {
  const [ls, setLs] = useState<Ls | null | undefined>(undefined); const [prices, setPrices] = useState<Pc[]>([]); const [offers, setOffers] = useState<Off[]>([]); const [dom, setDom] = useState<number | null>(null);
  const [price, setPrice] = useState(''); const [err, setErr] = useState('');
  const load = useCallback(async () => {
    setLs(undefined);
    const { data: l } = await supabase.from('listings').select('id,status,mls_number,list_date,est_coe,agent:agent_contact_id(name)').eq('opportunity_id', opp.id).maybeSingle();
    if (!l) { setLs(null); return; }
    const id = (l as unknown as Ls).id;
    const [p, o, c] = await Promise.all([supabase.from('listing_prices').select('price,effective_date').eq('listing_id', id).order('effective_date', { ascending: false }),
      supabase.from('listing_offers').select('id,buyer_name,offer_date,amount,seller_credit,emd,loan_type,escrow_days,status').eq('listing_id', id).order('offer_date', { ascending: false }),
      supabase.from('listing_prices_current').select('days_on_market').eq('listing_id', id).maybeSingle()]);
    setPrices((p.data ?? []) as Pc[]); setOffers((o.data ?? []) as Off[]); setDom((c.data as { days_on_market: number | null } | null)?.days_on_market ?? null);
    setLs(l as unknown as Ls);
  }, [opp.id]);
  useEffect(() => { void load(); }, [load]);

  if (ls === undefined) return <span className="hint">Loading…</span>;
  if (!ls) {
    if (!isBought(opp)) return note('No listing started, the property is not marked Purchased', 'Mark this opportunity Purchased in the Outcome bar above. After that, a Listing can be created here at any time, including while rehab is running.');
    const create = async () => {
      const v = Number(price.replace(/[^0-9.]/g, '')); if (!v) { setErr('Enter the list price to create the listing.'); return; }
      const { error } = await supabase.rpc('create_listing', { p_opportunity: opp.id, p_price: v }); if (error) setErr(error.message); else { setErr(''); setPrice(''); await load(); }
    };
    return (<div className="stack" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {note('No listing yet', 'Create the Listing for this property. Rehab and Accounting stay linked, and the listing agent works from the Listing page.')}
      <div style={{ display: 'flex', gap: 10, alignItems: 'flex-end', flexWrap: 'wrap' }}><label style={{ display: 'flex', flexDirection: 'column', gap: 3 }}><span className="lbl">List price</span><input className="in" placeholder="$" value={price} onChange={(e) => setPrice(e.target.value)} /></label>
        <button className="btn pri" onClick={create}>Create listing</button>{err && <span className="err">{err}</span>}<span className="hint">Agent, MLS number and list date are set on the Listing page.</span></div></div>);
  }
  const cur = prices[0]?.price ?? null, t = LST[ls.status] ?? [ls.status, '#EEF1F6', '#475467'];
  const OS: Record<string, string> = { new: 'New', countered: 'Countered', accepted: 'Accepted', rejected: 'Rejected', expired: 'Expired', withdrawn: 'Withdrawn' };
  return (<div className="stack" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
    <Head title="Listing summary" tag={<Tag t={t[0]} bg={t[1]} fg={t[2]} />} to={`/listings/${ls.id}`} link="Open Listing page →" />
    <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}><Tile l="List price" v={m0(cur)} /><Tile l="List date" v={fd(ls.list_date)} /><Tile l="MLS number" v={ls.mls_number || '—'} /><Tile l="Days on market" v={dom == null ? '—' : String(dom)} /><Tile l="Listing agent" v={ls.agent?.name ?? '—'} /><Tile l="Est. close of escrow" v={fd(ls.est_coe)} /></div>
    <div><div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}><span className="lbl">Price history</span><span className="hint">Each change in list price, with the date</span><span style={{ flex: 1 }} /><Link to={`/listings/${ls.id}`} style={{ fontSize: 13, fontWeight: 600 }}>Change price on the Listing page →</Link></div>
      {prices.length ? <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>{prices.map((p, i) => <span key={i} className="chip">{fd(p.effective_date)} · {m0(p.price)}</span>)}</div> : <span className="hint">No price history yet.</span>}</div>
    <div><div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}><span className="lbl">Offers</span><span className="hint">{offers.length}</span></div>
      <table className="grid"><thead><tr><th>Offer · buyer</th><th>Status</th><th style={{ textAlign: 'right' }}>Offer amount</th><th style={{ textAlign: 'right' }}>Concessions</th><th style={{ textAlign: 'right' }}>Net offer</th><th style={{ textAlign: 'right' }}>Earnest</th><th>Loan · escrow</th><th></th></tr></thead><tbody>
        {offers.map((o) => <tr key={o.id} style={o.status === 'accepted' ? { background: '#F4FAF6' } : undefined}><td><b>{o.buyer_name}</b><br /><span className="hint">Offer {fd(o.offer_date)}</span></td><td>{OS[o.status] ?? o.status}</td><td style={{ textAlign: 'right' }}>{m0(n(o.amount))}</td><td style={{ textAlign: 'right' }}>{m0(n(o.seller_credit))}</td><td style={{ textAlign: 'right' }}><b>{m0(n(o.amount) - n(o.seller_credit))}</b></td><td style={{ textAlign: 'right' }}>{m0(n(o.emd))}</td><td>{[o.loan_type, o.escrow_days ? o.escrow_days + ' days' : ''].filter(Boolean).join(' · ') || '—'}</td><td><Link to={`/listings/${ls.id}/offers/${o.id}`}>Open →</Link></td></tr>)}
        {!offers.length && <tr><td colSpan={8} className="hint">No offers yet. Add the first offer on the Listing page when it comes in.</td></tr>}</tbody></table></div>
  </div>);
}
