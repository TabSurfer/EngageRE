import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import QuickContact from './QuickContact';

interface Item { id: string; name: string; tags: string[] }
let cache: { contact?: Promise<Item[]>; account?: Promise<Item[]> } = {};
const fetchList = (kind: 'contact' | 'account') => (cache[kind] ??= Promise.resolve(kind === 'contact' ? supabase.from('contacts').select('id,name,kinds').order('name') : supabase.from('accounts').select('id,name,types').order('name'))
  .then(({ data }) => ((data ?? []) as { id: string; name: string; kinds?: string[]; types?: string[] }[]).map((x) => ({ id: x.id, name: x.name, tags: x.kinds ?? x.types ?? [] }))));

/** A CRM dropdown with a + to add a new contact or account without leaving the page.
 *  `tags` narrows the list to matching types (all are shown when none match) and sets the type of anything newly added. */
export default function CrmSelect({ kind, tags, value, onChange, onCreated, style }: { kind: 'contact' | 'account'; tags?: string[]; value: string; onChange: (id: string, name?: string) => void; onCreated?: () => void; style?: React.CSSProperties }) {
  const [items, setItems] = useState<Item[]>([]); const [add, setAdd] = useState(false);
  useEffect(() => { void fetchList(kind).then(setItems); }, [kind]);
  const match = tags?.length ? items.filter((i) => i.tags.some((t) => tags.includes(t)) || i.id === value) : items;
  const list = match.length ? match : items;
  return (
    <span className="row" style={{ gap: 4, flexWrap: 'nowrap', ...style }}>
      <select style={{ flex: 1, minWidth: 0 }} value={value} onChange={(e) => onChange(e.target.value, items.find((i) => i.id === e.target.value)?.name)}><option value="">— none —</option>{list.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}</select>
      <button type="button" className="btn" title={kind === 'contact' ? 'Add a new contact to the CRM' : 'Add a new account to the CRM'} onClick={() => setAdd(true)}>+</button>
      {add && <QuickContact account={kind === 'account'} kinds={tags?.length ? [tags[0]] : [kind === 'contact' ? 'Other' : 'Other']} title={kind === 'contact' ? 'Add contact to CRM' : 'Add account to CRM'} onClose={() => setAdd(false)}
        onCreated={(c) => { cache = {}; void fetchList(kind).then(setItems); onChange(c.id, c.name); setAdd(false); onCreated?.(); }} />}
    </span>);
}
