import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';

/** A star that adds or removes a property, rehab or listing from the person's own watch list (shown on Today). */
export default function WatchStar({ kind, itemId, propertyId, small }: { kind: 'property' | 'rehab' | 'listing'; itemId: string; propertyId: string; small?: boolean }) {
  const [on, setOn] = useState<boolean | null>(null); const [err, setErr] = useState('');
  useEffect(() => { let live = true; void supabase.from('watchlist').select('id').eq('kind', kind).eq('item_id', itemId).maybeSingle().then(({ data }) => { if (live) setOn(!!data); }); return () => { live = false; }; }, [kind, itemId]);
  const toggle = async (e: React.MouseEvent) => {
    e.stopPropagation(); e.preventDefault(); if (on === null) return; const was = on; setOn(!was); setErr('');
    const { error } = was ? await supabase.from('watchlist').delete().eq('kind', kind).eq('item_id', itemId) : await supabase.from('watchlist').insert({ kind, item_id: itemId, property_id: propertyId });
    if (error) { setOn(was); setErr(error.message); }
  };
  const what = kind === 'property' ? 'property' : kind;
  return <button type="button" onClick={(e) => void toggle(e)} title={err || (on ? `On your watch list. Click to remove this ${what} from Today.` : `Add this ${what} to your watch list on Today`)}
    style={{ background: on ? '#FFF4CC' : 'transparent', border: '1px solid ' + (on ? '#E5B93A' : '#CBD3E1'), borderRadius: 8, cursor: 'pointer', padding: small ? '0 6px' : '2px 9px', fontSize: small ? 15 : 13.5, color: on ? '#B7791F' : '#667085', fontWeight: 600, lineHeight: small ? '22px' : '24px' }}>
    {on ? '★' : '☆'}{small ? '' : on ? ' Watching' : ' Watch'}</button>;
}
