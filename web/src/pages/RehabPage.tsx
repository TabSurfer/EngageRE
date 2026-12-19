import WatchStar from '../components/WatchStar';
import { sureClose } from '../lib/ui';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { money } from '../lib/underwriting';
import { QuickLinksBar } from '../components/QuickLinks';
import CrmSelect, { OTHER_VENDOR } from '../components/CrmSelect';
import { useAuth } from '../lib/auth';
import { BID_DAYS, bidDue, mdy } from '../lib/bids';
import { localToday } from '../lib/dates';
const VENDOR_TAGS = ['Contractor', 'Vendor', 'Trash out', 'Landscaping', 'Concrete', 'Paving', 'Architect', 'Pool', 'Solar', 'Sign vendor'];

import '../rehab.css';

type Status = 'requested' | 'complete' | 'complete_paid';
const RS: Status[] = ['requested', 'complete', 'complete_paid'];
const RSL: Record<Status, string> = { requested: 'Open', complete: 'Complete', complete_paid: 'Complete - Inv Sent to Accounting' };
const norm = (s: string): Status => (s === 'complete' || s === 'complete_paid' ? s : 'requested');
const STAG: Record<Status, string> = { requested: 'wait', complete: 'bid', complete_paid: 'ok' };
const SCOL: Record<Status, string> = { requested: '#F59E0B', complete: '#1D4ED8', complete_paid: '#12A150' };
interface Rehab { id: string; property_id: string; opportunity_id: string; manager_contact_id: string | null; crew_contact_id: string | null; start_date: string | null; orig_end_date: string | null; ext_end_date: string | null; actual_end_date: string | null; notes_for_listing_agent: string | null }
interface Repair { id: string; code: string; description: string; vendor_contact_id: string | null; status: string; approved_amount: number; from_plan: boolean; ongoing: boolean; initial_request_date: string | null; notes: string | null; invoice_sent_at: string | null; pending: boolean; vendor_other: string | null; email_from: string | null; email_date: string | null; email_subject: string | null; email_file_url: string | null; email_folder_url: string | null }
interface Adj { id: string; repair_id: string; amount: number; note: string | null; description: string | null; adj_date: string | null; adj_no: number }
interface Pay { id: string; repair_id: string; amount: number; paid_date: string; note: string | null; description: string | null; pay_no: number; paid_at?: string | null; check_no?: string | null }
interface Contact { id: string; name: string; kinds: string[] }
const n = (v: unknown) => Number(v) || 0;
const m2 = (v: number) => (v < 0 ? '-' : '') + '$' + Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fd = (d: string | null | undefined) => (d ? `${d.slice(5, 7)}/${d.slice(8, 10)}/${d.slice(0, 4)}` : '—');
const fts = (s: string | null) => (s ? new Date(s).toLocaleDateString('en-US', { month: '2-digit', day: '2-digit', year: 'numeric' }) + ' ' + new Date(s).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) : '—');
const dd = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const folder = (id: string, desc: string) => (id + ' ' + desc).replace(/[\\/:*?"<>|]/g, '-').replace(/\s+/g, ' ').trim().replace(/[. ]+$/, '');
const aId = (x: Adj) => 'A-' + String(x.adj_no).padStart(4, '0'), pId = (x: Pay) => 'P-' + String(x.pay_no).padStart(4, '0');

function Copy({ text, title }: { text: string; title?: string }) {
  const [ok, setOk] = useState(false);
  const go = (e: React.MouseEvent) => { e.stopPropagation(); void navigator.clipboard?.writeText(text).catch(() => undefined); setOk(true); setTimeout(() => setOk(false), 1300); };
  return <button className={'cp' + (ok ? ' ok' : '')} title={title ?? 'Copy folder name'} onClick={go}>{ok ? 'Copied ✓' : 'Copy'}</button>;
}
interface Bid { id: string; code: string; scope: string | null; description: string; vendor_contact_id: string | null; vendor_other: string | null; amount: number; bid_date: string | null; status: 'requested' | 'received' | 'approved' | 'declined'; doc_url: string | null; notes: string | null; repair_id: string | null; days_to_complete: number | null; response_days: number | null; received_date: string | null }
const BSL: Record<Bid['status'], string> = { requested: 'Bid requested', received: 'Bid received', approved: 'Approved', declined: 'Not selected' };
type Dlg = null
  | { kind: 'repair'; r: Repair | null }
  | { kind: 'adj'; r: Repair; x: Adj | null }
  | { kind: 'pay'; r: Repair; x: Pay | null }
  | { kind: 'email' }
  | { kind: 'bid'; b: Bid | null };

export default function RehabPage() {
  const { id } = useParams(); const [sp] = useSearchParams(); const wantRepair = sp.get('repair'); const [jumped, setJumped] = useState('');
  const [rh, setRh] = useState<Rehab | null>(null);
  const [prop, setProp] = useState<{ id: string; street: string; city: string; state: string; zip: string; access_codes: string | null; access_notes: string | null; county?: string | null; data: Record<string, string> | null } | null>(null);
  const { profile } = useAuth();
  const [opp, setOpp] = useState<{ label: string; est_rehab: number | null; data?: { trk?: { pur?: Record<string, string> }; ds?: { v?: { bVest?: string } } } | null } | null>(null);
  const [reps, setReps] = useState<Repair[]>([]); const [adjs, setAdjs] = useState<Adj[]>([]); const [pays, setPays] = useState<Pay[]>([]);
  const [people, setPeople] = useState<Contact[]>([]);
  const [open, setOpen] = useState<Set<string>>(new Set()); const [bidsOpen, setBidsOpen] = useState(false); const [showPast, setShowPast] = useState(false); const bidsInit = useRef(false);
  const [focusId, setFocusId] = useState('');
  const expand = (id: string) => { setOpen((o) => new Set(o).add(id)); setFocusId(id); };
  const toggle = (id: string) => setOpen((o) => { const c = new Set(o); if (c.has(id)) c.delete(id); else c.add(id); return c; });
  const [edit, setEdit] = useState(false); const [f, setF] = useState<Record<string, string>>({});
  const [bids, setBids] = useState<Bid[]>([]);
  const [dlg, setDlg] = useState<Dlg>(null); const [df, setDf] = useState<Record<string, string | boolean>>({}); const [dwarn, setDwarn] = useState('');
  const [err, setErr] = useState('');

  const load = useCallback(async () => {
    const { data: r, error: e } = await supabase.from('rehabs').select('*').eq('id', id!).maybeSingle();
    if (e || !r) { setErr(e?.message ?? 'Rehab not found'); return; }
    setRh(r as Rehab);
    const [p, o, rr, c] = await Promise.all([
      supabase.from('properties').select('id,street,city,state,zip,county,access_codes,access_notes,data').eq('id', r.property_id).maybeSingle(),
      supabase.from('opportunities').select('label,est_rehab,data').eq('id', r.opportunity_id).maybeSingle(),
      supabase.from('repair_requests').select('*').eq('rehab_id', r.id).order('code'),
      supabase.from('contacts').select('id,name,kinds').order('name')]);
    // bids collected before purchase belong to the opportunity: adopt them into this rehab with fresh codes
    const adopt = await supabase.from('repair_bids').select('id,code').eq('opportunity_id', r.opportunity_id).is('rehab_id', null).order('code');
    if (!adopt.error && (adopt.data ?? []).length) {
      const have = await supabase.from('repair_bids').select('code').eq('rehab_id', r.id); let top = Math.max(0, ...(have.data ?? []).map((x) => Number(String(x.code).replace(/\D/g, '')) || 0));
      for (const a of adopt.data ?? []) await supabase.from('repair_bids').update({ rehab_id: r.id, code: 'BID-' + String(++top).padStart(4, '0') }).eq('id', a.id);
    }
    const bq = await supabase.from('repair_bids').select('*').eq('rehab_id', r.id).order('code'); const bl = bq.error ? [] : (bq.data ?? []) as Bid[]; setBids(bl); if (!bidsInit.current) { bidsInit.current = true; setBidsOpen(bl.some((x) => x.status === 'requested' || x.status === 'received')); };
    setProp(p.data as never); setOpp(o.data as never); const reps2 = (rr.data ?? []) as Repair[]; setReps(reps2); setPeople((c.data ?? []) as Contact[]);
    const ids = reps2.map((x) => x.id);
    if (ids.length) {
      const [a, pa] = await Promise.all([supabase.from('repair_adjustments').select('*').in('repair_id', ids).order('adj_no'), supabase.from('rehab_payments').select('*').in('repair_id', ids).order('pay_no')]);
      setAdjs((a.data ?? []) as Adj[]); setPays((pa.data ?? []) as Pay[]);
    } else { setAdjs([]); setPays([]); }
  }, [id]);
  useEffect(() => { void load(); }, [load]);
  // arriving from the Repairs in progress list: open that repair and scroll to it
  useEffect(() => { if (wantRepair && jumped !== wantRepair && reps.some((x) => x.id === wantRepair)) { setJumped(wantRepair); expand(wantRepair); } }, [wantRepair, reps, jumped]); // eslint-disable-line react-hooks/exhaustive-deps
  // after a new repair is added, scroll it to the middle of the window once it is on the page
  useEffect(() => { if (!focusId) return; const el = document.getElementById('rr-' + focusId); if (!el) return; const t = window.setTimeout(() => { el.scrollIntoView({ behavior: 'smooth', block: 'center' }); setFocusId(''); }, 80); return () => window.clearTimeout(t); }, [focusId, reps, open]);
  const run = async (p: PromiseLike<{ error: { message: string } | null }>) => { const { error } = await p; setErr(error?.message ?? ''); await load(); return !error; };

  if (!rh) return <div className="card pad">{err || 'Loading…'}</div>;
  const nm = (cid: string | null) => people.find((p) => p.id === cid)?.name ?? '';
  const vname = (x: Repair) => nm(x.vendor_contact_id) || x.vendor_other || '';
  const adjOf = (rid: string) => adjs.filter((a) => a.repair_id === rid), payOf = (rid: string) => pays.filter((a) => a.repair_id === rid);
  const adjSum = (x: Repair) => adjOf(x.id).reduce((a, b) => a + n(b.amount), 0);
  // what accounting has done with a repair's payments: Paid with the date entered on the Accounting tab, Partly paid, or Awaiting payment once the invoice was sent
  const payState = (x: Repair): [string, string] => { const ps = payOf(x.id); if (!ps.length) return x.status === 'complete_paid' ? ['Awaiting payment', '#B7791F'] : ['—', '#98A2B3']; const done = ps.filter((p) => p.paid_at); if (done.length === ps.length) return ['Paid ' + fd(done.map((p) => p.paid_at as string).sort().slice(-1)[0]), '#13683A']; return done.length ? ['Partly paid', '#B7791F'] : x.status === 'complete_paid' ? ['Awaiting payment', '#B7791F'] : ['—', '#98A2B3']; };
  const apr = (x: Repair) => n(x.approved_amount) + adjSum(x), paid = (x: Repair) => payOf(x.id).reduce((a, b) => a + n(b.amount), 0);
  const tA = reps.filter((x) => !x.pending).reduce((a, x) => a + apr(x), 0);
  const end = rh.ext_end_date ?? rh.orig_end_date;
  const status = rh.actual_end_date ? 'Completed' : !rh.start_date || rh.start_date > today() ? 'Not started' : end && end < today() ? 'Late' : 'In progress';
  const since = rh.start_date && rh.start_date <= today() ? dd(rh.start_date, today()) : null;
  const total = rh.start_date && rh.actual_end_date ? dd(rh.start_date, rh.actual_end_date) : null;
  const vesting = opp?.data?.trk?.pur?.vest || opp?.data?.ds?.v?.bVest || '';
  const addr = prop ? `${prop.street}, ${prop.city}, ${prop.state} ${prop.zip}` : '';
  const stepNote = (i: number) => {
    if (i === 1) return 'Date promised at approval';
    if (i === 2) { if (!rh.ext_end_date || !rh.orig_end_date) return ''; const d = dd(rh.orig_end_date, rh.ext_end_date); return d === 0 ? 'Same as original · adjust if needed' : (d > 0 ? '+' : '') + d + ' days vs original'; }
    if (i === 3 && rh.actual_end_date && rh.start_date) { const d = rh.orig_end_date ? dd(rh.orig_end_date, rh.actual_end_date) : 0; return dd(rh.start_date, rh.actual_end_date) + ' days from start' + (d > 0 ? ' · ' + d + ' days past original' : ''); }
    return '';
  };
  const startEdit = () => { setF({ mgr: rh.manager_contact_id ?? '', crew: rh.crew_contact_id ?? '', start: rh.start_date ?? '', orig: rh.orig_end_date ?? '', ext: rh.ext_end_date ?? '', act: rh.actual_end_date ?? '', codes: prop?.access_codes ?? '', lnotes: rh.notes_for_listing_agent ?? '' }); setEdit(true); };
  const setOrig = (v: string) => setF((o) => ({ ...o, orig: v, ext: !o.ext || o.ext === o.orig ? v : o.ext }));
  const saveEdit = async () => {
    const d = (v: string) => v || null;
    await run(supabase.from('rehabs').update({ manager_contact_id: d(f.mgr), crew_contact_id: d(f.crew), start_date: d(f.start), orig_end_date: d(f.orig), ext_end_date: d(f.ext) ?? d(f.orig), actual_end_date: d(f.act), notes_for_listing_agent: d(f.lnotes) }).eq('id', rh.id));
    if (prop && f.codes !== (prop.access_codes ?? '')) await run(supabase.from('properties').update({ access_codes: d(f.codes) }).eq('id', prop.id));
    setEdit(false);
  };
  const nextCode = () => 'RR-' + String(Math.max(0, ...reps.map((x) => Number(x.code.replace(/\D/g, '')) || 0)) + 1).padStart(4, '0');
  const fld = (k: string, label: string, type = 'text') => <label>{label}<input type={type} value={f[k] ?? ''} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></label>;
  const sel = (k: string, label: string, tags: string[]) => <label>{label}<CrmSelect kind="contact" tags={tags} value={f[k] ?? ''} onChange={(x) => setF({ ...f, [k]: x })} onCreated={() => void load()} /></label>;

  // ---- dialogs
  const openRepair = (r: Repair | null) => { setDf({ desc: r?.description ?? '', vendor: r?.vendor_other ? OTHER_VENDOR : r?.vendor_contact_id ?? '', vendorOther: r?.vendor_other ?? '', status: r ? norm(r.status) : 'requested', amt: r ? String(r.approved_amount) : '0', initial: r?.initial_request_date ?? today(), ongoing: r?.ongoing ?? false, notes: r?.notes ?? '', createPay: false, payAmt: '', payDate: today() }); setDwarn(''); setDlg({ kind: 'repair', r }); };
  const openAdj = (r: Repair, x: Adj | null) => { setDf({ date: x?.adj_date ?? today(), desc: x?.description ?? 'Change Order - ', amt: x ? String(x.amount) : '', notes: x?.note ?? '', createPay: false }); setDwarn(''); setDlg({ kind: 'adj', r, x }); };
  const openPay = (r: Repair, x: Pay | null) => { setDf({ desc: x?.description ?? '', amt: x ? String(x.amount) : '', date: x?.paid_date ?? today(), notes: x?.note ?? '' }); setDwarn(''); setDlg({ kind: 'pay', r, x }); };
  const setD = (k: string, v: string | boolean) => { const nx = { ...df, [k]: v }; setDf(nx); if (dlg?.kind === 'pay' && k === 'amt') { const over = paid(dlg.r) - (dlg.x ? n(dlg.x.amount) : 0) + n(nx.amt) - apr(dlg.r); setDwarn(over > 0.005 ? `Warning: total paid would be ${m2(paid(dlg.r) - (dlg.x ? n(dlg.x.amount) : 0) + n(nx.amt))}, which is ${m2(over)} more than the approved amount of ${m2(apr(dlg.r))}.` : ''); } };
  // newPay = a payment being created in the same window, counted so the repair can be saved as Complete - Inv Sent to Accounting at the same time
  const statusProblem = (r: Repair | null, st: string, amt: string, newPay = 0) => {
    if (st !== 'complete_paid') return '';
    const ap = n(amt) + (r ? adjSum(r) : 0), pd = (r ? paid(r) : 0) + newPay, b = Math.round((ap - pd) * 100) / 100;
    return b !== 0 ? `Status can only be Complete - Inv Sent to Accounting when the balance is $0.00. Current balance: ${m2(b)} (approved ${m2(ap)} − paid ${m2(pd)}).` : '';
  };
  const probNow = (over: Record<string, unknown> = {}) => { const d = { ...df, ...over }; return statusProblem(dlg && dlg.kind === 'repair' ? dlg.r : null, String(d.status), String(d.amt), d.createPay ? (n(d.payAmt) > 0 ? n(d.payAmt) : n(d.amt)) : 0); };
  const saveDlg = async (andRepair = false) => {
    if (!dlg || dlg.kind === 'email' || dlg.kind === 'bid') return;
    if (dlg.kind === 'repair') {
      if (!String(df.desc).trim()) { setDwarn('Enter a description.'); return; }
      const prob = probNow(); if (prob) { setDwarn(prob); return; }
      const row = { description: String(df.desc).trim(), vendor_contact_id: df.vendor && df.vendor !== OTHER_VENDOR ? df.vendor : null, vendor_other: df.vendor === OTHER_VENDOR ? (String(df.vendorOther).trim() || null) : null, status: df.status, approved_amount: n(df.amt), initial_request_date: df.initial || today(), ongoing: !!df.ongoing, notes: String(df.notes) || null };
      let newId: string | null = null;
      const ok = dlg.r ? await run(supabase.from('repair_requests').update(row).eq('id', dlg.r.id)) : await (async () => { const { data, error } = await supabase.from('repair_requests').insert({ ...row, rehab_id: rh.id, code: nextCode() }).select('id').single(); setErr(error?.message ?? ''); newId = (data as { id: string } | null)?.id ?? null; await load(); return !error; })();
      // "Create payment": a repair that goes straight to payment, with no adjustment, gets its first payment from this window
      const payAmt = n(df.payAmt) > 0 ? n(df.payAmt) : n(df.amt), repId = dlg.r?.id ?? newId;
      if (ok && df.createPay && repId && payAmt > 0) await run(supabase.from('rehab_payments').insert({ repair_id: repId, paid_date: String(df.payDate) || today(), description: String(df.desc).trim(), amount: payAmt }));
      if (ok) { if (newId) expand(newId); setDlg(null); }
    } else if (dlg.kind === 'adj') {
      const row = { repair_id: dlg.r.id, adj_date: df.date || today(), description: String(df.desc), amount: n(df.amt), note: String(df.notes) || null };
      const ok = dlg.x ? await run(supabase.from('repair_adjustments').update(row).eq('id', dlg.x.id)) : await run(supabase.from('repair_adjustments').insert(row));
      if (ok && df.createPay && n(df.amt) > 0) await run(supabase.from('rehab_payments').insert({ repair_id: dlg.r.id, paid_date: df.date || today(), description: String(df.desc), amount: n(df.amt) }));
      if (ok) setDlg(null);
    } else {
      if (n(df.amt) <= 0) { setDwarn('Enter a payment amount greater than zero.'); return; }
      const row = { repair_id: dlg.r.id, paid_date: df.date || today(), description: String(df.desc), amount: n(df.amt), note: String(df.notes) || null };
      const ok = dlg.x ? await run(supabase.from('rehab_payments').update(row).eq('id', dlg.x.id)) : await run(supabase.from('rehab_payments').insert(row));
      if (ok) { const r = dlg.r; setDlg(null); if (andRepair) { const { data } = await supabase.from('repair_requests').select('*').eq('id', r.id).maybeSingle(); if (data) openRepair(data as Repair); } }
    }
  };
  // the Bids list starts closed and only opens by itself when a bid is still active; approved and not-selected bids are kept for reference
  const isLive = (x: Bid) => x.status === 'requested' || x.status === 'received';
  const liveBids = bids.filter(isLive), pastBids = bids.filter((x) => !isLive(x));
  // ---- bids ----
  const nextBid = () => 'BID-' + String(Math.max(0, ...bids.map((x) => Number(x.code.replace(/\D/g, '')) || 0)) + 1).padStart(4, '0');
  const openBid = (b: Bid | null) => { setDf({ scope: b?.scope ?? '', desc: b?.description ?? '', vendor: b?.vendor_other ? OTHER_VENDOR : b?.vendor_contact_id ?? '', vendorOther: b?.vendor_other ?? '', amt: b && b.amount ? String(b.amount) : '', date: b?.bid_date ?? today(), status: b?.status ?? 'requested', days: b?.days_to_complete != null ? String(b.days_to_complete) : '', rdays: b?.response_days != null ? String(b.response_days) : '', link: b?.doc_url ?? '', notes: b?.notes ?? '' }); setDwarn(''); setDlg({ kind: 'bid', b }); };
  const saveBid = async () => {
    if (dlg?.kind !== 'bid') return;
    if (!String(df.desc).trim()) { setDwarn('Enter a description of the work.'); return; }
    if (df.status === 'received' && n(df.amt) <= 0) { setDwarn('A received bid needs the bid amount.'); return; }
    if (df.link && !/^https?:\/\//i.test(String(df.link).trim())) { setDwarn('The bid link must start with https://'); return; }
    if (String(df.days).trim() && !/^\d+$/.test(String(df.days).trim())) { setDwarn('Days to complete must be a whole number.'); return; }
    const other = df.vendor === OTHER_VENDOR;
    const rec = df.status === 'received' ? (dlg.b?.received_date ?? localToday()) : null;
    const row = { response_days: String(df.rdays).trim() ? Number(df.rdays) : null, received_date: rec, days_to_complete: String(df.days).trim() ? Number(df.days) : null, scope: String(df.scope).trim() || null, description: String(df.desc).trim(), vendor_contact_id: df.vendor && !other ? String(df.vendor) : null, vendor_other: other ? String(df.vendorOther).trim() || null : null, amount: n(df.amt), bid_date: String(df.date) || null, status: String(df.status), doc_url: String(df.link).trim() || null, notes: String(df.notes).trim() || null, updated_at: new Date().toISOString() };
    if (dlg.b) { if (await run(supabase.from('repair_bids').update(row).eq('id', dlg.b.id))) setDlg(null); return; }
    const code = nextBid();
    if (!(await run(supabase.from('repair_bids').insert({ ...row, rehab_id: rh!.id, code })))) return;
    if (row.doc_url) await supabase.from('documents').insert({ property_id: rh!.property_id, opportunity_id: rh!.opportunity_id, name: `Bid – ${row.description} (${code})`, url: row.doc_url, doc_type: 'Bid' });
    setDlg(null);
  };
  // approving a bid creates the repair, carries the vendor, description and amount over, and marks the other bids for the same job as not selected
  const approveBid = async (b: Bid) => {
    if (n(b.amount) <= 0) { setErr('Enter the bid amount before approving it.'); return; }
    if (!window.confirm(`Approve ${b.code} for ${m2(n(b.amount))} and create a new repair?${b.scope ? ' Other bids for "' + b.scope + '" will be marked Not selected.' : ''}`)) return;
    const { data, error } = await supabase.from('repair_requests').insert({ rehab_id: rh!.id, code: nextCode(), description: b.description, vendor_contact_id: b.vendor_contact_id, vendor_other: b.vendor_other, status: 'requested', approved_amount: n(b.amount), initial_request_date: today(), notes: `Created from ${b.code}.${b.notes ? ' ' + b.notes : ''}` }).select('id').single();
    if (error) { setErr(error.message); return; }
    const rid = (data as { id: string }).id;
    await supabase.from('repair_bids').update({ status: 'approved', repair_id: rid, updated_at: new Date().toISOString() }).eq('id', b.id);
    if (b.scope) await supabase.from('repair_bids').update({ status: 'declined', updated_at: new Date().toISOString() }).eq('rehab_id', rh!.id).eq('scope', b.scope).in('status', ['requested', 'received']).neq('id', b.id);
    await load(); expand(rid);
  };
  const setBidStatus = (b: Bid, st: Bid['status']) => void run(supabase.from('repair_bids').update({ status: st, updated_at: new Date().toISOString() }).eq('id', b.id));
  const delBid = (b: Bid) => { if (window.confirm(`Delete ${b.code}? A repair already created from it is not deleted.`)) void run(supabase.from('repair_bids').delete().eq('id', b.id)); };
  const openEmail = () => { setDf({ vendor: '', vendorOther: '', from: '', date: today(), subject: '', desc: '', amt: '', link: '', body: '' }); setDwarn(''); setDlg({ kind: 'email' }); };
  // if the sender's address is already in the CRM, pick that vendor for them
  const matchSender = async () => {
    const m = /[\w.+-]+@[\w-]+\.[\w.-]+/.exec(String(df.from)); if (!m || df.vendor) return;
    const { data } = await supabase.from('contacts').select('id').ilike('email', m[0]).limit(1);
    if (data?.[0]) setDf((o) => ({ ...o, vendor: (data[0] as { id: string }).id }));
  };
  const saveEmail = async () => {
    if (!String(df.desc).trim()) { setDwarn('Enter a short description, e.g. Trash out.'); return; }
    if (df.link && !/^https?:\/\//i.test(String(df.link).trim())) { setDwarn('The invoice link must start with https://'); return; }
    const other = df.vendor === OTHER_VENDOR, src = [String(df.from).trim() && 'From ' + String(df.from).trim(), df.date && fd(String(df.date)), String(df.subject).trim()].filter(Boolean).join(' · ');
    const nid = { v: '' };
    const ok = await (async () => { const { data, error } = await supabase.from('repair_requests').insert({ rehab_id: rh.id, code: nextCode(), description: String(df.desc).trim(), vendor_contact_id: df.vendor && !other ? df.vendor : null, vendor_other: other ? (String(df.vendorOther).trim() || null) : null, status: 'requested', approved_amount: n(df.amt), pending: true, initial_request_date: df.date || today(), notes: 'Logged from vendor email. ' + src, email_from: String(df.from).trim() || null, email_file_url: String(df.link).trim() || null, email_date: df.date || null, email_subject: String(df.subject).trim() || null }).select('id').single(); setErr(error?.message ?? ''); nid.v = (data as { id: string } | null)?.id ?? ''; await load(); return !error; })();
    if (!ok) return;
    if (nid.v) expand(nid.v);
    if (String(df.link).trim()) await supabase.from('documents').insert({ property_id: rh.property_id, opportunity_id: rh.opportunity_id, name: 'Invoice – ' + String(df.desc).trim(), url: String(df.link).trim(), doc_type: 'Invoice' });
    await supabase.from('notes').insert({ property_id: rh.property_id, opportunity_id: rh.opportunity_id, note_type: 'Other', scope: 'rehab', pin: 'None', author_id: profile?.id, description: 'Vendor email: ' + String(df.desc).trim(), body: src + (String(df.body).trim() ? '\n\n' + String(df.body).trim() : '') });
    setDlg(null);
  };
  // approving a pending repair opens the payment form with the invoice amount filled in
  const approvePending = async (x: Repair) => { if (await run(supabase.from('repair_requests').update({ pending: false }).eq('id', x.id))) { setDf({ desc: x.description, amt: String(n(x.approved_amount)), date: today(), notes: x.email_from ? 'Vendor email from ' + x.email_from : '' }); setDwarn(''); setDlg({ kind: 'pay', r: { ...x, pending: false }, x: null }); } };
  const delRepair = (r: Repair) => { if (window.confirm(`Delete ${r.code}? This permanently deletes the repair along with its ${adjOf(r.id).length} adjustment(s) and ${payOf(r.id).length} payment(s).`)) void run(supabase.from('repair_requests').delete().eq('id', r.id)); };
  const inp = (k: string, label: string, type = 'text', cls = '') => <label className={cls}>{label}<input type={type} step={type === 'number' ? '0.01' : undefined} value={String(df[k] ?? '')} onChange={(e) => setD(k, e.target.value)} /></label>;

  return (
    <div className="stack rp">
      <div className="hint"><Link to="/rehabs">← Rehabs</Link> / {prop && <Link to={`/properties/${prop.id}`}>{addr}</Link>} / Rehab</div>
      <div className="head2"><h1 style={{ margin: 0 }}>Rehab</h1><WatchStar kind="rehab" itemId={rh.id} propertyId={rh.property_id} /><span className="rtag">{opp?.label}</span><span className={'rtag ' + (status === 'Completed' ? 'ok' : status === 'Late' ? 'bad' : status === 'In progress' ? 'wait' : '')}>{status}</span><span style={{ flex: 1 }} />{addr && <a className="rbtn sm" style={{ textDecoration: 'none' }} href={`https://www.google.com/search?btnI=1&q=${encodeURIComponent('site:redfin.com ' + addr)}`} target="_blank" rel="noreferrer" title="Open this address on Redfin">Redfin</a>}{addr && <a className="rbtn sm" style={{ textDecoration: 'none' }} href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(addr)}`} target="_blank" rel="noreferrer" title="Open the address in Google Maps">📍 Google Map</a>}<button className="rbtn sm" onClick={() => { setOpen(new Set()); setBidsOpen(false); }}>Collapse all</button><button className="rbtn sm" onClick={() => { setOpen(new Set(reps.map((x) => x.id))); setBidsOpen(true); }}>Show all</button><button className="rbtn sm" onClick={startEdit}>Edit rehab</button></div>
      {err && <p className="err">{err}</p>}
      <div className="head2" style={{ gap: 18, padding: '6px 12px', background: 'var(--soft)', border: '1px solid var(--line)', borderRadius: 8, fontSize: 13 }}>
        <span><span className="k">Address:</span> <b>{addr || '—'}</b> {addr && <Copy text={addr} title="Copy the address" />}</span>
        <span><span className="k">Vesting Final:</span> <b>{vesting || '—'}</b> {vesting && <Copy text={vesting} title="Copy the vesting" />}</span></div>
      <QuickLinksBar propertyId={rh.property_id} opportunityId={rh.opportunity_id} area="rehab" />

      {edit && <div className="rp-modal" onClick={() => { if (sureClose()) setEdit(false); }}><div className="box" onClick={(e) => e.stopPropagation()}>
        <div className="dh">Edit rehab</div>
        <div className="db">
          {sel('mgr', 'Rehab manager', ['Staff'])}{sel('crew', 'Rehab crew', ['Contractor'])}
          {fld('start', 'Start date', 'date')}
          <label>Original completion<input type="date" value={f.orig ?? ''} onChange={(e) => setOrig(e.target.value)} /></label>
          {fld('ext', 'Original completion extended to', 'date')}{fld('act', 'Actual completion', 'date')}
          {f.act && f.act > today() && <div className="full warn amb">⚠ Future date. Enter only once completion is verified.</div>}
          <div className="full note" style={{ margin: 0 }}>Original Completion Extended To, starts the same as Original Completion. If the repair runs past it, change the Extended date only and leave Original completion as is.</div>
          <label className="full">Notes<textarea value={f.codes ?? ''} onChange={(e) => setF({ ...f, codes: e.target.value })} /></label>
          <label className="full">Rehab notes for listing agent<textarea value={f.lnotes ?? ''} onChange={(e) => setF({ ...f, lnotes: e.target.value })} /></label>
        </div>
        <div className="df"><button className="rbtn sm" onClick={() => setEdit(false)}>Cancel</button><button className="rbtn sm pri" onClick={() => void saveEdit()}>Save</button></div>
      </div></div>}

      <div className="tg">
        {(() => { const s5 = Number(String((prop as { data?: Record<string, string> | null } | null)?.data?.rehab ?? '').replace(/[^0-9.]/g, '')) || opp?.est_rehab || 0; // Est. rehab from Section 5 of the property page
          return <div className={'tile' + (s5 ? '' : ' e')}><span className="lbl">Est. rehab</span><span className="tv">{s5 ? money(s5) : '—'}</span></div>; })()}
        <div className={'tile' + (rh.crew_contact_id ? '' : ' e')}><span className="lbl">Rehab crew</span><span className="tv">{nm(rh.crew_contact_id) || '—'}</span></div>
        <div className={'tile' + (rh.start_date ? '' : ' e')}><span className="lbl">Start</span><span className="tv">{fd(rh.start_date)}</span></div>
        <div className={'tile' + (tA ? '' : ' e')}><span className="lbl">Actual cost</span><span className="tv">{tA ? m2(tA) : '—'}</span><span className="tsub">Total approved · all repairs</span></div>
        <div className={'tile' + (end ? '' : ' e')}><span className="lbl">Completion</span><span className="tv">{fd(end)}</span></div>
      </div>
      <div className="cols">
        <div className="col"><span className="lbl">Team</span>
          <div className="pair"><span className="k">Rehab manager</span><b style={{ fontSize: 15 }}>{nm(rh.manager_contact_id) || '—'}</b></div>
          <div className="nbox"><span className="lbl" style={{ color: 'var(--ambt)' }}>Notes</span><div>{prop?.access_codes || '—'}</div></div></div>
        <div className="col" style={{ flex: '1.4 1 420px' }}><span className="lbl">Schedule</span>
          <div className="tl">{([['Start date', rh.start_date], ['Original completion', rh.orig_end_date], ['Original completion extended to', rh.ext_end_date], ['Actual completion', rh.actual_end_date]] as [string, string | null][]).map((st, k) =>
            <div key={st[0]} className={'st ' + (st[1] ? 'f' : 'e')}><span className="k">{st[0]}</span><b>{fd(st[1])}</b><span className="tsub" style={k === 2 && rh.ext_end_date && rh.ext_end_date !== rh.orig_end_date ? { color: 'var(--ambt)' } : undefined}>{stepNote(k)}</span></div>)}</div>
          <div className="row wrap" style={{ gap: 10 }}>
            <div className="tile" style={{ flex: '1 1 200px', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}><span className="lbl">Days since start date</span><span className="tv">{since ?? '—'}</span></div>
            <div className={'tile' + (total !== null ? ' g' : '')} style={{ flex: '1 1 200px', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}><span className="lbl">Total days to complete</span><span className="tv">{total ?? '—'}</span></div></div>
          <p className="note"><b>Original completion extended to</b> starts out the same as Original completion and can be moved if the repair runs late. Original completion never changes, so you can see how much longer the job took than we were told. <b>Actual completion</b> is when the repair really finished; the days are counted from Start date.</p></div>
      </div>
      <div className="card pad"><b>Rehab notes for listing agent</b><p>{rh.notes_for_listing_agent || <span className="hint">None yet. Add them with Edit rehab; they show on the Listing page.</span>}</p></div>

      <div className="head2" style={{ marginTop: 12 }}><h3 style={{ margin: 0, fontSize: 15, cursor: 'pointer' }} onClick={() => setBidsOpen(!bidsOpen)}>{bidsOpen ? '▾' : '▸'} Bids</h3><span className="rtag bid">{liveBids.length}</span>{bids.some((x) => x.status === 'requested' || x.status === 'received') && <span className="hint">Outstanding {m2(bids.filter((x) => x.status === 'requested' || x.status === 'received').reduce((a, x) => a + n(x.amount), 0))} · not counted as approved until a bid is approved</span>}<span style={{ flex: 1 }} /><button className="rbtn sm pri" onClick={() => openBid(null)}>+ Add bid</button></div>
      {bidsOpen && (liveBids.length > 0 || showPast) && <div className="card pad" style={{ padding: 0 }}>{(() => { const sorted = [...(showPast ? bids : liveBids)].sort((a, b) => (a.scope ? 0 : 1) - (b.scope ? 0 : 1) || (a.scope ?? '').localeCompare(b.scope ?? '') || a.code.localeCompare(b.code)); const live = (x: Bid) => x.status === 'requested' || x.status === 'received'; const low = (x: Bid) => !!x.scope && live(x) && n(x.amount) > 0 && bids.filter((y) => y.scope === x.scope && live(y) && n(y.amount) > 0).length > 1 && n(x.amount) === Math.min(...bids.filter((y) => y.scope === x.scope && live(y) && n(y.amount) > 0).map((y) => n(y.amount)));
        return sorted.map((x, i) => <div key={x.id}>
          {x.scope && sorted[i - 1]?.scope !== x.scope && <div className="lbl" style={{ padding: '8px 14px 2px', background: '#F4F7FC' }}>Job: {x.scope} · {bids.filter((y) => y.scope === x.scope).length} {bids.filter((y) => y.scope === x.scope).length === 1 ? 'bid' : 'bids to compare'}</div>}
          <div style={{ display: 'grid', gridTemplateColumns: '84px minmax(0,1.6fr) minmax(0,1fr) 110px 170px 120px auto', gap: 10, alignItems: 'center', padding: '8px 14px', borderTop: '1px solid #E8ECF4', opacity: x.status === 'declined' ? .6 : 1 }}>
            <b>{x.code}</b><span style={{ overflowWrap: 'anywhere' }}>{x.description}{x.days_to_complete != null ? <span className="hint"> · {x.days_to_complete} {x.days_to_complete === 1 ? 'day' : 'days'}</span> : null}{x.notes ? <span className="hint"> · {x.notes.slice(0, 80)}</span> : null}</span><span>{vname({ vendor_contact_id: x.vendor_contact_id, vendor_other: x.vendor_other } as Repair) || '—'}</span>
            <span className="num"><b>{n(x.amount) ? m2(n(x.amount)) : '—'}</b>{low(x) && <span className="rtag ok" style={{ marginLeft: 6 }}>Lowest</span>}</span><span style={{ fontSize: 12 }}>{x.bid_date ? <span className="hint">Bid {fd(x.bid_date)}</span> : null}{(() => { const d = bidDue(x); return d ? <div style={{ whiteSpace: 'nowrap', ...(d.received ? { color: '#0B5A31' } : {}) }}>{d.received ? 'Received ' + (d.rec ? mdy(d.rec) : '') : <>{mdy(d.due)}{d.overdue && <> <b style={{ color: '#B42318' }} title={'Overdue ' + d.late + ' days'}>{d.late}d</b></>}</>}</div> : null; })()}</span>
            <span><span className={'rtag ' + (x.status === 'approved' ? 'ok' : x.status === 'declined' ? '' : 'wait')}>{BSL[x.status]}</span></span>
            <span className="ra" style={{ display: 'flex', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
              {x.doc_url && <a className="rbtn sm" href={x.doc_url} target="_blank" rel="noopener noreferrer">Bid file</a>}
              {x.status === 'requested' && <button className="rbtn sm" title="Enter the amount and mark the bid received" onClick={() => openBid({ ...x, status: 'received' })}>Received</button>}
              {live(x) && <button className="rbtn sm pri" onClick={() => void approveBid(x)}>Approve</button>}
              {live(x) && <button className="rbtn sm" onClick={() => setBidStatus(x, 'declined')}>Decline</button>}
              {x.status === 'approved' && x.repair_id && <button className="rbtn sm" onClick={() => expand(x.repair_id!)}>Go to {reps.find((r) => r.id === x.repair_id)?.code ?? 'repair'}</button>}
              <button className="rbtn sm" onClick={() => openBid(x)}>Edit</button><button className="rbtn sm" onClick={() => delBid(x)}>Delete</button></span></div></div>); })()}</div>}
      {bidsOpen && pastBids.length > 0 && <div><button className="rbtn sm" onClick={() => setShowPast(!showPast)}>{showPast ? 'Hide' : 'Show'} approved and not selected bids ({pastBids.length})</button> <span className="hint">Kept for reference. An approved bid is now a repair below.</span></div>}
      {bidsOpen && !liveBids.length && !showPast && bids.length > 0 && <div className="hint">No active bids.</div>}
      {bidsOpen && !bids.length && <div className="hint">No bids yet. Use + Add bid for a quote you want to compare before it becomes a repair.</div>}

      <div className="head2" style={{ marginTop: 12 }}><h3 style={{ margin: 0, fontSize: 15 }}>Repairs in progress / Tasks</h3><span className="rtag bid">{reps.length}</span><button className="rbtn sm" onClick={() => setOpen(new Set(reps.map((x) => x.id)))}>View all</button><button className="rbtn sm" onClick={() => setOpen(new Set())}>Collapse all</button><span style={{ flex: 1 }} /><button className="rbtn sm" onClick={openEmail}>+ Log vendor email</button><button className="rbtn pri sm" onClick={() => openRepair(null)}>+ New repair</button></div>
      {reps.length > 0 && <div className="subh hd lbl"><span /><span>Repair</span><span>Description · vendor</span><span>Status</span><span>Paid</span><span className="num">Approved</span><span className="num">Paid</span><span className="num">Balance</span><span /></div>}
      {reps.map((x) => {
        const st = norm(x.status), ap = apr(x), pd = paid(x), b = Math.round((ap - pd) * 100) / 100, isOpen = open.has(x.id);
        return (<div key={x.id} id={'rr-' + x.id} className={'sub' + (isOpen ? ' op' : '')} style={{ ['--ac' as string]: SCOL[st] }}>
          <div className="subh" role="button" tabIndex={0} onClick={() => toggle(x.id)}>
            <span style={{ color: 'var(--mut)' }}>{isOpen ? '▾' : '▸'}</span><b>{x.code}</b>
            <span className="rd"><b>{x.description}</b><span className="k">{vname(x)}</span><Copy text={folder(x.code, x.description)} /></span>
            <span style={{ display: 'flex', alignItems: 'center', gap: 6 }} onClick={(e) => e.stopPropagation()}>{x.pending ? <><span className="rtag wait">Pending</span><button className="rbtn sm pri" title="Approve and open the payment form with the invoice amount filled in" onClick={() => void approvePending(x)}>Approve</button></> : <span className={'rtag ' + STAG[st]}>{RSL[st]}</span>}</span>
            <span style={{ fontSize: 12.5, fontWeight: 600, color: payState(x)[1] }}>{payState(x)[0]}</span>
            <span className="num">{m2(ap)}</span><span className="num clr">{m2(pd)}</span>
            <span className={'num bl ' + (b < 0 ? 'over' : b > 0 ? 'due' : 'clr')}>{b < 0 ? '⚠ ' : ''}{m2(b)}</span>
            <span className="ra" onClick={(e) => e.stopPropagation()}><button className="rbtn sm" onClick={() => openRepair(x)}>✎ Edit</button><button className="rbtn sm dng" onClick={() => delRepair(x)}>Delete</button></span></div>
          {isOpen && <div className="subb">
            {b < 0 && <div className="warn">⚠ Paid total {m2(pd)} is {m2(-b)} more than the approved amount ({m2(ap)}).</div>}
            <div className="dgrid">
              <div className="dspan"><span className="lbl">Description</span><b>{x.description}</b></div>
              <div><span className="lbl">Status</span><span><span className={'rtag ' + STAG[st]}>{RSL[st]}</span></span></div>
              <div><span className="lbl">Vendor</span><b>{vname(x) || '—'}</b></div>
              {x.email_from && <div className="dspan"><span className="lbl">Vendor email</span><b>{x.email_from} · {fd(x.email_date)}{x.email_subject ? ' · ' + x.email_subject : ''}</b>{(x.email_file_url || x.email_folder_url) && <span style={{ marginLeft: 10 }}>{x.email_file_url && <a href={x.email_file_url} target="_blank" rel="noopener noreferrer">Invoice file</a>}{x.email_file_url && x.email_folder_url && ' · '}{x.email_folder_url && <a href={x.email_folder_url} target="_blank" rel="noopener noreferrer">Drive folder</a>}</span>}</div>}
              <div><span className="lbl">Initial request date</span><b>{fd(x.initial_request_date)}</b></div>
              <div><span className="lbl">Approved Amount</span><b>{m2(n(x.approved_amount))}</b></div>
              <div><span className="lbl">Complete - Inv. Sent to Acc</span><b>{fts(x.invoice_sent_at)}</b></div>
              <div><span className="lbl">Paid (from Accounting)</span><b style={{ color: payState(x)[1] }}>{payState(x)[0]}</b></div>
              <div><span className="lbl">Ongoing Repair</span><b>{x.ongoing ? '✓ Yes' : 'No'}</b></div>
              <div><span className="lbl">Adjustments</span><b>{m2(adjSum(x))}</b></div>
              <div className="hi"><span className="lbl">Adj. approved</span><b>{m2(ap)}</b></div>
              <div className="upd"><span className="lbl">Repairs Requested / Updates</span><b>{x.notes || ''}</b></div></div>
            <div className="blk adj"><div className="head2"><span className="lbl">Adjustments</span><span className="rtag">{adjOf(x.id).length}</span><span style={{ flex: 1 }} /><button className="rbtn sm" onClick={() => openAdj(x, null)}>+ New adjustment</button></div>
              <table><thead><tr><th>Adjustment</th><th>Date</th><th>Description</th><th className="num">Amount</th><th>Notes</th><th /></tr></thead><tbody>
                {adjOf(x.id).map((a) => <tr key={a.id}><td><b>{aId(a)}</b></td><td>{fd(a.adj_date)}</td><td>{a.description} <Copy text={folder(aId(a), a.description ?? '')} /></td><td className="num"><b>{m2(n(a.amount))}</b></td><td className="e">{a.note}</td>
                  <td className="num"><a onClick={() => openAdj(x, a)}>Edit</a> · <a style={{ color: 'var(--redt)' }} onClick={() => void run(supabase.from('repair_adjustments').delete().eq('id', a.id))}>Del</a></td></tr>)}
                {!adjOf(x.id).length && <tr><td colSpan={6} className="e">No adjustments</td></tr>}</tbody></table></div>
            <div className="blk pay"><div className="head2"><span className="lbl">Payments / draws</span><span className="rtag">{payOf(x.id).length}</span><span style={{ flex: 1 }} /><button className="rbtn sm" onClick={() => openPay(x, null)}>+ New payment / draw</button></div>
              <table><thead><tr><th>Payment</th><th>Description</th><th className="num">Amount</th><th>Notes</th><th>Est. payment date</th><th>Paid</th><th /></tr></thead><tbody>
                {payOf(x.id).map((a) => <tr key={a.id}><td><b>{pId(a)}</b></td><td>{a.description} <Copy text={folder(pId(a), a.description ?? '')} /></td><td className="num"><b>{m2(n(a.amount))}</b></td><td className="e">{a.note}</td><td>{fd(a.paid_date)}</td>
                  <td>{a.paid_at ? <b style={{ color: '#13683A' }}>Paid {fd(a.paid_at)}{a.check_no ? ' · #' + a.check_no : ''}</b> : <span className="hint">Not paid</span>}</td>
                  <td className="num">{a.paid_at ? <span className="hint" title="Entered by accounting. Undo it on the Payments page to change it.">Locked</span> : <><a onClick={() => openPay(x, a)}>Edit</a> · <a style={{ color: 'var(--redt)' }} onClick={() => void run(supabase.from('rehab_payments').delete().eq('id', a.id))}>Del</a></>}</td></tr>)}
                {!payOf(x.id).length && <tr><td colSpan={7} className="e">No payments</td></tr>}
                {payOf(x.id).length > 0 && <tr><td colSpan={2} className="num lbl">Total paid</td><td className="num"><b>{m2(pd)}</b></td><td colSpan={3} /></tr>}</tbody></table></div>
          </div>}
        </div>);
      })}
      {!reps.length && <div className="e" style={{ padding: '14px 0' }}>No repairs yet.</div>}
      <p className="hint">Scope planned in Section 6 is copied in at purchase. Payments here are not yet posted to Accounting; that arrives with the Accounting release.</p>

      {dlg && <div className="rp-modal" onClick={() => { if (sureClose()) setDlg(null); }}><div className="box" onClick={(e) => e.stopPropagation()}>
        <div className="dh">{dlg.kind === 'bid' ? (dlg.b ? 'Edit ' + dlg.b.code : 'New bid') : dlg.kind === 'email' ? 'Log vendor email' : dlg.kind === 'repair' ? (dlg.r ? 'Edit ' + dlg.r.code : 'New repair in progress') : dlg.kind === 'adj' ? (dlg.x ? 'Edit ' + aId(dlg.x) : 'New adjustment – ' + dlg.r.code) : (dlg.x ? 'Edit ' + pId(dlg.x) : 'New payment / draw – ' + dlg.r.code)}</div>
        <div className="db">
          {dlg.kind === 'bid' && <>
            <div className="full note" style={{ margin: 0 }}>A bid is a quote. Approve it later to create a repair with the same vendor, description and amount. Give bids for the same job the same <b>Job / scope</b> so they show side by side.</div>
            {inp('scope', 'Job / scope (optional, e.g. Pool resurfacing)', 'text', 'full')}{inp('desc', 'Description of the work', 'text', 'full')}
            <label>Vendor<CrmSelect kind="contact" tags={VENDOR_TAGS} county={prop?.county ?? ''} allowOther value={String(df.vendor ?? '')} onChange={(v) => setD('vendor', v)} onCreated={() => void load()} /></label>
            {df.vendor === OTHER_VENDOR ? inp('vendorOther', 'Vendor name (not in CRM)') : <span />}
            {inp('amt', 'Bid amount', 'number')}{inp('date', 'Bid date', 'date')}
            <label>Response expected in<select value={String(df.rdays ?? '')} onChange={(e) => setD('rdays', e.target.value)}><option value="">— no reminder —</option>{BID_DAYS.map((d) => <option key={d} value={d}>{d} {d === 1 ? 'day' : 'days'}</option>)}</select></label>
            <label>Days to complete<input type="text" inputMode="numeric" pattern="[0-9]*" placeholder="e.g. 14" value={String(df.days ?? '')} onChange={(e) => setD('days', e.target.value.replace(/\D/g, '').slice(0, 4))} /></label>
            <label>Status<select value={String(df.status)} onChange={(e) => setD('status', e.target.value)}><option value="requested">Bid requested</option><option value="received">Bid received</option>{dlg.b && dlg.b.status !== 'requested' && dlg.b.status !== 'received' && <option value={dlg.b.status}>{BSL[dlg.b.status]}</option>}</select></label>
            {inp('link', 'Bid file link (https://…)')}
            <label className="full upd">Notes<textarea value={String(df.notes)} onChange={(e) => setD('notes', e.target.value)} /></label></>}
          {dlg.kind === 'email' && <><div className="full note" style={{ margin: 0 }}>Saves a <b>Pending repair</b> with the amount, files the invoice link under Attachments, and adds a note with the email details. Approve it later to open the payment form.</div>
            <label className="full">Sender (name or email)<input value={String(df.from ?? '')} onChange={(e) => setD('from', e.target.value)} onBlur={() => void matchSender()} /></label>{inp('date', 'Date of email', 'date')}{inp('subject', 'Subject')}
            {inp('desc', 'Description (e.g. Trash out)', 'text', 'full')}
            <label>Vendor<CrmSelect kind="contact" tags={VENDOR_TAGS} county={prop?.county ?? ''} allowOther value={String(df.vendor ?? '')} onChange={(v) => setD('vendor', v)} onCreated={() => void load()} /></label>
            {df.vendor === OTHER_VENDOR ? inp('vendorOther', 'Vendor name (not in CRM)') : <span />}
            {inp('amt', 'Invoice amount', 'number')}{inp('link', 'Invoice link (https://…)')}
            <label className="full upd">Email text or key lines<textarea value={String(df.body)} onChange={(e) => setD('body', e.target.value)} /></label></>}
          {dlg.kind === 'repair' && <>
            {inp('desc', 'Description', 'text', 'full')}
            <label>Vendor<CrmSelect kind="contact" tags={VENDOR_TAGS} county={prop?.county ?? ''} allowOther value={String(df.vendor ?? '')} onChange={(v) => setD('vendor', v)} onCreated={() => void load()} /></label>
            {df.vendor === OTHER_VENDOR ? inp('vendorOther', 'Vendor name (not in CRM)') : <span />}
            <label>Status<select value={String(df.status)} onChange={(e) => { setD('status', e.target.value); setDwarn(probNow({ status: e.target.value })); }}>{RS.map((s) => <option key={s} value={s}>{RSL[s]}</option>)}</select></label>
            <label>Approved Amount<input type="number" step="0.01" value={String(df.amt)} onChange={(e) => { setD('amt', e.target.value); setDwarn(probNow({ amt: e.target.value })); }} /></label>
            <label>Complete - Inv. Sent to Acc<div style={{ height: 38, display: 'flex', alignItems: 'center', color: '#556070', textTransform: 'none', letterSpacing: 0, fontWeight: 400 }}>{dlg.r?.invoice_sent_at ? fts(dlg.r.invoice_sent_at) : 'Set automatically'}</div></label>
            {inp('initial', 'Initial request date', 'date')}
            <span />
            <label>Ongoing Repair<input type="checkbox" checked={!!df.ongoing} onChange={(e) => setD('ongoing', e.target.checked)} /></label>
            <label className="full">Create payment<input type="checkbox" checked={!!df.createPay} onChange={(e) => { setD('createPay', e.target.checked); setDwarn(probNow({ createPay: e.target.checked })); }} /></label>
            {df.createPay && <>{<label>Payment amount (blank = approved amount)<input type="number" step="0.01" value={String(df.payAmt ?? '')} onChange={(e) => { setD('payAmt', e.target.value); setDwarn(probNow({ payAmt: e.target.value })); }} /></label>}{inp('payDate', 'Estimated payment date', 'date')}</>}
            <label className="full upd">Repairs Requested / Updates<textarea value={String(df.notes)} onChange={(e) => setD('notes', e.target.value)} /></label></>}
          {dlg.kind === 'adj' && <>{inp('date', 'Date', 'date', 'full')}{inp('desc', 'Description', 'text', 'full')}{inp('amt', 'Amount', 'number', 'full')}
            <label className="full">Notes<textarea value={String(df.notes)} onChange={(e) => setD('notes', e.target.value)} /></label>
            <label className="full">Create payment<input type="checkbox" checked={!!df.createPay} onChange={(e) => setD('createPay', e.target.checked)} /></label></>}
          {dlg.kind === 'pay' && <><div className="full note" style={{ margin: 0 }}>Balance due on {dlg.r.code}: <b>{m2(apr(dlg.r) - paid(dlg.r))}</b></div>
            {inp('desc', 'Description (Draw 1, Final Payment…)', 'text', 'full')}{inp('amt', 'Payment amount', 'number')}{inp('date', 'Estimated payment date', 'date')}
            <label className="full">Notes<textarea value={String(df.notes)} onChange={(e) => setD('notes', e.target.value)} /></label></>}
          {dwarn && <div className={'full warn' + (dlg.kind === 'pay' ? ' amb' : '')}>⚠ {dwarn}</div>}
        </div>
        <div className="df"><button className="rbtn sm" onClick={() => setDlg(null)}>Cancel</button>
          {dlg.kind === 'pay' && <button className="rbtn sm" onClick={() => void saveDlg(true)}>Save &amp; edit repair</button>}
          <button className="rbtn sm pri" onClick={() => void (dlg.kind === 'bid' ? saveBid() : dlg.kind === 'email' ? saveEmail() : saveDlg())}>Save</button></div>
      </div></div>}
    </div>);
}
