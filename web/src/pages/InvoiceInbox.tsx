import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import { fmtDate } from '../lib/dates';

// Invoice Inbox: emailed invoices (rows from the staging sheet) are pasted or uploaded, reviewed, then approved into the property.
// Rehab invoices become a Pending repair; any other kind is filed on the property as an Invoice attachment plus a note.
interface Row { id: string; email_id: string; sender_name: string | null; sender_email: string | null; email_date: string | null; subject: string | null; body: string | null; drive_folder_url: string | null; drive_file_url: string | null; property_address: string | null; vendor_name: string | null; invoice_number: string | null; invoice_date: string | null; due_date: string | null; category: string | null; line_items: { description?: string; amount?: number }[]; total_amount: number | null; status: string; property_id: string | null; repair_id: string | null; filed_as: string | null; raw: Record<string, string> | null }
interface Prop { id: string; street: string; unit: string | null; city: string; state: string }
interface Rh { id: string; opportunity_id: string; label: string }
interface Draft { prop: string; rehab: string; vendor: string; vendorOther: string; cat: string; desc: string; amt: string; note: string }
const CATS = ['Rehab', 'Utilities', 'HOA', 'Insurance', 'Property tax', 'Title / Escrow', 'Listing / Marketing', 'Legal / Eviction', 'Other'];
const n = (v: unknown) => Number(String(v ?? '').replace(/[^0-9.-]/g, '')) || 0;
const money = (v: number) => v.toLocaleString('en-US', { style: 'currency', currency: 'USD' });
const dateOf = (v: string | undefined) => { const s = String(v ?? '').trim(); const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s) ?? null; if (m) return m[0]; const u = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s); return u ? `${u[3]}-${u[1].padStart(2, '0')}-${u[2].padStart(2, '0')}` : null; };
const catOf = (c: string | null) => { const t = (c ?? '').toLowerCase(); return CATS.find((x) => x.toLowerCase() === t) ?? (/rehab|repair|trash|lock|paint|clean|roof|plumb|electric|floor|landscap/.test(t) ? 'Rehab' : /util|water|power|gas|electric bill/.test(t) ? 'Utilities' : /hoa/.test(t) ? 'HOA' : /insur/.test(t) ? 'Insurance' : /tax/.test(t) ? 'Property tax' : /title|escrow/.test(t) ? 'Title / Escrow' : /list|market|sign|photo/.test(t) ? 'Listing / Marketing' : /legal|evict|attorney/.test(t) ? 'Legal / Eviction' : 'Other'); };

/** Parses tab- or comma-separated text, including quoted cells that hold line breaks (the way Google Sheets copies them). */
function parseTable(text: string): Record<string, string>[] {
  const first = text.split('\n', 1)[0]; const sep = first.includes('\t') ? '\t' : ',';
  const rows: string[][] = []; let cell = '', row: string[] = [], q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"' && cell === '') q = true;
    else if (c === sep) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); cell = ''; if (row.some((x) => x.trim())) rows.push(row); row = []; }
    else cell += c;
  }
  row.push(cell); if (row.some((x) => x.trim())) rows.push(row);
  if (rows.length < 2) return [];
  const head = rows[0].map((h) => h.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_'));
  return rows.slice(1).map((r) => Object.fromEntries(head.map((h, i) => [h, (r[i] ?? '').trim()])));
}

