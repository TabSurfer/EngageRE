import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { fmtDate } from '../lib/dates';
import { money } from '../lib/underwriting';
import { LST } from './Listings';

const OS = ['new', 'countered', 'accepted', 'rejected', 'expired', 'withdrawn'];
const OSL: Record<string, string> = { new: 'New', countered: 'Countered', accepted: 'Accepted', rejected: 'Rejected', expired: 'Expired', withdrawn: 'Withdrawn' };
interface L { id: string; opportunity_id: string; property_id: string; status: string; agent_contact_id: string | null; mls_number: string | null; list_date: string | null; pending_date: string | null; est_coe: string | null; actual_coe: string | null; closed_price: number | null; lockbox_notes: string | null; listing_notes: string | null }
interface P { id: string; price: number; effective_date: string }
interface O { id: string; buyer_name: string; buyer_agent_contact_id: string | null; offer_date: string; amount: number; seller_credit: number; emd: number; loan_type: string | null; escrow_days: number | null; status: string }
const n = (v: unknown) => Number(String(v ?? '').replace(/[^0-9.-]/g, '')) || 0;

export default function ListingPage() {
  const { id } = useParams();
  const [l, setL] = useState<L | null>(null); const [prices, setPrices] = useState<P[]>([]); const [offers, setOffers] = useState<O[]>([]);
  const [prop, setProp] = useState<{ id: string; street: string; city: string; state: string; zip: string; access_codes: string | null } | null>(null);
  const [people, setPeople] = useState<{ id: string; name: string }[]>([]);
  const [crit, setCrit] = useState<string[]>([]); const [rehabNote, setRehabNote] = useState<{ id: string; t: string } | null>(null);
  const [edit, setEdit] = useState(false); const [f, setF] = useState<Record<string, string>>({});
  const [np, setNp] = useState<{ d: string; p: string } | null>(null); const [no, setNo] = useState<Record<string, string> | null>(null);
  const [openO, setOpenO] = useState<string | null>(null); const [err, setErr] = useState('');

  const load = useCallback(async () => {
    const { data: r, error: e } = await supabase.from('listings').select('*').eq('id', id!).maybeSingle();
    if (e || !r) { setErr(e?.message ?? 'Listing not found'); return; }
    setL(r as L);
    const [p, pr, of, c, nt, rh] = await Promise.all([
      supabase.from('properties').select('id,street,city,state,zip,access_codes').eq('id', r.property_id).maybeSingle(),
      supabase.from('listing_prices').select('*').eq('listing_id', r.id).order('effective_date').order('id'),
      supabase.from('listing_offers').select('*').eq('listing_id', r.id).order('offer_date', { ascending: false }),
      supabase.from('contacts').select('id,name').order('name'),
      supabase.from('notes').select('body').eq('property_id', r.property_id).eq('pin', 'Critical'),
      supabase.from('rehabs').select('id,notes_for_listing_agent').eq('opportunity_id', r.opportunity_id).maybeSingle()]);
    setProp(p.data as never); setPrices((pr.data ?? []) as P[]); setOffers((of.data ?? []) as O[]); setPeople((c.data ?? []) as never);
    setCrit(((nt.data ?? []) as { body: string }[]).map((x) => x.body)); setRehabNote(rh.data ? { id: (rh.data as { id: string }).id, t: (rh.data as { notes_for_listing_agent: string | null }).notes_for_listing_agent ?? '' } : null);
  }, [id]);
  useEffect(() => { void load(); }, [load]);
  const run = async (p: PromiseLike<{ error: { message: string } | null }>) => { const { error } = await p; setErr(error?.message ?? ''); await load(); };
  if (!l) return <div className="card pad">{err || 'Loading…'}</div>;

  const nm = (cid: string | null) => people.find((p) => p.id === cid)?.name ?? '—';
  const cur = prices[prices.length - 1], orig = prices[0];
  const dom = l.list_date ? Math.round((Date.parse(l.pending_date ?? new Date().toISOString().slice(0, 10)) - Date.parse(l.list_date)) / 86400000) : null;
  const addr = prop ? `${prop.street}, ${prop.city}, ${prop.state} ${prop.zip}` : '';
  const d = (v: string) => v || null;
  const startEdit = () => { setF({ status: l.status, agent: l.agent_contact_id ?? '', mls: l.mls_number ?? '', list: l.list_date ?? '', pend: l.pending_date ?? '', coe: l.est_coe ?? '', acoe: l.actual_coe ?? '', closed: l.closed_price ? String(l.closed_price) : '', lock: l.lockbox_notes ?? '', notes: l.listing_notes ?? '' }); setEdit(true); };
  const saveEdit = async () => { await run(supabase.from('listings').update({ status: f.status, agent_contact_id: d(f.agent), mls_number: d(f.mls), list_date: d(f.list), pending_date: d(f.pend), est_coe: d(f.coe), actual_coe: d(f.acoe), closed_price: f.closed ? n(f.closed) : null, lockbox_notes: d(f.lock), listing_notes: d(f.notes) }).eq('id', l.id)); setEdit(false); };
  const fld = (k: string, label: string, type = 'text') => <label>{label}<input type={type} value={f[k] ?? ''} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></label>;
  const kv = (label: string, v: string, sub?: string) => <div><div className="hint">{label}</div><b>{v}</b>{sub && <div className="hint">{sub}</div>}</div>;

  const savePrice = async () => { if (!np?.d || !n(np.p)) return; await run(supabase.from('listing_prices').insert({ listing_id: l.id, price: n(np.p), effective_date: np.d })); setNp(null); };
  const saveOffer = async () => {
    if (!no?.buyer.trim() || !n(no.amount)) { setErr('Enter a buyer and an amount.'); return; }
    const row = { listing_id: l.id, buyer_name: no.buyer.trim(), buyer_agent_contact_id: d(no.agent), offer_date: no.date || new Date().toISOString().slice(0, 10), amount: n(no.amount), seller_credit: n(no.credit), emd: n(no.emd), loan_type: d(no.loan), escrow_days: no.days ? Math.round(n(no.days)) : null };
    await run(no.id ? supabase.from('listing_offers').update(row).eq('id', no.id) : supabase.from('listing_offers').insert(row)); setNo(null);
  };
  const of = (k: string, label: string, type = 'text') => <label>{label}<input type={type} value={no?.[k] ?? ''} onChange={(e) => setNo({ ...no!, [k]: e.target.value })} /></label>;

  return (
    <div className="stack">
      <div className="hint"><Link to="/listings">← Listings</Link> / {prop && <Link to={`/properties/${prop.id}`}>{addr}</Link>} / Listing</div>
      <div className="row"><h1 style={{ margin: 0 }}>{addr}</h1><span className="tag">{LST[l.status]}</span><span className="grow" /><button className="btn" onClick={() => { setNo({ buyer: '', agent: '', date: new Date().toISOString().slice(0, 10), amount: '', credit: '', emd: '', loan: '', days: '30' }); }}>+ New offer</button><button className="btn pri" onClick={startEdit}>Edit listing</button></div>
      {err && <p className="err">{err}</p>}
      {crit.length > 0 && <div className="card pad" style={{ borderLeft: '4px solid #D92D20' }}><b>Critical note from the property record</b>{crit.map((c, i) => <p key={i} style={{ margin: '4px 0' }}>{c}</p>)}<Link to={`/properties/${l.property_id}`}>View in property record</Link></div>}
      {rehabNote?.t && <div className="card pad"><b>Rehab notes for listing agent</b><p style={{ margin: '4px 0' }}>{rehabNote.t}</p><Link to={`/rehabs/${rehabNote.id}`}>Edit on Rehab page</Link></div>}
      <div className="card pad" style={{ display: 'grid', gridTemplateColumns: 'repeat(6, minmax(0, 1fr))', gap: 14 }}>
        {kv('List price', cur ? money(cur.price) : '—', orig && cur && orig.price !== cur.price ? `Original ${money(orig.price)}` : undefined)}
        {kv('Listing agent', nm(l.agent_contact_id), l.mls_number ? `MLS ${l.mls_number}` : undefined)}
        {kv('List date', fmtDate(l.list_date ?? ''), dom !== null ? `${dom} days on market` : undefined)}
        {kv('Pending', fmtDate(l.pending_date ?? ''))}
        {kv('Est. COE', fmtDate(l.est_coe ?? ''), l.actual_coe ? `Actual ${fmtDate(l.actual_coe)}` : undefined)}
        {kv('Closed price', l.closed_price ? money(l.closed_price) : '—')}
      </div>
      {edit && <div className="card pad stack" style={{ border: '2px solid #1E3A8A' }}><b>Edit listing</b>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 12 }}>
          <label>Stage<select value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}>{Object.entries(LST).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          <label>Listing agent<select value={f.agent} onChange={(e) => setF({ ...f, agent: e.target.value })}><option value="">—</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
          {fld('mls', 'MLS #')}{fld('closed', 'Closed price')}{fld('list', 'List date', 'date')}{fld('pend', 'Pending date', 'date')}{fld('coe', 'Est. COE', 'date')}{fld('acoe', 'Actual COE', 'date')}</div>
        <label>Lockbox / access notes<input value={f.lock} onChange={(e) => setF({ ...f, lock: e.target.value })} /></label>
        <label>Listing notes (shared)<textarea rows={3} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></label>
        <div className="row"><button className="btn pri" onClick={() => void saveEdit()}>Save</button><button className="btn" onClick={() => setEdit(false)}>Cancel</button></div></div>}
      {(l.listing_notes || l.lockbox_notes) && !edit && <div className="card pad"><b>Listing notes</b>{l.lockbox_notes && <p style={{ margin: '4px 0' }}>Lockbox: {l.lockbox_notes}</p>}<p style={{ margin: '4px 0' }}>{l.listing_notes}</p></div>}

      <div className="card pad stack">
        <div className="row"><b>Price history</b><span className="grow" /><button className="btn" onClick={() => setNp({ d: new Date().toISOString().slice(0, 10), p: '' })}>+ Price change</button></div>
        {np && <div className="row wrap" style={{ alignItems: 'flex-end' }}><label>Change date<input type="date" value={np.d} onChange={(e) => setNp({ ...np, d: e.target.value })} /></label><label>New list price<input value={np.p} onChange={(e) => setNp({ ...np, p: e.target.value })} /></label><button className="btn pri" onClick={() => void savePrice()}>Save</button><button className="btn" onClick={() => setNp(null)}>Cancel</button></div>}
        <table className="grid"><thead><tr><th>Date</th><th>Event</th><th>Price</th><th>Change</th><th /></tr></thead><tbody>
          {prices.map((p, i) => <tr key={p.id}><td>{fmtDate(p.effective_date)}</td><td>{i === 0 ? 'Listed' : p.price < prices[i - 1].price ? 'Price reduction' : 'Price increase'}</td><td>{money(p.price)}</td><td>{i ? money(p.price - prices[i - 1].price) : '—'}</td>
            <td>{i > 0 && <button className="btn" onClick={() => void run(supabase.from('listing_prices').delete().eq('id', p.id))}>×</button>}</td></tr>)}
        </tbody></table>
      </div>

      <div className="card pad stack">
        <div className="row"><b>Offers</b><span className="tag">{offers.length}</span><span className="grow" /><button className="btn pri" onClick={() => setNo({ buyer: '', agent: '', date: new Date().toISOString().slice(0, 10), amount: '', credit: '', emd: '', loan: '', days: '30' })}>+ New offer</button></div>
        {no && <div className="card pad stack" style={{ border: '2px solid #1E3A8A' }}><b>{no.id ? 'Edit offer' : 'New offer'}</b>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 12 }}>
            {of('buyer', 'Buyer')}<label>Buyer agent<select value={no.agent} onChange={(e) => setNo({ ...no, agent: e.target.value })}><option value="">—</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
            {of('date', 'Offer date', 'date')}{of('amount', 'Offer amount')}{of('credit', 'Seller concessions')}{of('emd', 'Earnest money')}{of('loan', 'Loan type')}{of('days', 'Escrow period (days)')}</div>
          <span className="hint">Net offer {money(n(no.amount) - n(no.credit))} after seller concessions.</span>
          <div className="row"><button className="btn pri" onClick={() => void saveOffer()}>Save</button><button className="btn" onClick={() => setNo(null)}>Cancel</button></div></div>}
        <table className="grid"><thead><tr><th>Buyer</th><th>Date</th><th>Amount</th><th>% list</th><th>Concessions</th><th>Net offer</th><th>EMD</th><th>Loan</th><th>Escrow</th><th>Buyer agent</th><th>Status</th><th /></tr></thead><tbody>
          {offers.map((o) => [
            <tr key={o.id}><td><b>{o.buyer_name}</b></td><td>{fmtDate(o.offer_date)}</td><td>{money(o.amount)}</td><td>{cur ? (o.amount / cur.price * 100).toFixed(1) + '%' : '—'}</td><td>{money(o.seller_credit)}</td><td><b>{money(o.amount - o.seller_credit)}</b></td><td>{money(o.emd)}</td><td>{o.loan_type ?? '—'}</td><td>{o.escrow_days ? o.escrow_days + ' days' : '—'}</td><td>{nm(o.buyer_agent_contact_id)}</td>
              <td>{o.status === 'accepted' ? <span className="tag st-purchased">Accepted</span> :
                <select value={o.status} onChange={(e) => void run(supabase.from('listing_offers').update({ status: e.target.value }).eq('id', o.id))}>{OS.filter((s) => s !== 'accepted').map((s) => <option key={s} value={s}>{OSL[s]}</option>)}</select>}</td>
              <td style={{ whiteSpace: 'nowrap' }}>
                {o.status === 'accepted' ? <button className="btn" onClick={() => void run(supabase.rpc('undo_accepted_offer', { p_offer: o.id }))}>Undo accept</button> : <button className="btn pri" onClick={() => void run(supabase.rpc('accept_offer', { p_offer: o.id }))}>Accept</button>}{' '}
                <button className="btn" onClick={() => setNo({ id: o.id, buyer: o.buyer_name, agent: o.buyer_agent_contact_id ?? '', date: o.offer_date, amount: String(o.amount), credit: String(o.seller_credit), emd: String(o.emd), loan: o.loan_type ?? '', days: o.escrow_days ? String(o.escrow_days) : '' })}>Edit</button>{' '}
                <button className="btn" onClick={() => setNo({ buyer: o.buyer_name, agent: o.buyer_agent_contact_id ?? '', date: new Date().toISOString().slice(0, 10), amount: String(o.amount), credit: String(o.seller_credit), emd: String(o.emd), loan: o.loan_type ?? '', days: o.escrow_days ? String(o.escrow_days) : '' })}>Clone</button>{' '}
                <button className="btn" onClick={() => setOpenO(openO === o.id ? null : o.id)}>{openO === o.id ? 'Cancel' : '×'}</button></td></tr>,
            openO === o.id && <tr key={o.id + 'x'}><td colSpan={12}>Delete this offer? <button className="btn pri" onClick={() => { setOpenO(null); void run(supabase.from('listing_offers').delete().eq('id', o.id)); }}>Delete</button></td></tr>])}
          {!offers.length && <tr><td colSpan={12} className="hint">No offers yet. Use New offer when one comes in.</td></tr>}
        </tbody></table>
        <span className="hint">Accepting an offer moves the listing to Pending and sets the estimated COE from the offer's escrow period. Only one offer can be accepted at a time.</span>
      </div>
    </div>);
}
