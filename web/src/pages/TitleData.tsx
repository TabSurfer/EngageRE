import { useEffect, useState } from 'react';
import { fmtDate } from '../lib/dates';

export interface Lien { ts: string; type: string; date: string; amount: string; benef: string; term: string; ins: string; flag: string; note: string }
export interface NameRun { type: string; name: string; date: string; amount: string; notes: string; flag: string }
export interface TitleInfo { f: Record<string, string>; liens: Lien[]; runs: NameRun[]; notes: string }
export interface DdInfo { f: Record<string, string> }
export const titleEmpty = (): TitleInfo => ({ f: {}, liens: [], runs: [], notes: '' });

const TOP: [string, string][] = [['status', 'Title status'], ['rep', 'Title rep'], ['by', 'Input by'], ['date', 'Title date'], ['owner', 'Owner (per title)'], ['ts', 'TS #'], ['tdid', 'TDID'], ['nod', 'NOD'], ['nts', 'NTS'], ['taxTotal', 'Taxes total'], ['tax1', 'Tax 1st'], ['tax2', 'Tax 2nd'], ['taxPrior', 'Tax prior'], ['taxOther', 'Tax other']];
const LIEN: [keyof Lien, string][] = [['ts', 'TS'], ['type', 'Lien type'], ['date', 'Date'], ['amount', 'Amount'], ['benef', 'Beneficiary'], ['term', 'Term'], ['ins', 'Insurance'], ['flag', 'Flag'], ['note', 'Note']];
const RUN: [keyof NameRun, string][] = [['type', 'Type'], ['name', 'Name'], ['date', 'Date'], ['amount', 'Amount'], ['notes', 'Notes'], ['flag', 'Flag']];
export const DD_G: [string, [string, string][]][] = [
  ['Deeds', [['trust', 'Trust name'], ['trustee', 'Trustee'], ['dtrustee', 'Deed trustee'], ['dreq', 'Deed request date'], ['tdr', 'TDR date'], ['dnotes', 'Deed notes']]],
  ['Insurance', [['carrier', 'Carrier'], ['policy', 'Policy number'], ['icontact', 'Contact'], ['pay', 'Payment method'], ['prem', 'Premium'], ['ireq', 'Request date'], ['istart', 'Policy start'], ['iend', 'Policy end'], ['icancel', 'Cancel date'], ['inotes', 'Insurance notes']]],
  ['Utilities', [['elec', 'Electric'], ['elecon', 'Electric on'], ['elecacct', 'Electric acct'], ['water', 'Water'], ['wateron', 'Water on'], ['wateracct', 'Water acct'], ['gas', 'Gas'], ['gason', 'Gas on'], ['gasacct', 'Gas acct'], ['unotes', 'Utility notes']]],
  ['HOA', [['hdocs', 'HOA documents link'], ['hnotes', 'HOA notes']]]
];
const dash = (v?: string) => (v && v.trim() ? v : '—');
const DATE_TOP = new Set(['date', 'nod', 'nts']);
const DATE_DD = new Set(['dreq', 'tdr', 'elecon', 'wateron', 'gason', 'ireq', 'istart', 'iend', 'icancel']);
const DATE_ROW = new Set(['date']);
const show = (isDate: boolean, v?: string) => (isDate ? fmtDate(v) : dash(v));

