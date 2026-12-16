import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import { displayName } from '../lib/types';
import { fmtDate, fmtTime } from '../lib/dates';
import { buildDriveEmail, mailtoUrl, gmailUrl, outlookUrl } from '../lib/driveEmail';

export interface OppRef { id: string; label: string }
export const when = (s: string) => new Date(s).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
export interface Note { id: string; body: string; note_type: string | null; created_at: string; author_id: string | null; pin: 'None' | 'Alert' | 'Critical'; notify_profile: string | null; opportunity_id: string | null; scope?: string; description?: string | null }
export const SCOPES: [string, string][] = [['all', 'All'], ['acquisition', 'Acquisition'], ['rehab', 'Rehab'], ['listing', 'Listing']];
export const scopeLabel = (v: string | undefined) => SCOPES.find(([k]) => k === (v ?? 'all'))?.[1] ?? 'All';
export interface Drive { id: string; name: string; drive_date: string; driven_by: string | null; crew_on_site: boolean; time_driven: string; notes: string | null; photos_url: string | null; doc_url: string | null; opportunity_id: string | null; property_id?: string }
export interface Doc { id: string; name: string; url: string; doc_type: string | null; note: string | null; created_at: string; opportunity_id?: string | null }

type QL = '' | 'notes' | 'attach' | 'photos' | 'drives' | 'extra';
export interface ExtraTab { label: string; count: number; content: ReactNode }
export function QuickLinks({ extra, notes, docs, drives, people, profileId, propertyId, opps, onAdd, onAddNote, onAddDoc, openNotes, area, onEditNote, onRemoveNote }: { extra?: ExtraTab; onEditNote?: (id: string, v: { body: string; note_type: string; scope: string; description: string | null }) => void; onRemoveNote?: (id: string) => void; area?: string; openNotes?: number; notes: Note[]; docs: Doc[]; drives: Drive[]; people: Record<string, string>; profileId: string | null; propertyId?: string; opps: OppRef[]; onAdd: (d: Record<string, unknown>) => void; onAddNote?: (n: { body: string; note_type: string; scope: string; description: string | null }) => void; onAddDoc?: (d: { name: string; url: string; doc_type: string }) => void }) {
  const [pin, setPin] = useState<QL>('');
  const [hov, setHov] = useState<QL>('');
  const [ed, setEd] = useState<{ id: string; body: string; note_type: string; scope: string; description: string } | null>(null);
  useEffect(() => { if (openNotes) setPin('notes'); }, [openNotes]);
  const open: QL = pin || hov;
  const attach = docs.filter((x) => x.doc_type !== 'Photo link');
  const photos = [...docs.filter((x) => x.doc_type === 'Photo link').map((x) => ({ k: x.id, name: x.name, url: x.url, from: 'Document' })), ...drives.filter((x) => x.photos_url).map((x) => ({ k: x.id, name: x.name, url: x.photos_url as string, from: 'Drive Log' }))];
  const tabs: [QL, string, number][] = [['notes', 'Notes', notes.length], ['attach', 'Attachments', attach.length], ['photos', 'Photo Links', photos.length], ['drives', 'Drive Log', drives.length]];
  if (extra) tabs.push(['extra', extra.label, extra.count]);
  return (<div className="card pad" style={{ position: 'relative' }} onMouseLeave={() => setHov('')}>
    <div className="row wrap"><b>Quick links</b>{tabs.map(([k, l, n]) => <button key={k} className={'chip' + (open === k ? ' on' : '')} onMouseEnter={() => setHov(k)} onClick={() => setPin(pin === k ? '' : k)}>{l} ({n})</button>)}
      {pin && <button className="link" onClick={() => { setPin(''); setHov(''); }}>× Close</button>}<span className="hint">{pin ? 'Pinned open' : 'Hover to preview, click to pin'}</span></div>
    {open && <div className="card pad stack" style={{ position: pin ? 'static' : 'absolute', left: 0, right: 0, top: '100%', zIndex: 20, marginTop: 0, boxShadow: '0 12px 32px rgba(16,24,40,.18)', maxHeight: 460, overflow: 'auto' }}>
    {open === 'notes' && onAddNote && <AddNote onAdd={onAddNote} area={area} />}
    {open === 'attach' && onAddDoc && <AddLink kind="attach" onAdd={onAddDoc} />}
    {open === 'photos' && onAddDoc && <AddLink kind="photos" onAdd={onAddDoc} />}
    {open === 'notes' && <table className="grid"><thead><tr><th>Date</th><th>Type</th><th>Description</th><th>Note</th>{onEditNote && <th />}</tr></thead><tbody>{notes.map((n) => ed?.id === n.id
      ? <tr key={n.id}><td>{when(n.created_at)}</td><td><select value={ed.note_type} onChange={(e) => setEd({ ...ed, note_type: e.target.value })}>{['Drive', 'Inspection', 'Walked', 'Other'].map((x) => <option key={x}>{x}</option>)}</select> <select value={ed.scope} onChange={(e) => setEd({ ...ed, scope: e.target.value })}>{SCOPES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></td>
        <td><input style={{ width: '100%' }} placeholder="Short description" value={ed.description} onChange={(e) => setEd({ ...ed, description: e.target.value })} /></td><td><input style={{ width: '100%' }} value={ed.body} onChange={(e) => setEd({ ...ed, body: e.target.value })} /></td><td style={{ whiteSpace: 'nowrap' }}><button className="link" disabled={!ed.body.trim()} onClick={() => { onEditNote?.(n.id, { body: ed.body.trim(), note_type: ed.note_type, scope: ed.scope, description: ed.description.trim() || null }); setEd(null); }}>Save</button> <button className="link" onClick={() => setEd(null)}>Cancel</button></td></tr>
      : <tr key={n.id}><td>{when(n.created_at)}</td><td>{n.note_type} <span className="tag">{scopeLabel(n.scope)}</span>{n.pin !== 'None' ? ' · ' + n.pin : ''}</td><td><b>{n.description}</b></td><td>{n.body}</td>{onEditNote && <td style={{ whiteSpace: 'nowrap' }}><button className="link" onClick={() => setEd({ id: n.id, body: n.body, note_type: n.note_type ?? 'Other', scope: n.scope ?? 'all', description: n.description ?? '' })}>Edit</button>{onRemoveNote && <> <button className="link" onClick={() => { if (window.confirm('Remove this note?')) onRemoveNote(n.id); }}>Remove</button></>}</td>}</tr>)}{!notes.length && <tr><td colSpan={5} className="hint">No notes.</td></tr>}</tbody></table>}
    {open === 'notes' && propertyId && <div><Link to={`/properties/${propertyId}?tab=notes`}>Open all notes on the property page →</Link></div>}
    {open === 'attach' && <table className="grid"><thead><tr><th>Name</th><th>Type</th><th>Added</th></tr></thead><tbody>{attach.map((x) => <tr key={x.id}><td><a href={x.url} target="_blank" rel="noreferrer">{x.name}</a></td><td>{x.doc_type}</td><td>{when(x.created_at)}</td></tr>)}{!attach.length && <tr><td colSpan={3} className="hint">No attachments.</td></tr>}</tbody></table>}
    {open === 'photos' && <table className="grid"><thead><tr><th>Name</th><th>From</th></tr></thead><tbody>{photos.map((x) => <tr key={x.k}><td><a href={x.url} target="_blank" rel="noreferrer">{x.name}</a></td><td>{x.from}</td></tr>)}{!photos.length && <tr><td colSpan={2} className="hint">No photo links.</td></tr>}</tbody></table>}
    {open === 'extra' && extra?.content}
    {open === 'drives' && <DriveLogPanel propertyId={propertyId} drives={drives} people={people} profileId={profileId} opps={opps} onAdd={onAdd} onNew={() => setPin('drives')} />}
  </div>}
  </div>);
}


/** "Email" and "Gmail" buttons on a drive log: opens a drafted plain-text update (rehab manager, record owner, investors). Nothing is stored. */
export function DriveEmailButtons({ drive, propertyId, drivenByName }: { drive: Drive; propertyId: string | undefined; drivenByName: string }) {
  const [busy, setBusy] = useState(false); const [msg, setMsg] = useState(''); const [link, setLink] = useState<{ url: string; label: string } | null>(null);
  async function go(kind: 'mail' | 'gmail' | 'outlook') {
    if (!propertyId) return;
    setBusy(true); setMsg(''); setLink(null);
    try {
      const m = await buildDriveEmail(drive, propertyId, drivenByName);
      const url = kind === 'gmail' ? gmailUrl(m) : kind === 'outlook' ? outlookUrl(m) : mailtoUrl(m);
      const w = window.open(url, '_blank', 'noopener'); // new tab, so the app stays open
      if (!w && kind !== 'mail') setLink({ url, label: 'Open the ' + (kind === 'gmail' ? 'Gmail' : 'Outlook') + ' draft' }); // pop-up blocked: let them click it
      setMsg((m.toNames.length ? 'To: ' + m.toNames.join(', ') + '. ' : 'No recipients found — add them in the draft. ') + (m.notes.length ? m.notes.join(' ') : ''));
    } catch { setMsg('Could not build the email.'); }
    setBusy(false);
  }
  const b = (k: 'mail' | 'gmail' | 'outlook', l: string, t: string) => <button className="btn sm" disabled={busy || !propertyId} onClick={() => go(k)} title={t}>{l}</button>;
  return <span style={{ display: 'inline-block', maxWidth: 260 }}><span style={{ whiteSpace: 'nowrap' }}>{b('gmail', 'Gmail', 'Opens a draft in Gmail (new tab)')} {b('outlook', 'Outlook', 'Opens a draft in Outlook on the web (new tab)')} {b('mail', 'Mail app', 'Opens a draft in your computer\'s default email app')}</span>{link && <a style={{ display: 'block' }} href={link.url} target="_blank" rel="noreferrer">{link.label}</a>}{msg && <span className="hint" style={{ display: 'block', whiteSpace: 'normal' }}>{msg}</span>}</span>;
}

export function DriveLogPanel({ drives, people, profileId, onAdd, onNew, defaultOpp, propertyId }: { propertyId?: string; defaultOpp?: string; drives: Drive[]; people: Record<string, string>; profileId: string | null; opps: OppRef[]; onAdd: (d: Record<string, unknown>) => void; onNew?: () => void }) {
  const [form, setForm] = useState(false);
  const [d, setD] = useState({ drive_date: new Date().toISOString().slice(0, 10), driven_by: profileId ?? '', crew: '', time_driven: '', notes: '', photos_url: '', doc_url: '', opportunity_id: defaultOpp ?? '' });
  const [msg, setMsg] = useState('');
  function save() {
    if (!d.crew) { setMsg('Choose whether a crew was on site.'); return; }
    if (d.photos_url && !/^https?:\/\//i.test(d.photos_url)) { setMsg('The photos link must start with http.'); return; }
    onAdd({ drive_date: d.drive_date, driven_by: d.driven_by || null, crew_on_site: d.crew === 'yes', time_driven: d.time_driven.trim(), notes: d.notes || null, photos_url: d.photos_url || null, doc_url: d.doc_url || null, opportunity_id: defaultOpp || null });
    setForm(false); setMsg(''); setD({ ...d, time_driven: '', notes: '', photos_url: '', doc_url: '', crew: '' });
  }
  return (
<div className="stack">
      <div className="row"><span className="hint">Every drive-by, with who drove, how long, and links to photos or documents.</span><span className="grow" /><button className="btn pri" onClick={() => { onNew?.(); setForm(!form); }}>New Drive Log</button></div>
      {form && <div className="card pad stack">
        <div className="form5">
          <label>Date<input type="date" value={d.drive_date} onChange={(e) => setD({ ...d, drive_date: e.target.value })} /></label>
          <label>Driven by<select value={d.driven_by} onChange={(e) => setD({ ...d, driven_by: e.target.value })}><option value="">—</option>{Object.entries(people).map(([id, n]) => <option key={id} value={id}>{n}</option>)}</select></label>
          <label>Crew on site? (required)<select value={d.crew} onChange={(e) => setD({ ...d, crew: e.target.value })}><option value="">Choose</option><option value="yes">Yes</option><option value="no">No</option></select></label>
          <label>Time driven<input type="time" value={d.time_driven} onChange={(e) => setD({ ...d, time_driven: e.target.value })} /></label>
          <label>Link to photos<input placeholder="https://…" value={d.photos_url} onChange={(e) => setD({ ...d, photos_url: e.target.value })} /></label>
          <label>Link to document<input placeholder="https://…" value={d.doc_url} onChange={(e) => setD({ ...d, doc_url: e.target.value })} /></label>
        </div>
        <label>Notes<input value={d.notes} onChange={(e) => setD({ ...d, notes: e.target.value })} /></label>
        {msg && <span className="err">{msg}</span>}
        <div className="row"><button className="btn pri" onClick={save}>Save</button><button className="btn" onClick={() => setForm(false)}>Cancel</button></div>
      </div>}
      <table className="grid"><thead><tr><th>Drive</th><th>Date</th><th>Driven by</th><th>Crew</th><th>Time</th><th>Links</th><th>Notes</th><th>Send update</th></tr></thead><tbody>{drives.map((x) => (
        <tr key={x.id}><td>{x.name}</td><td>{fmtDate(x.drive_date)}</td><td>{x.driven_by ? people[x.driven_by] ?? '' : ''}</td><td>{x.crew_on_site ? 'Yes' : 'No'}</td><td>{fmtTime(x.time_driven)}</td>
          <td>{x.photos_url && <a href={x.photos_url} target="_blank" rel="noreferrer">Photos</a>} {x.doc_url && <a href={x.doc_url} target="_blank" rel="noreferrer">Document</a>}</td><td>{x.notes}</td><td><DriveEmailButtons drive={x} propertyId={x.property_id ?? propertyId} drivenByName={x.driven_by ? people[x.driven_by] ?? '' : ''} /></td></tr>))}
        {!drives.length && <tr><td colSpan={8} className="hint">No drive logs yet.</td></tr>}</tbody></table></div>
  );
}


/** Quick links for pages that are not the property page (Listing, Rehab): loads this opportunity's notes, attachments, photo links and drives. */
export function QuickLinksBar({ propertyId, opportunityId, openNotes, area, extra }: { extra?: ExtraTab; propertyId: string; opportunityId: string; openNotes?: number; area?: 'listing' | 'rehab' }) {
  const { profile } = useAuth();
  const [notes, setNotes] = useState<Note[]>([]); const [docs, setDocs] = useState<Doc[]>([]); const [drives, setDrives] = useState<Drive[]>([]); const [people, setPeople] = useState<Record<string, string>>({});
  const load = useCallback(async () => {
    const [n, d, g] = await Promise.all([supabase.from('notes').select('*').eq('property_id', propertyId).order('created_at', { ascending: false }), supabase.from('documents').select('*').eq('property_id', propertyId).order('created_at', { ascending: false }), supabase.from('drive_logs').select('*').eq('property_id', propertyId).order('drive_date', { ascending: false })]);
    const mine = (x: { opportunity_id?: string | null }) => !x.opportunity_id || x.opportunity_id === opportunityId;
    // on the Listing and Rehab pages: that section's notes, notes tagged All, Evergreen notes, and anything pinned Alert or Critical
    const seen = (x: Note) => !area || x.pin !== 'None' || !x.opportunity_id || (x.scope ?? 'all') === 'all' || x.scope === area;
    setNotes(((n.data ?? []) as Note[]).filter((x) => mine(x) && seen(x))); setDocs(((d.data ?? []) as Doc[]).filter(mine)); setDrives((g.data ?? []) as Drive[]);
  }, [propertyId, opportunityId, area]);
  useEffect(() => { void load(); void supabase.from('profiles').select('id,email,full_name').then(({ data }) => { const m: Record<string, string> = {}; (data ?? []).forEach((x) => { m[x.id as string] = displayName(x); }); setPeople(m); }); }, [load]);
  return <QuickLinks extra={extra} area={area} openNotes={openNotes} notes={notes} docs={docs} drives={drives} people={people} profileId={profile?.id ?? null} propertyId={propertyId} opps={[]} onAdd={async (x) => { await supabase.from('drive_logs').insert({ property_id: propertyId, ...x, opportunity_id: opportunityId }); await load(); }}
    onAddNote={async (n) => { await supabase.from('notes').insert({ property_id: propertyId, opportunity_id: opportunityId, author_id: profile?.id, pin: 'None', ...n }); await load(); }}
    onEditNote={async (id, v) => { await supabase.from('notes').update(v).eq('id', id); await load(); }} onRemoveNote={async (id) => { await supabase.from('notes').delete().eq('id', id); await load(); }}
    onAddDoc={async (d) => { await supabase.from('documents').insert({ property_id: propertyId, opportunity_id: opportunityId, ...d }); await load(); }} />;
}

function AddNote({ onAdd, area }: { onAdd: (n: { body: string; note_type: string; scope: string; description: string | null }) => void; area?: string }) {
  const [desc, setDesc] = useState(''); const [body, setBody] = useState(''); const [t, setT] = useState('Other'); const [sc, setSc] = useState(area ?? 'all');
  const go = () => { if (!body.trim()) return; onAdd({ body: body.trim(), note_type: t, scope: sc, description: desc.trim() || null }); setBody(''); setDesc(''); };
  return <div className="row"><select value={t} onChange={(e) => setT(e.target.value)}>{['Drive', 'Inspection', 'Walked', 'Other'].map((x) => <option key={x}>{x}</option>)}</select>
    <input style={{ width: 400 }} placeholder="Short description" value={desc} onChange={(e) => setDesc(e.target.value)} />
    <select value={sc} onChange={(e) => setSc(e.target.value)} title="Which section this note belongs to">{SCOPES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
    <input style={{ flex: 1 }} placeholder="Add a note" value={body} onChange={(e) => setBody(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') go(); }} /><button className="btn pri" disabled={!body.trim()} onClick={go}>+ Add note</button></div>;
}
const DOC_TYPES = ['Contract', 'Inspection', 'Title', 'Disclosure', 'Estimate', 'Other'];
function AddLink({ kind, onAdd }: { kind: 'attach' | 'photos'; onAdd: (d: { name: string; url: string; doc_type: string }) => void }) {
  const [name, setName] = useState(''); const [url, setUrl] = useState(''); const [t, setT] = useState('Other');
  const ok = name.trim() && /^https?:\/\//i.test(url.trim());
  const go = () => { if (!ok) return; onAdd({ name: name.trim(), url: url.trim(), doc_type: kind === 'photos' ? 'Photo link' : t }); setName(''); setUrl(''); };
  return <div className="row wrap"><input placeholder={kind === 'photos' ? 'Photo album name' : 'Name'} value={name} onChange={(e) => setName(e.target.value)} />
    <input style={{ flex: 1, minWidth: 200 }} placeholder="Link (https://… Drive, Dropbox, etc.)" value={url} onChange={(e) => setUrl(e.target.value)} />
    {kind === 'attach' && <select value={t} onChange={(e) => setT(e.target.value)}>{DOC_TYPES.map((x) => <option key={x}>{x}</option>)}</select>}
    <button className="btn pri" disabled={!ok} onClick={go}>{kind === 'photos' ? '+ Add photo link' : '+ Add attachment'}</button></div>;
}
