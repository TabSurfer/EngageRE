import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { localToday } from '../lib/dates';

/** Master List | Update List. The Update List tab shows a red count of NTS whose sale date has passed with no result. */
export default function AuctionTabs({ active }: { active: 'master' | 'update' }) {
  const [n, setN] = useState(0);
  useEffect(() => {
    void supabase.from('opportunities').select('id', { count: 'exact', head: true }).eq('type', 'nts').eq('outcome', 'open').filter('data->fc->>saleDate', 'lt', localToday()).then(({ count }) => setN(count ?? 0));
  }, []);
  const badge = n > 0 && <span title={n + ' sale' + (n === 1 ? '' : 's') + ' past the sale date with no result'} style={{ background: '#B42318', color: '#fff', borderRadius: 10, fontSize: 11, fontWeight: 700, padding: '1px 7px', marginLeft: 6 }}>{n}</span>;
  return <div className="row">{active === 'master' ? <span className="chip on">Master list</span> : <Link className="chip" to="/auctions">Master list</Link>}
    {active === 'update' ? <span className="chip on">Update list{badge}</span> : <Link className="chip" to="/auctions/update">Update list{badge}</Link>}</div>;
}
