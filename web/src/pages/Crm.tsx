import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import { displayName } from '../lib/types';

interface Acct { id: string; name: string; types: string[]; phone: string | null; email: string | null; notes: string | null; counties: string[]; created_at: string; created_by: string | null }
interface Con { id: string; name: string; kinds: string[]; phone: string | null; email: string | null; notes: string | null; counties: string[]; account_id: string | null; created_at: string; created_by: string | null }
interface Link2 { role: string; prop: { id: string; street: string; city: string } | null; label: string; status: string; contact_id: string | null }
type Rec = { kind: 'account'; r: Acct } | { kind: 'contact'; r: Con };
const blank = (kind: 'account' | 'contact') => ({ id: '', name: '', types: [] as string[], kinds: [] as string[], phone: '', email: '', notes: '', counties: [] as string[], account_id: '', kind });
type Draft = ReturnType<typeof blank>;

export default function Crm() {
  const { profile } = useAuth();
  const [tab, setTab] = useState<'account' | 'contact'>('account');
  const [people, setPeople] = useState<Record<string, string>>({}); const [fo, setFo] = useState('me');
  const [accts, setAccts] = useState<Acct[]>([]); const [cons, setCons] = useState<Con[]>([]);
  const [types, setTypes] = useState<string[]>([]); const [counties, setCounties] = useState<string[]>([]);
  const [q, setQ] = useState(''); const [ft, setFt] = useState(''); const [fc, setFc] = useState('');
  const [sel, setSel] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [links, setLinks] = useState<Link2[]>([]);
  const [err, setErr] = useState('');

  const load = useCallback(async () => {
    const [a, c, t, k] = await Promise.all([
      supabase.from('accounts').select('*').order('name'), supabase.from('contacts').select('*').order('name'),
      supabase.from('list_items').select('value').eq('kind', 'account_type').order('sort'), supabase.from('list_items').select('value').eq('kind', 'county').order('sort')]);
    void supabase.from('profiles').select('id,email,full_name').then(({ data }) => { const m: Record<string, string> = {}; (data ?? []).forEach((x) => { m[x.id as string] = displayName(x); }); setPeople(m); });
    setAccts((a.data ?? []) as Acct[]); setCons((c.data ?? []) as Con[]);
    setTypes((t.data ?? []).map((x) => x.value as string)); setCounties((k.data ?? []).map((x) => x.value as string));
  }, []);
  useEffect(() => { void load(); }, [load]);

  const list: Rec[] = useMemo(() => {
    const term = q.trim().toLowerCase();
    const rows: Rec[] = tab === 'account' ? accts.map((r) => ({ kind: 'account' as const, r })) : cons.map((r) => ({ kind: 'contact' as const, r }));
    return rows.filter((x) => {
      const tt = x.kind === 'account' ? x.r.types : x.r.kinds;
      const ow = fo === 'all' || (fo === 'me' ? x.r.created_by === profile?.id : fo === 'none' ? !x.r.created_by : x.r.created_by === fo);
      return ow && (!ft || tt.includes(ft)) && (!fc || x.r.counties.includes(fc)) && (!term || `${x.r.name} ${x.r.phone ?? ''} ${x.r.email ?? ''}`.toLowerCase().includes(term));
    });
  }, [tab, accts, cons, q, ft, fc, fo, profile?.id]);
  const cur: Rec | null = sel ? (tab === 'account' ? (accts.find((x) => x.id === sel) ? { kind: 'account', r: accts.find((x) => x.id === sel)! } : null) : (cons.find((x) => x.id === sel) ? { kind: 'contact', r: cons.find((x) => x.id === sel)! } : null)) : null;

  useEffect(() => {
    setLinks([]);
    if (!cur) return;
    const ids = cur.kind === 'contact' ? [cur.r.id] : cons.filter((c) => c.account_id === cur.r.id).map((c) => c.id);
    if (!ids.length) return;
    const OPP = 'id,label,outcome,stage,properties(id,street,city)';
    type O = { label: string; outcome: string; stage: string | null; properties: { id: string; street: string; city: string } | null } | null;
    const st = (o: O) => (!o ? '' : o.outcome === 'open' ? o.stage ?? 'Open' : o.outcome.replace('_', ' '));
    const mk = (role: string, o: O, cid: string | null = null): Link2 => ({ role, prop: o?.properties ?? null, label: o?.label ?? '', status: st(o), contact_id: cid });
    void Promise.all([
      supabase.from('opportunity_contacts').select(`role,is_primary,contact_id,opportunities(${OPP})`).in('contact_id', ids),
      supabase.from('listing_offers').select(`buyer_agent_contact_id,listings(opportunities(${OPP}))`).in('buyer_agent_contact_id', ids),
      supabase.from('listings').select(`agent_contact_id,opportunities(${OPP})`).in('agent_contact_id', ids),
      supabase.from('rehabs').select(`manager_contact_id,crew_contact_id,opportunities(${OPP})`).or(`manager_contact_id.in.(${ids.join(',')}),crew_contact_id.in.(${ids.join(',')})`),
      supabase.from('repair_requests').select(`vendor_contact_id,rehabs(opportunities(${OPP}))`).in('vendor_contact_id', ids)]).then(([a, b, c, d, e]) => {
      const out: Link2[] = [];
      ((a.data ?? []) as unknown as { role: string; is_primary: boolean; contact_id: string; opportunities: O }[]).forEach((x) => out.push(mk(x.role + (x.is_primary ? ' (primary)' : ''), x.opportunities, x.contact_id)));
      ((b.data ?? []) as unknown as { buyer_agent_contact_id: string; listings: { opportunities: O } | null }[]).forEach((x) => out.push(mk('Buyer agent on an offer', x.listings?.opportunities ?? null, x.buyer_agent_contact_id)));
      ((c.data ?? []) as unknown as { agent_contact_id: string; opportunities: O }[]).forEach((x) => out.push(mk('Listing agent', x.opportunities, x.agent_contact_id)));
      ((d.data ?? []) as unknown as { manager_contact_id: string | null; crew_contact_id: string | null; opportunities: O }[]).forEach((x) => out.push(mk(ids.includes(x.manager_contact_id ?? '') ? 'Rehab manager' : 'Rehab crew', x.opportunities, x.manager_contact_id ?? x.crew_contact_id)));
      const seen = new Set<string>();
      ((e.data ?? []) as unknown as { vendor_contact_id: string; rehabs: { opportunities: O } | null }[]).forEach((x) => { const o = x.rehabs?.opportunities ?? null; const k = (o?.properties?.id ?? '') + x.vendor_contact_id; if (!seen.has(k)) { seen.add(k); out.push(mk('Rehab vendor', o, x.vendor_contact_id)); } });
      setLinks(out.filter((x) => x.prop));
    });
  }, [sel, tab, cons]); // eslint-disable-line react-hooks/exhaustive-deps

  const startNew = () => { setDraft(blank(tab)); setSel(null); setErr(''); };
  const startEdit = () => { if (!cur) return; const r = cur.r; setDraft({ id: r.id, kind: cur.kind, name: r.name, types: cur.kind === 'account' ? (r as Acct).types : [], kinds: cur.kind === 'contact' ? (r as Con).kinds : [], phone: r.phone ?? '', email: r.email ?? '', notes: r.notes ?? '', counties: r.counties, account_id: cur.kind === 'contact' ? (r as Con).account_id ?? '' : '' }); setErr(''); };
  const save = async () => {
    if (!draft) return;
    if (!draft.name.trim()) { setErr('Enter a name.'); return; }
    const base = { name: draft.name.trim(), phone: draft.phone || null, email: draft.email || null, notes: draft.notes || null, counties: draft.counties };
    let res; let newId = draft.id;
    if (draft.kind === 'account') {
      const row = { ...base, types: draft.types };
      if (draft.id) res = await supabase.from('accounts').update(row).eq('id', draft.id); else { res = await supabase.from('accounts').insert(row).select('id').single(); newId = (res.data as { id: string } | null)?.id ?? ''; }
    } else {
      const row = { ...base, kinds: draft.kinds, account_id: draft.account_id || null };
      if (draft.id) res = await supabase.from('contacts').update(row).eq('id', draft.id); else { res = await supabase.from('contacts').insert(row).select('id').single(); newId = (res.data as { id: string } | null)?.id ?? ''; }
    }
    if (res.error) { setErr(res.error.message); return; }
    setDraft(null); setErr(''); await load(); setSel(newId || draft.id);
  };
  const del = async () => {
    if (!cur || !window.confirm(`Delete ${cur.r.name}? Opportunities keep the name they were saved with.`)) return;
    const { error } = await supabase.from(cur.kind === 'account' ? 'accounts' : 'contacts').delete().eq('id', cur.r.id);
    if (error) setErr(error.message); else { setSel(null); await load(); }
  };
  const toggle = (k: 'types' | 'kinds' | 'counties', v: string) => draft && setDraft({ ...draft, [k]: draft[k].includes(v) ? draft[k].filter((x) => x !== v) : [...draft[k], v] });
  const acctName = (id: string | null) => accts.find((a) => a.id === id)?.name ?? '';

  return (
    <div className="stack">
      <div><h1 style={{ margin: 0 }}>CRM</h1><span className="hint">Companies and people we work with, linked to the opportunities they touch.</span></div>
      <div className="row"><button className={'chip' + (tab === 'account' ? ' on' : '')} onClick={() => { setTab('account'); setSel(null); setDraft(null); }}>Accounts ({accts.length})</button>
        <button className={'chip' + (tab === 'contact' ? ' on' : '')} onClick={() => { setTab('contact'); setSel(null); setDraft(null); }}>Contacts ({cons.length})</button>
        <span className="grow" /><button className="btn pri" onClick={startNew}>+ New {tab}</button></div>
      <div style={{ display: 'grid', gridTemplateColumns: '360px minmax(0, 1fr)', gap: 16, alignItems: 'start' }}>
        <div className="card pad stack">
          <input className="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, phone or email" />
          <div className="row"><select value={ft} onChange={(e) => setFt(e.target.value)}><option value="">All types</option>{types.map((t) => <option key={t}>{t}</option>)}</select>
            <select value={fc} onChange={(e) => setFc(e.target.value)}><option value="">All counties</option>{counties.map((t) => <option key={t}>{t}</option>)}</select></div>
          <div className="row"><span className="hint">Owner</span><select value={fo} onChange={(e) => setFo(e.target.value)}><option value="me">My {tab === 'account' ? 'accounts' : 'contacts'}</option><option value="all">Everyone</option>{Object.entries(people).filter(([id]) => id !== profile?.id).map(([id, n]) => <option key={id} value={id}>{n}</option>)}<option value="none">No owner (added before owners)</option></select></div>
          <span className="hint">{list.length} {tab === 'account' ? 'accounts' : 'contacts'}</span>
          <div style={{ maxHeight: 620, overflowY: 'auto' }}>
            {list.map((x) => <div key={x.r.id} onClick={() => { setSel(x.r.id); setDraft(null); setErr(''); }} style={{ padding: '8px 10px', borderRadius: 8, cursor: 'pointer', background: sel === x.r.id ? '#E8EEFB' : undefined }}>
              <b>{x.r.name}</b><div className="hint">{(x.kind === 'account' ? x.r.types : x.r.kinds).join(', ') || '—'}{x.kind === 'contact' && acctName(x.r.account_id) ? ' · ' + acctName(x.r.account_id) : ''}</div></div>)}
            {!list.length && <p className="hint">Nothing matches.</p>}
          </div>
        </div>
        <div className="card pad stack">
          {err && <p className="err">{err}</p>}
          {draft ? <>
            <b>{draft.id ? 'Edit' : 'New'} {draft.kind}</b>
            <div style={{ display: 'grid', gridTemplateColumns: draft.kind === 'contact' ? '1fr 1fr' : '1fr', gap: 12 }}>
              <label>Name<input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></label>
              {draft.kind === 'contact' && <label>Account<select value={draft.account_id} onChange={(e) => setDraft({ ...draft, account_id: e.target.value })}><option value="">— none —</option>{accts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>}
              <label>Phone<input value={draft.phone} onChange={(e) => setDraft({ ...draft, phone: e.target.value })} /></label>
              <label>Email<input value={draft.email} onChange={(e) => setDraft({ ...draft, email: e.target.value })} /></label></div>
            <div><div className="hint">Type (select all that apply)</div><div className="row wrap">{types.map((t) => { const on = (draft.kind === 'account' ? draft.types : draft.kinds).includes(t); return <button key={t} className={'chip' + (on ? ' on' : '')} onClick={() => toggle(draft.kind === 'account' ? 'types' : 'kinds', t)}>{t}</button>; })}</div></div>
            <div><div className="hint">{draft.kind === 'account' ? 'Counties served' : 'County'}</div><div className="row wrap">{counties.map((t) => <button key={t} className={'chip' + (draft.counties.includes(t) ? ' on' : '')} onClick={() => toggle('counties', t)}>{t}</button>)}</div></div>
            <label>Quick note<textarea rows={3} value={draft.notes} onChange={(e) => setDraft({ ...draft, notes: e.target.value })} /></label>
            <div className="row"><button className="btn pri" onClick={() => void save()}>Save</button><button className="btn" onClick={() => setDraft(null)}>Cancel</button></div>
          </> : cur ? <>
            <div className="row"><span className="tag">{cur.kind === 'account' ? 'Account' : 'Contact'}</span><h2 style={{ margin: 0 }}>{cur.r.name}</h2><span className="grow" /><button className="btn" onClick={() => void del()}>Delete</button><button className="btn pri" onClick={startEdit}>Edit</button></div>
            <div className="row wrap">{(cur.kind === 'account' ? cur.r.types : cur.r.kinds).map((t) => <span key={t} className="tag">{t}</span>)}</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 14 }}>
              <div><div className="hint">Phone</div><b>{cur.r.phone || '—'}</b></div><div><div className="hint">Email</div><b>{cur.r.email || '—'}</b></div>
              <div><div className="hint">{cur.kind === 'account' ? 'Counties served' : 'County'}</div><b>{cur.r.counties.join(', ') || '—'}</b></div>
              {cur.kind === 'contact' && <div><div className="hint">Account</div><b>{acctName(cur.r.account_id) || '—'}</b></div>}</div>
            {cur.r.notes && <div><div className="hint">Quick note</div><p style={{ margin: '4px 0' }}>{cur.r.notes}</p></div>}
            <span className="hint">Owner: {cur.r.created_by ? people[cur.r.created_by] ?? 'Unknown' : 'None'} · Created {new Date(cur.r.created_at).toLocaleDateString()}</span>
            {cur.kind === 'account' && <div className="stack"><div className="row"><b>Contacts</b><span className="tag">{cons.filter((c) => c.account_id === cur.r.id).length}</span></div>
              {cons.filter((c) => c.account_id === cur.r.id).map((c) => <div key={c.id} className="row" style={{ cursor: 'pointer' }} onClick={() => { setTab('contact'); setSel(c.id); }}><b>{c.name}</b><span className="hint">{c.kinds.join(', ')}</span><span className="grow" /><span>{c.phone}</span><span>{c.email}</span></div>)}
              {!cons.some((c) => c.account_id === cur.r.id) && <span className="hint">No contacts linked yet. Add a contact and choose this account.</span>}</div>}
            <div className="stack"><div className="row"><b>Opportunities</b><span className="tag">{links.length}</span></div>
              {links.length > 0 && <table className="grid"><thead><tr><th>Property</th><th>Opportunity</th><th>Stage</th><th>Role</th>{cur.kind === 'account' && <th>Contact</th>}</tr></thead><tbody>
                {links.map((l, i) => <tr key={i}><td>{l.prop ? <Link to={`/properties/${l.prop.id}`}><b>{l.prop.street}</b>, {l.prop.city}</Link> : '—'}</td><td>{l.label}</td><td>{l.status}</td><td>{l.role}</td>{cur.kind === 'account' && <td>{cons.find((c) => c.id === l.contact_id)?.name ?? ''}</td>}</tr>)}</tbody></table>}
              {!links.length && <span className="hint">Not linked to any opportunity yet. Choosing this record on a property, offer, listing or rehab links it.</span>}</div>
          </> : <p className="hint">Pick a record on the left, or add a new one.</p>}
        </div>
      </div>
      <p className="hint">Reports (rehab vendor bid vs actual, agent track record) arrive once there is enough rehab and listing data to report on.</p>
    </div>);
}
