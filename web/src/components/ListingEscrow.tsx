import { useState } from 'react';

// Escrow & Closing: dashboard tiles, progress tracker, milestone checklist and escrow notes (follows Kevin's Listing working copy).
// Everything is stored in listings.data.esc, so no migration is needed. The dates opened/cp/scp come from the Listing's own fields.
export interface EscData { d?: Record<string, string>; r?: Record<string, string>; c?: Record<string, boolean>; x?: Record<string, string>; f?: Record<string, boolean>; note?: string; noteAt?: string }

const MS = ['Escrow opened', 'EMD due / received', 'Escrow instructions', 'Preliminary title report', 'Disclosures to buyer', 'Home inspection', 'Appraisal', 'NHD ordered / sent', 'Repair request received', 'Repair request responded', 'Contingencies removed', 'Loan docs due', 'Docs in escrow', 'Close of escrow'];
const DAY = 864e5;
const pd = (iso: string) => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d); };
const fmtD = (t: Date) => t.toLocaleDateString('en-US', { month: '2-digit', day: '2-digit', year: 'numeric' });
const days = (v: string) => { const m = (v || '').match(/\d+/); return m ? +m[0] : null; };
const nthDow = (y: number, m: number, dow: number, n: number) => { const d = new Date(y, m, 1); d.setDate(1 + ((dow - d.getDay() + 7) % 7) + 7 * (n - 1)); return d; };
const lastDow = (y: number, m: number, dow: number) => { const d = new Date(y, m + 1, 0); d.setDate(d.getDate() - ((d.getDay() - dow + 7) % 7)); return d; };
const obs = (d: Date) => { const w = d.getDay(); if (w === 6) d.setDate(d.getDate() - 1); else if (w === 0) d.setDate(d.getDate() + 1); return d; };
const HOL: Record<number, Set<string>> = {};
const hols = (y: number) => HOL[y] ?? (HOL[y] = new Set([obs(new Date(y, 0, 1)), nthDow(y, 0, 1, 3), nthDow(y, 1, 1, 3), lastDow(y, 4, 1), obs(new Date(y, 5, 19)), obs(new Date(y, 6, 4)), nthDow(y, 8, 1, 1), nthDow(y, 9, 1, 2), obs(new Date(y, 10, 11)), nthDow(y, 10, 4, 4),
  (() => { const t = nthDow(y, 10, 4, 4); t.setDate(t.getDate() + 1); return t; })(), obs(new Date(y, 2, 31)), obs(new Date(y, 11, 25)), obs(new Date(y + 1, 0, 1))].map((d) => d.toDateString())));
const isBiz = (t: Date) => { const w = t.getDay(); return w > 0 && w < 6 && !hols(t.getFullYear()).has(t.toDateString()); };
const rollBiz = (t: Date) => { while (!isBiz(t)) t.setDate(t.getDate() + 1); return t; };
const addBiz = (iso: string, n: number) => { const t = pd(iso); while (n > 0) { t.setDate(t.getDate() + 1); if (isBiz(t)) n--; } return t; };
const addCal = (iso: string, n: number) => { const t = pd(iso); t.setDate(t.getDate() + n); return t; };

