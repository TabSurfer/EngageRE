import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import QuickContact from './QuickContact';

interface Item { id: string; name: string; tags: string[]; counties: string[] }
interface Raw { id: string; name: string; kinds?: string[]; types?: string[]; counties?: string[] | null; account_id?: string | null }
const cache: { contact?: { t: number; p: Promise<Item[]> }; account?: { t: number; p: Promise<Item[]> } } = {};
const OTHER = '__other';
// A contact counts under its own types and counties, plus its company's (a contractor saved only on the company still shows up)
const fetchList = (kind: 'contact' | 'account') => {
  const c = cache[kind]; if (c && Date.now() - c.t < 10000) return c.p;
  const p = (async () => {
    if (kind === 'account') { const { data } = await supabase.from('accounts').select('id,name,types,counties').order('name'); return ((data ?? []) as Raw[]).map((x) => ({ id: x.id, name: x.name, tags: x.types ?? [], counties: x.counties ?? [] })); }
    const [c1, a1] = await Promise.all([supabase.from('contacts').select('id,name,kinds,counties,account_id').order('name'), supabase.from('accounts').select('id,types,counties')]);
    const acc = new Map(((a1.data ?? []) as Raw[]).map((x) => [x.id, x]));
    return ((c1.data ?? []) as Raw[]).map((x) => { const ac = x.account_id ? acc.get(x.account_id) : undefined; const own = x.counties ?? []; return { id: x.id, name: x.name, tags: [...new Set([...(x.kinds ?? []), ...(ac?.types ?? [])])], counties: own.length ? own : (ac?.counties ?? []) }; });
  })();
  cache[kind] = { t: Date.now(), p }; return p;
};
const cn = (s: string) => s.toLowerCase().replace(/\s*county\s*$/, '').trim();

/** A CRM dropdown with a + to add a new contact or account without leaving the page.
 *  `tags` puts matching types first (nothing is hidden: everyone else sits under "All other"), and `county` puts people who work that county first.
 *  `allowOther` adds an "Other" choice (value "__other") for a name that is not in the CRM. */
export const OTHER_VENDOR = OTHER;
export default function CrmSelect({ kind, tags, county, onlyCounty, allowOther, value, onChange, onCreated, style }: { kind: 'contact' | 'account'; tags?: string[]; county?: string; onlyCounty?: boolean; allowOther?: boolean; value: string; onChange: (id: string, name?: string) => void; onCreated?: () => void; style?: React.CSSProperties }) {
  const [items, setItems] = useState<Item[]>([]); const [add, setAdd] = useState(false);
  useEffect(() => { void fetchList(kind).then(setItems); }, [kind]);
  const lc = (tags ?? []).map((t) => t.toLowerCase());
  const typed = (i: Item) => !tags?.length || i.tags.some((t) => lc.includes(t.toLowerCase()));
  const here = (i: Item) => !county || !i.counties.length || i.counties.some((c) => cn(c) === cn(county));
  const g1 = items.filter((i) => typed(i) && here(i)), g2 = items.filter((i) => typed(i) && !here(i)), g3 = items.filter((i) => !typed(i));
  const opt = (i: Item) => <option key={i.id} value={i.id}>{i.name}</option>;
  const groups: [string, Item[]][] = tags?.length ? [[county ? `${tags[0]}s and vendors in ${county}` : 'Matching types', g1], ['Same type, other counties', g2], ['All other contacts', g3]] : [['', items]];
  // onlyCounty: list only people tagged with this county in the CRM (plus whoever is already chosen, so a saved choice never vanishes)
  const shown = (onlyCounty && county ? [[groups[0][0], [...g1.filter((i) => i.counties.some((c) => cn(c) === cn(county))), ...items.filter((i) => i.id === value && !(typed(i) && i.counties.some((c) => cn(c) === cn(county))))]] as [string, Item[]]] : groups).filter(([, l]) => l.length);
  return (
    <span className="row" style={{ gap: 4, flexWrap: 'nowrap', ...style }}>
      <select style={{ flex: 1, minWidth: 0 }} value={value} onChange={(e) => onChange(e.target.value, items.find((i) => i.id === e.target.value)?.name)}><option value="">— none —</option>{shown.map(([lab, l]) => shown.length > 1 ? <optgroup key={lab} label={lab}>{l.map(opt)}</optgroup> : l.map(opt))}{allowOther && <option value={OTHER}>Other (type a name)</option>}</select>
      <button type="button" className="btn" title={kind === 'contact' ? 'Add a new contact to the CRM' : 'Add a new account to the CRM'} onClick={() => setAdd(true)}>+</button>
      {add && <QuickContact account={kind === 'account'} kinds={tags?.length ? [tags[0]] : [kind === 'contact' ? 'Other' : 'Other']} title={kind === 'contact' ? 'Add contact to CRM' : 'Add account to CRM'} onClose={() => setAdd(false)}
        onCreated={(c) => { delete cache[kind]; void fetchList(kind).then(setItems); onChange(c.id, c.name); setAdd(false); onCreated?.(); }} />}
    </span>);
}
