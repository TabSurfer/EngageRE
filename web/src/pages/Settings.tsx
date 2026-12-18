import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import { displayName } from '../lib/types';

type Tab = 'team' | 'investors' | 'lists';
interface Item { id: string; kind: string; value: string; sort: number; locked: boolean }
interface Member { id: string; email: string | null; full_name: string | null; role: string; status: string; counties: string[] }
interface Invite { email: string; full_name: string | null; role: string; counties: string[] }
interface Investor { id: string; name: string; kind: string }
interface Link { investor_id: string; profile_id: string }

const LISTS: { kind: string; title: string; note: string }[] = [
  { kind: 'county', title: 'County', note: 'The one list of counties. Used on every page that filters or tags by county, on the property County, on Team counties, and on CRM contacts and accounts.' },
  { kind: 'lost_reason', title: 'Lost reasons', note: 'Choices when an opportunity ends without a purchase. Feeds the Lost report.' },
  { kind: 'repair_category', title: 'Repair categories', note: 'Used on repair requests on the Rehab page.' },
  { kind: 'document_type', title: 'Document types', note: 'Used on the Documents tab, the Listing page and the Quick links. Photo link is required and cannot be removed.' },
  { kind: 'account_type', title: 'Account types', note: 'Used on CRM accounts and the account picker in New opportunity.' },
  { kind: 'sale_place', title: 'NTS sale places', note: 'Where trustee sales are held, by county. Type each as County | Place, for example Riverside | the address or site name. The New NTS pop-up lists the places for the property\'s county.' },
  { kind: 'lead_source', title: 'Lead sources', note: 'Where an opportunity came from. Picked in New opportunity and used in the source reports.' }
];
const ROLES = [['manager', 'Manager'], ['listing_agent', 'Listing agent'], ['rehab_manager', 'Rehab manager']];

export default function Settings() {
  const { profile } = useAuth();
  const [tab, setTab] = useState<Tab>('team');
  if (profile?.role !== 'manager') return <div className="card pad"><h2>Settings</h2><p>Only a Manager can change users and settings.</p></div>;
  return (
    <div className="stack">
      <div><h1>Users and settings</h1><span className="hint">Who can log in, and the lists used in dropdowns across the app.</span></div>
      <div className="row">{([['team', 'Team'], ['investors', 'Investors'], ['lists', 'Lists']] as [Tab, string][]).map(([k, l]) =>
        <button key={k} className={'chip' + (tab === k ? ' on' : '')} onClick={() => setTab(k)}>{l}</button>)}</div>
      {tab === 'team' && <Team />}
      {tab === 'investors' && <Investors />}
      {tab === 'lists' && <Lists />}
    </div>
  );
}

function useCounties(): string[] {
  const [c, setC] = useState<string[]>([]);
  useEffect(() => { void supabase.from('list_items').select('value').eq('kind', 'county').order('sort').then(({ data }) => setC((data ?? []).map((x) => x.value as string))); }, []);
  return c;
}

function CountyPick({ value, onChange, counties }: { value: string[]; onChange: (v: string[]) => void; counties: string[] }) {
  const all = value.includes('All counties');
  return (
    <div className="row wrap">
      {value.map((v) => <span key={v} className="tag">{v} <button className="link" aria-label={`Remove ${v}`} onClick={() => onChange(value.filter((x) => x !== v))}>×</button></span>)}
      {!all && <select value="" onChange={(e) => { const v = e.target.value; if (v) onChange(v === 'All counties' ? ['All counties'] : value.concat(v)); }}>
        <option value="">+ County</option><option value="All counties">All counties</option>
        {counties.filter((c) => !value.includes(c)).map((c) => <option key={c} value={c}>{c}</option>)}
      </select>}
    </div>
  );
}