export default function ListingEscrow({ esc, opened, cp, scp, contractClose, stageLabel, onSave, onOpened, top, bottom, open = true, onToggle }: {
  open?: boolean; onToggle?: () => void; top?: React.ReactNode; bottom?: React.ReactNode;
  esc: EscData | undefined; opened: string; cp: string; scp: string; contractClose: string; stageLabel: string; onSave: (e: EscData) => void; onOpened: (d: string) => void;
}) {
  const E: EscData = esc ?? {}; const D = E.d ?? {}, R = E.r ?? {}, C = E.c ?? {}, X = E.x ?? {}, F = E.f ?? {};
  const [note, setNote] = useState(E.note ?? '');
  const patch = (k: 'd' | 'r' | 'c' | 'x' | 'f', key: string, v: string | boolean) => onSave({ ...E, [k]: { ...(E[k] ?? {}), [key]: v } });
  const td = new Date(); td.setHours(0, 0, 0, 0);
  const left = (t: Date) => { const k = Math.round((t.getTime() - td.getTime()) / DAY); return k > 0 ? `${k} days away` : k === 0 ? 'today' : `${Math.abs(k)} days ago`; };
  const cpN = days(cp), scpN = days(scp);
  const cal = (n: number | null) => (!opened || n === null ? '—' : fmtD(addCal(opened, n)));
  const ctgDue = !opened || cpN === null ? null : rollBiz(addCal(opened, cpN));
  const emdDue = opened ? fmtD(addBiz(opened, 3)) : '—';
  const coeIso = D[13] || contractClose; const coe = coeIso ? pd(coeIso) : null;
  const dIn = opened ? Math.round((td.getTime() - pd(opened).getTime()) / DAY) : null;
  const steps: [string, boolean, string][] = [['Escrow open', !!opened, 'Escrow opened date'], ['EMD', !!R[1], 'EMD sent/received date'], ['Disclosures sent', !!R[4], 'Disclosures to buyer sent/received date'], ['Repair request received', !!D[8], 'Repair request received date'], ['Signed disclosures back', !!X.sdb, 'Signed disclosures back date'],
    ['Repair response', !!D[9], 'Repair request responded date'], ['Contingencies removed', !!D[10], 'Contingencies removed date'], ['Docs in escrow', !!D[12], 'Docs in escrow date'], ['Close escrow', !!D[13], 'Close of escrow date']];
  const total = MS.length + 2; const doneN = Object.keys(C).filter((k) => C[k]).length + [F.sdb, F.hw, F.phf, F.phs].filter(Boolean).length;

  const tile = (l: string, v: string, n: string, bd?: string) => <div className="card pad" style={{ borderTop: '3px solid ' + (bd ?? '#14B3C2'), background: '#F5FCFD' }}><div className="hint" style={{ textTransform: 'uppercase', fontSize: 11, letterSpacing: '.05em' }}>{l}</div><b style={{ fontSize: 20, display: 'block' }}>{v}</b><div className="hint">{n}</div></div>;
  const dateIn = (v: string, set: (x: string) => void, label: string) => <input type="date" value={v} aria-label={label} onChange={(e) => set(e.target.value)} style={{ width: 130 }} />;
  const mrow = (label: string, due: string, i: number) => <div key={i} className="esc-row"><input id={'em' + i} type="checkbox" checked={!!C[i]} onChange={(e) => patch('c', String(i), e.target.checked)} /><label htmlFor={'em' + i}>{label}</label><span className="hint">{due}</span>{dateIn(R[i] ?? '', (v) => patch('r', String(i), v), label + ' received date')}</div>;
  const drow = (label: string, i: number) => <div key={i} className="esc-row2"><input id={'ed' + i} type="checkbox" checked={!!C[i]} onChange={(e) => patch('c', String(i), e.target.checked)} /><label htmlFor={'ed' + i}>{label}</label>{dateIn(D[i] ?? '', (v) => patch('d', String(i), v), label + ' date')}</div>;
  const flag = (label: string, k: string, dateKey?: string) => <div key={k} className="esc-row2"><input id={'ef' + k} type="checkbox" checked={!!F[k]} onChange={(e) => patch('f', k, e.target.checked)} /><label htmlFor={'ef' + k}>{label}</label>{dateKey ? dateIn(X[dateKey] ?? '', (v) => patch('x', dateKey, v), label + ' date') : <span />}</div>;
  const saveNote = () => onSave({ ...E, note, noteAt: new Date().toLocaleString('en-US', { month: '2-digit', day: '2-digit', year: 'numeric', hour: 'numeric', minute: '2-digit' }) });

  return (
    <div className="card pad stack esc" style={{ background: '#F5FCFD', borderColor: '#BFE6EA' }}>
      <div className="row wrap" style={{ cursor: onToggle ? 'pointer' : undefined }} onClick={onToggle}><b>{open ? '▾' : '▸'} Escrow &amp; Closing</b><span className="hint">{contractClose || opened ? '' : 'No accepted offer yet. Accepting an offer fills the contract and dates.'}</span></div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 10 }}>
        {tile('Listing stage', stageLabel || '—', 'from the stage bar')}
        {tile('Days in escrow', dIn === null ? '—' : String(dIn), opened ? 'opened ' + fmtD(pd(opened)) : 'enter Escrow opened date')}
        {tile('Contingencies due', ctgDue ? fmtD(ctgDue) : '—', ctgDue ? left(ctgDue) : 'needs escrow opened + contingency period', '#E1A301')}
        {tile('Close of escrow', coe ? fmtD(coe) : '—', coe ? (D[13] ? '' : 'from contract close · ') + left(coe) : 'set Close of escrow date')}</div>
      <div className="esc-prog" role="list" aria-label="Escrow progress">{steps.map(([l, ok, t]) => <div key={l} role="listitem" className={'esc-ps' + (ok ? ' done' : '')} title={(ok ? 'Complete: ' : 'Incomplete: ') + t}><i aria-hidden="true">{ok ? '✓' : ''}</i><span>{l}</span></div>)}</div>
      {open && <>{top}
      <div className="row wrap" style={{ borderBottom: '2px solid #9FD3DA', paddingBottom: 3 }}><b style={{ textTransform: 'uppercase', fontSize: 12, letterSpacing: '.05em', color: '#0E7C8A' }}>Escrow milestones</b><span className="hint">{doneN} of {total} complete</span><span className="grow" /><span className="hint">Check off as completed</span></div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(380px, 1fr))', gap: 8 }}>
        <div className="stack" style={{ gap: 0 }}>
          <div className="esc-row hdr"><span /><span>Milestone</span><span>Due</span><span>Sent/Received</span></div>
          <div className="esc-row"><span /><label>Escrow opened</label><span />{dateIn(opened, onOpened, 'Escrow opened date')}</div>
          <div className="esc-row"><span /><label>MLS updated</label><span />{dateIn(X.mls ?? '', (v) => patch('x', 'mls', v), 'MLS updated date')}</div>
          <div className="esc-row"><span /><label>Engage updated</label><span />{dateIn(X.eng ?? '', (v) => patch('x', 'eng', v), 'Engage updated date')}</div>
          <div className="esc-row"><span /><label>Contingencies due</label><b className="hint" title="Escrow opened + contingency period; moves to the next business day on a weekend or holiday">{ctgDue ? fmtD(ctgDue) : '—'}</b><span /></div>
          {mrow('EMD', emdDue, 1)}{[2, 3, 4].map((i) => mrow(MS[i], cal(scpN), i))}{[5, 6].map((i) => mrow(MS[i], cal(cpN), i))}</div>
        <div className="stack" style={{ gap: 0 }}>
          <div className="esc-row2 hdr"><span /><span>Milestone</span><span>Date</span></div>
          {drow(MS[7], 7)}{flag('HW ordered / sent', 'hw', 'hw')}{flag('Previous home inspection on file', 'phf')}{flag('Previous home inspection sent', 'phs', 'phis')}
          {drow(MS[8], 8)}{flag('Signed disclosures back', 'sdb', 'sdb')}{drow(MS[9], 9)}{drow(MS[10], 10)}{drow(MS[12], 12)}{drow(MS[13], 13)}</div></div>
      <div className="stack"><b>Escrow notes</b><textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Type escrow notes here" />
        <div className="row"><span className="hint">{note !== (E.note ?? '') ? 'Unsaved changes · ' : E.noteAt ? 'Saved ' + E.noteAt + ' · ' : ''}{note.length.toLocaleString()} characters</span><span className="grow" /><button className="btn pri" disabled={note === (E.note ?? '')} onClick={saveNote}>Save notes</button></div></div>
      {bottom}</>}
    </div>);
}

