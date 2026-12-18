import { sureClose } from '../lib/ui';
import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { localToday } from '../lib/dates';
import { BID_DAYS, bidDue, mdy } from '../lib/bids';
import CrmSelect, { OTHER_VENDOR } from './CrmSelect';

// Bids for the whole rehab, collected before purchase. They belong to the opportunity and move to the rehab when the property is purchased.
// They sit next to the rehab estimate for comparison and never change the underwriting.
const VENDOR_TAGS = ['Contractor', 'Vendor', 'Trash out', 'Landscaping', 'Concrete', 'Paving', 'Architect', 'Pool', 'Solar', 'Sign vendor'];
interface B { id: string; code: string; scope: string | null; description: string; vendor_contact_id: string | null; vendor_other: string | null; amount: number; bid_date: string | null; status: 'requested' | 'received' | 'approved' | 'declined'; doc_url: string | null; notes: string | null; days_to_complete: number | null; response_days: number | null; received_date: string | null; vendor: { name: string } | null }
const ST: Record<string, string> = { requested: 'Bid requested', received: 'Bid received', approved: 'Approved', declined: 'Not selected' };
const money = (v: number) => '$' + Math.round(v).toLocaleString('en-US');
const BLANK = { scope: 'Rehab Scope', desc: '', vendor: '', vendorOther: '', amt: '', date: '', rdays: '', days: '', status: 'requested', link: '', notes: '' };

