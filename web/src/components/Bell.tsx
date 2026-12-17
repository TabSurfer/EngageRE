import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { displayName } from '../lib/types';
import type { Msg } from './Messages';

interface Item extends Msg { properties: { street: string; city: string } | null }
export default function Bell({ profileId }: { profileId: string }) {
  const [items, setItems] = useState<Item[]>([]); const [open, setOpen] = useState(false); const [names, setNames] = useState<Record<string, string>>({});
  const load = useCallback(async () => {
    const [m, s] = await Promise.all([
      supabase.from('messages').select('*,properties(street,city)').contains('mentions', [profileId]).order('created_at', { ascending: false }).limit(30),
      supabase.from('message_seen').select('message_id')]);
    if (m.error || s.error) return;
    const seen = new Set((s.data ?? []).map((x) => x.message_id as string));
    setItems(((m.data ?? []) as unknown as Item[]).filter((x) => !seen.has(x.id)).sort((a, b) => Number(!!b.urgent) - Number(!!a.urgent)));
  }, [profileId]);
  useEffect(() => { void load(); const t = setInterval(() => void load(), 60000); return () => clearInterval(t); }, [load]);
  useEffect(() => { void supabase.from('profiles').select('id,email,full_name').then(({ data }) => { const x: Record<string, string> = {}; (data ?? []).forEach((p) => { x[p.id as string] = displayName(p); }); setNames(x); }); }, []);
  const markAll = async () => { if (!items.length) return; await supabase.from('message_seen').upsert(items.map((i) => ({ message_id: i.id, profile_id: profileId }))); setOpen(false); await load(); };
  const markOne = async (i: Item) => { await supabase.from('message_seen').upsert({ message_id: i.id, profile_id: profileId }); setOpen(false); await load(); };
  return (
    <div style={{ position: 'relative' }}>
      <button className="btn" onClick={() => { setOpen(!open); void load(); }} title="Messages that mention you">🔔{items.length > 0 && <span style={{ marginLeft: 4, background: '#D92D20', color: '#fff', borderRadius: 10, padding: '0 6px', fontSize: 12 }}>{items.length}</span>}</button>
      {open && <div style={{ position: 'absolute', right: 0, top: '110%', width: 360, background: '#fff', color: '#111', border: '1px solid #DDE3EE', borderRadius: 10, boxShadow: '0 8px 24px rgba(0,0,0,.18)', zIndex: 20, padding: 10 }}>
        <div className="row"><b>Mentions</b><span className="grow" />{items.length > 0 && <a style={{ cursor: 'pointer' }} onClick={() => void markAll()}>Mark all read</a>}</div>
        {items.map((i) => <Link key={i.id} to={`/properties/${i.property_id}`} state={{ section: i.section ?? undefined }} onClick={() => void markOne(i)} style={{ display: 'block', padding: '8px 0', borderTop: '1px solid #E7EBF3', color: 'inherit', textDecoration: 'none' }}>
          {i.urgent && <span className="tag" style={{ background: '#FEE4E2', color: '#B42318', marginRight: 6 }}>Urgent</span>}<b>{names[i.author_id] ?? 'Someone'}</b> <span className="hint">on {i.properties?.street}, {i.properties?.city}</span><div>{i.body.length > 140 ? i.body.slice(0, 140) + '…' : i.body}</div></Link>)}
        {!items.length && <p className="hint">Nothing new.</p>}
        <div style={{ borderTop: '1px solid #E7EBF3', paddingTop: 8, textAlign: 'center' }}><Link to="/mentions" onClick={() => setOpen(false)}>See all mentions</Link></div>
      </div>}
    </div>);
}
