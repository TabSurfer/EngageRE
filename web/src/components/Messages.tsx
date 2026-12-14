import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabase';

export const TAGS = ['General', 'Rehab', 'Listing', 'Escrow', 'Eviction', 'Title'] as const;
export interface Msg { id: string; property_id: string; author_id: string; body: string; tag: string; pinned: boolean; mentions: string[]; created_at: string }
const when = (iso: string) => new Date(iso).toLocaleString([], { month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const key = (name: string) => name.split(/[\s@]/)[0].toLowerCase();

/** People tagged with @First in the text (first name or the part of an email before the @). */
export function findMentions(body: string, people: Record<string, string>): string[] {
  const tags = (body.match(/@[\p{L}\d._-]+/gu) ?? []).map((t) => t.slice(1).toLowerCase());
  return Object.entries(people).filter(([, n]) => tags.includes(key(n)) || tags.includes(n.toLowerCase().replace(/\s+/g, ''))).map(([id]) => id);
}

export default function Messages({ propertyId, people, profileId, onChange }: { propertyId: string; people: Record<string, string>; profileId: string | null; onChange?: () => void }) {
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState(''); const [tag, setTag] = useState<string>('General'); const [filter, setFilter] = useState('');
  const [err, setErr] = useState('');
  const load = useCallback(async () => {
    const { data, error } = await supabase.from('messages').select('*').eq('property_id', propertyId).order('created_at', { ascending: false });
    if (error) setErr(error.message.includes('messages') ? 'Messaging needs the 0009 database update before it can be used.' : error.message); else { setErr(''); setMsgs((data ?? []) as Msg[]); }
  }, [propertyId]);
  useEffect(() => { void load(); }, [load]);

  const typing = /@([\p{L}\d._-]*)$/u.exec(text);
  const suggest = useMemo(() => typing ? Object.entries(people).filter(([id, n]) => id !== profileId && key(n).startsWith(typing[1].toLowerCase())).slice(0, 5) : [], [text, people]); // eslint-disable-line react-hooks/exhaustive-deps
  const send = async () => {
    if (!text.trim()) return;
    const { error } = await supabase.from('messages').insert({ property_id: propertyId, body: text.trim(), tag, mentions: findMentions(text, people).filter((i) => i !== profileId) });
    if (error) { setErr(error.message); return; }
    setText(''); await load(); onChange?.();
  };
  const pin = async (m: Msg) => { await supabase.from('messages').update({ pinned: !m.pinned }).eq('id', m.id); await load(); };
  const del = async (m: Msg) => { if (window.confirm('Delete this message?')) { await supabase.from('messages').delete().eq('id', m.id); await load(); } };
  const shown = msgs.filter((m) => !filter || m.tag === filter).sort((a, b) => Number(b.pinned) - Number(a.pinned) || +new Date(b.created_at) - +new Date(a.created_at));
  const render = (body: string) => body.split(/(@[\p{L}\d._-]+)/u).map((s, i) => /^@/.test(s) && findMentions(s, people).length ? <b key={i} style={{ color: '#1E3A8A', background: '#E8EEFB', borderRadius: 4, padding: '0 3px' }}>{s}</b> : s);

  return (
    <div className="sec" style={{ position: 'sticky', top: 12 }}>
      <div className="sech"><b>Messages</b><span className="tagx sh">{msgs.length}</span></div>
      <div className="sbody" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div className="row wrap" style={{ gap: 4 }}>
          <button className={'chip' + (!filter ? ' on' : '')} onClick={() => setFilter('')}>All</button>
          {TAGS.map((t) => <button key={t} className={'chip' + (filter === t ? ' on' : '')} onClick={() => setFilter(t)}>{t}</button>)}
        </div>
        {err && <p className="err">{err}</p>}
        <div style={{ position: 'relative' }}>
          <textarea rows={3} value={text} onChange={(e) => setText(e.target.value)} placeholder="Write a message. Type @ to tag someone." style={{ width: '100%' }} />
          {suggest.length > 0 && <div style={{ position: 'absolute', left: 0, right: 0, top: '100%', zIndex: 5, background: '#fff', border: '1px solid #DDE3EE', borderRadius: 8, boxShadow: '0 4px 12px rgba(0,0,0,.12)' }}>
            {suggest.map(([id, n]) => <div key={id} style={{ padding: '6px 10px', cursor: 'pointer' }} onClick={() => setText(text.replace(/@([\p{L}\d._-]*)$/u, '@' + key(n) + ' '))}>{n}</div>)}</div>}
        </div>
        <div className="row"><select value={tag} onChange={(e) => setTag(e.target.value)}>{TAGS.map((t) => <option key={t}>{t}</option>)}</select><span className="grow" /><button className="btn pri" onClick={() => void send()}>Send</button></div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 560, overflowY: 'auto' }}>
          {shown.map((m) => (
            <div key={m.id} style={{ border: '1px solid #E7EBF3', borderLeft: m.pinned ? '4px solid #E5A800' : '1px solid #E7EBF3', borderRadius: 8, padding: '8px 10px', background: profileId && m.mentions.includes(profileId) ? '#FFFBEB' : '#fff' }}>
              <div className="row" style={{ gap: 6 }}><b>{people[m.author_id] ?? 'Someone'}</b><span className="tag">{m.tag}</span><span className="grow" /><span className="hint">{when(m.created_at)}</span></div>
              <div style={{ margin: '4px 0', whiteSpace: 'pre-wrap' }}>{render(m.body)}</div>
              <div className="row" style={{ gap: 10 }}><a onClick={() => void pin(m)} style={{ cursor: 'pointer' }}>{m.pinned ? 'Unpin' : 'Pin'}</a>
                {(m.author_id === profileId) && <a onClick={() => void del(m)} style={{ cursor: 'pointer' }}>Delete</a>}</div>
            </div>))}
          {!shown.length && !err && <span className="hint">No messages yet.</span>}
        </div>
      </div>
    </div>);
}
