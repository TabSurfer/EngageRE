import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { displayName } from '../lib/types';
import { parseCsv } from '../lib/csv';
import { fcOf, t24, buildTds, addPrior, ORD, type Fc, type Td } from '../lib/nts';
import { localToday } from '../lib/dates';

// Where each piece of a row goes. Property fields are columns on the property; data fields live in the property's profile (Section 2).
type FieldKey = 'radar_id' | 'apn' | 'street' | 'city' | 'state' | 'zip' | 'county' | 'owner_name' | 'use' | 'sqft' | 'lot' | 'built' | 'beds' | 'baths' | 'stories' | 'garage' | 'pool' | 'legal' | 'lastXfer' | 'xferAmt' | 'taxVal' | 'taxYr' | 'ownerOcc' | 'radarVal' | 'radarEquity' | 'radarListed' | 'radarListPrice' | 'radarDom' | 'rooms';
const FIELDS: { k: FieldKey; label: string; radar: string; guess: string[] }[] = [
  { k: 'street', label: 'Street address', radar: 'Address', guess: ['address', 'street', 'property address', 'mailing street'] },
  { k: 'city', label: 'City', radar: 'City', guess: ['city', 'property city'] },
  { k: 'state', label: 'State', radar: 'State', guess: ['state', 'state/province', 'property state'] },
  { k: 'zip', label: 'ZIP', radar: 'ZIP', guess: ['zip', 'zip code', 'postal code', 'zip/postal code'] },
  { k: 'county', label: 'County', radar: 'County', guess: ['county'] },
  { k: 'apn', label: 'APN', radar: 'APN', guess: ['apn', 'parcel', 'parcel number', 'assessor parcel number'] },
  { k: 'radar_id', label: 'Radar ID', radar: 'Radar ID', guess: ['radar id', 'radarid'] },
  { k: 'owner_name', label: 'Owner of record', radar: 'Owner', guess: ['owner', 'owner name', 'owner of record', 'name', 'full name'] },
  { k: 'use', label: 'Use / type', radar: 'Type', guess: ['type', 'property type', 'use'] },
  { k: 'beds', label: 'Beds', radar: 'Beds', guess: ['beds', 'bedrooms'] },
  { k: 'baths', label: 'Baths', radar: 'Baths', guess: ['baths', 'bathrooms'] },
  { k: 'sqft', label: 'Sq Ft', radar: 'Sq Ft', guess: ['sq ft', 'sqft', 'living area', 'building sqft'] },
  { k: 'lot', label: 'Lot Sq Ft', radar: 'Lot SqFt', guess: ['lot sqft', 'lot size', 'lot sq ft'] },
  { k: 'built', label: 'Year built', radar: 'Yr Built', guess: ['yr built', 'year built'] },
  { k: 'stories', label: 'Stories', radar: 'Stories', guess: ['stories'] },
  { k: 'garage', label: 'Parking / garage', radar: 'Garage', guess: ['garage', 'parking'] },
  { k: 'pool', label: 'Pool', radar: 'Pool?', guess: ['pool', 'pool?'] },
  { k: 'rooms', label: 'Rooms', radar: 'Rooms', guess: ['rooms'] },
  { k: 'legal', label: 'Legal description', radar: 'Legal Description', guess: ['legal description', 'legal'] },
  { k: 'lastXfer', label: 'Last transfer date', radar: 'Purchase Date', guess: ['purchase date', 'last sale date', 'last transfer'] },
  { k: 'xferAmt', label: 'Transfer amount', radar: 'Purchase Amt', guess: ['purchase amt', 'purchase amount', 'last sale price'] },
  { k: 'taxVal', label: 'Assessed (tax) value', radar: 'Assd Val', guess: ['assd val', 'assessed value'] },
  { k: 'taxYr', label: 'Tax year', radar: 'Year Assd', guess: ['year assd', 'tax year'] },
  { k: 'ownerOcc', label: 'Owner occupied', radar: 'Owner Occ?', guess: ['owner occ?', 'owner occupied'] },
  { k: 'radarVal', label: 'Estimated value', radar: 'Est Value', guess: ['est value', 'estimated value'] },
  { k: 'radarEquity', label: 'Estimated equity', radar: 'Est Equity $', guess: ['est equity $', 'estimated equity'] },
  { k: 'radarListed', label: 'Listed for sale?', radar: 'Listed for Sale?', guess: ['listed for sale?'] },
  { k: 'radarListPrice', label: 'Listing price', radar: 'Listing Price', guess: ['listing price'] },
  { k: 'radarDom', label: 'Days on market', radar: 'Listing DOM', guess: ['listing dom', 'dom'] }
];
const COLUMN_FIELDS: FieldKey[] = ['radar_id', 'apn', 'street', 'city', 'state', 'zip', 'county', 'owner_name'];
const MONEY: FieldKey[] = ['xferAmt', 'taxVal', 'radarVal', 'radarEquity', 'radarListPrice'];
const SAMPLE = `Radar ID,APN,Address,City,State,ZIP,County,Type,Beds,Baths,Sq Ft,Yr Built,Est Value,Owner,TS Number,Trustee,Sale Date,Published Bid,FCL Stage
R-90021,9011-221-08,2356 Crystal Pointe,Chino Hills,CA,91709,San Bernardino,SFR,4,3,2410,1995,1035000,Lopez Family Trust,,,,,
R-90555,9310-102-03,14410 Alder Way,Riverside,CA,92503,Riverside,SFR,3,2,1620,1988,540000,Ann Brooks,,,,,
,9262-171-44,1206 Cresthill Rd,El Cajon,CA,92021,San Diego,SFR,3,2,1480,1976,615000,Joe Hale,,,,,
R-90712,9055-310-21,880 W Pine St,Orange,CA,92866,Orange,CND,2,2,1150,1982,610000,Mei Tran,,,,,
R-90555,9310-102-03,14410 Alder Way,Riverside,CA,92503,Riverside,SFR,3,2,1620,1988,540000,Ann Brooks,,,,,
,,77 Unknown Ln,Hemet,CA,92543,Riverside,SFR,3,2,1500,1990,430000,Unknown,,,,,
R-90801,9201-040-17,3105 Mesa Dr,Lake Elsinore,CA,92530,Riverside,SFR,4,3,2100,2001,575000,Pat Cole,,,,,
,,,,,,,,,,,,,,,,,,
"Data provided by Property Radar. Values are estimates and are not appraisals."
`;
// Property Radar foreclosure columns -> the NTS opportunity's Section 3 fields. Radar is the source for sale date, time, place and bids.
const NTS_COLS: [keyof Fc, string][] = [['saleNo', 'TS Number'], ['saleDate', 'Sale Date'], ['saleTime', 'Sale Time'], ['place', 'Sale Place'], ['trustee', 'Trustee'], ['trusteePh', 'Trustee Phone'], ['loanPos', 'FCL Loan Position'],
  ['openBid', 'Opening Bid $'], ['minBid', 'Published Bid'], ['winBid', 'Winning Bid $'], ['bene', 'FCL Lender'], ['defAmt', 'Default Amt'], ['trustor', 'Owner']];
