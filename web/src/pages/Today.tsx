import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import { displayName } from '../lib/types';
import { money } from '../lib/underwriting';
import { fmtDate } from '../lib/dates';
import { responseDue } from '../lib/dealstages';
import { localToday } from '../lib/dates';
import type { Msg } from '../components/Messages';

type One<T> = T | T[] | null;
const one = <T,>(x: One<T>): T | null => (Array.isArray(x) ? x[0] ?? null : x);
interface Prop { id: string; street: string; city: string; flag: string }
interface Opp { id: string; label: string; type: string; outcome: string; stage: string | null; owner_id: string | null; created_at: string; purchase_date: string | null; sold_date?: string | null; data: { stageAt?: string } | null; properties: Prop | null;
  rehabs: One<{ id: string; start_date: string | null; orig_end_date: string | null; ext_end_date: string | null; actual_end_date: string | null }>; listings: One<{ id: string; status: string; est_coe: string | null; list_date: string | null }> }
interface NoteR { id: string; body: string; pin: string; property_id: string; properties: { street: string; city: string } | null }
interface Offer { id: string; buyer_name: string; amount: number; seller_credit: number; offer_date: string; listing_id: string; listings: { id: string; opportunities: { label: string; owner_id: string | null; properties: { street: string; city: string } | null } | null } | null }
interface Tot { rehab_id: string; approved: number; paid: number }
interface Mention extends Msg { properties: { street: string; city: string } | null }

const days = (iso: string | null | undefined) => (iso ? Math.floor((Date.now() - Date.parse(iso.length === 10 ? iso + 'T00:00:00' : iso)) / 86400000) : 0);
const until = (iso: string | null | undefined) => (iso ? Math.ceil((Date.parse(iso + 'T00:00:00') - Date.now()) / 86400000) : NaN);
const TONE: Record<string, string> = { red: '#B42318', amber: '#B45309', green: '#0B6B3A', blue: '#1D4ED8' };
const Tone = ({ t, children }: { t?: string; children: React.ReactNode }) => <span style={t ? { color: TONE[t], fontWeight: 700 } : undefined}>{children}</span>;

interface Watch { id: string; kind: 'property' | 'rehab' | 'listing'; item_id: string; property_id: string; created_at: string; properties: { street: string; city: string } | null }
interface Att { key: string; to: string; prop: string; what: string; tone: string; who: string }