function Team() {
  const [members, setMembers] = useState<Member[]>([]);
  const [invites, setInvites] = useState<Invite[]>([]);
  const [err, setErr] = useState('');
  const [f, setF] = useState({ email: '', name: '', role: 'listing_agent' });
  const counties = useCounties();
  const load = useCallback(async () => {
    const [m, i] = await Promise.all([supabase.from('profiles').select('id,email,full_name,role,status,counties').order('created_at'), supabase.from('invites').select('email,full_name,role,counties').order('created_at')]);
    if (m.error) setErr(m.error.message); else setMembers((m.data ?? []) as Member[]);
    if (i.error) setErr(i.error.message); else setInvites((i.data ?? []) as Invite[]);
  }, []);
  useEffect(() => { void load(); }, [load]);
  const upd = async (id: string, patch: Partial<Member>) => { const { error } = await supabase.from('profiles').update(patch).eq('id', id); setErr(error ? error.message : ''); void load(); };
  const updInv = async (email: string, patch: Partial<Invite>) => { const { error } = await supabase.from('invites').update(patch).eq('email', email); setErr(error ? error.message : ''); void load(); };
  async function addInvite() {
    const email = f.email.trim().toLowerCase();
    if (!email.includes('@')) { setErr('Enter a valid email.'); return; }
    const { error } = await supabase.from('invites').insert({ email, full_name: f.name.trim() || null, role: f.role, counties: [] });
    setErr(error ? error.message : ''); if (!error) setF({ email: '', name: '', role: f.role }); void load();
  }
  return (
    <div className="stack">
      {err && <p className="err">{err}</p>}
      <table className="grid">
        <thead><tr><th>Name</th><th>Email</th><th>Access</th><th>Counties</th><th>Status</th><th></th></tr></thead>
        <tbody>{members.map((m) => (
          <tr key={m.id}><td><input defaultValue={m.full_name ?? ''} placeholder="Full name" onBlur={(e) => { if (e.target.value.trim() !== (m.full_name ?? '')) void upd(m.id, { full_name: e.target.value.trim() || null }); }} /></td><td>{m.email}</td>
            <td><select value={m.role} onChange={(e) => void upd(m.id, { role: e.target.value })}>{ROLES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></td>
            <td><CountyPick value={m.counties} counties={counties} onChange={(v) => void upd(m.id, { counties: v })} /></td>
            <td><span className={'tag' + (m.status === 'active' ? ' st-purchased' : '')}>{m.status}</span></td>
            <td>{m.status === 'active'
              ? <button className="btn" onClick={() => void upd(m.id, { status: 'deactivated' })}>Deactivate</button>
              : <button className="btn pri" onClick={() => void upd(m.id, { status: 'active' })}>Activate</button>}</td></tr>
        ))}</tbody>
      </table>
      <div className="card pad stack">
        <b>Invite a tester</b>
        <span className="hint">Add their email and access level here first. When they sign up with that email they are activated automatically with this access.</span>
        <div className="row wrap">
          <input style={{ maxWidth: 220 }} placeholder="Full name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
          <input style={{ maxWidth: 280 }} placeholder="name@example.com" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
          <select value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })}>{ROLES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
          <button className="btn pri" onClick={() => void addInvite()}>Add invite</button>
        </div>
        {invites.length > 0 && <table className="grid"><thead><tr><th>Name</th><th>Invited email</th><th>Access</th><th>Counties</th><th></th></tr></thead><tbody>{invites.map((i) => (
          <tr key={i.email}><td>{i.full_name}</td><td>{i.email}</td><td>{ROLES.find((r) => r[0] === i.role)?.[1]}</td>
            <td><CountyPick value={i.counties} counties={counties} onChange={(v) => void updInv(i.email, { counties: v })} /></td>
            <td><button className="btn" onClick={async () => { await supabase.from('invites').delete().eq('email', i.email); void load(); }}>Remove</button></td></tr>
        ))}</tbody></table>}
      </div>
    </div>
  );
}