// Section 4: title data for the property (saved in properties.data.title) and deeds, insurance, utilities, HOA for this opportunity (opportunities.data.dd).
export default function TitleData({ title, dd, ddLabel, onSaveTitle, onSaveDd }: { title: TitleInfo | undefined; dd: DdInfo | undefined; ddLabel: string; onSaveTitle: (t: TitleInfo) => void; onSaveDd: (d: DdInfo) => void }) {
  const base = { ...titleEmpty(), ...(title ?? {}) } as TitleInfo;
  const [t, setT] = useState<TitleInfo>(base);
  const [d, setD] = useState<DdInfo>({ f: dd?.f ?? {} });
  const [et, setEt] = useState(false);
  const [ed, setEd] = useState(false);
  const [open, setOpen] = useState(false); // Section 4 starts collapsed
  useEffect(() => { setT({ ...titleEmpty(), ...(title ?? {}) } as TitleInfo); }, [title]);
  useEffect(() => { setD({ f: dd?.f ?? {} }); }, [dd]);
  const sf = (k: string) => (e: React.ChangeEvent<HTMLInputElement>) => setT({ ...t, f: { ...t.f, [k]: e.target.value } });
  const sd = (k: string) => (e: React.ChangeEvent<HTMLInputElement>) => setD({ f: { ...d.f, [k]: e.target.value } });
  const cell = (v: string, on: (e: React.ChangeEvent<HTMLInputElement>) => void, date = false) => <input className="in" style={{ height: 30 }} type={date ? 'date' : 'text'} value={v} onChange={on} />;
  return (
    <div className="sec">
      <div className="sech" style={{ padding: '7px 14px' }}><span className="no">4</span><b>Title data</b>
        {t.f.status ? <span className="tagx" style={{ background: '#E6F6EC', color: '#0B6B3A' }}>{t.f.status}</span> : <span className="hint">No title data yet</span>}
        {t.liens[0] && <span className="tagx" style={{ background: '#E6F6EC', color: '#0B6B3A' }}>{[t.liens[0].type, t.liens[0].ts].filter(Boolean).join(' · ')}</span>}
        {(t.f.rep || t.f.by || t.f.date) && <span style={{ fontSize: 12, color: '#556070' }}>{t.f.rep && <>Rep <b style={{ color: '#0F172A' }}>{t.f.rep}</b> &nbsp;</>}{t.f.by && <>Input by <b style={{ color: '#0F172A' }}>{t.f.by}</b> &nbsp;</>}{t.f.date && <>Date <b style={{ color: '#0F172A' }}>{fmtDate(t.f.date)}</b></>}</span>}
        <span style={{ flex: 1 }} />
        {!et ? <button className="bt" onClick={() => { setEt(true); setOpen(true); }}>Edit</button> : <><button className="bt" onClick={() => { setT(base); setEt(false); }}>Cancel</button><button className="bt pri" onClick={() => { onSaveTitle(t); setEt(false); }}>Save</button></>}
        <button className="bt" aria-expanded={open} aria-label="Expand or collapse Title data" style={{ width: 28, padding: 0 }} onClick={() => setOpen(!open)}>{open ? '▾' : '▸'}</button></div>
      {open && <div className="sbody">
        {!et ? <div className="two"><div>{TOP.slice(0, 7).map(([k, l]) => <div key={k} className="pk"><span className="k">{l}</span><span className="v">{show(DATE_TOP.has(k), t.f[k])}</span></div>)}</div>
          <div>{TOP.slice(7).map(([k, l]) => <div key={k} className="pk"><span className="k">{l}</span><span className="v">{show(DATE_TOP.has(k), t.f[k])}</span></div>)}</div></div>
          : <div className="form5" style={{ gridTemplateColumns: 'repeat(4,minmax(0,1fr))' }}>{TOP.map(([k, l]) => <label key={k}>{l}<input className="in" type={DATE_TOP.has(k) ? 'date' : 'text'} value={t.f[k] ?? ''} onChange={sf(k)} /></label>)}</div>}

        <b style={{ fontSize: 13 }}>Liens</b>
        <table className="grid"><thead><tr>{LIEN.map(([, l]) => <th key={l}>{l}</th>)}{et && <th />}</tr></thead><tbody>
          {t.liens.map((r, i) => <tr key={i}>{LIEN.map(([k]) => <td key={k}>{et ? cell(r[k], (e) => setT({ ...t, liens: t.liens.map((y, j) => j === i ? { ...y, [k]: e.target.value } : y) }), DATE_ROW.has(k)) : show(DATE_ROW.has(k), r[k])}</td>)}
            {et && <td><button className="link" onClick={() => setT({ ...t, liens: t.liens.filter((_, j) => j !== i) })}>Remove</button></td>}</tr>)}
          {!t.liens.length && <tr><td colSpan={LIEN.length + 1} className="hint">No liens entered.</td></tr>}</tbody></table>
        {et && <div><button className="bt" onClick={() => setT({ ...t, liens: [...t.liens, { ts: '', type: '', date: '', amount: '', benef: '', term: '', ins: '', flag: '', note: '' }] })}>Add lien</button></div>}

        <b style={{ fontSize: 13 }}>Name runs</b>
        <table className="grid"><thead><tr>{RUN.map(([, l]) => <th key={l}>{l}</th>)}{et && <th />}</tr></thead><tbody>
          {t.runs.map((r, i) => <tr key={i}>{RUN.map(([k]) => <td key={k}>{et ? cell(r[k], (e) => setT({ ...t, runs: t.runs.map((y, j) => j === i ? { ...y, [k]: e.target.value } : y) }), DATE_ROW.has(k)) : show(DATE_ROW.has(k), r[k])}</td>)}
            {et && <td><button className="link" onClick={() => setT({ ...t, runs: t.runs.filter((_, j) => j !== i) })}>Remove</button></td>}</tr>)}
          {!t.runs.length && <tr><td colSpan={RUN.length + 1} className="hint">No name runs entered.</td></tr>}</tbody></table>
        {et && <div><button className="bt" onClick={() => setT({ ...t, runs: [...t.runs, { type: '', name: '', date: '', amount: '', notes: '', flag: '' }] })}>Add name run</button></div>}

        <div className="fld"><span className="lbl">Title notes / memo</span>
          {et ? <textarea className="in" rows={3} value={t.notes} onChange={(e) => setT({ ...t, notes: e.target.value })} /> : <div style={{ fontSize: 13, whiteSpace: 'pre-wrap' }}>{t.notes || 'No title notes'}</div>}</div>

        <div className="row wrap" style={{ borderTop: '1px solid #E6EAF2', paddingTop: 12 }}><b style={{ fontSize: 13 }}>Deeds, insurance, utilities and HOA</b><span className="tagx sh">{ddLabel}</span><span style={{ flex: 1 }} />
          {!ed ? <button className="bt" onClick={() => setEd(true)}>Edit</button> : <><button className="bt" onClick={() => { setD({ f: dd?.f ?? {} }); setEd(false); }}>Cancel</button><button className="bt pri" onClick={() => { onSaveDd(d); setEd(false); }}>Save</button></>}</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(300px,1fr))', gap: 18, alignItems: 'start' }}>
          {DD_G.map(([g, fs]) => <div key={g}><span className="lbl" style={{ display: 'block', paddingBottom: 4, borderBottom: '2px solid #E1E6F0', marginBottom: 2 }}>{g}</span>
            {fs.map(([k, l]) => ed ? <label key={k} style={{ marginTop: 6 }}>{l}<input className="in" type={DATE_DD.has(k) ? 'date' : 'text'} value={d.f[k] ?? ''} onChange={sd(k)} /></label>
              : <div key={k} className="pk"><span className="k">{l}</span><span className="v">{show(DATE_DD.has(k), d.f[k])}</span></div>)}</div>)}
        </div>
      </div>}
    </div>);
}
