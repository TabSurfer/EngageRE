import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { CLOSED_ST } from '../lib/offers';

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

interface Rh { from?: string | null; id: string; start_date: string | null; orig_end_date: string | null; ext_end_date: string | null; actual_end_date: string | null; manager: { name: string } | null; crew: { name: string } | null }
interface Rep { id: string; code: string; description: string; vendor_contact_id: string | null; status: string; approved_amount: number; pending?: boolean; vendor_other?: string | null }

export function RehabTab({ opp, propertyId }: { opp: OppLite; propertyId: string }) {
  const [rh, setRh] = useState<Rh | null | undefined>(undefined); const [reps, setReps] = useState<Rep[]>([]); const [adj, setAdj] = useState<Record<string, number>>({}); const [paid, setPaid] = useState<Record<string, number>>({});
  const [vend, setVend] = useState<Record<string, string>>({}); const [est, setEst] = useState<number | null>(null); const [err, setErr] = useState('');
  const load = useCallback(async () => {
    setRh(undefined);
    const RH = 'id,start_date,orig_end_date,ext_end_date,actual_end_date,manager:manager_contact_id(name),crew:crew_contact_id(name)';
    let { data: r } = await supabase.from('rehabs').select(RH).eq('opportunity_id', opp.id).maybeSingle();
    // a rehab added later can belong to a different opportunity on the same property (say, the NTS was closed and the purchase was a new opportunity): show that one here, labelled
    let from: string | null = null;
    if (!r) { const o2 = await supabase.from('rehabs').select(RH + ',opportunities(label)').eq('property_id', propertyId).order('created_at', { ascending: false }).limit(1); const x = ((o2.data ?? []) as unknown as (Rh & { opportunities: { label: string } | null })[])[0]; if (x) { r = x as never; from = x.opportunities?.label ?? 'another opportunity'; } }
    // Est. rehab is the figure entered in Section 5 (Valuation and bid), stored on the property; the opportunity's own field is the fallback
    const [pr, o] = await Promise.all([supabase.from('properties').select('data').eq('id', propertyId).maybeSingle(), supabase.from('opportunities').select('est_rehab').eq('id', opp.id).maybeSingle()]);
    const s5 = Number(String((pr.data as { data: Record<string, string> | null } | null)?.data?.rehab ?? '').replace(/[^0-9.]/g, '')) || 0;
    setEst(s5 || (o.data as { est_rehab: number | null } | null)?.est_rehab || null);
    if (!r) { setRh(null); setReps([]); return; }
    const rr = await supabase.from('repair_requests').select('id,code,description,vendor_contact_id,status,approved_amount,pending,vendor_other').eq('rehab_id', (r as unknown as Rh).id).order('code');
    setErr(rr.error?.message ?? '');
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
    setRh({ ...(r as unknown as Rh), from });
  }, [opp.id, propertyId]);
  useEffect(() => { void load(); }, [load]);

  if (rh === undefined) return <span className="hint">Loading…</span>;
  if (!rh) return note(isBought(opp) ? 'No rehab has been created for this opportunity yet' : 'No rehab started, the property is not marked Purchased',
    isBought(opp) ? 'Nothing to show here until a rehab record exists for this opportunity.' : 'Mark this opportunity Purchased in the Outcome bar above. The rehab record is created automatically at purchase.');
  const end = rh.ext_end_date ?? rh.orig_end_date, t = today();
  const st = rh.actual_end_date ? ['Completed', '#E6F6EC', '#0B6B3A'] : !rh.start_date || rh.start_date > t ? ['Not started', '#FFF3E0', '#8A4300'] : end && end < t ? ['Late', '#FDE7E7', '#9B1C1C'] : ['In progress', '#E6ECFA', '#1D4ED8'];
  const apr = (x: Rep) => n(x.approved_amount) + (adj[x.id] ?? 0);
  const scope = reps.filter((x) => !x.pending).reduce((a, x) => a + apr(x), 0), actual = reps.reduce((a, x) => a + (paid[x.id] ?? 0), 0);
  const since = rh.start_date && rh.start_date <= t ? days(rh.start_date, t) : null;
  const total = rh.start_date && rh.actual_end_date ? days(rh.start_date, rh.actual_end_date) : null;
  const SL: Record<string, [string, string, string]> = { requested: ['Open', '#FFF3E0', '#8A4300'], approved: ['Open', '#FFF3E0', '#8A4300'], in_progress: ['Open', '#FFF3E0', '#8A4300'], complete: ['Complete', '#E6ECFA', '#1D4ED8'], complete_paid: ['Complete - Inv Sent', '#E6F6EC', '#0B6B3A'] };
  return (<div className="stack" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
    {rh.from && <div style={{ padding: '8px 12px', borderRadius: 8, background: '#FFF7E6', border: '1px solid #F2D08A', fontSize: 13 }}>This rehab belongs to <b>{rh.from}</b> on the same property, so it is shown here with this opportunity.</div>}
    <Head title="Rehab summary" tag={<Tag t={st[0]} bg={st[1]} fg={st[2]} />} to={`/rehabs/${rh.id}`} link="Open Rehab page →" />
    <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}><Tile l="Est. rehab (Section 5)" v={m0(est)} /><Tile l="Planned scope" v={m0(scope)} /><Tile l="Start" v={fd(rh.start_date)} /><Tile l="Actual cost (paid)" v={m0(actual)} /><Tile l="Completion" v={fd(rh.actual_end_date ?? end)} /></div>
    <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}><Tile l="Rehab manager" v={rh.manager?.name ?? '—'} /><Tile l="Rehab crew" v={rh.crew?.name ?? '—'} /><Tile l="Days since start date" v={since == null ? '—' : String(since)} /><Tile l="Total days to complete" v={total == null ? '—' : String(total)} /></div>
    <div><div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}><span className="lbl">{rh.start_date && rh.start_date <= t ? 'Repairs in progress / Tasks' : 'Planned scope'}</span><Tag t={String(reps.length)} bg="#E6ECFA" fg="#1D4ED8" /></div>
      {err && <p className="err">Could not load the repairs: {err}</p>}
      <div className="tbl"><div className="th lbl"><span style={{ width: 70 }}>Repair</span><span style={{ flex: 2 }}>Description</span><span style={{ flex: 1 }}>Vendor</span><span style={{ width: 150 }}>Status</span><span style={{ flex: 1, textAlign: 'right' }}>Approved</span><span style={{ flex: 1, textAlign: 'right' }}>Balance</span></div>
        {reps.map((x) => { const sl = SL[x.status] ?? [x.status, '#EEF1F6', '#475467']; const bal = Math.round((apr(x) - (paid[x.id] ?? 0)) * 100) / 100;
          return <div className="tr" key={x.id}><span style={{ width: 70, fontWeight: 600 }}>{x.code}</span><span style={{ flex: 2 }}>{x.description}</span><span style={{ flex: 1 }}>{(x.vendor_contact_id ? vend[x.vendor_contact_id] : '') || x.vendor_other || '—'}</span><span style={{ width: 150 }}>{x.pending ? <Tag t="Pending repair" bg="#FFF3E0" fg="#8A4300" /> : <Tag t={sl[0]} bg={sl[1]} fg={sl[2]} />}</span><span style={{ flex: 1, textAlign: 'right' }}>{m2(apr(x))}</span><span style={{ flex: 1, textAlign: 'right', fontWeight: 600 }}>{m2(bal)}</span></div>; })}
        {!reps.length && <div className="tr" style={{ color: '#667085' }}>No repairs yet. Add them on the Rehab page.</div>}</div></div>
  </div>);
}

