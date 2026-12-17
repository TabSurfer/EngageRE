import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { offerClock } from '../lib/offers';

/** The Listings tabs. The Offers tab shows a red count of offers that need a response (or whose buyer response is late). */
export default function ListingTabs({ active }: { active: 'overview' | 'offers' }) {
  const [late, setLate] = useState(0);
  useEffect(() => {
    void supabase.from('listing_offers').select('status,offer_date,data').in('status', ['new', 'countered']).then(({ data }) => {
      setLate((data ?? []).filter((o) => offerClock(o as Parameters<typeof offerClock>[0])?.overdue).length);
    });
  }, []);
  const badge = late > 0 && <span title={late + ' offer response' + (late === 1 ? '' : 's') + ' overdue'} style={{ background: '#B42318', color: '#fff', borderRadius: 10, fontSize: 11, fontWeight: 700, padding: '1px 7px', marginLeft: 6 }}>{late}</span>;
  return <div className="row">{active === 'overview' ? <span className="chip on">Listings overview</span> : <Link className="chip" to="/listings">Listings overview</Link>}
    {active === 'offers' ? <span className="chip on">Offers{badge}</span> : <Link className="chip" to="/listings/offers">Offers{badge}</Link>}</div>;
}