export default function Today() {
  const { profile } = useAuth();
  const me = profile?.id ?? '';
  const [opps, setOpps] = useState<Opp[]>([]); const [notes, setNotes] = useState<NoteR[]>([]); const [offers, setOffers] = useState<Offer[]>([]); const [tots, setTots] = useState<Tot[]>([]);
  const [ment, setMent] = useState<Mention[]>([]); const [people, setPeople] = useState<Record<string, string>>({}); const [err, setErr] = useState('');
  const [mine, setMine] = useState(true);
  const [watch, setWatch] = useState<Watch[]>([]);
  const load = useCallback(async () => {
    const [o, n, f, t, m, s, p, w] = await Promise.all([
      supabase.from('opportunities').select('id,label,type,outcome,stage,owner_id,created_at,purchase_date,sold_date,data,properties(id,street,city,flag),rehabs(id,start_date,orig_end_date,ext_end_date,actual_end_date),listings(id,status,est_coe,list_date)').in('outcome', ['open', 'purchased', 'rental']),
      supabase.from('notes').select('id,body,pin,property_id,properties(street,city)').neq('pin', 'None').order('created_at', { ascending: false }).limit(50),
      supabase.from('listing_offers').select('id,buyer_name,amount,seller_credit,offer_date,listing_id,listings(id,opportunities(label,owner_id,properties(street,city)))').eq('status', 'new').order('offer_date', { ascending: false }),
      supabase.from('rehab_totals').select('rehab_id,approved,paid'),
      supabase.from('messages').select('*,properties(street,city)').contains('mentions', [me]).order('created_at', { ascending: false }).limit(30),
      supabase.from('message_seen').select('message_id'),
      supabase.from('profiles').select('id,email,full_name'),
      supabase.from('watchlist').select('id,kind,item_id,property_id,created_at,properties(street,city)').order('created_at', { ascending: false })]);
    const bad = [o, n, f, t, m, s, p].find((r) => r.error); if (bad?.error) { setErr(bad.error.message); return; }
    setWatch((w.data ?? []) as unknown as Watch[]);
    setErr(''); setOpps((o.data ?? []) as unknown as Opp[]); setNotes((n.data ?? []) as unknown as NoteR[]); setOffers((f.data ?? []) as unknown as Offer[]); setTots((t.data ?? []) as Tot[]);
    const seen = new Set((s.data ?? []).map((x) => x.message_id as string)); setMent(((m.data ?? []) as unknown as Mention[]).filter((x) => !seen.has(x.id)).sort((a, b) => Number(!!b.urgent) - Number(!!a.urgent)));
    const nm: Record<string, string> = {}; (p.data ?? []).forEach((x) => { nm[x.id as string] = displayName(x); }); setPeople(nm);
  }, [me]);
  useEffect(() => { if (me) void load(); }, [me, load]);

  const role = profile?.role ?? 'manager';
  const mineO = (o: { owner_id: string | null }) => !mine || o.owner_id === me;
  const addr = (p: Prop | null) => (p ? `${p.street}, ${p.city}` : '');

  const deals = useMemo(() => opps.filter((o) => o.properties && !o.sold_date && (o.outcome === 'purchased' || o.outcome === 'rental')).map((o) => {
    const r = one(o.rehabs), l = one(o.listings);
    const stage = l ? (l.status === 'closed' ? 'Sold' : l.status === 'pending' ? 'Escrow' : 'Listing') : 'Rehab';
    if (stage === 'Sold') return null;
    return { o, r, l, stage, to: l ? `/listings/${l.id}` : r ? `/rehabs/${r.id}` : `/properties/${o.properties!.id}`, d: days(o.purchase_date ?? o.created_at) };
  }).filter((x): x is NonNullable<typeof x> => !!x), [opps]);
  const acq = useMemo(() => opps.filter((o) => o.outcome === 'open' && o.properties), [opps]);
  const rehabs = deals.filter((x) => x.stage === 'Rehab' && x.r).map((x) => {
    const t = tots.find((k) => k.rehab_id === x.r!.id); const end = x.r!.ext_end_date ?? x.r!.orig_end_date; const late = until(end);
    return { ...x, approved: t?.approved ?? 0, paid: t?.paid ?? 0, end, late };
  });

  const attn: Att[] = [];
  notes.forEach((n) => attn.push({ key: 'n' + n.id, to: `/properties/${n.property_id}`, prop: n.properties ? `${n.properties.street}, ${n.properties.city}` : '', what: `${n.pin}: ${n.body.length > 90 ? n.body.slice(0, 90) + '…' : n.body}`, tone: n.pin === 'Critical' ? 'red' : 'amber', who: '' }));
  acq.filter((o) => o.properties!.flag === 'red' && mineO(o)).forEach((o) => attn.push({ key: 'f' + o.id, to: `/properties/${o.properties!.id}`, prop: addr(o.properties), what: `Flagged red · ${o.label}`, tone: 'red', who: people[o.owner_id ?? ''] ?? '' }));
  acq.filter((o) => mineO(o)).forEach((o) => { // a reply the seller side owes us is past its Days reminder
    const rd = responseDue(o.stage ?? '', (o.data as { ds?: { v?: Record<string, string> } } | null)?.ds?.v);
    if (rd && !rd.received && rd.due < localToday()) attn.push({ key: 'rp' + o.id, to: `/properties/${o.properties!.id}`, prop: addr(o.properties), what: `Response overdue (was due ${fmtDate(rd.due)}) · ${o.label}`, tone: 'red', who: people[o.owner_id ?? ''] ?? '' });
  });
  rehabs.filter((r) => Number.isFinite(r.late) && r.late < 0).forEach((r) => attn.push({ key: 'r' + r.r!.id, to: `/rehabs/${r.r!.id}`, prop: addr(r.o.properties), what: `Rehab ${-r.late} days past target finish`, tone: 'red', who: people[r.o.owner_id ?? ''] ?? '' }));
  deals.filter((x) => x.stage === 'Escrow' && x.l?.est_coe && until(x.l.est_coe) <= 14).forEach((x) => attn.push({ key: 'e' + x.l!.id, to: x.to, prop: addr(x.o.properties), what: until(x.l!.est_coe) < 0 ? `Closing date passed ${fmtDate(x.l!.est_coe)}` : `Escrow closes in ${until(x.l!.est_coe)} days`, tone: until(x.l!.est_coe) <= 3 ? 'red' : 'amber', who: people[x.o.owner_id ?? ''] ?? '' }));

  const myOffers = offers.filter((f) => !mine || f.listings?.opportunities?.owner_id === me || role === 'listing_agent');
  const upcoming = rehabs.filter((r) => Number.isFinite(r.late) && r.late <= 45).sort((a, b) => a.late - b.late);
  const listed = deals.filter((x) => x.stage === 'Listing');
  const markRead = async (ids: string[]) => { if (!ids.length) return; await supabase.from('message_seen').upsert(ids.map((i) => ({ message_id: i, profile_id: me }))); await load(); };

  const Panel = ({ title, count, note, children }: { title: string; count: number | string; note?: string; children: React.ReactNode }) => (
    <div className="card pad stack"><div className="row"><b style={{ fontSize: 15 }}>{title}</b><span className="tag">{count}</span><span className="hint">{note}</span></div>{children}</div>);
  const Kpi = ({ label, value, sub, tone }: { label: string; value: string | number; sub: string; tone?: string }) => (
    <div className="card pad" style={{ flex: '1 1 180px' }}><div className="hint">{label}</div><div style={{ fontSize: 26, fontWeight: 700, color: tone ? TONE[tone] : undefined }}>{value}</div><div className="hint">{sub}</div></div>);
  const Open = ({ to, state }: { to: string; state?: unknown }) => <Link className="btn" to={to} state={state} style={{ textDecoration: 'none' }}>Open</Link>;
  const none = (t: string) => <span className="hint">{t}</span>;

  const wTo = (w: Watch) => (w.kind === 'rehab' ? `/rehabs/${w.item_id}` : w.kind === 'listing' ? `/listings/${w.item_id}` : `/properties/${w.property_id}`);
  const unwatch = async (id: string) => { await supabase.from('watchlist').delete().eq('id', id); setWatch((x) => x.filter((w) => w.id !== id)); };
  const watchP = <Panel key="w" title="My watch list" count={watch.length} note="Properties, rehabs and listings you starred (use the star ☆ Watch on each page)">
    {watch.length ? <table className="grid"><thead><tr><th>Item</th><th>Status</th><th>Needs attention</th><th /></tr></thead><tbody>{watch.map((w) => {
      const ad = w.properties ? `${w.properties.street}, ${w.properties.city}` : '';
      const os = opps.filter((o) => o.properties?.id === w.property_id);
      const status = w.kind === 'rehab' ? (rehabs.find((r) => r.r?.id === w.item_id) ? 'Rehab in progress' : 'Rehab') : w.kind === 'listing' ? (deals.find((x) => x.l?.id === w.item_id)?.stage ?? 'Listing') : os.length ? os.map((o) => `${o.label} · ${o.outcome === 'open' ? o.stage ?? 'open' : o.outcome}`).join(', ') : 'No active opportunity';
      const att = attn.filter((a) => a.prop === ad);
      return <tr key={w.id}><td><span className="tag">{w.kind === 'property' ? 'Property' : w.kind === 'rehab' ? 'Rehab' : 'Listing'}</span> <b>{ad}</b></td><td>{status}</td>
        <td>{att.length ? att.map((a) => <div key={a.key}><Tone t={a.tone}>{a.what}</Tone></div>) : <span className="hint">Nothing right now</span>}</td>
        <td style={{ whiteSpace: 'nowrap' }}><Open to={wTo(w)} state={{ from: '/', fromLabel: 'Today' }} /> <button className="btn" title="Remove from my watch list" onClick={() => void unwatch(w.id)}>Remove</button></td></tr>; })}</tbody></table>
      : none('Nothing on your watch list yet. Click ☆ Watch on a property, rehab or listing to add it.')}</Panel>;
  const attnP = <Panel key="a" title="Needs attention" count={attn.length} note="Flags, past-due rehabs, closings and pinned notes">
    {attn.length ? <table className="grid"><thead><tr><th>Property</th><th>What</th><th>Owner</th><th /></tr></thead><tbody>{attn.map((a) => <tr key={a.key}><td>{a.prop}</td><td><Tone t={a.tone}>{a.what}</Tone></td><td>{a.who}</td><td><Open to={a.to} /></td></tr>)}</tbody></table> : none('Nothing needs attention right now.')}</Panel>;
  const pre = acq.filter((o) => mineO(o)).sort((a, b) => days(b.created_at) - days(a.created_at));   // not purchased yet: open, in a pre-purchase stage
  const nDeals = pre.length + deals.filter((x) => mineO(x.o)).length;
  const dealsP = <Panel key="d" title="Deals in process" count={nDeals} note="Pre-purchase opportunities open on the opportunity; purchased properties through disposition">
    {nDeals ? <table className="grid"><thead><tr><th>Property</th><th>Stage</th><th>Opportunity owner</th><th>Days</th><th /></tr></thead><tbody>
      {pre.map((o) => <tr key={'p' + o.id}><td>{addr(o.properties)}<div className="hint">{o.label}</div></td><td>{o.type === 'nts' ? 'Trustee sale' : o.stage ?? 'Open'} <span className="tag">Pre-purchase</span></td><td>{people[o.owner_id ?? ''] ?? ''}</td><td>{days(o.created_at)}</td><td><Open to={`/properties/${o.properties!.id}`} state={{ opp: o.id, from: '/', fromLabel: 'Today' }} /></td></tr>)}
      {['Rehab', 'Listing', 'Escrow'].flatMap((st) => deals.filter((x) => x.stage === st && mineO(x.o)).sort((a, b) => b.d - a.d)).map((x) => <tr key={x.o.id}><td>{addr(x.o.properties)}</td><td>{x.stage}</td><td>{people[x.o.owner_id ?? ''] ?? ''}</td><td>{x.d}</td><td><Open to={x.to} /></td></tr>)}</tbody></table> : none('No deals in process.')}</Panel>;
  const offersP = <Panel key="o" title="New offers to review" count={myOffers.length} note="Newest first">
    {myOffers.length ? <table className="grid"><thead><tr><th>Property</th><th>Buyer</th><th>Offer</th><th>Seller credit</th><th>Date</th><th /></tr></thead><tbody>{myOffers.map((f) => <tr key={f.id}><td>{addr(f.listings?.opportunities?.properties ? { id: '', flag: '', ...f.listings.opportunities.properties } : null)}</td><td>{f.buyer_name}</td><td>{money(f.amount)}</td><td>{money(f.seller_credit)}</td><td>{fmtDate(f.offer_date)}</td><td><Open to={`/listings/${f.listing_id}/offers/${f.id}`} /></td></tr>)}</tbody></table> : none('No new offers.')}</Panel>;
  const mentP = <Panel key="m" title="@ Mentions" count={ment.length ? `${ment.length} new` : 'none new'} note="Messages that mention you">
    {ment.length ? <><div className="row"><Link to="/mentions">All mentions history</Link><span className="grow" /><button className="btn" onClick={() => void markRead(ment.map((m) => m.id))}>Mark all read</button></div>
      {ment.map((m) => <div key={m.id} className="row" style={{ alignItems: 'flex-start', borderLeft: m.urgent ? '4px solid #D92D20' : undefined, paddingLeft: m.urgent ? 8 : undefined }}><div style={{ flex: 1 }}>{m.urgent && <span className="tag" style={{ background: '#FEE4E2', color: '#B42318', marginRight: 6 }}>Urgent</span>}<b>{people[m.author_id] ?? 'Someone'}</b> <span className="hint">on {m.properties?.street}, {m.properties?.city} · {new Date(m.created_at).toLocaleString([], { month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</span><div>{m.body}</div></div>
        <Link className="btn" style={{ textDecoration: 'none' }} to={`/properties/${m.property_id}`} state={{ from: '/', fromLabel: 'Today', section: m.section ?? undefined }} onClick={() => void markRead([m.id])}>Open</Link></div>)}</> : <>none(`No new mentions. Messages that include @${(displayName(profile ?? {}) || '').split(' ')[0]} show up here and on the bell.`) <Link to="/mentions">All mentions history</Link></>}</Panel>;
  const rehabP = <Panel key="rh" title="Active rehabs" count={rehabs.length} note="Approved scope, paid to date and target finish">
    {rehabs.length ? <table className="grid"><thead><tr><th>Property</th><th>Paid / approved</th><th>Target finish</th><th>Status</th><th /></tr></thead><tbody>{rehabs.map((r) => {
      const pct = r.approved > 0 ? Math.round((r.paid / r.approved) * 100) : 0;
      return <tr key={r.r!.id}><td>{addr(r.o.properties)}</td><td><div style={{ background: '#E7EBF3', borderRadius: 4, height: 8, width: 120 }}><div style={{ width: `${Math.min(pct, 100)}%`, height: 8, borderRadius: 4, background: '#1D4ED8' }} /></div>{money(r.paid)} / {money(r.approved)} ({pct}%)</td>
        <td>{fmtDate(r.end)}</td><td>{!r.end ? <span className="hint">No date</span> : r.late < 0 ? <Tone t="red">{-r.late} days late</Tone> : r.late <= 7 ? <Tone t="amber">Due in {r.late} days</Tone> : <Tone t="green">On track</Tone>}</td><td><Open to={`/rehabs/${r.r!.id}`} /></td></tr>; })}</tbody></table> : none('No active rehabs.')}</Panel>;
  const upP = <Panel key="u" title="Upcoming listings" count={upcoming.length} note="Rehab finishing within 45 days">
    {upcoming.length ? <table className="grid"><thead><tr><th>Property</th><th>Rehab done</th><th /></tr></thead><tbody>{upcoming.map((r) => <tr key={r.r!.id}><td>{addr(r.o.properties)}</td><td>{fmtDate(r.end)}</td><td><Open to={`/rehabs/${r.r!.id}`} /></td></tr>)}</tbody></table> : none('Nothing finishing soon.')}</Panel>;
  const actP = <Panel key="l" title="Active listings" count={listed.length} note="Listed and not yet in escrow">
    {listed.length ? <table className="grid"><thead><tr><th>Property</th><th>Status</th><th>Days since purchase</th><th /></tr></thead><tbody>{listed.map((x) => <tr key={x.o.id}><td>{addr(x.o.properties)}</td><td>{x.l!.status.replace('_', ' ')}</td><td>{x.d}</td><td><Open to={x.to} /></td></tr>)}</tbody></table> : none('No active listings.')}</Panel>;

  const nOver = rehabs.filter((r) => Number.isFinite(r.late) && r.late < 0).length;
  const kpis = role === 'rehab_manager'
    ? [<Kpi key="1" label="Needs attention" value={attn.length} sub="flags, past-due and closings" tone={attn.length ? 'red' : undefined} />, <Kpi key="2" label="Active rehabs" value={rehabs.length} sub={`${nOver} past target finish`} />, <Kpi key="3" label="Paid / approved" value={money(rehabs.reduce((a, r) => a + r.paid, 0))} sub={`of ${money(rehabs.reduce((a, r) => a + r.approved, 0))}`} />]
    : role === 'listing_agent'
      ? [<Kpi key="1" label="Closings soon" value={deals.filter((x) => x.stage === 'Escrow' && x.l?.est_coe && until(x.l.est_coe) <= 14).length} sub="in escrow, within 14 days" tone="red" />, <Kpi key="2" label="New offers" value={myOffers.length} sub="to review" tone="amber" />, <Kpi key="3" label="Active listings" value={listed.length} sub="not yet in escrow" />, <Kpi key="4" label="In escrow" value={deals.filter((x) => x.stage === 'Escrow').length} sub="" />]
      : [<Kpi key="1" label="Needs attention" value={attn.length} sub="flags, past-due and closings" tone={attn.length ? 'red' : undefined} />, <Kpi key="2" label="Open opportunities" value={acq.filter(mineO).length} sub="acquisition stages" />, <Kpi key="3" label="Deals in process" value={nDeals} sub="pre-purchase, rehab, listing, escrow" />, <Kpi key="4" label="New offers" value={myOffers.length} sub="on listings" tone="amber" />];
  const recent = (() => { try { return JSON.parse(localStorage.getItem('engage.recent') ?? '[]') as { id: string; a: string; t: number }[]; } catch { return []; } })().slice(0, 8);
  const recentP = <Panel key="rv" title="Recently viewed" count={recent.length} note="The last properties you opened on this computer">
    {recent.length ? <div className="row wrap" style={{ gap: 8 }}>{recent.map((r) => <Link key={r.id} className="btn" style={{ textDecoration: 'none' }} to={`/properties/${r.id}`} state={{ from: '/', fromLabel: 'Today' }}><b>{r.a}</b> <span className="hint">{new Date(r.t).toLocaleString('en-US', { month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</span></Link>)}</div> : none('Properties you open show up here so you can pick up where you left off.')}</Panel>;
  const topRow = <div key="top" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(380px,1fr))', gap: 14, alignItems: 'start' }}>{mentP}{recentP}</div>;
  const panels = role === 'rehab_manager' ? [topRow, watchP, attnP, rehabP, dealsP] : role === 'listing_agent' ? [topRow, watchP, attnP, offersP, upP, actP, dealsP] : [topRow, watchP, attnP, dealsP, offersP];
  const hint = role === 'rehab_manager' ? 'Active rehabs, past-due work and your mentions.' : role === 'listing_agent' ? 'Closings, offers and upcoming listings.' : 'What needs you, then the deals in process.';
  return (
    <div className="stack">
      <div className="row wrap"><h1 style={{ margin: 0 }}>Today</h1><span className="hint">{new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })} · {hint}</span><span className="grow" />
        {role !== 'rehab_manager' && <div className="row" style={{ gap: 4 }}><button className={'btn' + (mine ? ' pri' : '')} onClick={() => setMine(true)}>My opportunities</button><button className={'btn' + (mine ? '' : ' pri')} onClick={() => setMine(false)}>Everyone</button></div>}</div>
      {err && <p className="err">{err}</p>}
      <div className="row wrap" style={{ alignItems: 'stretch' }}>{kpis}</div>
      {panels}
    </div>);
}
