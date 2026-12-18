import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { fmtDate } from '../lib/dates';
import { money } from '../lib/underwriting';
import { COUNTER_DAYS, OFFER_STATUS, RESPOND_DAYS, counters, offerClock, setOfferStatus, type Counter } from '../lib/offers';
import { addDays } from '../lib/dealstages';
import { localToday } from '../lib/dates';
import { mdy } from '../lib/bids';

const OS = OFFER_STATUS;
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
  const [ce, setCe] = useState(false); const [qs, setQs] = useState(''); const [qr, setQr] = useState<Ct[]>([]);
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

  const D = o.data ?? {}; const oldAg = cts.find((c) => c.id === o.buyer_agent_contact_id);
  const base: Record<string, string> = { name: D.name ?? o.buyer_name, date: o.offer_date, status: o.status, amount: String(o.amount), deposit: String(o.emd), down: D.down ?? '', concessions: String(o.seller_credit), escrow: o.escrow_days ? String(o.escrow_days) : '',
    buyer: D.buyer ?? '', buyerType: D.buyerType ?? '', preq: D.preq ?? '', loanType: o.loan_type ?? '', preqAmt: D.preqAmt ?? '', funds: D.funds ?? '', shown: D.shown ?? '', counterSent: D.counterSent ?? '', bcDate: D.bcDate ?? '', bcAmount: D.bcAmount ?? '',
    agent: o.buyer_agent_contact_id ?? '', agName: D.agName ?? oldAg?.name ?? '', agBrok: D.agBrok ?? acs.find((a) => a.id === oldAg?.account_id)?.name ?? '', agPhone: D.agPhone ?? oldAg?.phone ?? '', agEmail: D.agEmail ?? oldAg?.email ?? '',
    lender: D.lender ?? '', lagent: D.lagent ?? '', lenCo: D.lenCo ?? acs.find((a) => a.id === D.lender)?.name ?? '', lenAgent: D.lenAgent ?? cts.find((c) => c.id === D.lagent)?.name ?? '', lphone: D.lphone ?? cts.find((c) => c.id === D.lagent)?.phone ?? acs.find((a) => a.id === D.lender)?.phone ?? '', lemail: D.lemail ?? cts.find((c) => c.id === D.lagent)?.email ?? acs.find((a) => a.id === D.lender)?.email ?? '', lnotes: D.lnotes ?? '', comments: D.comments ?? '' };
  const S = edit ? v : base;
  const net = n(S.amount) - n(S.concessions), financed = n(S.amount) - n(S.deposit) - n(S.down);
  const ct = (cid: string) => cts.find((c) => c.id === cid);
  const findContacts = async (t: string) => { setQs(t); if (t.trim().length < 2) { setQr([]); return; }
    const { data } = await supabase.from('contacts').select('id,name,email,phone,kinds,account_id').ilike('name', `%${t.trim().replace(/[%,]/g, '')}%`).order('name').limit(8); setQr((data ?? []) as Ct[]); };
  const pickAgent = (c: Ct) => { setV({ ...v, agent: c.id, agName: c.name, agPhone: c.phone ?? '', agEmail: c.email ?? '', agBrok: acs.find((a) => a.id === c.account_id)?.name ?? v.agBrok }); setQs(''); setQr([]); };
  const startEdit = () => { setV(base); setEdit(true); setErr(''); };
  const save = async () => {
    if (!v.name.trim() || !n(v.amount)) { setErr('Enter an offer name and an amount.'); return; }
    const { name, date, status: _st, amount, deposit, concessions, escrow, loanType, agent: ag, ...rest } = v;
    const row = { buyer_name: name.trim(), offer_date: date || o.offer_date, amount: n(amount), emd: n(deposit), seller_credit: n(concessions), escrow_days: escrow ? Math.round(n(escrow)) : null, loan_type: loanType || null, buyer_agent_contact_id: ag && v.agName.trim() === ct(ag)?.name ? ag : null, data: { ...D, ...rest, name: name.trim() } };
    const r1 = await supabase.from('listing_offers').update(row).eq('id', o.id);
    if (r1.error) { setErr(r1.error.message); return; }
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
      <div className="row"><span className="grow" />{ce ? <button className="btn pri sm" onClick={() => setCe(false)}>Done</button> : <button className="btn sm" onClick={() => setCe(true)}>Edit</button>}</div>
      {cs.map((c, i) => { const due = c.sent && !c.recv ? addDays(c.sent, c.days ?? RESPOND_DAYS) : '', late = due && due < localToday() ? Math.round((Date.parse(localToday()) - Date.parse(due)) / 86400000) : 0;
        const head = <div className="row" style={{ marginBottom: 6 }}><b>Counter {i + 1}</b>
          {due && <span className="hint">Buyer response due {mdy(due)}{late > 0 && <> <b style={{ color: '#B42318' }} title="Buyer response overdue">{late}d</b></>}</span>}
          {c.recv && <span style={{ color: '#0B5A31', fontSize: 12 }}>Buyer responded {mdy(c.recv)}</span>}<span className="grow" />
          {ce && c.sent && !c.recv && <button className="btn sm" onClick={() => chg(i, { recv: localToday() })}>Buyer responded</button>}
          {ce && <button className="btn sm" style={{ color: '#B42318' }} onClick={() => { if (window.confirm('Remove this counter?')) void setCs(cs.filter((_, j) => j !== i), true); }}>Remove</button>}</div>;
        if (!ce) { const kv = (l: string, v: string) => <div><div className="hint">{l}</div><b>{v || '—'}</b></div>;
          return <div key={i} style={{ border: '1px solid #E7EBF3', borderRadius: 10, padding: 10 }}>{head}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 8 }}>{kv('Counter date', c.sent ? mdy(c.sent) : '')}{kv('Our counter amount', c.amt ? money(n(c.amt)) : '')}{kv('Days for buyer to respond', c.days ? c.days + (c.days === 1 ? ' day' : ' days') : '')}{kv('Buyer response received', c.recv ? mdy(c.recv) : '')}{kv('Buyer counter amount', c.bamt ? money(n(c.bamt)) : '')}</div>
            {c.terms && <div style={{ marginTop: 8 }}><div className="hint">Counter terms</div><div style={{ whiteSpace: 'pre-wrap' }}>{c.terms}</div></div>}</div>; }
        return <div key={i} style={{ border: '2px solid #1E3A8A', borderRadius: 10, padding: 10 }}>{head}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 8 }}>
            <label>Counter date<input type="date" value={c.sent} onChange={(e) => chg(i, { sent: e.target.value })} /></label>
            <label>Our counter amount<input inputMode="decimal" value={c.amt} placeholder="$" onChange={(e) => chg(i, { amt: e.target.value }, false)} onBlur={() => chg(i, {})} /></label>
            <label>Days for buyer to respond<select value={c.days ?? RESPOND_DAYS} onChange={(e) => chg(i, { days: Number(e.target.value) })}>{COUNTER_DAYS.map((d) => <option key={d} value={d}>{d} {d === 1 ? 'day' : 'days'}</option>)}</select></label>
            <label>Buyer response received<input type="date" value={c.recv} onChange={(e) => chg(i, { recv: e.target.value })} /></label>
            <label>Buyer counter amount<input inputMode="decimal" value={c.bamt} placeholder="$" onChange={(e) => chg(i, { bamt: e.target.value }, false)} onBlur={() => chg(i, {})} /></label></div>
          <label style={{ display: 'block', marginTop: 8 }}>Counter terms<textarea rows={3} style={{ width: '100%' }} placeholder="Type the terms of this counter: price, credits, dates, contingencies…" value={c.terms ?? ''} onChange={(e) => chg(i, { terms: e.target.value }, false)} onBlur={() => chg(i, {})} /></label></div>; })}
      {!cs.length && <span className="hint">No counters yet. Use Add counter, type the terms and choose how many days the buyer has to respond.</span>}
      {!accepted && <div><button className="btn" onClick={() => { setCe(true); sendCounter(); }}>+ Add counter</button></div>}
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
  const sec = (t: string, rows: React.ReactNode) => <div className="card pad" style={{ marginBottom: 0 }}><div className="hint" style={{ letterSpacing: '.06em', textTransform: 'uppercase', fontWeight: 700, borderBottom: '2px solid #E7EBF3', paddingBottom: 6, marginBottom: 6 }}>{t}</div>{rows}</div>;
  const kpi = (l: string, val: string, cls = '') => <div className="card pad" style={{ background: cls === 'g' ? '#E3F6EC' : cls === 'r' ? '#FDE8E6' : undefined }}><div className="hint" style={{ textTransform: 'uppercase', fontSize: 11 }}>{l}</div><b style={{ fontSize: 21 }}>{val}</b>{l === 'Net offer' && <div className="hint">after seller concessions</div>}</div>;

  return (
    <div className="stack">
      <div className="hint"><Link to="/listings">Listings</Link> / <Link to={`/listings/${lid}`}>{addr?.t ?? 'Listing'}</Link> / Offer</div>
      <div className="row"><h1 style={{ margin: 0 }}>Offer · {S.name}</h1><span className={'tag' + (accepted ? ' st-purchased' : '')}>{OS.find((s) => s[0] === o.status)?.[1]}</span>{clock && <span className="hint">{clock.who === 'us' ? 'Our response due ' : 'Buyer response due '}{mdy(clock.due)}{clock.overdue && <> <b style={{ color: '#B42318' }}>{clock.late}d</b></>}</span>}<span className="grow" />
        <button className="btn" onClick={() => void clone()}>Clone</button><button className="btn" style={{ color: '#B42318' }} onClick={() => void del()}>Delete</button>
        {edit && <button className="btn" onClick={() => setEdit(false)}>Cancel</button>}
        <button className="btn pri" onClick={() => (edit ? void save() : startEdit())}>{edit ? 'Save offer' : 'Edit offer'}</button></div>
      {err && <p className="err">{err}</p>}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, minmax(0, 1fr))', gap: 12 }}>
        {kpi('Offer amount', money(n(S.amount)))}{kpi('Seller concessions', money(n(S.concessions)), 'r')}{kpi('Net offer', money(net), 'g')}{kpi('Earnest money', money(n(S.deposit)))}{kpi('Loan type', S.loanType || '—')}{kpi('Escrow period', S.escrow ? S.escrow + ' days' : '—')}</div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, alignItems: 'start' }}>
        {sec('Offer terms', <>{field(['name', 'Offer name', 'text'])}{field(['date', 'Offer date', 'date'])}<div style={{ display: 'grid', gridTemplateColumns: '170px 1fr', gap: 10, padding: '7px 0', borderBottom: '1px solid #E7EBF3', alignItems: 'start' }}><span className="hint" style={{ paddingTop: 4 }}>Offer status</span><div style={{ paddingTop: 3 }}><select aria-label="Offer status" value={o.status} onChange={(e) => void act(setOfferStatus(o.id, o.status, e.target.value).then((m) => ({ error: m ? { message: m } : null })))}>{OS.filter((x) => x[0] !== 'expired' || o.status === 'expired').map(([k, lb]) => <option key={k} value={k}>{lb}</option>)}</select></div></div>{field(['amount', 'Offer amount', 'money'])}{field(['deposit', 'Deposit / earnest money', 'money'])}{field(['down', 'Down payment', 'money'])}{field(['financed', 'Amount financed', 'calc'])}{field(['concessions', 'Seller concessions', 'money'])}{field(['net', 'Net offer', 'calc'])}{field(['escrow', 'Escrow period (days)', 'text'])}{field(['shown', 'Date shown', 'date'])}</>)}
        <div className="stack">
          {sec('Buyer & financing', <>{field(['buyer', 'Buyer name', 'text'])}{field(['buyerType', 'Buyer type', 'sel', ['Owner Occupied', 'Investor', 'Second Home']])}{field(['preq', 'Prequalified', 'sel', ['PreQualled', 'Pre-Approved', 'Cash', 'None']])}{field(['loanType', 'Loan type', 'sel', LOANS])}{field(['preqAmt', 'Prequalified amount', 'money'])}{field(['funds', 'Funds verified', 'sel', ['Yes', 'No']])}</>)}
          {sec('Counter offers', counterLog)}
        </div></div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, alignItems: 'start' }}>
        {sec('Buyer agent', <>{edit && <div style={{ padding: '4px 0 8px' }}><input placeholder="Search the CRM to fill in an agent (optional), or just type below" value={qs} onChange={(e) => void findContacts(e.target.value)} style={{ width: '100%' }} />
          {qr.map((c) => <div key={c.id} style={{ padding: '5px 8px', cursor: 'pointer', borderBottom: '1px solid #E7EBF3' }} onClick={() => pickAgent(c)}><b>{c.name}</b> <span className="hint">{[acs.find((a) => a.id === c.account_id)?.name, c.phone, c.email].filter(Boolean).join(' · ')}</span></div>)}</div>}
          {field(['agName', 'Agent name', 'text'])}{field(['agBrok', 'Brokerage', 'text'])}{field(['agPhone', 'Agent phone', 'tel'])}{field(['agEmail', 'Agent email', 'email'])}</>)}
        {sec('Lender', <>{field(['lenCo', 'Lender', 'text'])}{field(['lenAgent', 'Lending agent', 'text'])}{field(['lphone', 'Lender phone', 'tel'])}{field(['lemail', 'Lender email', 'email'])}<div style={{ paddingTop: 8 }}><div className="hint">Lender notes <span>(who to contact at the office, when they are not in the CRM)</span></div>{edit ? <textarea rows={3} style={{ width: '100%' }} value={S.lnotes} onChange={(e) => setV({ ...v, lnotes: e.target.value })} /> : <div style={{ whiteSpace: 'pre-wrap', minHeight: 24 }}>{S.lnotes || <span className="hint">—</span>}</div>}</div></>)}
      </div>
      <div className="card pad" style={{ background: '#FFF7E6', borderColor: '#F3C77D' }}><b>Offer comments &amp; notes</b> <span className="hint">running notes, add as many as needed</span>
        {edit ? <textarea rows={8} value={S.comments} onChange={(e) => setV({ ...v, comments: e.target.value })} style={{ width: '100%', marginTop: 8 }} /> : <div style={{ whiteSpace: 'pre-wrap', marginTop: 6, minHeight: 60 }}>{S.comments || <span className="hint">None</span>}</div>}</div>
      <div className="row hint"><span>Created {new Date(o.created_at).toLocaleString()}</span><span className="grow" /><span>Last modified {new Date(o.updated_at).toLocaleString()}</span></div>
    </div>);
}
