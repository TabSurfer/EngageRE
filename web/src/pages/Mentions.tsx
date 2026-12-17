import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import { displayName } from '../lib/types';

// Every message that mentions you (or that you wrote with a mention), newest first, so you can find the property you were working on.
interface M { id: string; property_id: string; author_id: string; body: string; mentions: string[]; created_at: string; properties: { street: string; city: string } | null }
const PAGE = 50;
export default function Mentions() {
  const { profile } = useAuth(); const me = profile?.id ?? '';
  const [mode, setMode] = useState<'to' | 'from'>('to'); const [rows, setRows] = useState<M[]>([]); const [seen, setSeen] = useState<Set<string>>(new Set()); const [names, setNames] = useState<Record<string, string>>({});
  const [q, setQ] = useState(''); const [more, setMore] = useState(false); const [err, setErr] = useState(''); const [loading, setLoading] = useState(true);
  const load = useCallback(async (from: number) => {
    if (!me) return; setLoading(true);
    let qy = supabase.from('messages').select('*,properties(street,city)').order('created_at', { ascending: false }).range(from, from + PAGE - 1);
    qy = mode === 'to' ? qy.contains('mentions', [me]) : qy.eq('author_id', me).neq('mentions', '{}');
    const [m, s] = await Promise.all([qy, supabase.from('message_seen').select('message_id')]);
    setLoading(false); if (m.error) { setErr(m.error.message); return; } setErr('');
    const got = (m.data ?? []) as unknown as M[]; setRows((r) => (from ? [...r, ...got] : got)); setMore(got.length === PAGE); setSeen(new Set((s.data ?? []).map((x) => x.message_id as string)));
  }, [me, mode]);
  useEffect(() => { void load(0); }, [load]);
  useEffect(() => { void supabase.from('profiles').select('id,email,full_name').then(({ data }) => { const x: Record<string, string> = {}; (data ?? []).forEach((p) => { x[p.id as string] = displayName(p); }); setNames(x); }); }, []);
  const shown = useMemo(() => { const t = q.trim().toLowerCase(); return t ? rows.filter((r) => `${r.body} ${r.properties?.street ?? ''} ${r.properties?.city ?? ''} ${names[r.author_id] ?? ''}`.toLowerCase().includes(t)) : rows; }, [rows, q, names]);
  const day = (iso: string) => { const d = new Date(iso), t = new Date(); const y = new Date(); y.setDate(t.getDate() - 1); return d.toDateString() === t.toDateString() ? 'Today' : d.toDateString() === y.toDateString() ? 'Yesterday' : d.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric', year: 'numeric' }); };
  const markSeen = async (id: string) => { if (mode === 'to' && !seen.has(id)) { await supabase.from('message_seen').upsert({ message_id: id, profile_id: me }); setSeen(new Set([...seen, id])); } };
  let last = '';
  return (
    <div className="stack">
      <div><h1 style={{ margin: 0 }}>@ Mentions</h1><span className="hint">Your history, newest first. Open one to go to that property.</span></div>
      <div className="card pad row wrap"><button className={'chip' + (mode === 'to' ? ' on' : '')} onClick={() => { setRows([]); setMode('to'); }}>Mentioning me</button><button className={'chip' + (mode === 'from' ? ' on' : '')} onClick={() => { setRows([]); setMode('from'); }}>Messages I wrote with a mention</button>
        <span className="grow" /><input style={{ minWidth: 260 }} placeholder="Search address, city, person or words…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
      {err && <p className="err" style={{ margin: 0 }}>{err}</p>}
      <div className="card">{shown.map((m) => { const d = day(m.created_at), head = d !== last; last = d; const isNew = mode === 'to' && !seen.has(m.id);
        return <div key={m.id}>{head && <div style={{ padding: '7px 16px', background: '#EEF2F9', fontWeight: 700, fontSize: 12.5, borderTop: '1px solid #DDE3EE' }}>{d}</div>}
          <div className="row" style={{ alignItems: 'flex-start', padding: '10px 16px', borderTop: '1px solid #E7EBF3', background: isNew ? '#FFFBEB' : undefined }}>
            <div style={{ flex: 1 }}><b>{mode === 'to' ? names[m.author_id] ?? 'Someone' : 'You'}</b>{mode === 'from' && <span className="hint"> mentioned {m.mentions.map((x) => names[x] ?? 'someone').join(', ')}</span>} <span className="hint">on <b>{m.properties?.street}, {m.properties?.city}</b> · {new Date(m.created_at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}</span>{isNew && <span className="tag" style={{ marginLeft: 6, background: '#FDE68A' }}>New</span>}
              <div style={{ whiteSpace: 'pre-wrap' }}>{m.body}</div></div>
            <Link className="btn" style={{ textDecoration: 'none' }} to={`/properties/${m.property_id}`} state={{ from: '/mentions', fromLabel: '@ Mentions' }} onClick={() => void markSeen(m.id)}>Open</Link></div></div>; })}
        {!shown.length && <div className="hint" style={{ padding: '20px 16px' }}>{loading ? 'Loading…' : mode === 'to' ? 'No one has mentioned you yet.' : 'You have not mentioned anyone yet.'}</div>}</div>
      {more && <button className="btn" style={{ alignSelf: 'flex-start' }} onClick={() => void load(rows.length)}>Load older</button>}
    </div>);
}
