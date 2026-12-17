import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { fmtDate } from '../lib/dates';
import { money } from '../lib/underwriting';
import CrmSelect from '../components/CrmSelect';
import { COUNTER_DAYS, RESPOND_DAYS, counters, offerClock, type Counter } from '../lib/offers';
import { addDays } from '../lib/dealstages';
import { localToday } from '../lib/dates';
import { mdy } from '../lib/bids';

const OS: [string, string][] = [['new', 'New Offer'], ['countered', 'Countered'], ['accepted', 'Accepted'], ['rejected', 'Rejected'], ['expired', 'Expired'], ['withdrawn', 'Withdrawn']];
const LOANS = ['Conventional', 'FHA', 'VA', 'Cash', 'Other'];
interface Offer { id: string; listing_id: string; buyer_name: string; buyer_agent_contact_id: string | null; offer_date: string; amount: number; seller_credit: number; emd: number; loan_type: string | null; escrow_days: number | null; status: string; created_at: string; updated_at: string; data: Record<string, string> }
interface Ct { id: string; name: string; email: string | null; phone: string | null; kinds: string[]; account_id: string | null }
interface Ac { id: string; name: string; types: string[]; phone: string | null; email: string | null }
const n = (v: unknown) => Number(String(v ?? '').replace(/[^0-9.-]/g, '')) || 0;

