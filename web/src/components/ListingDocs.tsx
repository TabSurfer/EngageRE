import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { fmtDate } from '../lib/dates';

// Documents on the Listing page: four reference slots (links to files kept in Drive or Dropbox). Stored in the same documents table
// as Attachments in Quick links, so a link added here also shows there.
interface D { id: string; name: string; url: string; doc_type: string | null; created_at: string; opportunity_id: string | null }
const SLOTS: [string, string, string[]][] = [['Termite report', 'Termite report', ['Termite report']], ['Prelim / title report', 'Title', ['Title']], ['Disclosures', 'Disclosures', ['Disclosures', 'NHD']], ['Other', 'Other', []]];

export default function ListingDocs({ propertyId, opportunityId }: { propertyId: string; opportunityId: string }) {
  const [docs, setDocs] = useState<D[]>([]); const [add, setAdd] = useState<string | null>(null); const [f, setF] = useState({ name: '', url: '' }); const [err, setErr] = useState('');
  const load = useCallback(async () => {
    const { data, error } = await supabase.from('documents').select('id,name,url,doc_type,created_at,opportunity_id').eq('property_id', propertyId).order('created_at', { ascending: false });
    if (error) setErr(error.message);
    setDocs(((data ?? []) as D[]).filter((x) => x.doc_type !== 'Photo link' && (!x.opportunity_id || x.opportunity_id === opportunityId)));
  }, [propertyId, opportunityId]);
  useEffect(() => { void load(); }, [load]);
  const named = SLOTS.flatMap(([, , t]) => t);
  const inSlot = (label: string, types: string[]) => docs.filter((d) => (label === 'Other' ? !named.includes(d.doc_type ?? '') : types.includes(d.doc_type ?? '')));
  const save = async (type: string) => {
    if (!f.name.trim() || !/^https?:\/\//i.test(f.url.trim())) { setErr('Enter a name and a link that starts with https://'); return; }
    const { error } = await supabase.from('documents').insert({ property_id: propertyId, opportunity_id: opportunityId, name: f.name.trim(), url: f.url.trim(), doc_type: type });
    if (error) { setErr(error.message); return; }
    setAdd(null); setF({ name: '', url: '' }); setErr(''); await load();
  };
  const remove = async (id: string) => { if (!window.confirm('Remove this link? The file itself is not deleted.')) return; const { error } = await supabase.from('documents').delete().eq('id', id); if (error) setErr(error.message); else await load(); };
  return (
    <div className="card pad stack" style={{ background: '#F1F4F8', borderColor: '#CBD3E1' }}>
      <div className="row wrap"><b style={{ fontSize: 17 }}>Documents</b><span className="tag">{docs.length} {docs.length === 1 ? 'link' : 'links'}</span><span className="hint">Reference links to files in Drive or Dropbox. Nothing is uploaded here yet.</span></div>
      {err && <p className="err" style={{ margin: 0 }}>{err}</p>}
      <div className="esc-cols">{SLOTS.map(([label, type, types]) => { const items = inSlot(label, types); return (
        <div key={label} className="stack" style={{ gap: 6 }}>
          <div className="row" style={{ borderBottom: '2px solid #DDE3EE', paddingBottom: 4 }}><b style={{ textTransform: 'uppercase', fontSize: 12, letterSpacing: '.05em', color: '#5B6784' }}>{label}</b><span className="grow" /><button className="btn sm" onClick={() => { setAdd(add === label ? null : label); setF({ name: '', url: '' }); setErr(''); }}>+ Add link</button></div>
          {add === label && <div className="row wrap"><input style={{ width: 170 }} placeholder="Name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /><input style={{ flex: 1, minWidth: 180 }} placeholder="https://…" value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} /><button className="btn pri sm" onClick={() => void save(type)}>Save</button><button className="btn sm" onClick={() => setAdd(null)}>Cancel</button></div>}
          {items.map((d) => <div key={d.id} className="row" style={{ padding: '4px 0', borderBottom: '1px solid #E1E6F0' }}><a href={d.url} target="_blank" rel="noopener noreferrer" style={{ flex: 1, overflowWrap: 'anywhere' }}>{d.name}</a>{label === 'Other' && d.doc_type && <span className="tag">{d.doc_type}</span>}<span className="hint">{fmtDate(d.created_at.slice(0, 10))}</span><button className="link" onClick={() => void remove(d.id)}>Remove</button></div>)}
          {!items.length && add !== label && <span className="hint">No link added</span>}</div>); })}</div>
    </div>);
}