export default function OppBids({ oppId, county, estimate, canEdit, purchased }: { oppId: string; county: string; estimate: string; canEdit: boolean; purchased: boolean }) {
  const [bids, setBids] = useState<B[]>([]); const [err, setErr] = useState(''); const [dlg, setDlg] = useState<{ b: B | null } | null>(null); const [df, setDf] = useState({ ...BLANK }); const [open, setOpen] = useState(true);
  const load = useCallback(async () => {
    const { data, error } = await supabase.from('repair_bids').select('*,vendor:vendor_contact_id(name)').eq('opportunity_id', oppId).is('rehab_id', null).order('code');
    if (error) setErr(error.message.includes('opportunity_id') ? 'Pre-purchase bids need the 0025 database update.' : error.message); else { setErr(''); setBids((data ?? []) as unknown as B[]); }
  }, [oppId]);
  useEffect(() => { void load(); }, [load]);
  const est = Number(String(estimate).replace(/[^0-9.]/g, '')) || 0;
  const live = bids.filter((b) => b.status !== 'declined' && Number(b.amount) > 0), low = live.length ? Math.min(...live.map((b) => Number(b.amount))) : 0;
  const nextCode = () => 'BID-' + String(Math.max(0, ...bids.map((x) => Number(x.code.replace(/\D/g, '')) || 0)) + 1).padStart(4, '0');
  const set = (k: keyof typeof BLANK, v: string) => setDf({ ...df, [k]: v });
  const edit = (b: B | null) => { setErr(''); setDf(b ? { scope: b.scope ?? '', desc: b.description, vendor: b.vendor_other ? OTHER_VENDOR : b.vendor_contact_id ?? '', vendorOther: b.vendor_other ?? '', amt: b.amount ? String(b.amount) : '', date: b.bid_date ?? '', rdays: b.response_days != null ? String(b.response_days) : '', days: b.days_to_complete != null ? String(b.days_to_complete) : '', status: b.status, link: b.doc_url ?? '', notes: b.notes ?? '' } : { ...BLANK, date: localToday() }); setDlg({ b }); };
  const save = async () => {
    if (!df.desc.trim()) { setErr('Enter a description of the work.'); return; }
    if (df.status === 'received' && !(Number(df.amt) > 0)) { setErr('A received bid needs the bid amount.'); return; }
    if (df.link && !/^https?:\/\//i.test(df.link.trim())) { setErr('The bid link must start with https://'); return; }
    const other = df.vendor === OTHER_VENDOR;
    const row = { response_days: df.rdays ? Number(df.rdays) : null, received_date: df.status === 'received' ? (dlg?.b?.received_date ?? localToday()) : null, days_to_complete: df.days ? Number(df.days) : null, scope: df.scope.trim() || null, description: df.desc.trim(),
      vendor_contact_id: df.vendor && !other ? df.vendor : null, vendor_other: other ? df.vendorOther.trim() || null : null, amount: Number(df.amt) || 0, bid_date: df.date || null, status: df.status, doc_url: df.link.trim() || null, notes: df.notes.trim() || null, updated_at: new Date().toISOString() };
    const r = dlg?.b ? await supabase.from('repair_bids').update(row).eq('id', dlg.b.id) : await supabase.from('repair_bids').insert({ ...row, opportunity_id: oppId, code: nextCode() });
    if (r.error) { setErr(r.error.message); return; } setDlg(null); void load();
  };
  const upd = async (b: B, patch: Record<string, unknown>) => { const { error } = await supabase.from('repair_bids').update({ ...patch, updated_at: new Date().toISOString() }).eq('id', b.id); if (error) setErr(error.message); else void load(); };
  const del = async (b: B) => { if (!window.confirm(`Delete ${b.code}?`)) return; const { error } = await supabase.from('repair_bids').delete().eq('id', b.id); if (error) setErr(error.message); else void load(); };
  if (purchased && !bids.length) return null;
  return (
    <div className="card pad stack" style={{ gap: 8 }}>
      <div className="row wrap"><b style={{ cursor: 'pointer' }} onClick={() => setOpen(!open)}>{open ? '▾' : '▸'} Rehab bids before purchase ({bids.length})</b><span className="grow" />
        {est > 0 && <span className="hint">Rehab estimate <b>{money(est)}</b>{low > 0 && <> · Lowest bid <b>{money(low)}</b> · {low <= est ? <b style={{ color: '#0B6B3A' }}>{money(est - low)} under</b> : <b style={{ color: '#B42318' }}>{money(low - est)} over</b>} the estimate</>}</span>}
        {est <= 0 && low > 0 && <span className="hint">Lowest bid <b>{money(low)}</b></span>}
        {canEdit && <button className="btn sm" onClick={() => edit(null)}>+ Add bid</button>}</div>
      {err && <p className="err" style={{ margin: 0 }}>{err}</p>}
      {open && (bids.length ? <table className="grid"><thead><tr><th>Bid</th><th>Scope</th><th>Description</th><th>Vendor</th><th style={{ textAlign: 'right' }}>Amount</th><th>Days</th><th>Response due</th><th>Status</th><th /></tr></thead><tbody>
        {bids.map((b) => { const due = bidDue(b); return <tr key={b.id} style={{ opacity: b.status === 'declined' ? .55 : 1 }}>
          <td>{b.code}</td><td>{b.scope}</td><td>{b.doc_url ? <a href={b.doc_url} target="_blank" rel="noopener noreferrer">{b.description}</a> : b.description}</td><td>{b.vendor?.name ?? b.vendor_other}</td>
          <td style={{ textAlign: 'right' }}>{Number(b.amount) ? money(Number(b.amount)) : '—'}</td><td>{b.days_to_complete ?? ''}</td>
          <td style={{ whiteSpace: 'nowrap' }}>{due?.due ? <>{mdy(due.due)}{due.overdue && <b style={{ color: '#B42318', marginLeft: 6 }}>{due.late}d</b>}</> : ''}</td>
          <td><span className="tag">{ST[b.status]}</span></td>
          <td style={{ whiteSpace: 'nowrap' }}>{canEdit && <>{b.status === 'requested' && <button className="btn sm" onClick={() => void upd(b, { status: 'received', received_date: localToday() })}>Got response</button>} <button className="btn sm" onClick={() => edit(b)}>Edit</button> {b.status !== 'declined' && <button className="btn sm" onClick={() => void upd(b, { status: 'declined' })}>Not selected</button>} <button className="btn sm" onClick={() => void del(b)}>Delete</button></>}</td></tr>; })}</tbody></table>
        : <span className="hint">No bids yet. Add a bid for the whole rehab scope while you underwrite. When the property is purchased the bids move to the rehab, where you can approve one. They never change the rehab estimate above.</span>)}
      {dlg && <div className="modal" style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,.45)', zIndex: 60, display: 'flex', alignItems: 'center', justifyContent: 'center' }} onClick={() => { if (sureClose()) setDlg(null); }}>
        <div className="card pad stack" style={{ width: 'min(640px,94vw)', maxHeight: '90vh', overflow: 'auto', background: '#fff' }} onClick={(e) => e.stopPropagation()}>
          <b>{dlg.b ? 'Edit ' + dlg.b.code : 'Add a bid for the whole rehab'}</b>{err && <p className="err" style={{ margin: 0 }}>{err}</p>}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <label>Scope (bids with the same scope are compared)<input value={df.scope} onChange={(e) => set('scope', e.target.value)} /></label>
            <label>Description<input value={df.desc} onChange={(e) => set('desc', e.target.value)} placeholder="e.g. Full rehab per scope" /></label>
            <label>Vendor<CrmSelect kind="contact" tags={VENDOR_TAGS} county={county} allowOther value={df.vendor} onChange={(v) => set('vendor', v)} onCreated={() => undefined} /></label>
            {df.vendor === OTHER_VENDOR ? <label>Vendor name (not in CRM)<input value={df.vendorOther} onChange={(e) => set('vendorOther', e.target.value)} /></label> : <span />}
            <label>Bid amount<input inputMode="decimal" value={df.amt} onChange={(e) => set('amt', e.target.value.replace(/[^0-9.]/g, ''))} /></label>
            <label>Bid date<input type="date" value={df.date} onChange={(e) => set('date', e.target.value)} /></label>
            <label>Response expected in<select value={df.rdays} onChange={(e) => set('rdays', e.target.value)}><option value="">— no reminder —</option>{BID_DAYS.map((d) => <option key={d} value={d}>{d} {d === 1 ? 'day' : 'days'}</option>)}</select></label>
            <label>Days to complete<input inputMode="numeric" value={df.days} onChange={(e) => set('days', e.target.value.replace(/\D/g, '').slice(0, 4))} /></label>
            <label>Status<select value={df.status} onChange={(e) => set('status', e.target.value)}><option value="requested">Bid requested</option><option value="received">Bid received</option><option value="declined">Not selected</option></select></label>
            <label>Bid file link (https://…)<input value={df.link} onChange={(e) => set('link', e.target.value)} /></label>
            <label style={{ gridColumn: '1 / -1' }}>Notes<textarea value={df.notes} onChange={(e) => set('notes', e.target.value)} /></label></div>
          <div className="row"><button className="btn pri" onClick={() => void save()}>Save</button><button className="btn" onClick={() => setDlg(null)}>Cancel</button></div></div></div>}
    </div>);
}
