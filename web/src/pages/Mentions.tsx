import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import { displayName } from '../lib/types';
import { secLabel } from '../components/Messages';

// Every message that mentions you (or that you wrote with a mention), newest first, so you can find the property you were working on.
interface M { id: string; property_id: string; author_id: string; body: string; mentions: string[]; created_at: string; urgent?: boolean; section?: string | null; properties: { street: string; city: string } | null }
const PAGE = 50;
export default function Mentions() {
  const { profile } = useAuth(); const me = profile?.id ?? '';
  const [mode, setMode] = useState<'to' | 'from'>('to'); const [rows, setRows] = useState<M[]>([]); const [seen, setSeen] = useState<Set<string>>(new Set()); const [done, setDone] = useState<Set<string>>(new Set()); const [flt, setFlt] = useState<'all' | 'open' | 'done'>('all'); const [names, setNames] = useState<Record<string, string>>({});
  const [q, setQ] = useState(''); const [more, setMore] = useState(false); const [err, setErr] = useState(''); const [loading, setLoading] = useState(true);
  const load = useCallback(async (from: number) => {
    if (!me) return; setLoading(true);
    let qy = supabase.from('messages').select('*,properties(street,city)').order('created_at', { ascending: false }).range(from, from + PAGE - 1);
    qy = mode === 'to' ? qy.contains('mentions', [me]) : qy.eq('author_id', me).neq('mentions', '{}');
    const [m, s, dn] = await Promise.all([qy, supabase.from('message_seen').select('message_id'), supabase.from('message_done').select('message_id')]);
    setLoading(false); if (m.error) { setErr(m.error.message); return; } setErr('');
    const got = (m.data ?? []) as unknown as M[]; setRows((r) => (from ? [...r, ...got] : got)); setMore(got.length === PAGE); setSeen(new Set((s.data ?? []).map((x) => x.message_id as string))); setDone(new Set((dn.data ?? []).map((x) => x.message_id as string)));
  }, [me, mode]);
  useEffect(() => { void load(0); }, [load]);
  useEffect(() => { void supabase.from('profiles').select('id,email,full_name').then(({ data }) => { const x: Record<string, string> = {}; (data ?? []).forEach((p) => { x[p.id as string] = displayName(p); }); setNames(x); }); }, []);
  const shown = useMemo(() => { const t = q.trim().toLowerCase(); const base = mode === 'to' && flt !== 'all' ? rows.filter((r) => (flt === 'done') === done.has(r.id)) : rows; return t ? base.filter((r) => `${r.body} ${r.properties?.street ?? ''} ${r.properties?.city ?? ''} ${names[r.author_id] ?? ''}`.toLowerCase().includes(t)) : base; }, [rows, q, names, flt, done, mode]);
  const day = (iso: string) => { const d = new Date(iso), t = new Date(); const y = new Date(); y.setDate(t.getDate() - 1); return d.toDateString() === t.toDateString() ? 'Today' : d.toDateString() === y.toDateString() ? 'Yesterday' : d.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric', year: 'numeric' }); };
  const toggleDone = async (id: string) => { if (done.has(id)) { await supabase.from('message_done').delete().eq('message_id', id).eq('profile_id', me); const n = new Set(done); n.delete(id); setDone(n); } else { await supabase.from('message_done').upsert({ message_id: id, profile_id: me }); await supabase.from('message_seen').upsert({ message_id: id, profile_id: me }); setDone(new Set([...done, id])); setSeen(new Set([...seen, id])); } };
  const markSeen = async (id: string) => { if (mode === 'to' && !seen.has(id)) { await supabase.from('message_seen').upsert({ message_id: id, profile_id: me }); setSeen(new Set([...seen, id])); } };
  let last = '';
  return (
    <div className="stack">
      <div><h1 style={{ margin: 0 }}>@ Mentions</h1><span className="hint">Your history, newest first. Open one to go to that property.</span></div>
      <div className="card pad row wrap"><button className={'chip' + (mode === 'to' ? ' on' : '')} onClick={() => { setRows([]); setMode('to'); }}>Mentioning me</button><button className={'chip' + (mode === 'from' ? ' on' : '')} onClick={() => { setRows([]); setMode('from'); }}>Messages I wrote with a mention</button>
        {mode === 'to' && <><span className="hint" style={{ marginLeft: 8 }}>Show</span><button className={'chip' + (flt === 'all' ? ' on' : '')} onClick={() => setFlt('all')}>All</button><button className={'chip' + (flt === 'open' ? ' on' : '')} onClick={() => setFlt('open')}>Open ({rows.filter((r) => !done.has(r.id)).length})</button><button className={'chip' + (flt === 'done' ? ' on' : '')} onClick={() => setFlt('done')}>Done</button></>}<span className="grow" /><input style={{ minWidth: 260 }} placeholder="Search address, city, person or words…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
      {err && <p className="err" style={{ margin: 0 }}>{err}</p>}
      <div className="card">{shown.map((m) => { const d = day(m.created_at), head = d !== last; last = d; const isNew = mode === 'to' && !seen.has(m.id);
        return <div key={m.id}>{head && <div style={{ padding: '7px 16px', background: '#EEF2F9', fontWeight: 700, fontSize: 12.5, borderTop: '1px solid #DDE3EE' }}>{d}</div>}
          <div className="row" style={{ alignItems: 'flex-start', padding: '10px 16px', borderTop: '1px solid #E7EBF3', background: isNew ? '#FFFBEB' : undefined, borderLeft: m.urgent ? '4px solid #D92D20' : undefined, opacity: mode === 'to' && done.has(m.id) ? .6 : 1 }}>
            <div style={{ flex: 1 }}><b>{mode === 'to' ? names[m.author_id] ?? 'Someone' : 'You'}</b>{mode === 'from' && <span className="hint"> mentioned {m.mentions.map((x) => names[x] ?? 'someone').join(', ')}</span>} <span className="hint">on <b>{m.properties?.street}, {m.properties?.city}</b> · {new Date(m.created_at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}</span>{m.urgent && <span className="tag" style={{ marginLeft: 6, background: '#FEE4E2', color: '#B42318' }}>Urgent</span>}{isNew && <span className="tag" style={{ marginLeft: 6, background: '#FDE68A' }}>New</span>}{m.section && <span className="tag" style={{ marginLeft: 6 }}>{secLabel(m.section)}</span>}
              <div style={{ whiteSpace: 'pre-wrap' }}>{m.body}</div></div>
            {mode === 'to' && <button className="btn" onClick={() => void toggleDone(m.id)}>{done.has(m.id) ? 'Reopen' : 'Done'}</button>}
            <Link className="btn" style={{ textDecoration: 'none' }} to={`/properties/${m.property_id}`} state={{ from: '/mentions', fromLabel: '@ Mentions', section: m.section ?? undefined }} onClick={() => void markSeen(m.id)}>Open</Link></div></div>; })}
        {!shown.length && <div className="hint" style={{ padding: '20px 16px' }}>{loading ? 'Loading…' : mode === 'to' ? 'No one has mentioned you yet.' : 'You have not mentioned anyone yet.'}</div>}</div>
      {more && <button className="btn" style={{ alignSelf: 'flex-start' }} onClick={() => void load(rows.length)}>Load older</button>}
    </div>);
}
