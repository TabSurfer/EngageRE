import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import AuctionTabs from '../components/AuctionTabs';
import AuctionPop from '../components/AuctionPop';
import { supabase } from '../lib/supabase';
import { localToday } from '../lib/dates';
import { BID_TIERS, DEFAULT_TIER, OUT_STYLE, NTS_OUT, addrOf, bidTo, dayName, fcOf, loadNts, mdy, outLabel, titleFlag, tm, t24, type NtsRow } from '../lib/nts';

// The Master Property List: every NTS by sale date, then sale time and place. An NTS with no result yet is Active.
// A property with two NTS shows both, each under its own sale date, so the one going soonest always comes first.
const FL: Record<string, string> = { green: '#12A150', yellow: '#E5A800', red: '#D92D20' };
const TCOL: Record<string, [string, string]> = { none: ['#9AA3B2', 'No title info'], clear: ['#12A150', 'Clear to bid'], bad: ['#D92D20', 'Bad title'] };
const money = (v: number | string | undefined) => { const n = Number(String(v ?? '').replace(/[^0-9.]/g, '')); return n ? '$' + Math.round(n).toLocaleString('en-US') : '—'; };
const num = (v: unknown) => { const n = Number(String(v ?? '').replace(/[^0-9.]/g, '')); return n ? Math.round(n).toLocaleString('en-US') : '—'; };
const addD = (iso: string, n: number) => { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
const PRESETS: [string, string][] = [['up', 'All upcoming'], ['2w', 'Next 2 weeks'], ['30', 'Next 30 days'], ['l30', 'Last 30 days'], ['l90', 'Last 90 days'], ['past', 'All past'], ['all', 'All dates']];
const rangeOf = (k: string, t: string): [string, string] => ({ up: [t, ''], '2w': [t, addD(t, 14)], '30': [t, addD(t, 30)], l30: [addD(t, -30), addD(t, -1)], l90: [addD(t, -90), addD(t, -1)], past: ['', addD(t, -1)], all: ['', ''] } as Record<string, [string, string]>)[k];
type Col = 'fl' | 'note' | 'bid' | 'occ' | 'sale' | 'a' | 'c' | 'mb' | 'ob' | 'fclp' | 'yr' | 'sf' | 'lot' | 'st' | 'map' | 'title';
const HEADS: [Col, string][] = [['fl', 'Flag'], ['note', 'Notes'], ['bid', 'Bid To'], ['occ', 'O'], ['sale', 'Time'], ['a', 'Address'], ['c', 'City'], ['mb', 'MB'], ['ob', 'OB'], ['fclp', 'FCL P'], ['yr', 'Yr'], ['sf', 'SqFt'], ['lot', 'Lot'], ['st', 'Status'], ['map', 'Map'], ['title', 'T']];
const W: Record<Col, string> = { fl: '28px', note: 'minmax(130px,1fr)', bid: '92px', occ: '22px', sale: '70px', a: 'minmax(160px,1.2fr)', c: 'minmax(90px,.8fr)', mb: '92px', ob: '92px', fclp: '54px', yr: '46px', sf: '58px', lot: '66px', st: '96px', map: '34px', title: '26px' };
const KEY = 'engage.auctions';

interface Prefs { day: string; from: string; to: string; preset: string; county: string; q: string; statuses: string[]; time: string; aps: string; sort: Col; dir: 1 | -1; hide: Col[]; view: 'table' | 'map' }
const loadPrefs = (): Prefs => {
  const t = localToday(), d: Prefs = { day: t, from: t, to: t, preset: '', county: '', q: '', statuses: ['open', 'purchased', 'third_party', 'reverted'], time: 'all', aps: '', sort: 'sale', dir: 1, hide: [], view: 'table' };
  try { const x = JSON.parse(localStorage.getItem(KEY) ?? 'null'); if (x && typeof x === 'object') return { ...d, ...x, day: x.day ? t : '', from: x.day ? t : x.from, to: x.day ? t : x.to }; } catch { /* ignore */ }
  return d;
};

export default function Auctions() {
  const [P, setP] = useState<Prefs>(loadPrefs); const set = (p: Partial<Prefs>) => setP((o) => ({ ...o, ...p }));
  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify(P)); } catch { /* ignore */ } }, [P]);
  const [raw, setRaw] = useState<NtsRow[]>([]); const [err, setErr] = useState(''); const [loading, setLoading] = useState(true);
  const [counties, setCounties] = useState<string[]>([]); const [adv, setAdv] = useState(false); const [shut, setShut] = useState<Record<string, boolean>>({}); const [pop, setPop] = useState<NtsRow | null>(null);
  const load = useCallback(async () => {
    setLoading(true); const r = await loadNts({ from: P.from || undefined, to: P.to || undefined }); setRaw(r.rows); setErr(r.error); setLoading(false);
  }, [P.from, P.to]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { void supabase.from('list_items').select('value').eq('kind', 'county').order('value').then(({ data }) => setCounties((data ?? []).map((x) => x.value as string))); }, []);

  const apnSet = useMemo(() => new Set(P.aps.split(/[\s,;]+/).map((x) => x.replace(/[^0-9a-z]/gi, '').toLowerCase()).filter(Boolean)), [P.aps]);
  const base = useMemo(() => {
    const q = P.q.trim().toLowerCase();
    return raw.filter((r) => r.properties && P.statuses.includes(r.outcome) && (!P.county || r.properties.county === P.county) && fcOf(r.data).saleDate &&
      (!apnSet.size || apnSet.has((r.properties.apn ?? '').replace(/[^0-9a-z]/gi, '').toLowerCase())) &&
      (!q || `${addrOf(r.properties)} ${r.properties.city} ${r.properties.zip ?? ''} ${r.properties.apn ?? ''} ${fcOf(r.data).trustee ?? ''} ${fcOf(r.data).saleNo ?? ''}`.toLowerCase().includes(q)));
  }, [raw, P.statuses, P.county, P.q, apnSet]);
  const times = useMemo(() => [...new Set(base.map((r) => t24(fcOf(r.data).saleTime)))].sort(), [base]);
  const key = (r: NtsRow, c: Col): string | number => { const p = r.properties!, f = fcOf(r.data), d = p.data ?? {};
    return c === 'sale' ? (f.saleDate ?? '') + t24(f.saleTime) + (f.place ?? '') : c === 'fl' ? ({ red: 0, yellow: 1, green: 2 } as Record<string, number>)[p.flag] ?? 3 : c === 'note' ? (d.s1note ?? '') : c === 'bid' ? bidTo(d, r.data) || 0 : c === 'occ' ? (d.occ ?? '') : c === 'a' ? addrOf(p) : c === 'c' ? p.city :
      c === 'mb' ? Number(f.minBid) || 0 : c === 'ob' ? Number(f.openBid) || 0 : c === 'fclp' ? Number(f.loanPos) || 0 : c === 'yr' ? Number(d.built) || 0 : c === 'sf' ? Number(String(d.sqft ?? '').replace(/\D/g, '')) || 0 : c === 'lot' ? Number(String(d.lot ?? '').replace(/\D/g, '')) || 0 : c === 'st' ? r.outcome : c === 'map' ? addrOf(p) : titleFlag(d); };
  const rows = useMemo(() => {
    const list = P.time === 'all' ? base : base.filter((r) => t24(fcOf(r.data).saleTime) === P.time);
    return [...list].sort((x, y) => { const a = key(x, P.sort), b = key(y, P.sort); const c = a < b ? -1 : a > b ? 1 : 0; return (c * P.dir) || (key(x, 'sale') < key(y, 'sale') ? -1 : key(x, 'sale') > key(y, 'sale') ? 1 : addrOf(x.properties).localeCompare(addrOf(y.properties))); });
  }, [base, P.time, P.sort, P.dir]); // eslint-disable-line react-hooks/exhaustive-deps
  const grouped = P.sort === 'sale' && P.dir === 1;
  const today = localToday();
  const shown = HEADS.filter(([c]) => !P.hide.includes(c)); const [colsOpen, setColsOpen] = useState(false);
  const addrFull = (r: NtsRow) => `${addrOf(r.properties)}, ${r.properties!.city}, CA ${r.properties!.zip ?? ''}`;
  // Map view: one card per sale location and time, with a driving route through its properties (Google Maps takes 9 stops at a time)
  const mapGroups = (() => { const m = new Map<string, NtsRow[]>(); rows.forEach((r) => { const f = fcOf(r.data), k = (f.saleDate ?? '') + ' ' + t24(f.saleTime) + ' ' + (f.place ?? ''); m.set(k, [...(m.get(k) ?? []), r]); }); return [...m.entries()]; })();
  const route = (list: NtsRow[]) => { const a = list.map(addrFull); return 'https://www.google.com/maps/dir/' + a.map(encodeURIComponent).join('/'); };

  const chip = (on: boolean): React.CSSProperties => ({ padding: '4px 12px', borderRadius: 999, fontSize: 12.5, fontWeight: 600, cursor: 'pointer', border: '1px solid ' + (on ? '#1D4ED8' : '#9AA7BF'), background: on ? '#1D4ED8' : '#fff', color: on ? '#fff' : '#1F2937' });
  const advN = (P.preset || (P.from !== P.to) ? 1 : 0) + (P.statuses.length !== 4 || P.statuses.includes('canceled') ? 1 : 0) + (apnSet.size ? 1 : 0);
  const dayLine = (iso: string) => dayName(iso) + ' ' + mdy(iso) + (iso === today ? ' (today)' : '');
  const rowEl = (r: NtsRow) => {
    const p = r.properties!, f = fcOf(r.data), d = p.data ?? {}, b = bidTo(d, r.data, DEFAULT_TIER), [bg, fg] = (OUT_STYLE[r.outcome] ?? '#EEF1F6|#344054').split('|'), tf = titleFlag(d);
    const occ = d.occ === 'Occupied' ? 'O' : d.occ === 'Vacant' ? 'V' : '';
    const cells: Record<Col, React.ReactNode> = {
      fl: <span style={{ display: 'flex', justifyContent: 'center' }} title={p.flag}><i style={{ width: 12, height: 12, borderRadius: '50%', display: 'block', background: FL[p.flag] ?? 'transparent' }} /></span>,
      note: <span title={d.s1note} style={{ fontWeight: 700, fontSize: 12.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: p.flag === 'red' ? '#B42318' : undefined }}>{d.s1note}</span>,
      bid: <span style={{ fontWeight: 700, color: '#1E3A8A', borderLeft: '2px solid #C5D2EA', paddingLeft: 10 }} title={`Highest bid that still returns ${DEFAULT_TIER}%`}>{Number.isFinite(b) ? money(b) : '—'}</span>,
      occ: <span style={{ display: 'inline-flex', width: 20, height: 20, borderRadius: '50%', alignItems: 'center', justifyContent: 'center', fontSize: 11, fontWeight: 700, ...(occ ? { background: '#4B5563', color: '#fff' } : {}) }}>{occ}</span>,
      sale: <button type="button" title="Edit sale date, status, flag and notes" onClick={() => setPop(r)} style={{ background: 'none', border: 'none', padding: 0, textAlign: 'left', color: '#1D4ED8', fontWeight: 700, textDecoration: 'underline', cursor: 'pointer', font: 'inherit' }}>{tm(f.saleTime).replace(' ', '\u00A0')}</button>,
      a: <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}><Link to={`/properties/${p.id}`}><b>{addrOf(p)}</b></Link>{r.label !== 'NTS 1' && <span className="tag" style={{ marginLeft: 6 }} title="This property has more than one trustee sale">{r.label}</span>}</span>,
      c: <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.city}</span>,
      mb: <span>{money(f.minBid)}</span>,
      ob: <span>{money(f.openBid)}</span>,
      fclp: <span>{Number(f.loanPos) > 1 ? <span style={{ display: 'inline-block', minWidth: 22, textAlign: 'center', padding: '2px 6px', borderRadius: 6, background: '#D92D20', color: '#fff', fontWeight: 700 }}>{f.loanPos}</span> : <b>{f.loanPos || '—'}</b>}</span>,
      yr: <span>{d.built || '—'}</span>,
      sf: <span>{num(d.sqft)}</span>,
      lot: <span>{num(d.lot)}</span>,
      st: <span><span className="tag" style={{ background: bg, color: fg }}>{outLabel(r.outcome)}</span></span>,
      map: <a href={'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(`${addrOf(p)}, ${p.city}, ${p.zip ?? ''}`)} target="_blank" rel="noopener noreferrer" aria-label="Open in Google Maps">Map</a>,
      title: <span title={TCOL[tf][1]}><span style={{ display: 'inline-flex', width: 22, height: 22, borderRadius: '50%', alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 700, color: '#fff', background: TCOL[tf][0] }}>T</span></span> };
    const cols = HEADS.filter(([c]) => !P.hide.includes(c)).map(([c]) => c);
    return <div key={r.id} style={{ display: 'grid', gridTemplateColumns: cols.map((c) => W[c]).join(' '), gap: 6, padding: '8px 16px', borderTop: '1px solid #E7EBF3', fontSize: 13, alignItems: 'center', background: r.outcome === 'purchased' ? '#DDF3E4' : r.outcome === 'open' ? (f.saleDate === today ? '#FFFBEB' : undefined) : '#FCE4E2' }}>{cols.map((c) => <span key={c} style={{ display: 'contents' }}>{cells[c]}</span>)}</div>;
  };
  const items: React.ReactNode[] = []; let ld = '', lg = '';
  rows.forEach((r) => {
    const f = fcOf(r.data);
    if (grouped) {
      if (f.saleDate !== ld) { ld = f.saleDate!; lg = ''; const n = rows.filter((x) => fcOf(x.data).saleDate === ld).length; items.push(<div key={'d' + ld} className="row" style={{ padding: '8px 16px', background: '#DCE5F5', borderTop: '1px solid #C5D2EA', fontWeight: 700 }}><span>{dayLine(ld)}</span><span className="hint" style={{ fontWeight: 500 }}>{n} {n === 1 ? 'property' : 'properties'}</span></div>); }
      const g = (f.saleDate ?? '') + t24(f.saleTime) + (f.place ?? '');
      if (g !== lg) { lg = g; const n = rows.filter((x) => (fcOf(x.data).saleDate ?? '') + t24(fcOf(x.data).saleTime) + (fcOf(x.data).place ?? '') === g).length; const open = !shut[g];
        items.push(<button key={'g' + g} type="button" onClick={() => setShut({ ...shut, [g]: open })} style={{ display: 'flex', width: '100%', gap: 10, alignItems: 'center', padding: '7px 16px', background: '#EEF2F9', border: 'none', borderTop: '1px solid #DDE3EE', font: 'inherit', fontSize: 12.5, fontWeight: 700, textAlign: 'left', cursor: 'pointer' }}><span style={{ width: 14 }}>{open ? '▾' : '▸'}</span><span>{tm(f.saleTime)} — {f.place || 'Place not set'}</span><span className="hint" style={{ fontWeight: 500 }}>({n})</span></button>); }
      if (shut[g]) return;
    }
    items.push(rowEl(r));
  });

  return (
    <div className="stack">
      <div><h1 style={{ margin: 0 }}>Master Property List</h1><span className="hint">View and manage auction properties. Any NTS without a status is still Active. A property with two sales shows both, soonest first.</span></div>
      <AuctionTabs active="master" />
      <div className="card pad stack" style={{ position: 'relative' }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) minmax(0,1fr) minmax(0,1.4fr) auto', gap: 14, alignItems: 'end' }}>
          <label>County<select value={P.county} onChange={(e) => set({ county: e.target.value, time: 'all' })}><option value="">All counties</option>{counties.map((c) => <option key={c}>{c}</option>)}</select></label>
          <label>Sale date<span className="row" style={{ gap: 6, flexWrap: 'nowrap' }}><input type="date" value={P.day} onChange={(e) => set(e.target.value ? { day: e.target.value, from: e.target.value, to: e.target.value, preset: '', time: 'all' } : { day: '', from: localToday(), to: '', preset: 'up', time: 'all' })} /><button className="btn" onClick={() => set({ day: today, from: today, to: today, preset: '', time: 'all' })}>Today</button></span></label>
          <label>Search<input value={P.q} onChange={(e) => set({ q: e.target.value, time: 'all' })} placeholder="Address, city, ZIP, APN, trustee, TS #…" /></label>
          <button className="btn" onClick={() => setAdv(!adv)}>Advanced search{advN > 0 && <span className="tag" style={{ background: '#1D4ED8', color: '#fff', marginLeft: 6 }}>{advN}</span>}</button></div>
        {adv && <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0,1fr))', gap: 20, paddingTop: 12, borderTop: '1px solid #E7EBF3' }}>
          <div className="stack" style={{ gap: 8 }}><span className="hint"><b>SALE DATES</b></span><div className="row wrap" style={{ gap: 6 }}>{PRESETS.map(([k, l]) => <button key={k} style={chip(P.preset === k)} onClick={() => { const [a, b] = rangeOf(k, today); set({ preset: k, from: a, to: b, day: '', time: 'all' }); }}>{l}</button>)}</div>
            <div className="row" style={{ gap: 8 }}><label style={{ flex: 1 }}>From<input type="date" value={P.from} onChange={(e) => set({ from: e.target.value, preset: '', day: '', time: 'all' })} /></label><label style={{ flex: 1 }}>To<input type="date" value={P.to} onChange={(e) => set({ to: e.target.value, preset: '', day: '', time: 'all' })} /></label></div></div>
          <div className="stack" style={{ gap: 8 }}><span className="hint"><b>STATUS</b></span><div className="row wrap" style={{ gap: 6 }}>{NTS_OUT.map(([k, l]) => <button key={k} style={chip(P.statuses.includes(k))} onClick={() => set({ statuses: P.statuses.includes(k) ? P.statuses.filter((x) => x !== k) : [...P.statuses, k], time: 'all' })}>{l}</button>)}</div>
            <span className="hint">Active means no result yet. Canceled sales are hidden unless you turn them on.</span></div>
          <div className="stack" style={{ gap: 8 }}><span className="hint"><b>SEARCH A LIST OF APNS</b></span><textarea rows={3} value={P.aps} onChange={(e) => set({ aps: e.target.value, time: 'all' })} placeholder="Paste APNs, one per line or separated by commas" />
            <button className="btn sm" style={{ alignSelf: 'flex-start' }} onClick={() => { const t = localToday(); set({ day: t, from: t, to: t, preset: '', county: '', q: '', statuses: ['open', 'purchased', 'third_party', 'reverted'], time: 'all', aps: '' }); }}>Reset filters</button></div></div>}
      </div>
      <div className="card pad row wrap"><span className="hint"><b>SALE TIME</b></span>
        <button style={chip(P.time === 'all')} onClick={() => set({ time: 'all' })}>All ({base.length})</button>
        {times.map((t) => <button key={t} style={chip(P.time === t)} onClick={() => set({ time: t })}>{tm(t)} ({base.filter((r) => t24(fcOf(r.data).saleTime) === t).length})</button>)}
        <span className="grow" /><span className="hint">{rows.length} {rows.length === 1 ? 'property' : 'properties'}</span><div style={{ position: 'relative' }}><button className="btn sm" onClick={() => setColsOpen(!colsOpen)}>Columns</button>{colsOpen && <div className="card pad" style={{ position: 'absolute', right: 0, top: 34, zIndex: 20, width: 200, boxShadow: '0 6px 20px rgba(0,0,0,.18)' }}>{HEADS.map(([c, l]) => <label key={c} style={{ display: 'flex', gap: 8, padding: '2px 0' }}><input type="checkbox" checked={!P.hide.includes(c)} onChange={() => set({ hide: P.hide.includes(c) ? P.hide.filter((x) => x !== c) : [...P.hide, c] })} />{l}</label>)}<button className="btn sm" style={{ marginTop: 6 }} onClick={() => set({ hide: [] })}>Show all</button></div>}</div><button style={chip(P.view === 'table')} onClick={() => set({ view: 'table' })}>Table</button><button style={chip(P.view === 'map')} onClick={() => set({ view: 'map' })}>Map</button>{!grouped && <button className="btn sm" onClick={() => set({ sort: 'sale', dir: 1 })}>Group by date and time again</button>}</div>
      {err && <p className="err" style={{ margin: 0 }}>{err}</p>}
      {P.view === 'map' && <div className="stack">{mapGroups.map(([k, list]) => { const f = fcOf(list[0].data); const chunks: NtsRow[][] = []; for (let n = 0; n < list.length; n += 9) chunks.push(list.slice(n, n + 9));
        return <div key={k} className="card pad stack" style={{ gap: 8 }}><div className="row wrap"><b>{mdy(f.saleDate)} {tm(f.saleTime)} — {f.place || 'Place not set'}</b><span className="hint">({list.length})</span><span className="grow" />
          {f.place && <a className="btn sm" target="_blank" rel="noopener noreferrer" href={'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(f.place)}>Sale location</a>}
          {chunks.map((c, n) => <a key={n} className="btn sm pri" target="_blank" rel="noopener noreferrer" href={route(c)}>{chunks.length > 1 ? `Route ${n + 1} (${c.length} stops)` : `Route (${c.length} ${c.length === 1 ? 'stop' : 'stops'})`}</a>)}</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(300px,1fr))', gap: 6 }}>{list.map((r) => <a key={r.id} target="_blank" rel="noopener noreferrer" href={'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(addrFull(r))} style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '4px 8px', border: '1px solid #E7EBF3', borderRadius: 6 }}><i style={{ width: 10, height: 10, borderRadius: '50%', background: FL[r.properties!.flag] ?? '#C5CBD6' }} /><span style={{ flex: 1 }}>{addrOf(r.properties)}, {r.properties!.city}</span><b>{money(bidTo(r.properties!.data ?? {}, r.data, DEFAULT_TIER))}</b></a>)}</div></div>; })}
        {!mapGroups.length && <div className="hint">{loading ? 'Loading…' : 'No properties match these filters.'}</div>}<p className="hint">Map view opens each address or a driving route in Google Maps, one card per sale time and place (up to 9 stops per route). Bid To is shown on the right.</p></div>}
      {P.view === 'table' && <div className="card" style={{ overflow: 'hidden' }}><div style={{ overflowX: 'auto' }}><div style={{ minWidth: 1100 }}>
        <div style={{ display: 'grid', gridTemplateColumns: shown.map(([c]) => W[c]).join(' '), gap: 6, padding: '9px 16px', background: '#1E3A8A', color: '#fff', fontSize: 12, fontWeight: 700, alignItems: 'center' }}>
          {shown.map(([c, l]) => <button key={c} type="button" onClick={() => set(P.sort === c ? { dir: (-P.dir) as 1 | -1 } : { sort: c, dir: 1 })} style={{ background: 'none', border: 'none', color: '#fff', font: 'inherit', textAlign: 'left', padding: 0, cursor: 'pointer' }}>{l}{P.sort === c ? (P.dir > 0 ? ' ↑' : ' ↓') : ''}</button>)}</div>
        {items}
        {!rows.length && <div className="hint" style={{ padding: '22px 16px' }}>{loading ? 'Loading…' : 'No properties match these filters.'}</div>}
      </div></div></div>}
      <p className="hint">Click a column heading to sort (sorting by anything other than Time turns grouping off). Click a time to change the sale date, status, flag or notes. Bid To is the highest bid that still returns {DEFAULT_TIER}% (tiers: {BID_TIERS.join(', ')}%), from the comp value, rehab and costs on the property, rounded down to $1,000. The first-column dot is the Section 1 flag. FCL P is red when the foreclosing loan is not the 1st. T is the title flag: grey no title info, green clear to bid, red bad title. A purchased row turns green; other closed statuses turn red.</p>
      {pop && <AuctionPop row={pop} onClose={() => setPop(null)} onSaved={() => { setPop(null); void load(); }} />}
    </div>);
}