export default function InvoiceInbox() {
  const { profile } = useAuth();
  const [rows, setRows] = useState<Row[]>([]); const [paste, setPaste] = useState(''); const [msg, setMsg] = useState(''); const [err, setErr] = useState(''); const [show, setShow] = useState<'new' | 'imported' | 'skipped'>('new');
  const [dr, setDr] = useState<Record<string, Draft>>({}); const [cands, setCands] = useState<Record<string, Prop[]>>({}); const [rhs, setRhs] = useState<Record<string, Rh[]>>({}); const [busy, setBusy] = useState('');

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('email_inbox').select('*').eq('status', show).order('created_at', { ascending: false }).limit(200);
    if (error) { setErr(error.message.includes('email_inbox') ? 'The Invoice Inbox needs the 0020 database update before it can be used.' : error.message); return; }
    setErr(''); setRows((data ?? []) as Row[]);
  }, [show]);
  useEffect(() => { void load(); }, [load]);

  const findProps = async (addr: string, q?: string): Promise<Prop[]> => {
    const text = (q ?? addr).trim(); if (!text) return [];
    const num = /^\d+/.exec(text)?.[0]; const word = text.replace(/^\d+\s*/, '').split(/[\s,.]+/).find((w) => w && !/^(n|s|e|w|north|south|east|west)$/i.test(w))?.toLowerCase() ?? '';
    let query = supabase.from('properties').select('id,street,unit,city,state').limit(25);
    query = num ? query.ilike('street', `${num} %`) : query.ilike('street', `%${text.split(',')[0]}%`);
    const { data } = await query; const all = (data ?? []) as Prop[];
    const hit = word ? all.filter((p) => p.street.toLowerCase().includes(word)) : all;
    const city = text.split(',')[1]?.trim().toLowerCase();
    return hit.sort((a, b) => Number(!!city && b.city.toLowerCase().includes(city)) - Number(!!city && a.city.toLowerCase().includes(city)));
  };
  const loadRehabs = async (propId: string) => {
    const { data } = await supabase.from('rehabs').select('id,opportunity_id,opportunities(label)').eq('property_id', propId);
    return ((data ?? []) as unknown as { id: string; opportunity_id: string; opportunities: { label: string } | { label: string }[] | null }[]).map((r) => ({ id: r.id, opportunity_id: r.opportunity_id, label: (Array.isArray(r.opportunities) ? r.opportunities[0]?.label : r.opportunities?.label) ?? 'Rehab' }));
  };
  const matchVendor = async (r: Row): Promise<{ id: string; other: string }> => {
    if (r.sender_email) { const { data } = await supabase.from('contacts').select('id').ilike('email', r.sender_email.trim()).limit(1); if (data?.[0]) return { id: (data[0] as { id: string }).id, other: '' }; }
    if (r.vendor_name) {
      const { data: a } = await supabase.from('accounts').select('id').ilike('name', r.vendor_name.trim()).limit(1);
      if (a?.[0]) { const { data: c } = await supabase.from('contacts').select('id').eq('account_id', (a[0] as { id: string }).id).limit(2); if (c?.length === 1) return { id: (c[0] as { id: string }).id, other: '' }; }
    }
    return { id: '', other: r.vendor_name ?? r.sender_name ?? '' };
  };
  const shortDesc = (r: Row) => { const li = r.line_items ?? []; if (li.length === 1 && li[0].description) return li[0].description.slice(0, 80); if (li.length > 1) return `Repairs (${li.length} items)`; const sub = (r.subject ?? '').replace(/^\s*(invoice|inv)[:\s-]*/i, '').trim(); return !sub || /^\d/.test(sub) ? 'Invoice' + (r.invoice_number ? ' ' + r.invoice_number : '') : sub.slice(0, 80); };

  // set up a draft (property, rehab, vendor, category, amount) for every row that does not have one yet
  useEffect(() => {
    void (async () => {
      for (const r of rows.filter((x) => x.status === 'new' && !dr[x.id])) {
        const props = await findProps(r.property_address ?? ''); const prop = props[0]?.id ?? ''; const rh = prop ? await loadRehabs(prop) : []; const v = await matchVendor(r);
        setCands((o) => ({ ...o, [r.id]: props })); setRhs((o) => ({ ...o, [r.id]: rh }));
        setDr((o) => ({ ...o, [r.id]: { prop, rehab: rh[0]?.id ?? '', vendor: v.id, vendorOther: v.other, cat: catOf(r.category), desc: shortDesc(r), amt: String(r.total_amount ?? ''), note: '' } }));
      }
    })();
  }, [rows]); // eslint-disable-line react-hooks/exhaustive-deps
  const setD = (id: string, patch: Partial<Draft>) => setDr((o) => ({ ...o, [id]: { ...o[id], ...patch } }));
  const pickProp = async (r: Row, propId: string) => { const rh = propId ? await loadRehabs(propId) : []; setRhs((o) => ({ ...o, [r.id]: rh })); setD(r.id, { prop: propId, rehab: rh[0]?.id ?? '' }); };
  const search = async (r: Row, q: string) => { if (q.trim().length < 3) return; const p = await findProps(q); setCands((o) => ({ ...o, [r.id]: p })); if (p[0]) void pickProp(r, p[0].id); };

  const addRows = async () => {
    setMsg(''); setErr('');
    const t = parseTable(paste); if (!t.length) { setErr('Nothing to read. Copy the header row and at least one data row from the sheet, then paste.'); return; }
    const out = t.filter((x) => x.email_id).map((x) => {
      let li: unknown = []; try { li = x.line_items_json ? JSON.parse(x.line_items_json) : []; } catch { li = []; }
      return { email_id: x.email_id, sender_name: x.original_sender_name || null, sender_email: x.original_sender_email || null, email_date: dateOf(x.original_date), email_time: x.original_time || null, subject: x.original_subject || null, body: x.email_body || null, drive_folder_url: x.drive_folder_url || null, drive_file_url: x.drive_file_url || null, property_address: x.property_address || null, vendor_name: x.vendor_name || null, invoice_number: x.invoice_number ? x.invoice_number.replace(/\.0$/, '') : null, invoice_date: dateOf(x.invoice_date), due_date: dateOf(x.due_date), category: x.category || null, line_items: Array.isArray(li) ? li : [], total_amount: x.total_amount ? n(x.total_amount) : null, raw: x, created_by: profile?.id };
    });
    if (!out.length) { setErr('No rows with an email_id were found. Make sure the header row is included.'); return; }
    // rows already waiting in the Inbox are refreshed with the newer sheet values; rows already filed or skipped are left alone
    const { data: have } = await supabase.from('email_inbox').select('email_id,status,filed_as,repair_id').in('email_id', out.map((x) => x.email_id));
    // a row filed as a repair whose repair has since been deleted counts as waiting again
    const st = new Map(((have ?? []) as { email_id: string; status: string; filed_as: string | null; repair_id: string | null }[]).map((x) => [x.email_id, x.status === 'imported' && x.filed_as === 'repair' && !x.repair_id ? 'new' : x.status]));
    const fresh = out.filter((x) => !st.has(x.email_id)), refresh = out.filter((x) => st.get(x.email_id) === 'new'), left = out.length - fresh.length - refresh.length;
    if (fresh.length) { const { error } = await supabase.from('email_inbox').insert(fresh); if (error) { setErr(error.message); return; } }
    for (const x of refresh) { const { error } = await supabase.from('email_inbox').update({ ...x, created_by: undefined, status: 'new', filed_as: null, repair_id: null, updated_at: new Date().toISOString() }).eq('email_id', x.email_id); if (error) { setErr(error.message); return; } }
    if (refresh.length) setDr((o) => { const c = { ...o }; rows.filter((r) => refresh.some((x) => x.email_id === r.email_id)).forEach((r) => delete c[r.id]); return c; });
    setMsg(`${fresh.length} new ${fresh.length === 1 ? 'invoice' : 'invoices'} added${refresh.length ? `, ${refresh.length} updated with the newer sheet values` : ''}${left ? `, ${left} already filed or skipped and left alone` : ''}.`); setPaste(''); setShow('new'); await load();
  };
  const onFile = async (f: File | undefined) => { if (f) setPaste(await f.text()); };

  const approve = async (r: Row) => {
    const d = dr[r.id]; if (!d?.prop) { setErr('Choose the property first.'); return; }
    setBusy(r.id); setErr('');
    const rehab = (rhs[r.id] ?? []).find((x) => x.id === d.rehab); const other = !d.vendor; const src = [r.sender_email && 'From ' + r.sender_email, r.email_date && fmtDate(r.email_date), r.subject].filter(Boolean).join(' · ');
    const li = (r.line_items ?? []).filter((x) => x.description || x.amount).map((x) => `• ${x.description ?? ''}${x.amount != null ? ' — ' + money(n(x.amount)) : ''}`).join('\n');
    const body = [src, r.invoice_number && 'Invoice #' + r.invoice_number + (r.invoice_date ? ' dated ' + fmtDate(r.invoice_date) : '') + (r.due_date ? ', due ' + fmtDate(r.due_date) : ''), li, d.note.trim(), r.body && '— Email —\n' + r.body].filter(Boolean).join('\n\n');
    let repairId: string | null = null; let filed = 'property file'; let opp = rehab?.opportunity_id ?? null;
    if (d.cat === 'Rehab' && rehab) {
      const { data: ex } = await supabase.from('repair_requests').select('code').eq('rehab_id', rehab.id);
      const code = 'RR-' + String(Math.max(0, ...((ex ?? []) as { code: string }[]).map((x) => Number(x.code.replace(/\D/g, '')) || 0)) + 1).padStart(4, '0');
      const { data, error } = await supabase.from('repair_requests').insert({ rehab_id: rehab.id, code, description: d.desc.trim() || 'Invoice', vendor_contact_id: d.vendor || null, vendor_other: other ? d.vendorOther.trim() || null : null, status: 'requested', approved_amount: n(d.amt), pending: true, initial_request_date: r.email_date ?? undefined, notes: 'Logged from vendor email. ' + src, email_from: r.sender_email, email_date: r.email_date, email_subject: r.subject, email_file_url: r.drive_file_url, email_folder_url: r.drive_folder_url }).select('id').single();
      if (error) { setErr(error.message); setBusy(''); return; }
      repairId = (data as { id: string }).id; filed = 'repair';
    } else if (!opp) { const { data } = await supabase.from('opportunities').select('id').eq('property_id', d.prop).order('created_at', { ascending: false }).limit(1); opp = (data?.[0] as { id: string } | undefined)?.id ?? null; }
    // two separate links: the invoice file itself, and the Drive folder for the email (invoice plus any photos)
    const label = d.desc.trim() || r.vendor_name || 'vendor';
    const docs = [r.drive_file_url && { name: `Invoice – ${label}${r.invoice_number ? ' #' + r.invoice_number : ''}`, url: r.drive_file_url, doc_type: 'Invoice' }, r.drive_folder_url && { name: `Drive folder – ${label} (invoice and photos)`, url: r.drive_folder_url, doc_type: 'Other' }].filter(Boolean) as { name: string; url: string; doc_type: string }[];
    if (docs.length) await supabase.from('documents').insert(docs.map((x) => ({ property_id: d.prop, opportunity_id: opp, ...x })));
    await supabase.from('notes').insert({ property_id: d.prop, opportunity_id: opp, note_type: 'Other', scope: d.cat === 'Rehab' ? 'rehab' : d.cat === 'Listing / Marketing' ? 'listing' : 'all', pin: 'None', author_id: profile?.id, description: `${d.cat} invoice: ${d.desc.trim() || r.vendor_name || ''}${d.amt ? ' ' + money(n(d.amt)) : ''}`, body: body + (filed === 'property file' ? `\n\nFiled as a ${d.cat} invoice (amount ${money(n(d.amt))}).` : '') });
    const { error } = await supabase.from('email_inbox').update({ status: 'imported', property_id: d.prop, opportunity_id: opp, repair_id: repairId, filed_as: filed, category: d.cat, updated_at: new Date().toISOString() }).eq('id', r.id);
    setBusy(''); if (error) setErr(error.message); else { setMsg(filed === 'repair' ? 'Filed as a Pending repair. Open the rehab to approve it.' : 'Filed on the property as an invoice attachment and a note.'); await load(); }
  };
  const reopen = async (r: Row) => { await supabase.from('email_inbox').update({ status: 'new', filed_as: null, repair_id: null, updated_at: new Date().toISOString() }).eq('id', r.id); setDr((o) => { const c = { ...o }; delete c[r.id]; return c; }); setShow('new'); await load(); };
  const skip = async (r: Row, st: 'skipped' | 'new') => { await supabase.from('email_inbox').update({ status: st, updated_at: new Date().toISOString() }).eq('id', r.id); await load(); };

  return (
    <div className="stack">
      <div className="row"><h1 style={{ margin: 0 }}>Invoice Inbox</h1><span className="hint">Emailed invoices land here for review before anything is filed.</span></div>
      <div className="card pad stack">
        <b>Add invoices from the staging sheet</b>
        <span className="hint">Copy the header row plus the rows you want from the sheet and paste below (or upload a .csv). You can paste all the rows at once. A row already waiting in the Inbox is refreshed with the newer values; one already filed or skipped is left alone, so pasting the same row twice is safe.</span>
        <textarea rows={4} style={{ width: '100%' }} placeholder="Paste rows here…" value={paste} onChange={(e) => setPaste(e.target.value)} />
        <div className="row"><button className="btn pri" disabled={!paste.trim()} onClick={() => void addRows()}>Add to Inbox</button><label className="btn" style={{ cursor: 'pointer' }}>Upload .csv<input type="file" accept=".csv,.tsv,.txt" style={{ display: 'none' }} onChange={(e) => void onFile(e.target.files?.[0])} /></label></div>
      </div>
      {err && <p className="err" style={{ margin: 0 }}>{err}</p>}{msg && <p style={{ margin: 0, color: '#0B6B3A' }}>{msg}</p>}
      <div className="row">{(['new', 'imported', 'skipped'] as const).map((s) => <button key={s} className={'chip' + (show === s ? ' on' : '')} onClick={() => setShow(s)}>{s === 'new' ? 'To review' : s === 'imported' ? 'Filed' : 'Skipped'}</button>)}<span className="hint">{rows.length} shown</span></div>
      {!rows.length && <div className="card pad hint">{show === 'new' ? 'Nothing waiting. Paste rows above to add invoices.' : 'Nothing here yet.'}</div>}
      {rows.map((r) => { const d = dr[r.id]; const li = r.line_items ?? []; const liSum = li.reduce((a, x) => a + n(x.amount), 0); const mismatch = r.total_amount != null && li.length > 0 && Math.abs(liSum - n(r.total_amount)) > 0.005;
        return (<div key={r.id} className="card pad stack" style={{ borderLeft: '4px solid ' + (r.status === 'new' ? '#F59E0B' : r.status === 'imported' ? '#12A150' : '#98A2B3') }}>
          <div className="row wrap"><b>{r.vendor_name || r.sender_name || 'Unknown vendor'}</b><span className="tag">{r.category || 'No category'}</span><span className="hint">{r.sender_email} · {fmtDate(r.email_date)}{r.invoice_number ? ' · Invoice #' + r.invoice_number : ''}</span><span className="grow" /><b style={{ fontSize: 18 }}>{r.total_amount != null ? money(n(r.total_amount)) : '—'}</b></div>
          <div className="hint">{r.subject}{r.property_address ? ' · ' + r.property_address : ''}{r.drive_file_url && <> · <a href={r.drive_file_url} target="_blank" rel="noopener noreferrer">Open invoice file</a></>}{r.drive_folder_url && <> · <a href={r.drive_folder_url} target="_blank" rel="noopener noreferrer">Open Drive folder</a></>}</div>
          {li.length > 0 && <div style={{ fontSize: 13 }}>{li.map((x, i) => <div key={i} className="row"><span style={{ flex: 1 }}>{x.description}</span><span>{x.amount != null ? money(n(x.amount)) : ''}</span></div>)}</div>}
          {r.status === 'new' && (n(d?.amt ?? r.total_amount) <= 0 || (!r.drive_file_url && !r.drive_folder_url)) && <div className="warn amb" style={{ padding: '6px 10px', borderRadius: 8, background: '#FFF3E0' }}>⚠ {n(d?.amt ?? r.total_amount) <= 0 ? 'No amount was found on this invoice. Enter it below before approving. ' : ''}{!r.drive_file_url && !r.drive_folder_url ? 'No file link came through with this email, so there is no invoice to attach.' : ''}</div>}
          {mismatch && <div className="warn amb" style={{ padding: '6px 10px', borderRadius: 8, background: '#FFF3E0' }}>⚠ The line items add up to {money(liSum)} but the total says {money(n(r.total_amount))}. Check the invoice before approving.</div>}
          {r.status === 'new' && d && <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(210px,1fr))', gap: 10 }}>
            <label>Property<select value={d.prop} onChange={(e) => void pickProp(r, e.target.value)}><option value="">— choose —</option>{(cands[r.id] ?? []).map((p) => <option key={p.id} value={p.id}>{p.street}{p.unit ? ' ' + p.unit : ''}, {p.city}</option>)}</select>
              <input placeholder="Search another address…" onKeyDown={(e) => { if (e.key === 'Enter') void search(r, (e.target as HTMLInputElement).value); }} style={{ marginTop: 4 }} /></label>
            <label>Type of invoice<select value={d.cat} onChange={(e) => setD(r.id, { cat: e.target.value })}>{CATS.map((c) => <option key={c}>{c}</option>)}</select></label>
            {d.cat === 'Rehab' && <label>Rehab<select value={d.rehab} onChange={(e) => setD(r.id, { rehab: e.target.value })}>{!(rhs[r.id] ?? []).length && <option value="">No rehab on this property</option>}{(rhs[r.id] ?? []).map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</select></label>}
            <label>Description<input value={d.desc} onChange={(e) => setD(r.id, { desc: e.target.value })} /></label>
            <label>Amount<input type="number" step="0.01" value={d.amt} onChange={(e) => setD(r.id, { amt: e.target.value })} /></label>
            <label>Vendor<span className="hint">{d.vendor ? 'Matched in the CRM' : 'Not in the CRM, saved as typed'}</span>{!d.vendor && <input value={d.vendorOther} onChange={(e) => setD(r.id, { vendorOther: e.target.value })} />}</label>
            <label style={{ gridColumn: '1/-1' }}>Extra note (optional)<input value={d.note} onChange={(e) => setD(r.id, { note: e.target.value })} /></label></div>}
          {r.status === 'new' && d && <div className="row"><button className="btn pri" disabled={busy === r.id || !d.prop} onClick={() => void approve(r)}>{d.cat === 'Rehab' && d.rehab ? 'Approve → Pending repair' : 'Approve → file on property'}</button>{d.cat === 'Rehab' && !d.rehab && d.prop && <span className="hint">No rehab on this property yet, so it will be filed as an invoice attachment and note.</span>}<button className="btn" onClick={() => void skip(r, 'skipped')}>Skip</button></div>}
          {r.status === 'imported' && <div className="row wrap"><span className="hint">Filed as {r.filed_as}.</span>{r.property_id && <Link to={`/properties/${r.property_id}`}>Open property →</Link>}<span className="grow" /><button className="btn sm" title="Put it back in the review list so it can be filed again. Anything already created from it stays." onClick={() => { if (window.confirm('Move this back to review? The repair, attachments and note already created from it are not removed.')) void reopen(r); }}>Move back to review</button></div>}
          {r.status === 'skipped' && <button className="btn" style={{ alignSelf: 'flex-start' }} onClick={() => void skip(r, 'new')}>Move back to review</button>}
        </div>); })}
    </div>);
}