type F = [string, string, 'text' | 'date' | 'money' | 'num' | 'sel' | 'calc' | 'tel' | 'email', string[]?];
export default function OfferPage() {
  const { lid, id } = useParams(); const nav = useNavigate();
  const [o, setO] = useState<Offer | null>(null); const [addr, setAddr] = useState<{ pid: string; t: string } | null>(null);
  const [cts, setCts] = useState<Ct[]>([]); const [acs, setAcs] = useState<Ac[]>([]);
  const [edit, setEdit] = useState(false); const [v, setV] = useState<Record<string, string>>({}); const [err, setErr] = useState('');
  const load = useCallback(async () => {
    const { data, error } = await supabase.from('listing_offers').select('*').eq('id', id!).maybeSingle();
    if (error || !data) { setErr(error?.message ?? 'Offer not found'); return; }
    setO(data as Offer);
    const [l, c, a] = await Promise.all([supabase.from('listings').select('property_id,properties(street,city)').eq('id', lid!).maybeSingle(), supabase.from('contacts').select('id,name,email,phone,kinds,account_id').order('name'), supabase.from('accounts').select('id,name,types,phone,email').order('name')]);
    const L = l.data as unknown as { property_id: string; properties: { street: string; city: string } | null } | null;
    if (L) setAddr({ pid: L.property_id, t: L.properties ? `${L.properties.street}, ${L.properties.city}` : '' });
    setCts((c.data ?? []) as Ct[]); setAcs((a.data ?? []) as Ac[]);
  }, [id, lid]);
  useEffect(() => { void load(); }, [load]);
  if (!o) return <div className="card pad">{err || 'Loading…'}</div>;

  const D = o.data ?? {};
  const base: Record<string, string> = { name: D.name ?? o.buyer_name, date: o.offer_date, status: o.status, amount: String(o.amount), deposit: String(o.emd), down: D.down ?? '', concessions: String(o.seller_credit), escrow: o.escrow_days ? String(o.escrow_days) : '',
    buyer: D.buyer ?? '', buyerType: D.buyerType ?? '', preq: D.preq ?? '', loanType: o.loan_type ?? '', preqAmt: D.preqAmt ?? '', funds: D.funds ?? '', shown: D.shown ?? '', counterSent: D.counterSent ?? '', bcDate: D.bcDate ?? '', bcAmount: D.bcAmount ?? '',
    agent: o.buyer_agent_contact_id ?? '', aphone2: D.aphone2 ?? '', aemail2: D.aemail2 ?? '', lender: D.lender ?? '', lagent: D.lagent ?? '', lphone: D.lphone ?? '', lemail: D.lemail ?? '', lnotes: D.lnotes ?? '', comments: D.comments ?? '' };
  const S = edit ? v : base;
  const net = n(S.amount) - n(S.concessions), financed = n(S.amount) - n(S.deposit) - n(S.down);
  const ct = (cid: string) => cts.find((c) => c.id === cid), ac = (aid: string) => acs.find((a) => a.id === aid);
  const agent = ct(S.agent), lagent = ct(S.lagent);
  const startEdit = () => { setV(base); setEdit(true); setErr(''); };
  const save = async () => {
    if (!v.name.trim() || !n(v.amount)) { setErr('Enter an offer name and an amount.'); return; }
    const { name, date, status, amount, deposit, concessions, escrow, loanType, agent: ag, ...rest } = v;
    const row = { buyer_name: name.trim(), offer_date: date || o.offer_date, amount: n(amount), emd: n(deposit), seller_credit: n(concessions), escrow_days: escrow ? Math.round(n(escrow)) : null, loan_type: loanType || null, buyer_agent_contact_id: ag || null, data: { ...D, ...rest, name: name.trim() } };
    const r1 = await supabase.from('listing_offers').update(row).eq('id', o.id);
    if (r1.error) { setErr(r1.error.message); return; }
    if (status !== o.status && status !== 'accepted' && o.status !== 'accepted') await supabase.from('listing_offers').update({ status }).eq('id', o.id);
    setEdit(false); setErr(''); await load();
  };
  const accepted = o.status === 'accepted';
  const cs = counters(o.data), clock = offerClock(o);
  // counter log: saved straight away (not part of Edit offer); money fields save when you leave them
  const setCs = async (next: Counter[], persist: boolean, status?: string) => {
    setO({ ...o, data: { ...D, counters: next }, ...(status ? { status } : {}) } as unknown as Offer);
    if (!persist) return;
    const { error } = await supabase.from('listing_offers').update({ data: { ...D, counters: next }, ...(status ? { status } : {}), updated_at: new Date().toISOString() }).eq('id', o.id);
    if (error) { setErr(error.message); await load(); } else setErr('');
  };
  const chg = (i: number, p: Partial<Counter>, persist = true) => void setCs(cs.map((c, j) => (j === i ? { ...c, ...p } : c)), persist);
  const sendCounter = () => void setCs([...cs, { sent: localToday(), amt: '', days: RESPOND_DAYS, recv: '', bamt: '' }], true, 'countered');
  const counterLog = (
    <div className="stack" style={{ gap: 10 }}>
      {cs.map((c, i) => { const due = c.sent && !c.recv ? addDays(c.sent, c.days ?? RESPOND_DAYS) : '', late = due && due < localToday() ? Math.round((Date.parse(localToday()) - Date.parse(due)) / 86400000) : 0;
        return <div key={i} style={{ border: '1px solid #E7EBF3', borderRadius: 10, padding: 10 }}>
          <div className="row" style={{ marginBottom: 6 }}><b>Counter {i + 1}</b>
            {due && <span className="hint">Buyer response due {mdy(due)}{late > 0 && <> <b style={{ color: '#B42318' }} title="Buyer response overdue">{late}d</b></>}</span>}
            {c.recv && <span style={{ color: '#0B5A31', fontSize: 12 }}>Buyer responded {mdy(c.recv)}</span>}<span className="grow" />
            {c.sent && !c.recv && <button className="btn sm" onClick={() => chg(i, { recv: localToday() })}>Buyer responded</button>}
            <button className="btn sm" style={{ color: '#B42318' }} onClick={() => { if (window.confirm('Remove this counter?')) void setCs(cs.filter((_, j) => j !== i), true); }}>Remove</button></div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 8 }}>
            <label>Our counter sent<input type="date" value={c.sent} onChange={(e) => chg(i, { sent: e.target.value })} /></label>
            <label>Our counter amount<input inputMode="decimal" value={c.amt} placeholder="$" onChange={(e) => chg(i, { amt: e.target.value }, false)} onBlur={() => chg(i, {})} /></label>
            <label>Days for buyer to respond<select value={c.days ?? RESPOND_DAYS} onChange={(e) => chg(i, { days: Number(e.target.value) })}>{COUNTER_DAYS.map((d) => <option key={d} value={d}>{d} {d === 1 ? 'day' : 'days'}</option>)}</select></label>
            <label>Buyer response received<input type="date" value={c.recv} onChange={(e) => chg(i, { recv: e.target.value })} /></label>
            <label>Buyer counter amount<input inputMode="decimal" value={c.bamt} placeholder="$" onChange={(e) => chg(i, { bamt: e.target.value }, false)} onBlur={() => chg(i, {})} /></label></div></div>; })}
      {!cs.length && <span className="hint">No counters yet. Send one and choose how many days the buyer has to respond.</span>}
      {!accepted && <div><button className="btn" onClick={sendCounter}>+ Send counter</button></div>}
    </div>);
  const act = async (p: PromiseLike<{ error: { message: string } | null }>) => { const { error } = await p; setErr(error?.message ?? ''); await load(); };
  const clone = async () => {
    const { data, error } = await supabase.from('listing_offers').insert({ listing_id: o.listing_id, buyer_name: o.buyer_name + ' (copy)', buyer_agent_contact_id: o.buyer_agent_contact_id, offer_date: new Date().toISOString().slice(0, 10), amount: o.amount, seller_credit: o.seller_credit, emd: o.emd, loan_type: o.loan_type, escrow_days: o.escrow_days, data: o.data }).select('id').single();
    if (error) setErr(error.message); else nav(`/listings/${lid}/offers/${(data as { id: string }).id}`);
  };
  const del = async () => { if (!window.confirm('Delete this offer?')) return; const { error } = await supabase.from('listing_offers').delete().eq('id', o.id); if (error) setErr(error.message); else nav(`/listings/${lid}`); };

  const field = ([k, label, t, opts]: F, extra?: string) => {
    let body: React.ReactNode;
    if (t === 'calc') body = <><b>{money(k === 'net' ? net : financed)}</b> <span className="hint">calculated</span></>;
    else if (!edit) {
      const x = S[k] ?? '';
      body = k === 'status' ? OS.find((s) => s[0] === x)?.[1] : t === 'money' ? (x === '' ? '' : money(n(x))) : t === 'date' ? fmtDate(x) : k === 'escrow' && x ? x + ' days' : x;
      if (t === 'email' && x) body = <a href={`mailto:${x}`}>{x}</a>;
    } else if (t === 'sel') body = <select value={S[k] ?? ''} onChange={(e) => setV({ ...v, [k]: e.target.value })}><option value="" />{(k === 'status' ? OS.filter((s) => s[0] !== 'accepted' || accepted).map((s) => s[0]) : opts!).map((x) => <option key={x} value={x}>{k === 'status' ? OS.find((s) => s[0] === x)![1] : x}</option>)}</select>;
    else body = <input type={t === 'date' ? 'date' : t === 'email' ? 'email' : t === 'tel' ? 'tel' : 'text'} value={S[k] ?? ''} onChange={(e) => setV({ ...v, [k]: e.target.value })} />;
    return <div key={k} style={{ display: 'grid', gridTemplateColumns: '170px 1fr', gap: 10, padding: '7px 0', borderBottom: '1px solid #E7EBF3', alignItems: 'start' }}><span className="hint" style={{ paddingTop: 4 }}>{label}</span><div style={{ minHeight: 26, paddingTop: 3 }}>{body || <span className="hint">—</span>}{extra && <span className="hint"> {extra}</span>}</div></div>;
  };
  const pick = (k: string, label: string, kind: 'contact' | 'account', tags: string[]) => { const nm = (kind === 'contact' ? cts : acs).find((x) => x.id === S[k])?.name; return <div key={k} style={{ display: 'grid', gridTemplateColumns: '170px 1fr', gap: 10, padding: '7px 0', borderBottom: '1px solid #E7EBF3', alignItems: 'start' }}><span className="hint" style={{ paddingTop: 4 }}>{label}</span>
    <div style={{ paddingTop: 3 }}>{edit ? <CrmSelect kind={kind} tags={tags} value={S[k] ?? ''} onChange={(x) => setV({ ...v, [k]: x })} onCreated={() => void load()} /> : (nm ?? <span className="hint">—</span>)}</div></div>; };
  const calcRow = (label: string, val: string | null | undefined) => <div key={label} style={{ display: 'grid', gridTemplateColumns: '170px 1fr', gap: 10, padding: '7px 0', borderBottom: '1px solid #E7EBF3' }}><span className="hint">{label}</span><span>{val || <span className="hint">—</span>} {val && <span className="hint">from CRM</span>}</span></div>;
  const sec = (t: string, rows: React.ReactNode) => <div className="card pad" style={{ marginBottom: 0 }}><div className="hint" style={{ letterSpacing: '.06em', textTransform: 'uppercase', fontWeight: 700, borderBottom: '2px solid #E7EBF3', paddingBottom: 6, marginBottom: 6 }}>{t}</div>{rows}</div>;
  const kpi = (l: string, val: string, cls = '') => <div className="card pad" style={{ background: cls === 'g' ? '#E3F6EC' : cls === 'r' ? '#FDE8E6' : undefined }}><div className="hint" style={{ textTransform: 'uppercase', fontSize: 11 }}>{l}</div><b style={{ fontSize: 21 }}>{val}</b>{l === 'Net offer' && <div className="hint">after seller concessions</div>}</div>;

  return (
    <div className="stack">
      <div className="hint"><Link to="/listings">Listings</Link> / <Link to={`/listings/${lid}`}>{addr?.t ?? 'Listing'}</Link> / Offer</div>
      <div className="row"><h1 style={{ margin: 0 }}>Offer · {S.name}</h1><span className={'tag' + (accepted ? ' st-purchased' : '')}>{OS.find((s) => s[0] === o.status)?.[1]}</span>{clock && <span className="hint">{clock.who === 'us' ? 'Our response due ' : 'Buyer response due '}{mdy(clock.due)}{clock.overdue && <> <b style={{ color: '#B42318' }}>{clock.late}d</b></>}</span>}<span className="grow" />
        {!edit && (accepted ? <button className="btn" onClick={() => void act(supabase.rpc('undo_accepted_offer', { p_offer: o.id }))}>Undo accept</button> : <select value="" onChange={(e) => { const v = e.target.value; if (v === 'accept') void act(supabase.rpc('accept_offer', { p_offer: o.id })); else if (v) void act(supabase.from('listing_offers').update({ status: v === 'counter' ? 'countered' : 'rejected' }).eq('id', o.id)); }}><option value="">Respond to offer…</option><option value="counter">Counter</option><option value="accept">Accept</option><option value="reject">Reject</option></select>)}
        <button className="btn" onClick={() => void clone()}>Clone</button><button className="btn" style={{ color: '#B42318' }} onClick={() => void del()}>Delete</button>
        {edit && <button className="btn" onClick={() => setEdit(false)}>Cancel</button>}
        <button className="btn pri" onClick={() => (edit ? void save() : startEdit())}>{edit ? 'Save offer' : 'Edit offer'}</button></div>
      {err && <p className="err">{err}</p>}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, minmax(0, 1fr))', gap: 12 }}>
        {kpi('Offer amount', money(n(S.amount)))}{kpi('Seller concessions', money(n(S.concessions)), 'r')}{kpi('Net offer', money(net), 'g')}{kpi('Earnest money', money(n(S.deposit)))}{kpi('Loan type', S.loanType || '—')}{kpi('Escrow period', S.escrow ? S.escrow + ' days' : '—')}</div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, alignItems: 'start' }}>
        {sec('Offer terms', <>{field(['name', 'Offer name', 'text'])}{field(['date', 'Offer date', 'date'])}{field(['status', 'Offer status', 'sel'])}{field(['amount', 'Offer amount', 'money'])}{field(['deposit', 'Deposit / earnest money', 'money'])}{field(['down', 'Down payment', 'money'])}{field(['financed', 'Amount financed', 'calc'])}{field(['concessions', 'Seller concessions', 'money'])}{field(['net', 'Net offer', 'calc'])}{field(['escrow', 'Escrow period (days)', 'text'])}</>)}
        <div className="stack">
          {sec('Buyer & financing', <>{field(['buyer', 'Buyer name', 'text'])}{field(['buyerType', 'Buyer type', 'sel', ['Owner Occupied', 'Investor', 'Second Home']])}{field(['preq', 'Prequalified', 'sel', ['PreQualled', 'Pre-Approved', 'Cash', 'None']])}{field(['loanType', 'Loan type', 'sel', LOANS])}{field(['preqAmt', 'Prequalified amount', 'money'])}{field(['funds', 'Funds verified', 'sel', ['Yes', 'No']])}</>)}
          {sec('Property & deal dates', <><div style={{ display: 'grid', gridTemplateColumns: '170px 1fr', gap: 10, padding: '7px 0', borderBottom: '1px solid #E7EBF3' }}><span className="hint">Property</span>{addr ? <Link to={`/properties/${addr.pid}`}>{addr.t}</Link> : '—'}</div>{field(['shown', 'Date shown', 'date'])}</>)}
          {sec('Counter offers', counterLog)}
        </div></div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, alignItems: 'start' }}>
        {sec('Buyer agent', <>{pick('agent', 'Buyer agent', 'contact', ['Agent', 'Outside agent'])}{calcRow('Agent phone', agent?.phone)}{calcRow('Agent email', agent?.email)}{field(['aphone2', 'Agent phone 2', 'tel'])}{field(['aemail2', 'Agent email 2', 'email'])}</>)}
        {sec('Lender', <>{pick('lender', 'Lender', 'account', ['Lender'])}{pick('lagent', 'Lending agent', 'contact', ['Lending agent'])}{calcRow('Lender phone', lagent?.phone ?? ac(S.lender)?.phone)}{calcRow('Lender email', lagent?.email ?? ac(S.lender)?.email)}<div style={{ paddingTop: 8 }}><div className="hint">Lender notes <span>(who to contact at the office, when they are not in the CRM)</span></div>{edit ? <textarea rows={3} style={{ width: '100%' }} value={S.lnotes} onChange={(e) => setV({ ...v, lnotes: e.target.value })} /> : <div style={{ whiteSpace: 'pre-wrap', minHeight: 24 }}>{S.lnotes || <span className="hint">—</span>}</div>}</div></>)}
      </div>
      <div className="card pad" style={{ background: '#FFF7E6', borderColor: '#F3C77D' }}><b>Offer comments &amp; notes</b> <span className="hint">running notes, add as many as needed</span>
        {edit ? <textarea rows={8} value={S.comments} onChange={(e) => setV({ ...v, comments: e.target.value })} style={{ width: '100%', marginTop: 8 }} /> : <div style={{ whiteSpace: 'pre-wrap', marginTop: 6, minHeight: 60 }}>{S.comments || <span className="hint">None</span>}</div>}</div>
      <div className="row hint"><span>Created {new Date(o.created_at).toLocaleString()}</span><span className="grow" /><span>Last modified {new Date(o.updated_at).toLocaleString()}</span></div>
    </div>);
}
