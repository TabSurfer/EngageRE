import { useEffect, useMemo, useState } from 'react';
import { DS_CHECKS, DS_STAGES, dsCalcs, dsEmpty, type DsData, type DsField } from '../lib/dealstages';
import QuickContact from '../components/QuickContact';
import { localToday } from '../lib/dates';
import { UW_DEFAULT, money, num, type UwInputs } from '../lib/underwriting';

const fd = (v: string | undefined) => (v ? `${v.slice(5, 7)}/${v.slice(8, 10)}/${v.slice(2, 4)}` : '—');
const show = (f: DsField, v: string | undefined, calc: string) => f.t === 'calc' ? calc : !v ? '—' : f.t === 'money' ? '$' + v.replace(/^\$/, '') : f.t === 'pct' ? v + '%' : f.t === 'date' ? fd(v) : v;

// Deal stage cards. Current stage opens by default; saved values go to opportunities.data.ds.
export default function DealStages({ saved, uw, shared, cur, bought, vendors, investors, onSave, onUseBid }: {
  saved: DsData | undefined; uw: Partial<UwInputs> | undefined; shared: { val: string; rehab: string }; cur: number;
  bought: { price: number | null; date: string | null } | null; vendors: { name: string; types: string[] }[]; investors: string[]; people?: Record<string, string>;
  onSave: (d: DsData) => void; onUseBid: (v: string) => void;
}) {
  const base = useMemo(() => ({ ...dsEmpty(), ...(saved ?? {}) }), [saved]);
  const [d, setD] = useState<DsData>(base);
  const [tog, setTog] = useState<Record<string, boolean>>({});
  const [editing, setEditing] = useState<Record<string, boolean>>({});
  useEffect(() => { setD(base); }, [base]);
  const V = useMemo(() => bought ? { ...d.v, bPrice: d.v.bPrice || (bought.price ? String(bought.price) : ''), bDate: d.v.bDate || (bought.date ?? '') } : d.v, [d.v, bought]);
  const { calcs, hints, invest } = dsCalcs(V, { ...UW_DEFAULT, ...(uw ?? {}) }, shared);
  const setV = (k: string, val: string) => setD({ ...d, v: { ...d.v, [k]: val } });
  // saves only the stage being edited, so another stage's unsaved edits are not swept in
  const stageKeys = (st: (typeof DS_STAGES)[number]) => ({ v: st.fields.filter((f) => f.t !== 'calc').map((f) => f.k), ck: st.checks ?? [] });
  const dirtyStage = (st: (typeof DS_STAGES)[number]) => { const { v, ck } = stageKeys(st); return v.some((k) => (d.v[k] ?? '') !== (base.v[k] ?? '')) || ck.some((k) => !!d.ck[k] !== !!base.ck[k]) || (!!st.inv && JSON.stringify(d.inv) !== JSON.stringify(base.inv)); };
  const saveStage = (st: (typeof DS_STAGES)[number]) => {
    const { v, ck } = stageKeys(st); const t = new Date().toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
    const nv = { ...base.v }, nck = { ...base.ck }, stamps = { ...base.stamps };
    v.forEach((k) => { if ((d.v[k] ?? '') !== (base.v[k] ?? '')) { nv[k] = d.v[k] ?? ''; stamps[k] = t; } }); ck.forEach((k) => { nck[k] = d.ck[k]; });
    onSave({ ...base, v: nv, ck: nck, stamps, inv: st.inv ? d.inv : base.inv }); setEditing({ ...editing, [st.id]: false });
  };
  const cancelStage = (st: (typeof DS_STAGES)[number]) => {
    const { v, ck } = stageKeys(st); const nv = { ...d.v }, nck = { ...d.ck };
    v.forEach((k) => { nv[k] = base.v[k] ?? ''; }); ck.forEach((k) => { nck[k] = base.ck[k]; });
    setD({ ...d, v: nv, ck: nck, inv: st.inv ? base.inv : d.inv }); setEditing({ ...editing, [st.id]: false });
  };
  const [added, setAdded] = useState<{ name: string; types: string[] }[]>([]); const [addFor, setAddFor] = useState<{ stId: string; k: string; ct: string[] } | null>(null);
  const vendorOpts = (ct: string[]) => [...vendors, ...added].filter((x) => x.types.some((t) => ct.includes(t))).map((x) => x.name);

  return (
    <div className="stack">
      {addFor && <QuickContact account kinds={[addFor.ct[0]]} title="Add account to CRM" onClose={() => setAddFor(null)} onCreated={(c) => { setAdded((a) => [...a, { name: c.name, types: addFor.ct }]); setV(addFor.k, c.name); setAddFor(null); }} />}
      <div className="row wrap"><b>Deal stages</b><span className="hint">Use Edit on a stage, then Save to return to the view.</span></div>
      {DS_STAGES.map((st, i) => {
        const idx = i + 1, isCur = idx === cur, past = idx < cur;
        const isOpen = tog[st.id] !== undefined ? tog[st.id] : isCur;
        const inp = st.fields.filter((f) => f.t !== 'calc');
        const filled = inp.filter((f) => String(V[f.k] ?? '').trim() !== '').length + (st.checks ?? []).filter((k) => d.ck[k]).length;
        const total = inp.length + (st.checks?.length ?? 0);
        const sum = isOpen ? '' : st.sum.map((k) => { const f = st.fields.find((y) => y.k === k)!; return V[k] ? show(f, V[k], '') : ''; }).filter(Boolean).join(' · ') || (filled ? '' : 'Not started');
        const edit = !!editing[st.id];
        const invSum = d.inv.reduce((t, r) => t + num(r.p), 0);
        return (
          <div key={st.id} className="card pad stack" style={isCur ? { borderColor: '#1D4ED8' } : past ? undefined : { opacity: 0.92 }}>
            <div className="row wrap" style={{ cursor: 'pointer' }} onClick={() => setTog({ ...tog, [st.id]: !isOpen })}>
              <b>{isOpen ? '▾' : '▸'} {idx}. {st.title}</b>{isCur && <span className="tag">current</span>}{past && <span className="tag st-purchased">done</span>}
              <span className="hint">{filled}/{total} filled</span><span className="grow" /><span className="hint">{sum}</span></div>
            {isOpen && <>
              <div className="row">{!edit ? <button className="btn sm" onClick={() => setEditing({ ...editing, [st.id]: true })}>Edit</button> : <><button className="btn sm pri" disabled={!dirtyStage(st)} onClick={() => saveStage(st)}>Save</button><button className="btn sm" onClick={() => cancelStage(st)}>Cancel</button></>}</div>
              {edit ? <div className="form5" style={{ gridTemplateColumns: 'repeat(4, minmax(0, 1fr))' }}>{st.fields.map((f) => (
                <label key={f.k} style={f.span ? { gridColumn: 'span ' + f.span } : undefined}>{f.l}
                  {f.t === 'calc' ? <div style={{ fontWeight: 700, color: '#4C1D95', padding: '7px 0' }}>{calcs[f.k] ?? '—'}</div>
                    : f.t === 'sel' ? <select value={V[f.k] ?? ''} onChange={(e) => setV(f.k, e.target.value)}><option value="">—</option>{f.o!.map((o) => <option key={o}>{o}</option>)}</select>
                    : f.t === 'date' ? <span className="row" style={{ gap: 4, flexWrap: 'nowrap' }}><input type="date" style={{ flex: 1, minWidth: 0 }} value={V[f.k] ?? ''} onChange={(e) => setV(f.k, e.target.value)} />{(f.k === 'vResp' || f.k === 'oResp') && <button type="button" className="btn" title="Stamps today's date" onClick={(e) => { e.preventDefault(); setV(f.k, localToday()); }}>Received today</button>}</span>
                    : f.t === 'crm' ? <><span className="row" style={{ gap: 4, flexWrap: 'nowrap' }}><input style={{ flex: 1, minWidth: 0 }} list={'dl-' + st.id + f.k} value={V[f.k] ?? ''} onChange={(e) => setV(f.k, e.target.value)} placeholder="Pick from CRM or type" /><button type="button" className="btn" title="Add a new account to the CRM" onClick={(e) => { e.preventDefault(); setAddFor({ stId: st.id, k: f.k, ct: f.ct! }); }}>+</button></span><datalist id={'dl-' + st.id + f.k}>{vendorOpts(f.ct!).map((n) => <option key={n} value={n} />)}</datalist></>
                    : <input value={V[f.k] ?? ''} onChange={(e) => setV(f.k, e.target.value)} />}
                  {f.hint && hints[f.hint] && <span className="hint">{hints[f.hint]}{f.k === 'rBid' && V.rBid && num(V.rBid) !== num(shared.rehab) && <> · <button className="link" onClick={(e) => { e.preventDefault(); onUseBid(V.rBid); }}>Use as est. rehab</button></>}</span>}
                  {d.stamps[f.k] && <span className="hint">Last edited {d.stamps[f.k]}</span>}
                </label>))}</div>
                : <div className="form5" style={{ gridTemplateColumns: 'repeat(4, minmax(0, 1fr))' }}>{st.fields.map((f) => <div key={f.k} style={f.span ? { gridColumn: 'span ' + f.span } : undefined} title={d.stamps[f.k] ? 'Last edited ' + d.stamps[f.k] : ''}>
                  <span className="hint">{f.l}</span><div style={{ fontWeight: 600, color: f.t === 'calc' ? '#4C1D95' : undefined, overflowWrap: 'anywhere' }}>{show(f, V[f.k], calcs[f.k] ?? '—')}</div></div>)}</div>}
              {st.checks && <div className="row wrap">{st.checks.map((k) => (
                <button key={k} className="chip" style={d.ck[k] ? { background: '#E6F6EC', borderColor: '#AEDDC0', color: '#0B6B3A' } : undefined} disabled={!edit} onClick={() => setD({ ...d, ck: { ...d.ck, [k]: !d.ck[k] } })}>{d.ck[k] ? '✓' : '○'} {DS_CHECKS[k]}</button>))}</div>}
              {st.inv && <div className="stack"><b>Investors</b>
                {d.inv.length > 0 && <table className="grid"><thead><tr><th>Investor</th><th>Share (%)</th><th>Amount in</th><th /></tr></thead><tbody>{d.inv.map((r, ri) => (
                  <tr key={ri}><td><select disabled={!edit} value={r.n} onChange={(e) => setD({ ...d, inv: d.inv.map((y, k) => k === ri ? { ...y, n: e.target.value } : y) })}><option value="">Choose</option>{investors.map((n) => <option key={n}>{n}</option>)}</select></td>
                    <td><input disabled={!edit} style={{ maxWidth: 90 }} value={r.p} onChange={(e) => setD({ ...d, inv: d.inv.map((y, k) => k === ri ? { ...y, p: e.target.value } : y) })} /></td>
                    <td>{num(V.bPrice) > 0 ? money(invest * num(r.p) / 100) : '—'}</td><td>{edit && <button className="link" onClick={() => setD({ ...d, inv: d.inv.filter((_, k) => k !== ri) })}>Remove</button>}</td></tr>))}</tbody></table>}
                <div className="row">{edit && <button className="btn" onClick={() => setD({ ...d, inv: [...d.inv, { n: '', p: '' }] })}>Add investor</button>}
                  {d.inv.length > 0 && <span className={invSum === 100 ? 'hint' : 'err'}>Shares total {invSum}%{invSum !== 100 ? ' (should be 100%)' : ''}</span>}</div></div>}
            </>}
          </div>);
      })}
    </div>);
}
