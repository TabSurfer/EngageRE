import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabase';

export const TAGS = ['General', 'Rehab', 'Listing', 'Escrow', 'Eviction', 'Title'] as const;
export interface Msg { id: string; property_id: string; author_id: string; body: string; tag: string; pinned: boolean; mentions: string[]; created_at: string; reply_to?: string | null; urgent?: boolean; section?: string | null }
export const SECTIONS: [string, string][] = [['', 'General'], ['sec1', 'Section 1 · status and notes'], ['sec3', 'Section 3 · opportunity and foreclosure'], ['sec5', 'Section 5 · valuation and bid'], ['sec6', 'Section 6 · notes, documents and records']];
export const secLabel = (v?: string | null) => SECTIONS.find(([k]) => k === (v ?? ''))?.[1] ?? '';
// Group tags: @rehab, @listings, @managers, @team (everyone) tag every active person in that role
export const GROUPS: Record<string, string[] | 'all'> = { rehab: ['rehab_manager'], listings: ['listing_agent'], managers: ['manager'], team: 'all', everyone: 'all' };
const when = (iso: string) => new Date(iso).toLocaleString([], { month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const key = (name: string) => name.split(/[\s@]/)[0].toLowerCase();

/** People tagged with @First in the text (first name or the part of an email before the @). */
export function findMentions(body: string, people: Record<string, string>, roles: Record<string, string> = {}): string[] {
  const tags = (body.match(/@[\p{L}\d._-]+/gu) ?? []).map((t) => t.slice(1).toLowerCase());
  const grp = new Set<string>(); tags.forEach((t) => { const g = GROUPS[t]; if (!g) return; Object.keys(people).forEach((id) => { if (g === 'all' || g.includes(roles[id])) grp.add(id); }); });
  const one = Object.entries(people).filter(([, n]) => tags.includes(key(n)) || tags.includes(n.toLowerCase().replace(/\s+/g, ''))).map(([id]) => id);
  return [...new Set([...one, ...grp])];
}

export default function Messages({ propertyId, people, profileId, onChange, onHide }: { onHide?: () => void; propertyId: string; people: Record<string, string>; profileId: string | null; onChange?: () => void }) {
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState('');
  const [err, setErr] = useState('');
  const [roles, setRoles] = useState<Record<string, string>>({}); const [urgent, setUrgent] = useState(false); const [about, setAbout] = useState(''); const [replyTo, setReplyTo] = useState<Msg | null>(null);
  useEffect(() => { void supabase.from('profiles').select('id,role,status').then(({ data }) => { const r: Record<string, string> = {}; (data ?? []).forEach((x) => { if (x.status === 'active') r[x.id as string] = x.role as string; }); setRoles(r); }); }, []);
  const load = useCallback(async () => {
    const { data, error } = await supabase.from('messages').select('*').eq('property_id', propertyId).order('created_at', { ascending: false });
    if (error) setErr(error.message.includes('messages') ? 'Messaging needs the 0009 database update before it can be used.' : error.message); else { setErr(''); setMsgs((data ?? []) as Msg[]); }
  }, [propertyId]);
  useEffect(() => { void load(); }, [load]);

  const typing = /@([\p{L}\d._-]*)$/u.exec(text);
  const suggest = useMemo(() => typing ? [...Object.keys(GROUPS).filter((g) => g.startsWith(typing[1].toLowerCase())).map((g) => ['group:' + g, '@' + g + (g === 'team' || g === 'everyone' ? ' (everyone)' : ' (all ' + g + ')')] as [string, string]), ...Object.entries(people).filter(([id, n]) => id !== profileId && key(n).startsWith(typing[1].toLowerCase()))].slice(0, 7) : [], [text, people]); // eslint-disable-line react-hooks/exhaustive-deps
  const send = async () => {
    if (!text.trim()) return;
    const ment = [...new Set([...findMentions(text, people, roles), ...(replyTo && replyTo.author_id !== profileId ? [replyTo.author_id] : [])])].filter((i) => i !== profileId);
    const { error } = await supabase.from('messages').insert({ property_id: propertyId, body: text.trim(), mentions: ment, urgent, section: about || null, reply_to: replyTo?.id ?? null });
    if (error) { setErr(error.message.includes('urgent') || error.message.includes('reply_to') ? 'Replies, urgent and sections need the 0026 database update.' : error.message); return; }
    if (replyTo && profileId) { await supabase.from('message_done').upsert({ message_id: replyTo.id, profile_id: profileId }); await supabase.from('message_seen').upsert({ message_id: replyTo.id, profile_id: profileId }); } // replying closes the loop on the message you answered
    setText(''); setUrgent(false); setAbout(''); setReplyTo(null); await load(); onChange?.();
  };
  const pin = async (m: Msg) => { await supabase.from('messages').update({ pinned: !m.pinned }).eq('id', m.id); await load(); };
  const del = async (m: Msg) => { if (window.confirm('Delete this message?')) { await supabase.from('messages').delete().eq('id', m.id); await load(); } };
  const shown = msgs.slice().sort((a, b) => Number(b.pinned) - Number(a.pinned) || +new Date(b.created_at) - +new Date(a.created_at));
  const render = (body: string) => body.split(/(@[\p{L}\d._-]+)/u).map((s, i) => /^@/.test(s) && findMentions(s, people, roles).length ? <b key={i} style={{ color: '#1E3A8A', background: '#E8EEFB', borderRadius: 4, padding: '0 3px' }}>{s}</b> : s);

  return (
    <div className="sec" style={{ position: 'sticky', top: 12 }}>
      <div className="sech"><b>Messages</b><span className="tagx sh">{msgs.length}</span>{onHide && <><span style={{ flex: 1 }} /><button className="link" title="Hide the messages panel to give the property more room" onClick={onHide}>Hide ›</button></>}</div>
      <div className="sbody" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {err && <p className="err">{err}</p>}
        <div style={{ position: 'relative' }}>
          <textarea rows={3} value={text} onChange={(e) => setText(e.target.value)} placeholder="Write a message. Type @ to tag someone, or @rehab, @listings, @managers, @team for a group." style={{ width: '100%' }} />
          {suggest.length > 0 && <div style={{ position: 'absolute', left: 0, right: 0, top: '100%', zIndex: 5, background: '#fff', border: '1px solid #DDE3EE', borderRadius: 8, boxShadow: '0 4px 12px rgba(0,0,0,.12)' }}>
            {suggest.map(([id, n]) => <div key={id} style={{ padding: '6px 10px', cursor: 'pointer' }} onClick={() => setText(text.replace(/@([\p{L}\d._-]*)$/u, '@' + (id.startsWith('group:') ? id.slice(6) : key(n)) + ' '))}>{n}</div>)}</div>}
        </div>
        {replyTo && <div className="row" style={{ background: '#EEF2F9', borderRadius: 6, padding: '4px 8px', fontSize: 12.5 }}>↩ Replying to <b>{people[replyTo.author_id] ?? 'Someone'}</b>: {replyTo.body.slice(0, 50)}{replyTo.body.length > 50 ? '…' : ''}<span className="grow" /><a onClick={() => setReplyTo(null)} style={{ cursor: 'pointer' }}>Cancel</a></div>}
        <div className="row wrap" style={{ gap: 8 }}><label className="row" style={{ gap: 4 }} title="Shows in red on the bell, Today and the Mentions page"><input type="checkbox" checked={urgent} onChange={(e) => setUrgent(e.target.checked)} />Urgent</label>
          <select aria-label="About" value={about} onChange={(e) => setAbout(e.target.value)} style={{ maxWidth: 220 }} title="The mention will open the property at this section">{SECTIONS.map(([k, l]) => <option key={k} value={k}>{k ? 'About: ' : 'About: '}{l}</option>)}</select><span className="grow" /><button className="btn pri" onClick={() => void send()}>Send</button></div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 'calc(100vh - 330px)', overflowY: 'auto' }}>
          {shown.map((m) => (
            <div key={m.id} style={{ border: '1px solid #E7EBF3', borderLeft: m.urgent ? '4px solid #D92D20' : m.pinned ? '4px solid #E5A800' : '1px solid #E7EBF3', borderRadius: 8, padding: '8px 10px', background: profileId && m.mentions.includes(profileId) ? '#FFFBEB' : '#fff' }}>
              <div className="row" style={{ gap: 6 }}><b>{people[m.author_id] ?? 'Someone'}</b><span className="grow" /><span className="hint">{when(m.created_at)}</span></div>
              {m.reply_to && (() => { const o = msgs.find((x) => x.id === m.reply_to); return o ? <div style={{ fontSize: 12, color: '#556070', borderLeft: '3px solid #C5D2EA', paddingLeft: 6, margin: '4px 0' }}>↩ {people[o.author_id] ?? 'Someone'}: {o.body.slice(0, 70)}{o.body.length > 70 ? '…' : ''}</div> : null; })()}
              <div style={{ margin: '4px 0', whiteSpace: 'pre-wrap' }}>{m.urgent && <span className="tag" style={{ background: '#FEE4E2', color: '#B42318', marginRight: 6 }}>Urgent</span>}{m.section && <a className="tag" style={{ marginRight: 6, cursor: 'pointer' }} title="Go to that section" onClick={() => document.getElementById(m.section!)?.scrollIntoView({ behavior: 'smooth' })}>↓ {secLabel(m.section)}</a>}{render(m.body)}</div>
              <div className="row" style={{ gap: 10 }}><a onClick={() => { setReplyTo(m); setText(m.author_id !== profileId ? '@' + key(people[m.author_id] ?? '') + ' ' : ''); }} style={{ cursor: 'pointer' }}>Reply</a><a onClick={() => void pin(m)} style={{ cursor: 'pointer' }}>{m.pinned ? 'Unpin' : 'Pin'}</a>
                {(m.author_id === profileId) && <a onClick={() => void del(m)} style={{ cursor: 'pointer' }}>Delete</a>}</div>
            </div>))}
          {!shown.length && !err && <span className="hint">No messages yet.</span>}
        </div>
      </div>
    </div>);
}