interface Ls { id: string; property_id: string; lockbox_notes: string | null; data: Record<string, string> | null; status: string; mls_number: string | null; list_date: string | null; est_coe: string | null; agent: { name: string } | null }
interface Pc { price: number; effective_date: string }
interface Acc { combo: string; lockbox: string; codes: string; notes: string }
interface Off { id: string; buyer_name: string; offer_date: string; amount: number; seller_credit: number; emd: number; loan_type: string | null; escrow_days: number | null; status: string }
const OS: Record<string, string> = { new: 'New', countered: 'Countered', accepted: 'Accepted', rejected: 'Rejected', expired: 'Expired', withdrawn: 'Withdrawn' };
const OG = 'minmax(0,1.6fr) 110px 110px 110px 110px 100px 130px 150px';
const LST: Record<string, [string, string, string]> = { coming_soon: ['Coming soon', '#EEF1F6', '#475467'], active: ['Active', '#E6F6EC', '#0B6B3A'], pending: ['Pending', '#FFF3E0', '#8A4300'], closed: ['Closed', '#EEF1F6', '#475467'], off_market: ['Off market', '#EEF1F6', '#475467'] };

export function SalesTab({ opp }: { opp: OppLite }) {
  const [ls, setLs] = useState<Ls | null | undefined>(undefined); const [prices, setPrices] = useState<Pc[]>([]); const [offers, setOffers] = useState<Off[]>([]); const [dom, setDom] = useState<number | null>(null);
  const [price, setPrice] = useState(''); const [err, setErr] = useState(''); const [acc, setAcc] = useState<Acc>({ combo: '', lockbox: '', codes: '', notes: '' });
  const load = useCallback(async () => {
    setLs(undefined);
    const { data: l } = await supabase.from('listings').select('id,property_id,status,mls_number,list_date,est_coe,lockbox_notes,data,agent:agent_contact_id(name)').eq('opportunity_id', opp.id).maybeSingle();
    if (!l) { setLs(null); return; }
    const id = (l as unknown as Ls).id;
    const [p, o, c] = await Promise.all([supabase.from('listing_prices').select('price,effective_date').eq('listing_id', id).order('effective_date', { ascending: true }),
      supabase.from('listing_offers').select('id,buyer_name,offer_date,amount,seller_credit,emd,loan_type,escrow_days,status').eq('listing_id', id).order('offer_date', { ascending: false }),
      supabase.from('listing_prices_current').select('days_on_market').eq('listing_id', id).maybeSingle()]);
    const pp = await supabase.from('properties').select('access_codes,access_notes').eq('id', (l as unknown as Ls).property_id).maybeSingle();
    const pa = pp.data as { access_codes: string | null; access_notes: string | null } | null; const L = l as unknown as Ls;
    setAcc({ combo: L.data?.combo ?? '', lockbox: L.lockbox_notes ?? '', codes: pa?.access_codes ?? '', notes: pa?.access_notes ?? '' });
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
  const cur = prices[prices.length - 1]?.price ?? null, t = LST[ls.status] ?? [ls.status, '#EEF1F6', '#475467'];
    return (<div className="stack" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
    <Head title="Listing summary" tag={<Tag t={t[0]} bg={t[1]} fg={t[2]} />} to={`/listings/${ls.id}`} link="Open Listing page →" />
    <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}><Tile l="List price" v={m0(cur)} /><Tile l="List date" v={fd(ls.list_date)} /><Tile l="MLS number" v={ls.mls_number || '—'} /><Tile l="Days on market" v={dom == null ? '—' : String(dom)} /><Tile l="Listing agent" v={ls.agent?.name ?? '—'} /><Tile l="Est. close of escrow" v={fd(ls.est_coe)} /><Tile l="Lockbox combo" v={acc.combo || '—'} /></div>
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16 }}>
      <div style={{ flex: '2 1 420px', minWidth: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}><span className="lbl">Price history</span><span className="hint">Each change in list price, with the date</span><span style={{ flex: 1 }} /><Link to={`/listings/${ls.id}`} style={{ fontSize: 12.5, fontWeight: 600 }}>Change price on the Listing page →</Link></div>
        <div className="tbl"><div className="th lbl"><span style={{ flex: 1 }}>Date of change</span><span style={{ flex: 1 }}>Change</span><span style={{ flex: 1, textAlign: 'right' }}>New list price</span></div>
          {prices.map((x, i) => { const prev = i ? prices[i - 1].price : null, diff = prev == null ? 0 : n(x.price) - n(prev);
            return <div className="tr" key={i}><span style={{ flex: 1 }}>{fd(x.effective_date)}</span><span style={{ flex: 1 }}>{prev == null ? <span className="hint">Original list price</span> : <><Tag t={(diff < 0 ? 'Reduced ' : 'Increased ') + m0(Math.abs(diff))} bg={diff < 0 ? '#FEECEB' : '#E6F6EC'} fg={diff < 0 ? '#B42318' : '#0B6B3A'} /> <span className="hint">from {m0(prev)}</span></>}</span><span style={{ flex: 1, textAlign: 'right', fontWeight: 700 }}>{m0(x.price)}</span></div>; })}
          {!prices.length && <div className="tr" style={{ color: '#667085' }}>No price history yet.</div>}</div></div>
      <div style={{ flex: '1 1 260px', minWidth: 0 }}><div className="lbl" style={{ marginBottom: 8 }}>Lockbox &amp; access</div>
        <div style={{ padding: '10px 12px', borderRadius: 10, background: '#FFF3E0', border: '1px solid #F4C98A', fontSize: 13, lineHeight: 1.5, minHeight: 56, color: '#8A4300', display: 'flex', flexDirection: 'column', gap: 3 }}>
          <span><b>Combo:</b> {acc.combo || '—'}</span>{acc.lockbox && <span><b>Lockbox notes:</b> {acc.lockbox}</span>}{acc.codes && <span><b>Access codes:</b> {acc.codes}</span>}{acc.notes && <span><b>Access notes:</b> {acc.notes}</span>}
          {!acc.combo && !acc.lockbox && !acc.codes && !acc.notes && <span>Lockbox and showing instructions go here.</span>}</div></div></div>
    <div><div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10, marginBottom: 8 }}><h3 style={{ margin: 0, fontSize: 14 }}>Offers</h3><Tag t={String(offers.length)} bg="#E6ECFA" fg="#1D4ED8" /><span style={{ flex: 1 }} /><Link to={`/listings/${ls.id}`} style={{ fontSize: 12.5, fontWeight: 600 }}>Add or edit offers on the Listing page →</Link></div>
      {!offers.length ? <div style={{ padding: 14, border: '1px dashed #CBD3E1', borderRadius: 10, color: '#667085', fontSize: 13 }}>No offers yet. Add the first offer when it comes in.</div> :
        <div style={{ overflowX: 'auto' }}><div style={{ minWidth: 1010 }}>
          <div className="lbl" style={{ display: 'grid', gridTemplateColumns: OG, gap: 8, padding: '0 14px 6px 18px' }}><span>Offer · buyer</span><span>Status</span><span style={{ textAlign: 'right' }}>Offer amount</span><span style={{ textAlign: 'right' }}>Concessions</span><span style={{ textAlign: 'right' }}>Net offer</span><span style={{ textAlign: 'right' }}>Earnest</span><span>Loan · escrow</span><span /></div>
          {offers.map((o) => { const good = o.status === 'accepted', bad = CLOSED_ST.includes(o.status);
            return <div key={o.id} className="sub" style={{ borderLeft: '4px solid ' + (good ? '#12A150' : bad ? '#98A2B3' : '#F59E0B'), overflow: 'hidden', marginBottom: 6 }}>
              <div style={{ display: 'grid', gridTemplateColumns: OG, gap: 8, alignItems: 'center', padding: '10px 14px', fontWeight: 500 }}>
                <span style={{ minWidth: 0 }}><b style={{ display: 'block', fontSize: 13 }}>{o.buyer_name}</b><span style={{ fontSize: 12, color: '#556070' }}>Offer {fd(o.offer_date)}</span></span>
                <span><Tag t={OS[o.status] ?? o.status} bg={good ? '#E6F6EC' : bad ? '#EEF1F6' : '#FFF3E0'} fg={good ? '#0B6B3A' : bad ? '#475467' : '#8A4300'} /></span>
                <span style={{ textAlign: 'right', fontWeight: 700 }}>{m0(n(o.amount))}</span>
                <span style={{ textAlign: 'right', color: '#B42318', fontWeight: 600 }}>{m0(n(o.seller_credit))}</span>
                <span style={{ textAlign: 'right', fontWeight: 800, color: '#0B5A31' }}>{m0(n(o.amount) - n(o.seller_credit))}</span>
                <span style={{ textAlign: 'right', color: '#556070' }}>{m0(n(o.emd))}</span>
                <span style={{ fontSize: 12 }}>{[o.loan_type, o.escrow_days ? o.escrow_days + ' Days' : ''].filter(Boolean).join(' · ') || '—'}</span>
                <span style={{ display: 'flex', justifyContent: 'flex-end' }}><Link to={`/listings/${ls.id}/offers/${o.id}`} style={{ fontWeight: 600, fontSize: 13 }}>Open →</Link></span></div></div>; })}
        </div></div>}</div>
  </div>);
}
