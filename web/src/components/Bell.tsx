import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { displayName } from '../lib/types';
import type { Msg } from './Messages';

interface Item extends Msg { properties: { street: string; city: string } | null }
export default function Bell({ profileId }: { profileId: string }) {
  const [items, setItems] = useState<Item[]>([]); const [open, setOpen] = useState(false); const [names, setNames] = useState<Record<string, string>>({}); const [hushed, setHushed] = useState<string[]>([]);
  const load = useCallback(async () => {
    const [m, s] = await Promise.all([
      supabase.from('messages').select('*,properties(street,city)').contains('mentions', [profileId]).order('created_at', { ascending: false }).limit(30),
      supabase.from('message_seen').select('message_id')]);
    if (m.error || s.error) return;
    const seen = new Set((s.data ?? []).map((x) => x.message_id as string));
    setItems(((m.data ?? []) as unknown as Item[]).filter((x) => !seen.has(x.id)).sort((a, b) => Number(!!b.urgent) - Number(!!a.urgent)));
  }, [profileId]);
  useEffect(() => { void load(); const t = setInterval(() => void load(), 20000); return () => clearInterval(t); }, [load]);
  useEffect(() => { void supabase.from('profiles').select('id,email,full_name').then(({ data }) => { const x: Record<string, string> = {}; (data ?? []).forEach((p) => { x[p.id as string] = displayName(p); }); setNames(x); }); }, []);
  const urgent = items.filter((i) => i.urgent); const alertOn = urgent.filter((i) => !hushed.includes(i.id));
  // urgent messages flash the tab title so they are noticed even when the page is in the background
  useEffect(() => {
    const base = document.title.replace(/^\(!\) URGENT · /, ''); if (!urgent.length) { document.title = base; return; }
    let on = true; const t = setInterval(() => { document.title = on ? '(!) URGENT · ' + base : base; on = !on; }, 1000);
    return () => { clearInterval(t); document.title = base; };
  }, [urgent.length]);
  const markAll = async () => { if (!items.length) return; await supabase.from('message_seen').upsert(items.map((i) => ({ message_id: i.id, profile_id: profileId }))); setOpen(false); await load(); };
  const markOne = async (i: Item) => { await supabase.from('message_seen').upsert({ message_id: i.id, profile_id: profileId }); setOpen(false); await load(); };
  return (
    <div style={{ position: 'relative' }}>
      <button className="btn" onClick={() => { setOpen(!open); void load(); }} title="Messages that mention you" style={urgent.length ? { background: '#D92D20', color: '#fff', borderColor: '#D92D20', animation: 'urgentPulse 1s infinite' } : undefined}>🔔{items.length > 0 && <span style={{ marginLeft: 4, background: '#D92D20', color: '#fff', borderRadius: 10, padding: '0 6px', fontSize: 12 }}>{items.length}</span>}</button>
      <style>{'@keyframes urgentPulse{0%,100%{box-shadow:0 0 0 0 rgba(217,45,32,.7)}50%{box-shadow:0 0 0 8px rgba(217,45,32,0)}}'}</style>
      {alertOn.length > 0 && createPortal(<div style={{ position: 'fixed', right: 18, bottom: 18, zIndex: 60, width: 340, background: '#fff', border: '2px solid #D92D20', borderRadius: 12, boxShadow: '0 10px 30px rgba(0,0,0,.3)', padding: 12 }}>
        <div className="row"><b style={{ color: '#B42318' }}>🚨 Urgent message{alertOn.length > 1 ? 's (' + alertOn.length + ')' : ''}</b><span className="grow" /><a style={{ cursor: 'pointer' }} onClick={() => setHushed([...hushed, ...alertOn.map((i) => i.id)])}>Dismiss</a></div>
        {alertOn.slice(0, 3).map((i) => <Link key={i.id} to={`/properties/${i.property_id}`} onClick={() => void markOne(i)} style={{ display: 'block', marginTop: 8, color: 'inherit', textDecoration: 'none' }}>
          <b>{names[i.author_id] ?? 'Someone'}</b> <span className="hint">on {i.properties?.street}, {i.properties?.city}</span><div>{i.body.length > 120 ? i.body.slice(0, 120) + '…' : i.body}</div></Link>)}
      </div>, document.body)}
      {open && <div style={{ position: 'absolute', right: 0, top: '110%', width: 360, background: '#fff', color: '#111', border: '1px solid #DDE3EE', borderRadius: 10, boxShadow: '0 8px 24px rgba(0,0,0,.18)', zIndex: 20, padding: 10 }}>
        <div className="row"><b>Mentions</b><span className="grow" />{items.length > 0 && <a style={{ cursor: 'pointer' }} onClick={() => void markAll()}>Mark all read</a>}</div>
        {items.map((i) => <Link key={i.id} to={`/properties/${i.property_id}`} state={{ section: i.section ?? undefined }} onClick={() => void markOne(i)} style={{ display: 'block', padding: '8px 0', borderTop: '1px solid #E7EBF3', color: 'inherit', textDecoration: 'none' }}>
          {i.urgent && <span className="tag" style={{ background: '#FEE4E2', color: '#B42318', marginRight: 6 }}>Urgent</span>}<b>{names[i.author_id] ?? 'Someone'}</b> <span className="hint">on {i.properties?.street}, {i.properties?.city}</span><div>{i.body.length > 140 ? i.body.slice(0, 140) + '…' : i.body}</div></Link>)}
        {!items.length && <p className="hint">Nothing new.</p>}
        <div style={{ borderTop: '1px solid #E7EBF3', paddingTop: 8, textAlign: 'center' }}><Link to="/mentions" onClick={() => setOpen(false)}>See all mentions</Link></div>
      </div>}
    </div>);
}
