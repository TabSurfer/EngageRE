import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import RehabTabs from '../components/RehabTabs';
import { supabase } from '../lib/supabase';
import { fmtDate } from '../lib/dates';

// Every repair that is Open or Complete (not yet sent to accounting), across all rehabs. Sortable; the updates column shows at most 8 lines.
interface Raw { id: string; code: string; description: string; status: string; pending: boolean | null; notes: string | null; initial_request_date: string | null; rehab_id: string; vendor_other: string | null; vendor: { name: string } | null;
  rehabs: { id: string; properties: { street: string; unit: string | null; city: string } | null } | null; rehab_payments: { paid_at: string | null }[] }
type Col = 'code' | 'rehab' | 'vendor' | 'desc' | 'notes' | 'date' | 'status' | 'paid';
const num = (c: string) => Number(c.replace(/\D/g, '')) || 0;
const label = (r: Raw) => (r.pending ? 'Pending repair' : r.status === 'complete_paid' ? 'Inv sent to Accounting' : r.status === 'complete' ? 'Complete' : 'Open');
// what accounting has entered: Paid with the date, Partly paid, or Awaiting payment once the invoice was sent
const payState = (r: Raw): [string, string] => { const ps = r.rehab_payments ?? []; const done = ps.filter((p) => p.paid_at); if (ps.length && done.length === ps.length) return ['Paid ' + fmtDate(done.map((p) => p.paid_at as string).sort().slice(-1)[0]), '#13683A']; if (done.length) return ['Partly paid', '#B7791F']; return r.status === 'complete_paid' ? ['Awaiting payment', '#B7791F'] : ['—', '#98A2B3']; };

export default function RepairsView() {
  const [raw, setRaw] = useState<Raw[]>([]); const [err, setErr] = useState(''); const [loading, setLoading] = useState(true);
  const [st, setSt] = useState<'' | 'Open' | 'Complete' | 'Pending repair' | 'Inv sent to Accounting'>(''); const [q, setQ] = useState('');
  const [sort, setSort] = useState<{ c: Col; asc: boolean }>({ c: 'rehab', asc: true });
  useEffect(() => {
    void supabase.from('repair_requests').select('id,code,description,status,pending,notes,initial_request_date,rehab_id,vendor_other,vendor:vendor_contact_id(name),rehabs(id,properties(street,unit,city)),rehab_payments(paid_at)').limit(2000)
      .then(({ data, error }) => { setLoading(false); if (error) setErr(error.message); else setRaw(((data ?? []) as unknown as Raw[]).filter((r) => r.status !== 'complete_paid' || ((r.rehab_payments ?? []).length > 0 && (r.rehab_payments ?? []).some((p) => !p.paid_at)))); });
  }, []);
  const addr = (r: Raw) => r.rehabs?.properties ? `${r.rehabs.properties.street}${r.rehabs.properties.unit ? ' ' + r.rehabs.properties.unit : ''}` : '';
  const vend = (r: Raw) => r.vendor?.name ?? r.vendor_other ?? '';
  const rows = useMemo(() => {
    const t = q.trim().toLowerCase();
    const list = raw.filter((r) => (!st || label(r) === st) && (!t || `${r.code} ${addr(r)} ${r.rehabs?.properties?.city ?? ''} ${r.description} ${vend(r)} ${r.notes ?? ''}`.toLowerCase().includes(t)));
    const key = (r: Raw): string | number => sort.c === 'code' ? num(r.code) : sort.c === 'rehab' ? addr(r).toLowerCase() : sort.c === 'vendor' ? vend(r).toLowerCase() : sort.c === 'desc' ? r.description.toLowerCase() : sort.c === 'notes' ? (r.notes ?? '').toLowerCase() : sort.c === 'date' ? r.initial_request_date ?? '' : sort.c === 'paid' ? payState(r)[0] : label(r);
    return [...list].sort((a, b) => { const x = key(a), y = key(b); const c = x < y ? -1 : x > y ? 1 : 0; return (sort.asc ? c : -c) || num(a.code) - num(b.code); });
  }, [raw, st, q, sort]); // eslint-disable-line react-hooks/exhaustive-deps
  const th = (c: Col, text: string, w?: number) => <th style={{ cursor: 'pointer', whiteSpace: 'nowrap', width: w }} onClick={() => setSort(sort.c === c ? { c, asc: !sort.asc } : { c, asc: true })} aria-sort={sort.c === c ? (sort.asc ? 'ascending' : 'descending') : 'none'}>{text} <span style={{ opacity: sort.c === c ? 1 : .3 }}>{sort.c === c && !sort.asc ? '▼' : '▲'}</span></th>;
  const count = (s: string) => raw.filter((r) => label(r) === s).length;
  return (
    <div className="stack">
      <div><h1 style={{ margin: 0 }}>Rehabs</h1><span className="hint">Repairs in progress across every rehab, including those sent to accounting until they are paid. Click a column heading to sort.</span></div>
      <RehabTabs active="repairs" />
      <div className="card pad row wrap">
        {(['', 'Open', 'Complete', 'Inv sent to Accounting', 'Pending repair'] as const).map((s) => <button key={s || 'all'} className={'chip' + (st === s ? ' on' : '')} onClick={() => setSt(s)}>{s || 'All'} ({s ? count(s) : raw.length})</button>)}
        <span className="grow" /><input style={{ width: 280 }} placeholder="Search number, address, description, updates" value={q} onChange={(e) => setQ(e.target.value)} /></div>
      {err && <p className="err" style={{ margin: 0 }}>{err}</p>}
      <div className="card pad" style={{ overflowX: 'auto' }}>
        <table className="grid" style={{ tableLayout: 'fixed', minWidth: 1180 }}><thead><tr>{th('code', 'Number', 90)}{th('rehab', 'Rehab name', 200)}{th('vendor', 'Vendor', 150)}{th('desc', 'Description', 200)}{th('notes', 'Repairs requested / updates')}{th('date', 'Initial request date', 130)}{th('status', 'Status', 150)}{th('paid', 'Paid', 130)}</tr></thead><tbody>
          {rows.map((r) => <tr key={r.id} style={{ verticalAlign: 'top' }}>
            <td>{r.rehabs ? <Link to={`/rehabs/${r.rehabs.id}?repair=${r.id}`} title="Open this repair in its rehab"><b>{r.code}</b></Link> : <b>{r.code}</b>}</td>
            <td>{r.rehabs ? <Link to={`/rehabs/${r.rehabs.id}`}><b>{addr(r)}</b></Link> : '—'}<div className="hint">{r.rehabs?.properties?.city}</div></td>
            <td>{vend(r) || <span className="hint">—</span>}</td>
            <td>{r.description}</td>
            <td><div style={{ display: '-webkit-box', WebkitLineClamp: 8, WebkitBoxOrient: 'vertical', overflow: 'hidden', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }} title={(r.notes ?? '').length > 400 ? 'Open the rehab to read the rest' : undefined}>{r.notes ?? ''}</div></td>
            <td>{fmtDate(r.initial_request_date)}</td>
            <td><span className={'tag' + (label(r) === 'Complete' || r.status === 'complete_paid' ? ' st-purchased' : '')}>{label(r)}</span></td>
            <td><b style={{ fontSize: 12.5, color: payState(r)[1] }}>{payState(r)[0]}</b></td></tr>)}
          {!rows.length && <tr><td colSpan={8} className="hint">{loading ? 'Loading…' : 'No repairs match.'}</td></tr>}</tbody></table></div>
    </div>);
}
