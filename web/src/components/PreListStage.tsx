import { Link } from 'react-router-dom';
import { fmtDate, localToday } from '../lib/dates';

export interface PreRehab { id: string; start_date: string | null; orig_end_date: string | null; ext_end_date: string | null; actual_end_date: string | null }
const dd = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);

/** The stage between purchase and listing (Eviction, Rehab or Hold): its status, end date, and a countdown to listing with a flag at one week or less. */
export default function PreListStage({ purchaseDate, data, rehab, compact }: { purchaseDate?: string | null; data: Record<string, unknown> | null | undefined; rehab: PreRehab | null; compact?: boolean }) {
  const hist = ((data?.trk as { hist?: Record<string, { start?: string; end?: string; status?: string }> } | undefined)?.hist ?? {});
  const items: { k: string; st: string; end: string; lab: string; link?: string }[] = [];
  if (rehab && (rehab.start_date || rehab.orig_end_date || rehab.ext_end_date || rehab.actual_end_date))
    items.push({ k: 'Rehab', st: rehab.actual_end_date ? 'Done' : rehab.start_date ? 'In progress' : 'Not started', end: rehab.actual_end_date ?? rehab.ext_end_date ?? rehab.orig_end_date ?? '', lab: rehab.actual_end_date ? 'Completed' : rehab.ext_end_date ? 'Extended to' : 'Original end', link: `/rehabs/${rehab.id}` });
  for (const k of ['Eviction', 'Hold']) {
    const h = hist[k]; if (!h || (!h.start && !h.end)) continue;
    const st = h.status && h.status !== 'Auto' ? h.status : h.end ? 'Done' : h.start ? 'In progress' : 'Not started';
    items.push({ k, st, end: h.end ?? '', lab: st === 'Done' ? 'Completed' : 'Est. end' });
  }
  return <span className="row wrap" style={{ gap: 8, alignItems: 'center' }}>
    {!compact && <span className="hint">Purchased {purchaseDate ? fmtDate(purchaseDate) : ''} →</span>}
    {!items.length && <span className="hint">no Eviction, Rehab or Hold stage set</span>}
    {items.map((x) => { const live = x.st !== 'Done' && !!x.end, left = live ? dd(localToday(), x.end) : null, flag = left !== null && left <= 7;
      return <span key={x.k} className="row" style={{ gap: 8, border: '1px solid ' + (flag ? '#F4B4AE' : '#E7EBF3'), background: flag ? '#FEF3F2' : '#fff', borderRadius: 8, padding: '4px 10px' }}>
        {x.link ? <Link to={x.link}><b>{x.k}</b></Link> : <b>{x.k}</b>}<span className={'tag' + (x.st === 'Done' ? ' st-purchased' : '')}>{x.st}</span>
        {x.end && <span className="hint">{x.lab} {fmtDate(x.end)}</span>}
        {left !== null && <span>Est. days to list <b style={flag ? { color: '#B42318' } : undefined}>{left}</b>{flag && <b style={{ color: '#B42318' }} title="One week or less (or past due)"> ⚑</b>}</span>}</span>; })}</span>;
}
