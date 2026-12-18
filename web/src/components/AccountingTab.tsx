import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import { displayName } from '../lib/types';
import { dmy, m2, parseQb } from '../lib/accounting';

// Section 6 Accounting tab. QuickBooks lines are read only (the category can be changed); manual lines can be added and deleted.
// Total + balance due from the rehab = the final. Confirming stamps who and when and closes the file.
interface Line { id: string; source: 'quickbooks' | 'manual'; txn_date: string; txn_type: string; num: string | null; memo: string; category: string; amount: number }
interface File { opportunity_id: string; qb_job: string | null; balance_due: number; confirmed_by: string | null; confirmed_at: string | null; last_synced: string | null }
const TYPES = ['Check', 'Credit Card', 'Zelle', 'Wire'];
const BLANK = { date: '', type: 'Check', num: '', memo: '', cat: 'Other', amt: '' };
const stamp = (iso: string) => new Date(iso).toLocaleString('en-US', { month: '2-digit', day: '2-digit', year: '2-digit', hour: 'numeric', minute: '2-digit' });

export default function AccountingTab({ oppId, propertyId, label }: { oppId: string; propertyId: string; label: string }) {
  const { profile } = useAuth();
  const [lines, setLines] = useState<Line[]>([]); const [file, setFile] = useState<File | null>(null); const [cats, setCats] = useState<string[]>([]); const [names, setNames] = useState<Record<string, string>>({});
  const [err, setErr] = useState(''); const [msg, setMsg] = useState(''); const [open, setOpen] = useState(true); const [adding, setAdding] = useState(false); const [f, setF] = useState({ ...BLANK }); const [due, setDue] = useState('');
  const [copied, setCopied] = useState(false);
  const load = useCallback(async () => {
    const [l, fi, c, p] = await Promise.all([
      supabase.from('accounting_lines').select('id,source,txn_date,txn_type,num,memo,category,amount').eq('opportunity_id', oppId).order('txn_date').order('created_at'),
      supabase.from('accounting_files').select('*').eq('opportunity_id', oppId).maybeSingle(),
      supabase.from('list_items').select('value').eq('kind', 'repair_category').order('sort'),
      supabase.from('profiles').select('id,email,full_name')]);
    const e = l.error ?? fi.error; if (e) { setErr(e.message.includes('accounting_') ? 'Accounting needs the 0027 database update.' : e.message); return; } setErr('');
    setLines(((l.data ?? []) as Line[]).map((x) => ({ ...x, amount: Number(x.amount) }))); const ff = fi.data as File | null; setFile(ff); setDue(ff ? String(Number(ff.balance_due) || 0) : '0');
    setCats((c.data ?? []).map((x) => x.value as string)); const nm: Record<string, string> = {}; (p.data ?? []).forEach((x) => { nm[x.id as string] = displayName(x); }); setNames(nm);
  }, [oppId]);
  useEffect(() => { void load(); }, [load]);

  const closed = !!file?.confirmed_at; const total = useMemo(() => lines.reduce((q, r) => q + r.amount, 0), [lines]);
  const dueN = parseFloat(due.replace(/[^0-9.\-]/g, '')) || 0;
  const catList = useMemo(() => { const s = new Set([...cats, ...lines.map((x) => x.category)]); if (!s.size) s.add('Other'); return [...s]; }, [cats, lines]);
  const byCat = useMemo(() => { const ORDER = ['Rehab', 'Eviction', 'Insurance', 'Utilities', 'Title / Deed', 'Taxes', 'Other']; const all = [...ORDER, ...catList.filter((c) => !ORDER.includes(c))]; return all.map((c) => ({ c, v: lines.filter((r) => r.category === c).reduce((q, r) => q + r.amount, 0), n: lines.filter((r) => r.category === c).length })).filter((x) => ORDER.includes(x.c) || x.n > 0); }, [catList, lines]);
  const qb = lines.filter((x) => x.source === 'quickbooks').length;
  let run = 0;

  const ensureFile = async (patch: Record<string, unknown> = {}) => {
    const { error } = await supabase.from('accounting_files').upsert({ opportunity_id: oppId, property_id: propertyId, ...(file ? {} : {}), ...patch }, { onConflict: 'opportunity_id' });
    if (error) { setErr(error.message); return false; } return true;
  };
  const saveDue = async () => { if (closed || dueN === Number(file?.balance_due ?? 0)) return; if (await ensureFile({ balance_due: dueN })) await load(); };
  const confirm = async (on: boolean) => {
    if (on && !window.confirm('Confirm this file? It records your name and the time, and closes the file so nothing can be added, changed or removed until it is reopened.')) return;
    if (await ensureFile({ confirmed_at: on ? new Date().toISOString() : null })) await load();
  };
  const setCat = async (r: Line, category: string) => { const { error } = await supabase.from('accounting_lines').update({ category }).eq('id', r.id); if (error) setErr(error.message); else setLines(lines.map((x) => (x.id === r.id ? { ...x, category } : x))); };
  const del = async (r: Line) => { if (!window.confirm('Delete this line item?')) return; const { error } = await supabase.from('accounting_lines').delete().eq('id', r.id); if (error) setErr(error.message); else void load(); };
  const addLine = async () => {
    const a = parseFloat(f.amt); if (!f.memo.trim() || Number.isNaN(a)) { setErr('Add a memo and an amount to save this line.'); return; }
    if (!file && !(await ensureFile())) return;
    const { error } = await supabase.from('accounting_lines').insert({ opportunity_id: oppId, property_id: propertyId, source: 'manual', txn_date: f.date || new Date().toISOString().slice(0, 10), txn_type: f.type, num: f.num.trim() || null, memo: f.memo.trim(), category: f.cat, amount: a });
    if (error) { setErr(error.message); return; } setF({ ...BLANK }); setAdding(false); setErr(''); await load();
  };
  // QuickBooks file load (the API will fill the same table later). Lines already loaded are skipped, so loading the same file twice is safe.
  const onFile = async (file0: File0 | undefined) => {
    if (!file0) return; setMsg(''); setErr('');
    if (!/\.csv$/i.test(file0.name)) { setErr('Please choose a CSV. In Excel: File > Save As > CSV.'); return; }
    const r = parseQb(await file0.text(), catList); if (r.error) { setErr(r.error); return; }
    if (!file && !(await ensureFile({ qb_job: r.job || null }))) return;
    const have = new Set((await supabase.from('accounting_lines').select('qb_key').eq('opportunity_id', oppId).not('qb_key', 'is', null)).data?.map((x) => x.qb_key as string));
    const fresh = r.lines.filter((x) => !have.has(x.key));
    if (fresh.length) { const { error } = await supabase.from('accounting_lines').insert(fresh.map((x) => ({ opportunity_id: oppId, property_id: propertyId, source: 'quickbooks', qb_key: x.key, txn_date: x.date, txn_type: x.type, num: x.num || null, memo: x.memo, category: x.cat, amount: x.amount }))); if (error) { setErr(error.message); return; } }
    await supabase.from('accounting_files').update({ last_synced: new Date().toISOString(), ...(r.job && !file?.qb_job ? { qb_job: r.job } : {}) }).eq('opportunity_id', oppId);
    setMsg(`${fresh.length} new line${fresh.length === 1 ? '' : 's'} loaded${r.lines.length - fresh.length ? `, ${r.lines.length - fresh.length} already there` : ''}.`); await load();
  };
  const csv = () => { const q = (v: string) => `"${v.replace(/"/g, '""')}"`; let b = 0; const t = ['Date,Type,Num,Memo,Category,Amount,Balance', ...lines.map((r) => { b += r.amount; return [dmy(r.txn_date), r.txn_type, r.num ?? '', q(r.memo), q(r.category), r.amount.toFixed(2), b.toFixed(2)].join(','); })].join('\n');
    void navigator.clipboard?.writeText(t).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1300); }); };
  const sel: React.CSSProperties = { height: 30, border: '1px solid #CBD3E1', borderRadius: 8, padding: '0 6px', font: 'inherit', fontSize: 12.5, background: '#fff' };
  const GRID = '76px 110px 64px minmax(0,1fr) 150px 110px 110px 70px';

  return (
    <div className="stack" style={{ gap: 10 }}>
      <div className="row wrap" style={{ gap: '6px 10px', fontSize: 12 }}><span style={{ width: 8, height: 8, borderRadius: '50%', background: file?.last_synced ? '#12A150' : '#C5CBD6', display: 'inline-block' }} /><b>QuickBooks</b>
        <span className="hint">{file?.qb_job ? `Job: ${file.qb_job} · ` : ''}{file?.last_synced ? `Last loaded ${stamp(file.last_synced)}` : 'No QuickBooks lines loaded yet. The live connection comes later; load the transaction list as a CSV for now.'}</span><span className="grow" />
        {!closed && <label className="btn sm" style={{ cursor: 'pointer' }}>Load QuickBooks CSV<input type="file" accept=".csv,text/csv" style={{ display: 'none' }} onChange={(e) => { void onFile(e.target.files?.[0]); e.target.value = ''; }} /></label>}</div>
      <div style={{ display: 'flex', flexWrap: 'nowrap', alignItems: 'center', gap: 8 }}>
        <div className="kv" style={{ flex: '1 1 0', minWidth: 0 }}><span className="lbl">Total spend</span><b style={{ fontSize: 16 }}>{m2(total)}</b></div><b>+</b>
        <div className="kv" style={{ flex: '1 1 0', minWidth: 0 }}><label className="lbl" htmlFor="acct-due">Balance due from rehab</label>
          <input id="acct-due" readOnly={closed} value={due} inputMode="decimal" onChange={(e) => setDue(e.target.value)} onBlur={() => void saveDue()} style={{ width: '100%', border: 0, borderBottom: '1px dashed #8C9AB5', background: 'transparent', font: 'inherit', fontSize: 16, fontWeight: 800, outline: 'none' }} /></div><b>=</b>
        <div className="kv g" style={{ flex: '1 1 0', minWidth: 0 }}><span className="lbl">{closed ? 'Confirmed final' : 'Estimated final'}</span><b style={{ fontSize: 16 }}>{m2(total + dueN)}</b></div>
        <label style={{ flex: 'none', display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }} title={closed ? 'Reopen this file' : 'Confirm and close this file'}><input type="checkbox" checked={closed} onChange={(e) => void confirm(e.target.checked)} style={{ width: 16, height: 16, margin: 0, accentColor: '#12A150' }} />
          <span style={{ whiteSpace: 'nowrap' }}><b style={{ display: 'block', fontSize: 12 }}>Confirmed</b>{closed && file?.confirmed_at && <span style={{ display: 'block', fontSize: 10.5, color: '#556070' }}>{names[file.confirmed_by ?? ''] ?? displayName(profile)} · {stamp(file.confirmed_at)}</span>}</span></label></div>
      <div style={{ display: 'grid', gridTemplateColumns: `repeat(${byCat.length}, minmax(0, 1fr))`, gap: 8 }}>{byCat.map((x) => <div key={x.c} className="kv" style={{ minWidth: 0, textAlign: 'center', alignItems: 'center' }}><span className="lbl">{x.c}</span><b style={{ fontWeight: 800, fontSize: 15 }}>{m2(x.v)}</b></div>)}</div>
      {err && <p className="err" style={{ margin: 0 }}>{err}</p>}{msg && <p className="hint" style={{ margin: 0, color: '#0B5A31' }}>{msg}</p>}
      <div style={{ border: '1px solid #E1E6F0', borderRadius: 10, background: '#fff', overflow: 'hidden' }}>
        <div className="row wrap" style={{ gap: '8px 12px', padding: '10px 14px', background: '#F8FAFD', borderBottom: '1px solid #E1E6F0' }}>
          <button type="button" onClick={() => setOpen(!open)} aria-label="Toggle transactions" style={{ border: 'none', background: 'none', fontSize: 15, cursor: 'pointer' }}>{open ? '▾' : '▸'}</button><b style={{ fontSize: 13 }}>Transactions</b>
          <span className="hint">{lines.length} items · {qb} from QuickBooks (read only) · {lines.length - qb} added manually</span><span className="grow" />
          {!closed && <button className="btn sm" onClick={() => setAdding(!adding)}>+ Add line item</button>}<button className="btn sm" onClick={() => window.print()}>Print</button><button className="btn sm" onClick={csv}>{copied ? 'Copied ✓' : 'Copy as CSV'}</button></div>
        {open && <>
          {adding && !closed && <div style={{ padding: '12px 14px', borderBottom: '1px solid #E1E6F0', background: '#F3F7FF', display: 'flex', flexDirection: 'column', gap: 10 }}><div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            <label style={{ flex: '1 1 130px' }}><span className="lbl">Date</span><input type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></label>
            <label style={{ flex: '1 1 130px' }}><span className="lbl">Type</span><select value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}>{TYPES.map((t) => <option key={t}>{t}</option>)}</select></label>
            <label style={{ flex: '0 1 90px' }}><span className="lbl">Num</span><input value={f.num} onChange={(e) => setF({ ...f, num: e.target.value })} /></label>
            <label style={{ flex: '3 1 240px' }}><span className="lbl">Memo</span><input value={f.memo} onChange={(e) => setF({ ...f, memo: e.target.value })} /></label>
            <label style={{ flex: '1 1 150px' }}><span className="lbl">Category</span><select value={f.cat} onChange={(e) => setF({ ...f, cat: e.target.value })}>{catList.map((c) => <option key={c}>{c}</option>)}</select></label>
            <label style={{ flex: '1 1 120px' }}><span className="lbl">Amount</span><input type="number" step="0.01" value={f.amt} onChange={(e) => setF({ ...f, amt: e.target.value })} /></label></div>
            <div className="row" style={{ justifyContent: 'flex-end' }}><button className="btn sm" onClick={() => setAdding(false)}>Cancel</button><button className="btn sm pri" onClick={() => void addLine()}>Save line item</button></div></div>}
          <div style={{ overflowX: 'auto' }}><div style={{ minWidth: 900 }}>
            <div className="lbl" style={{ display: 'grid', gridTemplateColumns: GRID, gap: 8, padding: '8px 14px', background: '#F3F5F9' }}><span>Date</span><span>Type</span><span>Num</span><span>Memo</span><span>Category</span><span style={{ textAlign: 'right' }}>Amount</span><span style={{ textAlign: 'right' }}>Balance</span><span /></div>
            {lines.map((r) => { run += r.amount; return <div key={r.id} style={{ display: 'grid', gridTemplateColumns: GRID, gap: 8, alignItems: 'center', padding: '6px 14px', fontSize: 13, borderTop: '1px solid #EEF1F6' }}>
              <span>{dmy(r.txn_date)}</span><span>{r.txn_type}</span><span className="hint">{r.num || '-'}</span>
              <span style={{ minWidth: 0, display: 'flex', alignItems: 'center', gap: 8 }}><span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.memo}</span>{r.source === 'manual' && <span className="tag" style={{ background: '#FFF3E0', color: '#8A4300' }}>Manual</span>}</span>
              <span>{closed ? <span style={{ display: 'inline-block', padding: '2px 8px', borderRadius: 10, background: '#E6ECFA', color: '#1E3A8A', fontSize: 11.5, fontWeight: 600 }}>{r.category}</span> : <select aria-label="Category" value={r.category} onChange={(e) => void setCat(r, e.target.value)} style={sel}>{catList.map((c) => <option key={c}>{c}</option>)}</select>}</span>
              <span style={{ textAlign: 'right', fontWeight: 600 }}>{m2(r.amount)}</span><span className="hint" style={{ textAlign: 'right' }}>{m2(run)}</span>
              <span style={{ textAlign: 'right' }}>{r.source === 'manual' ? !closed && <button className="btn sm" style={{ color: '#B42318' }} onClick={() => void del(r)}>Delete</button> : <span className="hint" title="Imported from QuickBooks, read only" style={{ fontSize: 11.5 }}>🔒 QB</span>}</span></div>; })}
            <div style={{ display: 'grid', gridTemplateColumns: GRID, gap: 8, padding: '9px 14px', fontSize: 13, fontWeight: 700, borderTop: '2px solid #2B303B', background: '#F7F8FA' }}><span style={{ gridColumn: '1 / 6' }}>Total</span><span style={{ textAlign: 'right' }}>{m2(total)}</span><span style={{ textAlign: 'right' }}>{m2(total)}</span><span /></div>
          </div></div></>}
      </div>
      <span className="hint">{label}. Category choices come from Settings, Repair categories. QuickBooks lines can be re-categorised but not edited; confirming closes the file.</span>
    </div>);
}
type File0 = globalThis.File;
