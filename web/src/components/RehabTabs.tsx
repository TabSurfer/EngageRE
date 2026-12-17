import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { bidDue } from '../lib/bids';

/** The three Rehabs tabs. The Bids tab shows a red count when bid responses are overdue. */
export default function RehabTabs({ active }: { active: 'overview' | 'repairs' | 'bids' }) {
  const [late, setLate] = useState(0);
  useEffect(() => {
    void supabase.from('repair_bids').select('bid_date,response_days,status,received_date').eq('status', 'requested').then(({ data }) => {
      setLate((data ?? []).filter((b) => bidDue(b as Parameters<typeof bidDue>[0])?.overdue).length);
    });
  }, []);
  const tab = (k: typeof active, to: string, label: string, flag = 0) => {
    const inner = <>{label}{flag > 0 && <span title={flag + ' bid response' + (flag === 1 ? '' : 's') + ' overdue'} style={{ background: '#B42318', color: '#fff', borderRadius: 10, fontSize: 11, fontWeight: 700, padding: '1px 7px', marginLeft: 6 }}>{flag} overdue</span>}</>;
    return active === k ? <span className="chip on">{inner}</span> : <Link className="chip" to={to}>{inner}</Link>;
  };
  return <div className="row">{tab('overview', '/rehabs', 'Rehabs overview')}{tab('repairs', '/rehabs/repairs', 'Repairs in progress')}{tab('bids', '/rehabs/bids', 'Bids', late)}</div>;
}