function Investors() {
  const [inv, setInv] = useState<Investor[]>([]);
  const [links, setLinks] = useState<Link[]>([]);
  const [people, setPeople] = useState<Member[]>([]);
  const [err, setErr] = useState('');
  const [f, setF] = useState({ name: '', kind: 'Entity' });
  const load = useCallback(async () => {
    const [a, b, c] = await Promise.all([supabase.from('investors').select('id,name,kind').order('name'), supabase.from('investor_members').select('investor_id,profile_id'), supabase.from('profiles').select('id,email,role,status,counties')]);
    const e = a.error ?? b.error ?? c.error; setErr(e ? e.message : '');
    setInv((a.data ?? []) as Investor[]); setLinks((b.data ?? []) as Link[]); setPeople((c.data ?? []) as Member[]);
  }, []);
  useEffect(() => { void load(); }, [load]);
  async function add() {
    if (!f.name.trim()) { setErr('Enter a name.'); return; }
    const { error } = await supabase.from('investors').insert({ name: f.name.trim(), kind: f.kind });
    setErr(error ? error.message : ''); if (!error) setF({ ...f, name: '' }); void load();
  }
  async function addMember(investor_id: string, profile_id: string) { if (!profile_id) return; const { error } = await supabase.from('investor_members').insert({ investor_id, profile_id }); setErr(error ? error.message : ''); void load(); }
  async function rmMember(investor_id: string, profile_id: string) { await supabase.from('investor_members').delete().eq('investor_id', investor_id).eq('profile_id', profile_id); void load(); }
  const email = (id: string) => { const p = people.find((x) => x.id === id); return p ? displayName(p) : id; };
  return (
    <div className="stack">
      {err && <p className="err">{err}</p>}
      <span className="hint">The investor list used in Section 7 of an opportunity. Members can see the opportunities of the investors they belong to.</span>
      <table className="grid"><thead><tr><th>Investor</th><th>Kind</th><th>Members</th><th></th></tr></thead><tbody>{inv.map((i) => {
        const mine = links.filter((l) => l.investor_id === i.id);
        return (<tr key={i.id}><td><b>{i.name}</b></td><td>{i.kind}</td>
          <td><div className="row wrap">{mine.map((l) => <span key={l.profile_id} className="tag">{email(l.profile_id)} <button className="link" onClick={() => void rmMember(i.id, l.profile_id)}>×</button></span>)}
            <select value="" onChange={(e) => void addMember(i.id, e.target.value)}><option value="">+ Member</option>{people.filter((p) => !mine.some((l) => l.profile_id === p.id)).map((p) => <option key={p.id} value={p.id}>{displayName(p)}</option>)}</select></div></td>
          <td><button className="btn" onClick={async () => { const { error } = await supabase.from('investors').delete().eq('id', i.id); setErr(error ? error.message : ''); void load(); }}>Remove</button></td></tr>);
      })}{!inv.length && <tr><td colSpan={4} className="hint">No investors yet.</td></tr>}</tbody></table>
      <div className="card pad row wrap">
        <input style={{ maxWidth: 300 }} placeholder="Investor name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
        <select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}><option>Entity</option><option>Person</option></select>
        <button className="btn pri" onClick={() => void add()}>Add investor</button>
      </div>
    </div>
  );
}

function Lists() {
  const [items, setItems] = useState<Item[]>([]);
  const [err, setErr] = useState('');
  const [draft, setDraft] = useState<Record<string, string>>({});
  const load = useCallback(async () => {
    const { data, error } = await supabase.from('list_items').select('id,kind,value,sort,locked').order('sort');
    setErr(error ? error.message : ''); setItems((data ?? []) as Item[]);
  }, []);
  useEffect(() => { void load(); }, [load]);
  async function add(kind: string) {
    const v = (draft[kind] ?? '').trim(); if (!v) return;
    if (items.some((i) => i.kind === kind && i.value.toLowerCase() === v.toLowerCase())) { setErr(`"${v}" is already in the list.`); return; }
    const sort = Math.max(0, ...items.filter((i) => i.kind === kind).map((i) => i.sort)) + 1;
    const { error } = await supabase.from('list_items').insert({ kind, value: v, sort });
    setErr(error ? error.message : ''); if (!error) setDraft({ ...draft, [kind]: '' }); void load();
  }
  async function del(i: Item) {
    const { error } = await supabase.from('list_items').delete().eq('id', i.id);
    setErr(error ? error.message : ''); void load();
  }
  return (
    <div className="stack">
      {err && <p className="err">{err}</p>}
      <div className="listsgrid">{LISTS.map((L) => (
        <div key={L.kind} className="card pad stack">
          <b>{L.title}</b><span className="hint">{L.note}</span>
          <div className="row wrap">{items.filter((i) => i.kind === L.kind).map((i) =>
            <span key={i.id} className="tag">{i.value}{!i.locked && <> <button className="link" aria-label={`Remove ${i.value}`} onClick={() => void del(i)}>×</button></>}</span>)}</div>
          <div className="row"><input placeholder="Add an item" value={draft[L.kind] ?? ''} onChange={(e) => setDraft({ ...draft, [L.kind]: e.target.value })} onKeyDown={(e) => { if (e.key === 'Enter') void add(L.kind); }} />
            <button className="btn" onClick={() => void add(L.kind)}>Add</button></div>
        </div>))}</div>
    </div>
  );
}
