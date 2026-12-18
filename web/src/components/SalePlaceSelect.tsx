import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';

const cn = (s: string) => s.toLowerCase().replace(/\s*county\s*$/, '').trim();
const OTHER = '__other';

/** Sale place dropdown for an NTS. Options are the county's places from Users and settings → NTS sale places (typed "County | Place"),
 *  plus any place already used on an NTS in the same county. "Other" lets you type one. */
export default function SalePlaceSelect({ county, value, onChange }: { county: string | null | undefined; value: string; onChange: (v: string) => void }) {
  const [opts, setOpts] = useState<string[]>([]); const [other, setOther] = useState(false);
  useEffect(() => {
    if (!county) { setOpts([]); return; }
    let live = true;
    void (async () => {
      const [li, used] = await Promise.all([
        supabase.from('list_items').select('value').eq('kind', 'sale_place').order('sort'),
        supabase.from('opportunities').select('data, properties!inner(county)').eq('type', 'nts').eq('properties.county', county).limit(1000)]);
      const set = new Set<string>();
      ((li.data ?? []) as { value: string }[]).forEach((r) => { const [c, ...p] = r.value.split('|'); if (p.length && cn(c) === cn(county) && p.join('|').trim()) set.add(p.join('|').trim()); });
      ((used.data ?? []) as unknown as { data?: { fc?: { place?: string } } }[]).forEach((r) => { const pl = r.data?.fc?.place?.trim(); if (pl) set.add(pl); });
      if (live) setOpts([...set].sort());
    })();
    return () => { live = false; };
  }, [county]);
  const typed = other || (!!value && !opts.includes(value));
  return (
    <span className="stack" style={{ gap: 4 }}>
      <select value={typed ? OTHER : value} onChange={(e) => { if (e.target.value === OTHER) { setOther(true); onChange(''); } else { setOther(false); onChange(e.target.value); } }}>
        <option value="">{county ? (opts.length ? 'Choose the sale place' : `No places saved for ${county} yet`) : 'No county on this property'}</option>
        {opts.map((o) => <option key={o} value={o}>{o}</option>)}<option value={OTHER}>Other (type it)</option></select>
      {typed && <input placeholder="Type the sale place" value={value} onChange={(e) => onChange(e.target.value)} />}
    </span>);
}
