import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import { displayName } from '../lib/types';
import './crm.css';

interface Rating { id: string; account_id: string | null; contact_id: string | null; stars: number; note: string | null; created_by: string | null; created_at: string }
interface Touch { id: string; kind: string; body: string; created_by: string | null; created_at: string }
const fixUrl = (u: string | null) => { const t = (u ?? '').trim(); return !t ? '' : /^https?:\/\//i.test(t) ? t : 'https://' + t; };
const mdy = (d: string) => new Date(d).toLocaleDateString('en-US', { month: '2-digit', day: '2-digit', year: 'numeric' });
function Stars({ n, set }: { n: number; set?: (v: number) => void }) {
  return set ? <span>{[1, 2, 3, 4, 5].map((i) => <button key={i} type="button" aria-label={i + ' star'} className={'star' + (i <= n ? ' on' : '')} onClick={() => set(i === n ? 0 : i)}>★</button>)}</span>
    : <span className="stars">{'★'.repeat(Math.round(n))}<i>{'★'.repeat(5 - Math.round(n))}</i></span>;
}

interface Acct { default_agent_contact_id: string | null; id: string; name: string; types: string[]; phone: string | null; email: string | null; notes: string | null; counties: string[]; created_at: string; created_by: string | null; website: string | null; linkedin: string | null; facebook: string | null; instagram: string | null }
interface Con { id: string; name: string; kinds: string[]; phone: string | null; email: string | null; notes: string | null; counties: string[]; account_id: string | null; created_at: string; created_by: string | null; website: string | null; linkedin: string | null; facebook: string | null; instagram: string | null }
interface Link2 { role: string; prop: { id: string; street: string; city: string } | null; label: string; status: string; contact_id: string | null }
type Rec = { kind: 'account'; r: Acct } | { kind: 'contact'; r: Con };
const blank = (kind: 'account' | 'contact') => ({ id: '', name: '', types: [] as string[], kinds: [] as string[], phone: '', email: '', notes: '', counties: [] as string[], account_id: '', kind, website: '', linkedin: '', facebook: '', instagram: '', owner: '', default_agent: '' });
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
  const [linkQ, setLinkQ] = useState(''); const [linkOpen, setLinkOpen] = useState(false);
  const [allRatings, setAllRatings] = useState<Rating[]>([]); const [touches, setTouches] = useState<Touch[]>([]);
  const [rStars, setRStars] = useState(0); const [rNote, setRNote] = useState(''); const [tKind, setTKind] = useState('Note'); const [tBody, setTBody] = useState('');

  const load = useCallback(async () => {
    const [a, c, t, k] = await Promise.all([
      supabase.from('accounts').select('*').order('name'), supabase.from('contacts').select('*').order('name'),
      supabase.from('list_items').select('value').eq('kind', 'account_type').order('sort'), supabase.from('list_items').select('value').eq('kind', 'county').order('sort')]);
    void supabase.from('profiles').select('id,email,full_name').then(({ data }) => { const m: Record<string, string> = {}; (data ?? []).forEach((x) => { m[x.id as string] = displayName(x); }); setPeople(m); });
    void supabase.from('crm_ratings').select('*').order('created_at', { ascending: false }).then(({ data }) => setAllRatings((data ?? []) as Rating[]));
    setAccts((a.data ?? []) as Acct[]); setCons((c.data ?? []) as Con[]);
    setTypes((t.data ?? []).map((x) => x.value as string)); setCounties((k.data ?? []).map((x) => x.value as string));
  }, []);
  useEffect(() => { void load(); }, [load]);

  const list: Rec[] = useMemo(() => {
    const term = q.trim().toLowerCase();
    const rows: Rec[] = tab === 'account' ? accts.map((r) => ({ kind: 'account' as const, r })) : cons.map((r) => ({ kind: 'contact' as const, r }));
    return rows.filter((x) => {
      const tt = x.kind === 'account' ? x.r.types : x.r.kinds;
      const ow = fo === 'all' || (fo === 'me' ? (!x.r.created_by || x.r.created_by === profile?.id) : fo === 'none' ? !x.r.created_by : x.r.created_by === fo);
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

  const loadTouches = useCallback(async (kind: 'account' | 'contact', id: string) => {
    const { data } = await supabase.from('crm_touchpoints').select('id,kind,body,created_by,created_at').eq(kind === 'account' ? 'account_id' : 'contact_id', id).order('created_at', { ascending: false });
    setTouches((data ?? []) as Touch[]);
  }, []);
  useEffect(() => { setTouches([]); setRStars(0); setRNote(''); setTBody(''); if (cur) void loadTouches(cur.kind, cur.r.id); }, [sel, tab]); // eslint-disable-line react-hooks/exhaustive-deps
  const ratingsFor = (kind: 'account' | 'contact', id: string) => allRatings.filter((x) => (kind === 'account' ? x.account_id : x.contact_id) === id);
  const avg = (rs: Rating[]) => rs.length ? rs.reduce((t, x) => t + x.stars, 0) / rs.length : 0;
  const addRating = async () => {
    if (!cur || !rStars) return;
    const { error } = await supabase.from('crm_ratings').insert({ [cur.kind === 'account' ? 'account_id' : 'contact_id']: cur.r.id, stars: rStars, note: rNote.trim() || null });
    if (error) { setErr(error.message); return; }
    setRStars(0); setRNote(''); setErr(''); await load();
  };
  const delRating = async (id: string) => { if (!window.confirm('Remove this rating?')) return; const { error } = await supabase.from('crm_ratings').delete().eq('id', id); if (error) setErr(error.message); else await load(); };
  const addTouch = async () => {
    if (!cur || !tBody.trim()) return;
    const { error } = await supabase.from('crm_touchpoints').insert({ [cur.kind === 'account' ? 'account_id' : 'contact_id']: cur.r.id, kind: tKind, body: tBody.trim() });
    if (error) { setErr(error.message); return; }
    setTBody(''); setErr(''); await loadTouches(cur.kind, cur.r.id);
  };

  const startNew = () => { setDraft(blank(tab)); setSel(null); setErr(''); };
  const startEdit = () => {
    if (!cur) return; const r = cur.r;
    setDraft({ id: r.id, kind: cur.kind, name: r.name, types: cur.kind === 'account' ? (r as Acct).types : [], kinds: cur.kind === 'contact' ? (r as Con).kinds : [], phone: r.phone ?? '', email: r.email ?? '', notes: r.notes ?? '', counties: r.counties,
      account_id: cur.kind === 'contact' ? (r as Con).account_id ?? '' : '', website: r.website ?? '', linkedin: r.linkedin ?? '', facebook: r.facebook ?? '', instagram: r.instagram ?? '', owner: r.created_by ?? '', default_agent: cur.kind === 'account' ? (r as Acct).default_agent_contact_id ?? '' : '' }); setErr('');
  };
  const save = async () => {
    if (!draft) return;
    if (!draft.name.trim()) { setErr('Enter a name.'); return; }
    const base = { name: draft.name.trim(), phone: draft.phone || null, email: draft.email || null, notes: draft.notes || null, counties: draft.counties,
      website: draft.website.trim() || null, linkedin: draft.linkedin.trim() || null, facebook: draft.facebook.trim() || null, instagram: draft.instagram.trim() || null, ...(draft.id ? { created_by: draft.owner || null } : draft.owner ? { created_by: draft.owner } : {}) };
    let res; let newId = draft.id;
    if (draft.kind === 'account') {
      const row = { ...base, types: draft.types, default_agent_contact_id: draft.default_agent || null };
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
  // link or unlink a contact to an account at any time (an account can have any number of contacts)
  const linkTo = async (contactId: string, acctId: string | null) => { const { error } = await supabase.from('contacts').update({ account_id: acctId }).eq('id', contactId); if (error) setErr(error.message); else { setErr(''); await load(); } };
  // a contact who is also a company: create the account from the contact's details, link the contact to it and open the account to add the rest of the team
  const makeAccount = async (c: Con) => {
    const { data, error } = await supabase.from('accounts').insert({ name: c.name, phone: c.phone, email: c.email, website: c.website || null, counties: c.counties, types: [] }).select('id').single();
    if (error || !data) { setErr(error?.message ?? 'Could not create the account'); return; }
    await supabase.from('contacts').update({ account_id: (data as { id: string }).id }).eq('id', c.id);
    setErr(''); await load(); setTab('account'); setSel((data as { id: string }).id); setLinkOpen(true); setLinkQ('');
  };
  const acctName = (id: string | null) => accts.find((a) => a.id === id)?.name ?? '';
  const who = (id: string | null) => (id ? people[id] ?? '' : '');
  const D = (k: keyof Draft, l: string, ph?: string) => draft && <label>{l}<input placeholder={ph} value={String(draft[k])} onChange={(e) => setDraft({ ...draft, [k]: e.target.value })} /></label>;
  const linkChips = (r: Acct | Con) => [['Website', r.website], ['LinkedIn', r.linkedin], ['Facebook', r.facebook], ['Instagram', r.instagram]].filter(([, u]) => u).map(([l, u]) => <a key={l} href={fixUrl(u)} target="_blank" rel="noopener noreferrer">{l} ↗</a>);

  return (
    <div className="stack crm">
      <div className="row wrap"><div><h1 style={{ margin: 0 }}>CRM</h1><span className="hint">Companies and people we work with, linked to the opportunities they touch.</span></div><span className="grow" /><button className="btn pri" onClick={startNew}>+ New {tab}</button></div>
      <div className="row"><button className={'chip' + (tab === 'account' ? ' on' : '')} onClick={() => { setTab('account'); setSel(null); setDraft(null); }}>Accounts ({accts.length})</button>
        <button className={'chip' + (tab === 'contact' ? ' on' : '')} onClick={() => { setTab('contact'); setSel(null); setDraft(null); }}>Contacts ({cons.length})</button></div>
      <div className="layout">
        <div className="side">
          <input className="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, phone or email" />
          <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: 8 }}><select value={ft} onChange={(e) => setFt(e.target.value)}><option value="">All types</option>{types.map((t) => <option key={t}>{t}</option>)}</select>
            <select value={fc} onChange={(e) => setFc(e.target.value)}><option value="">All counties</option>{counties.map((t) => <option key={t}>{t}</option>)}</select></div>
          <select value={fo} onChange={(e) => setFo(e.target.value)}><option value="me">Owner: Mine and unassigned</option><option value="all">Owner: Everyone</option><option value="none">Owner: Unassigned only</option>{Object.entries(people).filter(([id]) => id !== profile?.id).map(([id, n]) => <option key={id} value={id}>Owner: {n}</option>)}</select>
          <span className="hint">{list.length} {tab === 'account' ? 'accounts' : 'contacts'}</span>
          <div className="stack" style={{ maxHeight: 640, overflowY: 'auto', gap: 8 }}>
            {list.map((x) => { const rs = ratingsFor(x.kind, x.r.id); return <div key={x.r.id} className={'li' + (sel === x.r.id ? ' on' : '')} onClick={() => { setSel(x.r.id); setDraft(null); setErr(''); }}>
              <div><b>{x.r.name}</b><div className="sub">{(x.kind === 'account' ? x.r.types : x.r.kinds).join(', ') || '—'}{x.kind === 'contact' && acctName(x.r.account_id) ? ' · ' + acctName(x.r.account_id) : ''}</div></div>
              {rs.length > 0 && <span title={`${avg(rs).toFixed(1)} average from ${rs.length} rating${rs.length > 1 ? 's' : ''}`} style={{ whiteSpace: 'nowrap', fontSize: 13, fontWeight: 600 }}><span style={{ color: '#F5A400' }}>★</span> {avg(rs).toFixed(1)}</span>}</div>; })}
            {!list.length && <p className="hint">Nothing matches.</p>}
          </div>
        </div>
        <div className="main">
          {err && <p className="err" style={{ margin: 0 }}>{err}</p>}
          {draft ? <>
            <h2 style={{ margin: 0, fontSize: 18 }}>{draft.id ? 'Edit' : 'New'} {draft.kind}</h2>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
              {D('name', 'Name')}
              {draft.kind === 'contact' && <label>Account<select value={draft.account_id} onChange={(e) => setDraft({ ...draft, account_id: e.target.value })}><option value="">— none —</option>{accts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>}
              {D('phone', 'Phone')}{D('email', 'Email')}
              <label>Owner<select value={draft.owner} onChange={(e) => setDraft({ ...draft, owner: e.target.value })}><option value="">None</option>{Object.entries(people).map(([id, n]) => <option key={id} value={id}>{n}</option>)}</select></label>
              {draft.kind === 'account' && draft.id && <label>Default agent<select value={draft.default_agent} onChange={(e) => setDraft({ ...draft, default_agent: e.target.value })}><option value="">— none —</option>{cons.filter((c) => c.account_id === draft.id).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select><span className="hint">Used when this company is a listing company. Add more agents as contacts under this account.</span></label>}</div>
            <div><div className="hint">Type (select all that apply)</div><div className="row wrap">{types.map((t) => { const on = (draft.kind === 'account' ? draft.types : draft.kinds).includes(t); return <button key={t} className={'chip' + (on ? ' on' : '')} onClick={() => toggle(draft.kind === 'account' ? 'types' : 'kinds', t)}>{t}</button>; })}</div></div>
            <div><div className="hint">{draft.kind === 'account' ? 'Counties served' : 'County'}</div><div className="row wrap">{counties.map((t) => <button key={t} className={'chip' + (draft.counties.includes(t) ? ' on' : '')} onClick={() => toggle('counties', t)}>{t}</button>)}</div></div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>{D('website', 'Website', 'www.example.com')}{D('linkedin', 'LinkedIn', 'linkedin.com/in/…')}{D('facebook', 'Facebook', 'facebook.com/…')}{D('instagram', 'Instagram', 'instagram.com/…')}</div>
            <label>Quick note<textarea rows={3} value={draft.notes} onChange={(e) => setDraft({ ...draft, notes: e.target.value })} /></label>
            <div className="row"><button className="btn pri" onClick={() => void save()}>Save</button><button className="btn" onClick={() => setDraft(null)}>Cancel</button></div>
          </> : cur ? <>
            <div className="hd"><div className="stack" style={{ gap: 8, flex: 1, minWidth: 0 }}>
              <h2>{cur.kind === 'account' ? 'Account' : 'Contact'}: {cur.r.name}</h2>
              <div className="chips">{(cur.kind === 'account' ? cur.r.types : cur.r.kinds).map((t) => <span key={t} className="pill">{t}</span>)}{cur.r.counties.map((t) => <span key={t} className="pill">{t}</span>)}
                <span className="hint">Owner: {who(cur.r.created_by) || 'None'} <button className="link" onClick={startEdit}>(Assign)</button></span></div>
              {linkChips(cur.r).length > 0 && <div className="links">{linkChips(cur.r)}</div>}</div>
              <button className="btn" onClick={() => void del()}>Delete</button><button className="btn pri" onClick={startEdit}>Edit</button></div>
            <div className="facts">
              <div><div className="k">Phone</div><div className="v">{cur.r.phone ? <a href={'tel:' + cur.r.phone}>{cur.r.phone}</a> : '—'}</div></div>
              <div><div className="k">Email</div><div className="v">{cur.r.email ? <a href={'mailto:' + cur.r.email}>{cur.r.email}</a> : <button className="link" onClick={startEdit}>Add email</button>}</div></div>
              {cur.kind === 'account' && <div><div className="k">Default agent</div><div className="v">{cons.find((c) => c.id === (cur.r as Acct).default_agent_contact_id)?.name ?? '—'}</div></div>}
              {cur.kind === 'contact' && <div><div className="k">Account</div><div className="v"><select value={cur.r.account_id ?? ''} onChange={(e) => void linkTo(cur.r.id, e.target.value || null)} style={{ maxWidth: 220 }}><option value="">— none —</option>{accts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>{!accts.some((a) => a.name.trim().toLowerCase() === cur.r.name.trim().toLowerCase()) && <div><button className="link" onClick={() => void makeAccount(cur.r as Con)}>Also make {cur.r.name} an account</button></div>}</div></div>}
              <div style={{ gridColumn: 'span 2' }}><div className="k">Quick note</div><div className="v" style={{ fontWeight: 500 }}>{cur.r.notes || '—'}</div></div></div>
            {cur.kind === 'account' && <div className="stack"><div className="row wrap" style={{ gap: 10 }}><h3 style={{ margin: 0 }}>Contacts <span>({cons.filter((c) => c.account_id === cur.r.id).length})</span></h3><span className="grow" /><button className="bt" onClick={() => setLinkOpen(!linkOpen)}>{linkOpen ? 'Done linking' : '+ Link existing contacts'}</button><button className="bt" onClick={() => { setTab('contact'); setDraft({ ...blank('contact'), account_id: cur.r.id }); setSel(null); }}>+ New contact</button></div>
              {linkOpen && <div className="card pad stack" style={{ gap: 6 }}><input placeholder="Search contacts by name, phone or email" value={linkQ} onChange={(e) => setLinkQ(e.target.value)} autoFocus />
                {(() => { const t = linkQ.trim().toLowerCase(); const list = cons.filter((c) => c.account_id !== cur.r.id && (!t || `${c.name} ${c.phone ?? ''} ${c.email ?? ''}`.toLowerCase().includes(t))).slice(0, 12);
                  return list.length ? list.map((c) => <div key={c.id} className="row" style={{ display: 'flex', alignItems: 'center', gap: 8 }}><b>{c.name}</b><span className="hint">{c.phone ?? ''}{c.account_id ? ' · now at ' + acctName(c.account_id) : ' · no account'}</span><span className="grow" style={{ flex: 1 }} /><button className="bt pri" onClick={() => void linkTo(c.id, cur.r.id)}>{c.account_id ? 'Move here' : 'Link'}</button></div>) : <span className="hint">No matching contacts. Use + New contact to add one to this account.</span>; })()}</div>}
              {cons.filter((c) => c.account_id === cur.r.id).map((c) => <div key={c.id} className="ccard" onClick={() => { setTab('contact'); setSel(c.id); }}>
                <div className="row wrap"><b>{c.name}</b>{c.kinds.map((k) => <span key={k} className="pill">{k}</span>)}</div><span>{c.phone}</span>
                <div className="acts" onClick={(e) => e.stopPropagation()}>{c.phone && <a href={'tel:' + c.phone}>📞 Call</a>}{c.email && <a href={'mailto:' + c.email}>✉ Email</a>}<a style={{ cursor: 'pointer' }} onClick={() => void linkTo(c.id, null)}>Unlink</a></div></div>)}
              {!cons.some((c) => c.account_id === cur.r.id) && <span className="hint">No contacts linked yet. Use Link existing contacts or add a new one.</span>}</div>}
            <div className="stack"><h3>Opportunities <span>({links.length})</span></h3>
              {links.length > 0 && <table className="grid"><thead><tr><th>Property</th><th>Opportunity</th><th>Stage</th><th>Role</th>{cur.kind === 'account' && <th>Contact</th>}</tr></thead><tbody>
                {links.map((l, i) => <tr key={i}><td>{l.prop ? <Link to={`/properties/${l.prop.id}`}><b>{l.prop.street}</b>, {l.prop.city}</Link> : '—'}</td><td>{l.label}</td><td><span className="pill">{l.status}</span></td><td>{l.role}</td>{cur.kind === 'account' && <td>{cons.find((c) => c.id === l.contact_id)?.name ?? ''}</td>}</tr>)}</tbody></table>}
              {!links.length && <span className="hint">Not linked to any opportunity yet. Choosing this record on a property, offer, listing or rehab links it.</span>}</div>
            {(() => { const rs = ratingsFor(cur.kind, cur.r.id); return <div className="stack"><h3>Rating {rs.length > 0 && <span>· {avg(rs).toFixed(1)} average from {rs.length}</span>}</h3>
              <div className="row wrap"><Stars n={rStars} set={setRStars} /><input style={{ flex: 1, minWidth: 200 }} placeholder="How did they do? (optional note)" value={rNote} onChange={(e) => setRNote(e.target.value)} /><button className="btn pri" disabled={!rStars} onClick={() => void addRating()}>Add rating</button></div>
              {rs.map((x) => <div key={x.id} className="rate"><Stars n={x.stars} /><span style={{ flex: 1, minWidth: 160 }}>{x.note || <span className="hint">No note</span>}</span><span className="hint">{mdy(x.created_at)}{who(x.created_by) ? ' · ' + who(x.created_by) : ''}</span><button className="link" onClick={() => void delRating(x.id)}>Remove</button></div>)}
              {!rs.length && <span className="hint">No ratings yet. Rate this {cur.kind === 'account' ? 'account' : 'contact'} so everyone can see who works well for us.</span>}</div>; })()}
            <div className="stack"><h3>Recent activity &amp; notes</h3>
              <div className="row"><select value={tKind} onChange={(e) => setTKind(e.target.value)}>{['Note', 'Call', 'Email', 'Text', 'Meeting'].map((k) => <option key={k}>{k}</option>)}</select>
                <input style={{ flex: 1 }} placeholder="Log a call or quick note" value={tBody} onChange={(e) => setTBody(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') void addTouch(); }} /><button className="btn pri" disabled={!tBody.trim()} onClick={() => void addTouch()}>Post</button></div>
              <div className="tl">{touches.map((t) => <div key={t.id} className="it"><span className="dot" /><span><b>{mdy(t.created_at)}</b> · <span className="pill">{t.kind}</span> {t.body}{who(t.created_by) ? <span className="hint"> — {who(t.created_by)}</span> : null}</span></div>)}
                <div className="it"><span className="dot" /><span className="hint">{mdy(cur.r.created_at)} · Created {cur.kind}</span></div></div></div>
          </> : <p className="hint">Pick a record on the left, or add a new one.</p>}
        </div>
      </div>
      <p className="hint">Reports (rehab vendor bid vs actual, agent track record) arrive once there is enough rehab and listing data to report on.</p>
    </div>);
}
