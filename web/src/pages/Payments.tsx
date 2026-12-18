import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { fmtDate } from '../lib/dates';
import { money } from '../lib/underwriting';
import { sureClose } from '../lib/ui';
import { useAuth } from '../lib/auth';

// Accounting view: rehab payment requests (P-0023…) waiting to be paid, then the history of payments that have been entered.
// Entering a payment adds a line to the property's Accounting tab (Section 6) and marks the payment paid on the rehab.
interface Pay { id: string; pay_no: number; description: string | null; amount: number; paid_date: string; note: string | null; paid_at: string | null; paid_method: string | null; check_no: string | null; paid_by: string | null; paid_stamp: string | null;
  accounting_lines: { category: string } | null;
  repair_requests: { id: string; code: string; status: string; description: string; vendor_other: string | null; vendor: { name: string } | null;
    rehabs: { id: string; properties: { id: string; street: string; unit: string | null; city: string } | null } | null } | null }
const pno = (p: Pay) => 'P-' + String(p.pay_no).padStart(4, '0');
const METHODS = ['Check', 'ACH', 'Wire', 'Credit card', 'Cash', 'Other'];
const todayIso = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

export default function Payments() {
  const { profile } = useAuth();
  const [rows, setRows] = useState<Pay[]>([]); const [err, setErr] = useState(''); const [loading, setLoading] = useState(true);
  const [q, setQ] = useState(''); const [cats, setCats] = useState<string[]>([]);
  const [dlg, setDlg] = useState<Pay | null>(null); const [f, setF] = useState({ date: todayIso(), method: 'Check', check: '', memo: '', cat: 'Rehab' }); const [busy, setBusy] = useState(false); const [warn, setWarn] = useState('');
  const load = useCallback(async () => {
    const { data, error } = await supabase.from('rehab_payments').select('id,pay_no,description,amount,paid_date,note,paid_at,paid_method,check_no,paid_by,paid_stamp,accounting_lines(category),repair_requests(id,code,status,description,vendor_other,vendor:vendor_contact_id(name),rehabs(id,properties(id,street,unit,city)))').order('pay_no', { ascending: false }).limit(2000);
    setLoading(false); if (error) setErr(error.message); else setRows((data ?? []) as unknown as Pay[]);
  }, []);
  useEffect(() => { void load(); void supabase.from('list_items').select('value').eq('kind', 'repair_category').order('sort').then(({ data }) => setCats((data ?? []).map((r) => r.value as string))); }, [load]);
  const addr = (p: Pay) => { const x = p.repair_requests?.rehabs?.properties; return x ? `${x.street}${x.unit ? ' ' + x.unit : ''}` : '—'; };
  const vend = (p: Pay) => p.repair_requests?.vendor?.name ?? p.repair_requests?.vendor_other ?? '';
  const t = q.trim().toLowerCase(); const hit = (p: Pay) => !t || `${pno(p)} ${p.repair_requests?.code ?? ''} ${addr(p)} ${p.repair_requests?.rehabs?.properties?.city ?? ''} ${vend(p)} ${p.description ?? ''} ${p.check_no ?? ''}`.toLowerCase().includes(t);
  const open = useMemo(() => rows.filter((p) => !p.paid_at && hit(p)), [rows, q]); // eslint-disable-line react-hooks/exhaustive-deps
  const ready = open.filter((p) => p.repair_requests?.status === 'complete_paid').sort((a, b) => a.paid_date.localeCompare(b.paid_date) || a.pay_no - b.pay_no);
  const requested = open.filter((p) => p.repair_requests?.status !== 'complete_paid').sort((a, b) => a.paid_date.localeCompare(b.paid_date) || a.pay_no - b.pay_no);
  const done = useMemo(() => rows.filter((p) => p.paid_at && hit(p)).sort((a, b) => (b.paid_at ?? '').localeCompare(a.paid_at ?? '') || b.pay_no - a.pay_no), [rows, q]); // eslint-disable-line react-hooks/exhaustive-deps
  const sum = (l: Pay[]) => l.reduce((a, p) => a + Number(p.amount), 0);

  const openDlg = (p: Pay) => { setDlg(p); setWarn(''); setF({ date: todayIso(), method: 'Check', check: '', memo: `${pno(p)} · ${p.description ?? p.repair_requests?.description ?? ''}${vend(p) ? ' · ' + vend(p) : ''}`, cat: cats.includes('Rehab') ? 'Rehab' : cats[0] ?? 'Rehab' }); };
  const save = async () => {
    if (!dlg) return; if (!f.date) { setWarn('Enter the date paid.'); return; }
    if (f.method === 'Check' && !f.check.trim() && !window.confirm('No check number entered. Save anyway?')) return;
    setBusy(true); const { error } = await supabase.rpc('record_payment', { p_payment: dlg.id, p_date: f.date, p_method: f.method, p_check: f.check, p_memo: f.memo, p_category: f.cat });
    setBusy(false); if (error) { setWarn(error.message); return; } setDlg(null); setErr(''); void load();
  };
  const undo = async (p: Pay) => { if (!window.confirm(`Undo the payment entry for ${pno(p)}? It removes the line from the Accounting tab and puts the payment back in the list to pay.`)) return;
    const { error } = await supabase.rpc('unrecord_payment', { p_payment: p.id }); setErr(error?.message ?? ''); void load(); };

  const link = (p: Pay) => p.repair_requests?.rehabs ? <Link to={`/rehabs/${p.repair_requests.rehabs.id}?repair=${p.repair_requests.id}`}><b>{addr(p)}</b></Link> : <b>{addr(p)}</b>;
  const table = (list: Pay[], title: string, hint: string, tone: string) => (
    <div className="card pad stack" style={{ borderLeft: `4px solid ${tone}` }}><div className="row"><b>{title}</b><span className="tag">{list.length}</span><span className="hint">{hint}</span><span className="grow" /><b>{money(sum(list))}</b></div>
      {list.length === 0 ? <span className="hint">Nothing here.</span> : <div style={{ overflowX: 'auto' }}><table className="grid" style={{ minWidth: 980 }}><thead><tr><th>Payment</th><th>Property</th><th>Repair</th><th>Vendor</th><th>Description</th><th>Est. date</th><th style={{ textAlign: 'right' }}>Amount</th><th /></tr></thead><tbody>
        {list.map((p) => <tr key={p.id}><td><b>{pno(p)}</b></td><td>{link(p)}<div className="hint">{p.repair_requests?.rehabs?.properties?.city}</div></td><td>{p.repair_requests?.code}</td><td>{vend(p) || '—'}</td><td>{p.description ?? p.repair_requests?.description}</td><td>{fmtDate(p.paid_date)}</td><td style={{ textAlign: 'right' }}><b>{money(Number(p.amount))}</b></td>
          <td style={{ textAlign: 'right' }}><button className="btn pri" onClick={() => openDlg(p)}>Enter payment</button></td></tr>)}</tbody></table></div>}</div>);

  return (
    <div className="stack">
      <div><h1 style={{ margin: 0 }}>Payments</h1><span className="hint">Rehab payment requests to pay, then the history of what has been paid. Entering a payment adds it to the property&apos;s Accounting tab.</span></div>
      <div className="card pad row wrap"><span className="grow" /><input style={{ width: 320 }} placeholder="Search payment #, address, vendor, check #" value={q} onChange={(e) => setQ(e.target.value)} /></div>
      {err && <p className="err" style={{ margin: 0 }}>{err}</p>}
      {loading ? <span className="hint">Loading…</span> : <>
        {table(ready, 'Ready to pay', 'The repair is Complete - Invoice sent to Accounting', '#13683A')}
        {table(requested, 'Requested', 'Payment requested, repair not sent to accounting yet', '#B7791F')}
        <div className="card pad stack" style={{ borderLeft: '4px solid #475467' }}><div className="row"><b>Payment history</b><span className="tag">{done.length}</span><span className="grow" /><b>{money(sum(done))}</b></div>
          {done.length === 0 ? <span className="hint">No payments entered yet.</span> : <div style={{ overflowX: 'auto' }}><table className="grid" style={{ minWidth: 1080 }}><thead><tr><th>Date paid</th><th>Payment</th><th>Property</th><th>Repair</th><th>Vendor</th><th>Method</th><th>Check #</th><th>Category</th><th style={{ textAlign: 'right' }}>Amount</th><th>Entered by</th><th /></tr></thead><tbody>
            {done.map((p) => <tr key={p.id}><td>{fmtDate(p.paid_at ?? '')}</td><td><b>{pno(p)}</b></td><td>{link(p)}</td><td>{p.repair_requests?.code}</td><td>{vend(p) || '—'}</td><td>{p.paid_method ?? '—'}</td><td>{p.check_no ?? '—'}</td><td>{p.accounting_lines?.category ?? '—'}</td><td style={{ textAlign: 'right' }}><b>{money(Number(p.amount))}</b></td>
              <td><span className="hint">{p.paid_by ?? ''}{p.paid_stamp ? ' · ' + new Date(p.paid_stamp).toLocaleDateString('en-US', { month: 'numeric', day: 'numeric', year: '2-digit' }) : ''}</span></td><td><a style={{ cursor: 'pointer', color: '#B42318' }} onClick={() => void undo(p)}>Undo</a></td></tr>)}</tbody></table></div>}</div></>}
      {dlg && <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,.45)', zIndex: 60, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }} onClick={() => { if (sureClose()) setDlg(null); }}>
        <div className="card pad stack" style={{ background: '#fff', width: 'min(560px, 100%)' }} onClick={(e) => e.stopPropagation()}>
          <div className="row"><b style={{ fontSize: 16 }}>Enter payment {pno(dlg)}</b><span className="grow" /><button className="btn" onClick={() => setDlg(null)}>×</button></div>
          <div className="hint">{addr(dlg)} · {dlg.repair_requests?.code} · {vend(dlg) || 'no vendor'} · <b>{money(Number(dlg.amount))}</b>{profile ? ` · entered by ${profile.full_name ?? profile.email}` : ''}</div>
          <div className="form5" style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' }}>
            <label>Date paid<input type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></label>
            <label>Method<select value={f.method} onChange={(e) => setF({ ...f, method: e.target.value })}>{METHODS.map((m) => <option key={m}>{m}</option>)}</select></label>
            <label>{f.method === 'Check' ? 'Check #' : 'Reference #'}<input value={f.check} onChange={(e) => setF({ ...f, check: e.target.value })} /></label>
            <label>Category<select value={f.cat} onChange={(e) => setF({ ...f, cat: e.target.value })}>{(cats.length ? cats : ['Rehab']).map((c) => <option key={c}>{c}</option>)}</select></label>
            <label style={{ gridColumn: '1 / -1' }}>Memo (shown on the Accounting tab)<input value={f.memo} onChange={(e) => setF({ ...f, memo: e.target.value })} /></label></div>
          {warn && <p className="err" style={{ margin: 0 }}>{warn}</p>}
          <div className="row"><span className="grow" /><button className="btn" onClick={() => setDlg(null)}>Cancel</button><button className="btn pri" disabled={busy} onClick={() => void save()}>{busy ? 'Saving…' : 'Save payment'}</button></div></div></div>}
    </div>);
}