const NTS_EXTRA = ['1st Amount', '2nd Amount', '3rd Amount', '4th Amount', '5th Amount', '1st Rec Date', '2nd Rec Date', '3rd Rec Date', '4th Rec Date', '5th Rec Date', 'FCL Loan Amt', 'FCL Loan Date', 'Prior Sale Date'];
// An NTS is the same sale when the property and the TS Number match. A different TS Number is a new NTS.
const findNts = (list: NtsLite[], pid: string, n: Fc) => list.find((o) => o.property_id === pid && fcOf(o.data).saleNo === n.saleNo);
const normA = (a: string) => a.toUpperCase().replace(/[.,#]/g, ' ').replace(/\s+/g, ' ').trim();
const normApn = (a: string) => a.toLowerCase().replace(/[^a-z0-9]/g, '');
const iso = (v: string) => { const m = v.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/); return m ? `${m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}` : v; };

interface Existing { id: string; street: string; city: string; zip: string | null; owner_name: string | null; apn: string | null; radar_id: string | null; data: Record<string, string> | null }
type Kind = 'new' | 'upd' | 'dup' | 'review' | 'blocked';
type NtsKind = 'new' | 'upd' | 'same' | 'past' | 'none';
interface RowR { n: number; v: Partial<Record<FieldKey, string>>; kind: Kind; why: string; match?: Existing; inc: boolean; nts?: Fc; ntsKind?: NtsKind; extra?: Fc[] }
interface NtsLite { id: string; property_id: string; label: string; outcome: string; data: Record<string, unknown> | null }
interface Hist { id: string; source: string; file_name: string | null; created_at: string; created_by: string | null; new_count: number; updated_count: number; skipped_count: number }
const TAG: Record<Kind, [string, string]> = { new: ['New', '#E6F6EC'], upd: ['Update', '#E6ECFA'], dup: ['Duplicate in file', '#EEF1F6'], review: ['Needs review', '#FFF6DB'], blocked: ['Cannot import', '#FEECEB'] };

export default function Import() {
  const [source, setSource] = useState<'radar' | 'crr' | 'auction' | 'other'>('radar');
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [fileName, setFileName] = useState(''); const [err, setErr] = useState('');
  const [grid, setGrid] = useState<string[][]>([]); const [map, setMap] = useState<Partial<Record<FieldKey, string>>>({}); 
  const [rows, setRows] = useState<RowR[]>([]); const [noAddr, setNoAddr] = useState(0);
  const [counties, setCounties] = useState<string[]>([]); const [existing, setExisting] = useState<Existing[]>([]);
  const [tab, setTab] = useState<Kind | 'all'>('all'); const [busy, setBusy] = useState(''); const [done, setDone] = useState<{ added: string[]; updated: string[]; unchanged: string[]; failed: string[]; ntsNew: string[]; ntsUpd: string[] } | null>(null);
  const [hist, setHist] = useState<Hist[]>([]); const [people, setPeople] = useState<Record<string, string>>({});
  const file = useRef<HTMLInputElement>(null);
  const [ntsLite, setNtsLite] = useState<NtsLite[]>([]);

  const loadHist = useCallback(async () => {
    const [h, p] = await Promise.all([supabase.from('import_runs').select('*').order('created_at', { ascending: false }).limit(10), supabase.from('profiles').select('id,email,full_name')]);
    setHist((h.data ?? []) as Hist[]); const m: Record<string, string> = {}; (p.data ?? []).forEach((x) => { m[x.id as string] = displayName(x); }); setPeople(m);
  }, []);
  useEffect(() => { void loadHist(); void supabase.from('list_items').select('value').eq('kind', 'county').then(({ data }) => setCounties((data ?? []).map((x) => x.value as string))); }, [loadHist]);

  const heads = useMemo(() => (grid[0] ?? []).map((h) => h.trim()), [grid]);
  const radarMap = useMemo(() => { const m: Partial<Record<FieldKey, string>> = {}; FIELDS.forEach((f) => { if (heads.includes(f.radar)) m[f.k] = f.radar; }); return m; }, [heads]);

  function readText(text: string, name: string) {
    setErr(''); const g = parseCsv(text);
    if (g.length < 2) { setErr('That file has no data rows. Check that it is a CSV with a header row.'); return; }
    setGrid(g); setFileName(name); setRows([]);
    const h = g[0].map((x) => x.trim());
    if (source === 'radar') { if (!h.includes('Address')) { setErr('This does not look like a Property Radar export: there is no Address column. Use "Other CSV" to map the columns yourself.'); setGrid([]); return; } void review(g, FIELDS.reduce((m, f) => (h.includes(f.radar) ? { ...m, [f.k]: f.radar } : m), {} as Partial<Record<FieldKey, string>>)); }
    else { const m: Partial<Record<FieldKey, string>> = {}; FIELDS.forEach((f) => { const hit = h.find((x) => f.guess.includes(x.toLowerCase())); if (hit) m[f.k] = hit; }); setMap(m); }
  }
  function onFile(f: File | undefined) { if (!f) return; if (!/\.csv$|text\/csv|text\/plain/i.test(f.name + f.type)) { setErr('Please choose a CSV file. Excel files: save as CSV first.'); return; } void f.text().then((t) => readText(t, f.name)); }

  async function review(g: string[][], m: Partial<Record<FieldKey, string>>) {
    setBusy('Checking against existing properties…'); setErr('');
    if (!m.street) { setBusy(''); setErr('Choose which column holds the street address.'); return; }
    const ex = await supabase.from('properties').select('id,street,city,zip,owner_name,apn,radar_id,data');
    if (ex.error) { setBusy(''); setErr(ex.error.message); return; }
    const E = (ex.data ?? []) as Existing[]; setExisting(E);
    const nts: NtsLite[] = []; let ntsErr = '';
    if (source === 'radar' && g[0].some((x) => x.trim() === 'TS Number')) for (let a = 0; a < 20000; a += 1000) {
      const q = await supabase.from('opportunities').select('id,property_id,label,outcome,data').eq('type', 'nts').order('created_at').range(a, a + 999);
      if (q.error) { ntsErr = q.error.message; break; } nts.push(...((q.data ?? []) as NtsLite[])); if ((q.data ?? []).length < 1000) break;
    }
    if (ntsErr) { setBusy(''); setErr(ntsErr); return; }
    setNtsLite(nts);
    const h = g[0].map((x) => x.trim()); const get = (r: string[], k: FieldKey) => { const col = m[k]; const i = col ? h.indexOf(col) : -1; return i >= 0 ? (r[i] ?? '').trim() : ''; };
    const byRadar = new Map(E.filter((e) => e.radar_id).map((e) => [e.radar_id!, e])); const byApn = new Map(E.filter((e) => e.apn).map((e) => [normApn(e.apn!), e])); const byAddr = new Map(E.map((e) => [normA(e.street) + '|' + normA(e.city), e]));
    const seen = new Map<string, number>(); const out: RowR[] = []; let na = 0;
    g.slice(1).forEach((r, i) => {
      const v: Partial<Record<FieldKey, string>> = {}; FIELDS.forEach((f) => { let x = get(r, f.k); if (x) { if (MONEY.includes(f.k)) x = x.replace(/[$,]/g, ''); if (f.k === 'lastXfer') x = iso(x); v[f.k] = x; } });
      if (!v.street) { na++; return; }
      if (v.county) { const c = v.county.replace(/\s+county$/i, '').trim().toLowerCase(); const hit = counties.find((x) => x.toLowerCase() === c || x.toLowerCase().replace(/\s+county$/, '') === c); if (hit) v.county = hit; }
      if (v.state) v.state = v.state.trim().toUpperCase();
      const rid = v.radar_id ?? '', apn = v.apn ? normApn(v.apn) : ''; const ak = normA(v.street) + '|' + normA(v.city ?? '');
      let kind: Kind = 'new', why = 'Not in the system yet'; let match: Existing | undefined; let dupOf: number | undefined;
      const key = rid || apn || ak;
      if (seen.has(key)) { kind = 'dup'; why = 'Same property appears earlier in this file'; dupOf = seen.get(key); }
      else if (rid && byRadar.has(rid)) { kind = 'upd'; match = byRadar.get(rid); why = 'Already in the system (matched on Radar ID). Missing data will be filled in; existing data is kept.'; }
      else if (apn && byApn.has(apn)) { kind = 'upd'; match = byApn.get(apn); why = 'Already in the system (matched on APN). Missing data will be filled in; existing data is kept.'; }
      else if (byAddr.has(ak)) { kind = 'upd'; match = byAddr.get(ak); why = 'Already in the system (matched on address). Missing data will be filled in; existing data is kept.'; }
      else if (!v.city) { kind = 'blocked'; why = 'No city'; }
      else if (!v.county || !counties.includes(v.county)) { kind = 'blocked'; why = v.county ? `County "${v.county}" is not in the Settings county list` : 'No county in the file'; }
      else if (!rid && !apn) { kind = 'review'; why = 'No Radar ID or APN, so it cannot be matched. Include it to add it as new.'; }
      if (!seen.has(key)) seen.set(key, out.length);
      // foreclosure columns -> NTS opportunity (Property Radar files only)
      let ntsF: Fc | undefined; let ntsKind: NtsKind = 'none';
      if (source === 'radar' && h.includes('TS Number')) {
        const col = (name: string) => { const x = h.indexOf(name); return x >= 0 ? (r[x] ?? '').trim() : ''; };
        const f: Fc = {}; NTS_COLS.forEach(([k, name]) => { const x = col(name); if (x) (f as Record<string, string>)[k] = x; });
        ['minBid', 'openBid', 'winBid', 'defAmt'].forEach((k) => { const x = (f as Record<string, string>)[k]; if (x) (f as Record<string, string>)[k] = x.replace(/[$,]/g, ''); });
        if (f.loanPos) { const m1 = f.loanPos.match(/\d/); if (m1) f.loanPos = m1[0]; else delete f.loanPos; }
        const fp = Number((f.loanPos ?? '').match(/\d/)?.[0] ?? 0); const tds = buildTds(col, fp); if (tds.length) f.tds = tds;
        const ps = col('Prior Sale Date'); if (ps) f.priorSale = ps; // Radar sometimes sends '1r'
        if (f.saleDate) f.saleDate = iso(f.saleDate); if (f.saleTime) f.saleTime = t24(f.saleTime);
        if (f.bene && /^no lender/i.test(f.bene)) delete f.bene;
        const fcl = col('Foreclosure?'); const isFcl = !h.includes('Foreclosure?') || /^(1|y|yes|true)$/i.test(fcl) || col('FCL Stage').toLowerCase() === 'auction';
        if (f.saleNo && f.saleDate && isFcl) {
          ntsF = f; const have = match ? findNts(nts, match.id, f) : undefined;
          ntsKind = have ? 'upd' : f.saleDate >= localToday() ? 'new' : 'past';
        }
      }
      // a second row for the same property with a different TS Number is a second NTS on that property
      if (kind === 'dup' && ntsF && dupOf !== undefined && out[dupOf].nts?.saleNo !== ntsF.saleNo) { out[dupOf].extra = [...(out[dupOf].extra ?? []), ntsF]; why = 'Same property as an earlier row. Its sale (TS ' + ntsF.saleNo + ') is added as a second NTS on that property.'; }
      out.push({ n: i + 2, v, kind, why, match, inc: kind === 'new' || kind === 'upd', nts: kind === 'dup' ? undefined : ntsF, ntsKind: kind === 'dup' ? 'none' : ntsKind });
    });
    setRows(out); setNoAddr(na); setStep(2); setTab('all'); setBusy('');
  }

  const count = (k: Kind) => rows.filter((r) => r.kind === k).length;
  const shown = rows.filter((r) => tab === 'all' || r.kind === tab);
  const toDo = rows.filter((r) => r.inc && r.kind !== 'dup' && r.kind !== 'blocked');

  async function run() {
    setBusy('Importing…'); setErr(''); const added: string[] = [], updated: string[] = [], unchanged: string[] = [], failed: string[] = [], ntsNew: string[] = [], ntsUpd: string[] = [];
    const lite = ntsLite.slice();
    // Fills in what is missing. Anything already on the record is left alone.
    const patchFor = (r: RowR, cur: Existing | null) => {
      const have: Record<string, string> = { ...(cur?.data ?? {}) }; const data: Record<string, string> = {}; let changed = false;
      const put = (k: string, v: string | undefined) => { if (v && !(have[k] ?? '').toString().trim()) { data[k] = v; changed = true; } };
      FIELDS.forEach((f) => { if (!COLUMN_FIELDS.includes(f.k)) put(f.k, r.v[f.k]); });
      put('pr', r.v.radarVal);                                           // Section 5 "PR Est. value"
      const listed = /^(1|y|yes|true)$/i.test((r.v.radarListed ?? '').trim());
      if (listed && r.v.radarListPrice) {                                // Section 5 "Listed"
        if (have.listed !== 'Yes') { data.listed = 'Yes'; changed = true; }
        put('listPrice', r.v.radarListPrice); put('dom', r.v.radarDom);
        const dom = Number(r.v.radarDom); if (Number.isFinite(dom) && dom >= 0) put('listDate', new Date(Date.now() - dom * 86400000).toISOString().slice(0, 10));
      }
      const col: Record<string, string> = {};
      if (r.v.owner_name && !cur?.owner_name) col.owner_name = r.v.owner_name;
      if (r.v.radar_id && !cur?.radar_id) col.radar_id = r.v.radar_id;
      if (r.v.apn && !cur?.apn) col.apn = r.v.apn;
      if (r.v.zip && !cur?.zip) col.zip = r.v.zip;
      return { changed: changed || Object.keys(col).length > 0, patch: { ...col, ...(changed ? { data: { ...have, ...data } } : {}) } };
    };
    const clean = (o: Record<string, unknown>) => Object.fromEntries(Object.entries(o).filter(([, x]) => x !== undefined));
    // An NTS is matched on its TS Number. The same TS Number updates the sale (a changed date keeps the old one in the history);
    // a new TS Number on a property makes the next NTS. A sale date already in the past is not created, so the Update List stays about real sales.
    async function upsertNts(r: RowR, pid: string, a: string) {
      for (const n of ([r.nts, ...(r.extra ?? [])].filter(Boolean) as Fc[]).sort((x, y) => (x.saleDate ?? '') < (y.saleDate ?? '') ? -1 : 1)) await upsertOne(n, pid, a);
    }
    async function upsertOne(n: Fc, pid: string, a: string) {
      if (!n.saleNo) return;
      const mine = lite.filter((o) => o.property_id === pid), hit = findNts(lite, pid, n);
      if (hit) {
        const cur = fcOf(hit.data), next: Fc = { ...cur }; (Object.keys(n) as (keyof Fc)[]).forEach((k) => { if (k !== 'hist' && k !== 'tds' && k !== 'priorSale' && n[k]) (next as Record<string, unknown>)[k] = n[k]; });
        // trust deeds: imported positions replace the same position, positions only entered by hand are kept
        if (n.tds) { const keep = (cur.tds ?? []).filter((t) => !n.tds!.some((x) => x.pos === t.pos)); next.tds = [...n.tds, ...keep].sort((x: Td, y: Td) => ORD.indexOf(x.pos) - ORD.indexOf(y.pos)); }
        if (n.priorSale) next.priorSale = addPrior(cur.priorSale, n.priorSale);
        if (n.saleDate && cur.saleDate && (n.saleDate !== cur.saleDate || (n.saleTime && n.saleTime !== t24(cur.saleTime)))) next.hist = [...(cur.hist ?? []), { d: cur.saleDate, t: cur.saleTime, at: localToday() }];
        if (n.openBid && n.openBid !== cur.openBid) next.openBidDate = localToday();
        if (JSON.stringify(next) === JSON.stringify(cur)) return;
        const e = await supabase.from('opportunities').update({ data: { ...(hit.data ?? {}), fc: next } }).eq('id', hit.id); if (e.error) throw e.error; hit.data = { ...(hit.data ?? {}), fc: next }; ntsUpd.push(a); return;
      }
      if ((n.saleDate ?? '') < localToday()) return;
      const label = `NTS ${mine.length + 1}`; const f: Fc = { ...n, ...(n.openBid ? { openBidDate: localToday() } : {}) };
      const ins = await supabase.from('opportunities').insert({ property_id: pid, type: 'nts', label, lead_source: 'Trustee sale (NTS)', data: { fc: f } }).select('id,property_id,label,outcome,data').single();
      if (ins.error) throw ins.error; lite.push(ins.data as NtsLite); ntsNew.push(`${a} (${label}, sale ${n.saleDate})`);
    }
    let i = 0, finished = 0;
    async function one(r: RowR) {
      const a = `${r.v.street}, ${r.v.city}`;
      try {
        if (r.match) {
          const pf = patchFor(r, r.match);
          if (pf.changed) { const e = await supabase.from('properties').update(clean(pf.patch)).eq('id', r.match.id); if (e.error) throw e.error; updated.push(a); } else unchanged.push(a);
          await upsertNts(r, r.match.id, a); return;
        }
        const res = await supabase.rpc('add_property', { p_street: r.v.street, p_city: r.v.city, p_state: r.v.state || 'CA', p_zip: r.v.zip || null, p_apn: r.v.apn || null, p_owner: r.v.owner_name || null, p_county: r.v.county });
        if (res.error) throw res.error;
        const out = res.data as { status: string; property_id: string };
        const cur = out.status === 'exists' ? existing.find((x) => x.id === out.property_id) ?? null : null;
        const pf = patchFor(r, cur);
        if (pf.changed) { const e = await supabase.from('properties').update(clean(pf.patch)).eq('id', out.property_id); if (e.error) throw e.error; }
        if (out.status === 'exists') (pf.changed ? updated : unchanged).push(a); else added.push(a);
        await upsertNts(r, out.property_id, a);
      } catch (x) { failed.push(`${a}: ${(x as { message?: string }).message ?? 'failed'}`); }
    }
    const queue = toDo.slice(); const worker = async () => { while (i < queue.length) { const r = queue[i++]; await one(r); finished++; setBusy(`Importing ${finished} of ${queue.length}…`); } };
    await Promise.all([worker(), worker(), worker(), worker()]);
    await supabase.from('import_runs').insert({ source: source === 'radar' ? 'Property Radar' : source === 'crr' ? 'County Records Research' : source === 'auction' ? 'Auction.com' : 'CSV', file_name: fileName, new_count: added.length, updated_count: updated.length, skipped_count: rows.length - toDo.length + failed.length });
    setDone({ added, updated, unchanged, failed, ntsNew, ntsUpd }); setStep(3); setBusy(''); void loadHist();
  }
  const reset = () => { setStep(1); setGrid([]); setRows([]); setFileName(''); setDone(null); setErr(''); setMap({}); if (file.current) file.current.value = ''; };

  const stepTag = (n: number, t: string) => <span style={{ fontWeight: step === n ? 700 : 400, color: step >= n ? '#1D4ED8' : '#98A2B3' }}>{n} {t}</span>;
  return (
    <div className="stack">
      <div className="hint"><Link to="/properties">Properties</Link> › Import</div>
      <div><h1 style={{ margin: 0 }}>Import properties</h1><span className="hint">Upload a file. You review what will be added or updated before anything is saved. Importing adds properties only. No opportunity is created; an imported property appears in Properties with the status "No opportunity" until someone creates one.</span></div>
      <div className="row">{stepTag(1, 'Upload')} › {stepTag(2, 'Review')} › {stepTag(3, 'Done')}</div>
      {err && <p className="err">{err}</p>}

      {step === 1 && <div className="card pad stack">
        <div className="row"><b>Source</b><button className={'chip' + (source === 'radar' ? ' on' : '')} onClick={() => { setSource('radar'); reset(); }}>Property Radar</button><button className={'chip' + (source === 'other' ? ' on' : '')} onClick={() => { setSource('crr'); reset(); }}>County Records Research</button><button className={'chip' + (source === 'auction' ? ' on' : '')} onClick={() => { setSource('auction'); reset(); }}>Auction.com</button><button className={'chip' + (source === 'other' ? ' on' : '')} onClick={() => { setSource('other'); reset(); }}>Other CSV (Salesforce, spreadsheets…)</button></div>
        {(source === 'crr' || source === 'auction') && <div className="hint">{source === 'crr' ? 'County Records Research' : 'Auction.com'} files are matched column by column for now. Send a sample export and the field matching and NTS rules for this source will be built in.</div>}
        <div onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); onFile(e.dataTransfer.files[0]); }} onClick={() => file.current?.click()} style={{ border: '2px dashed #B8C4DD', borderRadius: 12, padding: 28, textAlign: 'center', cursor: 'pointer', background: '#F7F9FD' }}>
          <b>{source === 'radar' ? 'Drop the Property Radar CSV here, or click to choose it' : 'Drop a CSV here, or click to choose it'}</b><div className="hint">{source === 'radar' ? 'CSV exported from Property Radar. Excel files: save as CSV first.' : 'You will match its columns to property fields on the next screen. Excel files: save as CSV first.'}</div></div>
        <input ref={file} type="file" accept=".csv,text/csv" hidden onChange={(e) => onFile(e.target.files?.[0])} />
        {source === 'radar' && <div className="row"><button className="btn" onClick={() => readText(SAMPLE, 'sample-property-radar.csv')}>Try with a sample file</button><span className="hint">Sample rows with new, duplicate and unmatched properties. County must exist in Settings; the sample uses San Bernardino, Riverside, San Diego and Orange.</span></div>}
        {source !== 'radar' && grid.length > 0 && <div className="stack"><b>Match columns in {fileName}</b>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 10 }}>{FIELDS.map((f) => <label key={f.k}>{f.label}{['street', 'city', 'county'].includes(f.k) ? ' *' : ''}<select value={map[f.k] ?? ''} onChange={(e) => setMap({ ...map, [f.k]: e.target.value || undefined })}><option value="">— not in file —</option>{heads.map((h) => <option key={h}>{h}</option>)}</select></label>)}</div>
          <div className="row"><button className="btn pri" onClick={() => void review(grid, map)}>Review import</button><span className="hint">* required. Street, city and county are needed to add a new property.</span></div></div>}
        {busy && <span className="hint">{busy}</span>}
      </div>}

      {step === 2 && <>
        <div className="row wrap" style={{ alignItems: 'stretch' }}>
          {([['new', 'New properties'], ['upd', 'Already in the system'], ['dup', 'Duplicates in file'], ['review', 'Needs review'], ['blocked', 'Cannot import']] as [Kind, string][]).map(([k, l]) =>
            <div key={k} className="card pad" style={{ flex: '1 1 150px' }}><div className="hint">{l}</div><div style={{ fontSize: 24, fontWeight: 700 }}>{count(k)}</div></div>)}</div>
        <div className="row wrap"><span className="hint">{fileName} · {rows.length} rows read{noAddr ? ` · ${noAddr} skipped (no address, such as blank rows or a footer)` : ''}</span><span className="grow" /><button className="btn" onClick={reset}>Start over</button>
          <button className="btn pri" disabled={!toDo.length || !!busy} onClick={() => void run()}>{busy || `Import ${toDo.length} propert${toDo.length === 1 ? 'y' : 'ies'}`}</button></div>
        <div className="card pad stack">
          <div className="row wrap">{(['all', 'new', 'upd', 'dup', 'review', 'blocked'] as const).map((k) => <button key={k} className={'chip' + (tab === k ? ' on' : '')} onClick={() => setTab(k)}>{k === 'all' ? `All (${rows.length})` : `${TAG[k][0]} (${count(k)})`}</button>)}</div>
          <div style={{ maxHeight: 520, overflow: 'auto' }}><table className="grid"><thead><tr><th>Import</th><th>Address</th><th>City</th><th>County</th><th>Radar ID / APN</th><th>What happens</th></tr></thead><tbody>
            {shown.map((r) => <tr key={r.n} style={r.kind === 'dup' || r.kind === 'blocked' ? { opacity: .6 } : undefined}>
              <td><input type="checkbox" disabled={r.kind === 'dup' || r.kind === 'blocked'} checked={r.inc && r.kind !== 'dup' && r.kind !== 'blocked'} onChange={(e) => setRows(rows.map((x) => (x.n === r.n ? { ...x, inc: e.target.checked } : x)))} /></td>
              <td><b>{r.v.street}</b></td><td>{[r.v.city, r.v.state, r.v.zip].filter(Boolean).join(' ')}</td><td>{r.v.county}</td><td>{r.v.radar_id}{r.v.radar_id && r.v.apn ? ' / ' : ''}{r.v.apn}</td>
              <td><span className="tag" style={{ background: TAG[r.kind][1] }}>{TAG[r.kind][0]}</span> <span className="hint">{r.why}</span>{r.ntsKind && r.ntsKind !== 'none' && <div><span className="tag" style={{ background: r.ntsKind === 'past' ? '#FEECEB' : '#EEE8FB' }}>NTS</span> <span className="hint">{r.ntsKind === 'new' ? `New sale ${r.nts?.saleDate} (TS ${r.nts?.saleNo}) becomes the next NTS` : r.ntsKind === 'upd' ? `Updates the NTS for TS ${r.nts?.saleNo}` : `Sale date ${r.nts?.saleDate} has passed, so no NTS is created`}</span></div>}</td></tr>)}
            {!shown.length && <tr><td colSpan={6} className="hint">No rows in this group.</td></tr>}</tbody></table></div>
        </div>
        <details className="card pad"><summary><b>Columns found</b> <span className="hint">{heads.filter((h) => Object.values(source === 'radar' ? radarMap : map).includes(h)).length} of {heads.length} will be imported</span></summary>
          <div className="row wrap" style={{ marginTop: 8 }}>{heads.map((h) => { const f = FIELDS.find((x) => (source === 'radar' ? radarMap : map)[x.k] === h); const nf = source === 'radar' && NTS_COLS.some((c) => c[1] === h) || NTS_EXTRA.includes(h); return <span key={h} className="tag" style={{ background: f || nf ? '#E6F6EC' : '#EEF1F6' }}>{h}{f ? ` → ${f.label}` : nf ? ' → NTS sale details' : ' (not imported)'}</span>; })}</div>
          <p className="hint">Property Radar foreclosure columns become the NTS opportunity's Section 3 details: Published Bid is the Min Bid, Opening Bid $ is the Open Bid, 1st to 5th Amount and Rec Date fill the Trust Deeds, FCL Loan Position is the foreclosing position (it gets the star), and Prior Sale Date is added under BK #.</p></details>
      </>}

      {step === 3 && done && <div className="card pad stack">
        <b style={{ fontSize: 16 }}>Import finished</b>
        <span>{done.added.length} added · {done.updated.length} updated with missing data · {done.unchanged.length} already complete{done.failed.length ? ` · ${done.failed.length} failed` : ''}. {done.ntsNew.length + done.ntsUpd.length > 0 && <b>NTS: {done.ntsNew.length} new, {done.ntsUpd.length} updated. See <Link to="/auctions">Auctions</Link>. </b>} Added properties have no opportunity; find them in <Link to="/properties">Properties</Link> and create one when you are ready.</span>
        {done.failed.length > 0 && <div className="err">{done.failed.map((f) => <div key={f}>{f}</div>)}</div>}
        <div style={{ maxHeight: 300, overflow: 'auto' }}><table className="grid"><tbody>{done.added.map((a) => <tr key={'a' + a}><td>{a}</td><td><span className="tag" style={{ background: TAG.new[1] }}>Added</span></td></tr>)}{done.updated.map((a) => <tr key={'u' + a}><td>{a}</td><td><span className="tag" style={{ background: TAG.upd[1] }}>Filled in</span></td></tr>)}{done.unchanged.map((a) => <tr key={'c' + a}><td>{a}</td><td><span className="tag">Already complete</span></td></tr>)}</tbody></table></div>
        <div className="row"><button className="btn pri" onClick={reset}>Import another file</button><Link className="btn" to="/properties" style={{ textDecoration: 'none' }}>Go to Properties</Link></div>
      </div>}

      <div className="card pad stack"><b>Import history</b>
        {hist.length ? <table className="grid"><thead><tr><th>Date</th><th>File</th><th>Source</th><th>By</th><th>New</th><th>Updated</th><th>Skipped</th></tr></thead><tbody>{hist.map((h) => <tr key={h.id}><td>{new Date(h.created_at).toLocaleString([], { month: 'numeric', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' })}</td><td>{h.file_name}</td><td>{h.source}</td><td>{h.created_by ? people[h.created_by] ?? '' : ''}</td><td>{h.new_count}</td><td>{h.updated_count}</td><td>{h.skipped_count}</td></tr>)}</tbody></table> : <span className="hint">No imports yet.</span>}</div>
    </div>);
}
