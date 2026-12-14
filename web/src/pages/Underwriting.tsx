import { useEffect, useState } from 'react';
import { UW_DEFAULT, UW_FIELDS, model, money, num, pct, type UwInputs } from '../lib/underwriting';

// Per-opportunity inputs live in opportunities.data.uw. Comp value and est. rehab are shared by the whole property (properties.data.val / rehab).
export default function Underwriting({ saved, val, rehab, onSaveOpp, onSaveShared }: {
  saved: Partial<UwInputs> | undefined; val: string; rehab: string;
  onSaveOpp: (v: UwInputs) => void; onSaveShared: (v: { val: string; rehab: string }) => void;
}) {
  const [u, setU] = useState<UwInputs>({ ...UW_DEFAULT, ...(saved ?? {}) });
  const [sh, setSh] = useState({ val, rehab });
  const [open, setOpen] = useState(false);
  useEffect(() => { setU({ ...UW_DEFAULT, ...(saved ?? {}) }); }, [saved]);
  useEffect(() => { setSh({ val, rehab }); }, [val, rehab]);
  const M = model({ ...u, ...sh });
  const ok = Number.isFinite(M.max) && M.max > 0;
  const A = ok ? M.at(M.max) : null;
  const ask = num(u.ask);
  const K = ask > 0 ? M.at(ask) : null;
  const gap = ask > 0 && ok ? ask - M.max : NaN;
  const dirty = JSON.stringify(u) !== JSON.stringify({ ...UW_DEFAULT, ...(saved ?? {}) }) || sh.val !== val || sh.rehab !== rehab;
  const set = (k: keyof UwInputs) => (e: React.ChangeEvent<HTMLInputElement>) => setU({ ...u, [k]: e.target.value });
  const head = !(ask > 0) ? 'Enter the seller ask' : !ok ? 'No offer price works' : gap > 0 ? `Ask is ${money(gap)} over the max offer` : `Ask is ${money(-gap)} under the max offer`;
  const tone = !ok || !(ask > 0) ? '#F8FAFD' : gap > 0 ? '#FFF3E0' : '#E6F6EC';
  return (
    <div className="card pad stack">
      <div className="row wrap"><b>ARV and underwriting</b><span className="grow" /><button className="btn" onClick={() => setOpen(!open)}>{open ? 'Hide assumptions' : 'Show assumptions'}</button>
        <button className="btn pri" disabled={!dirty} onClick={() => { onSaveShared(sh); onSaveOpp(u); }}>Save</button></div>
      <div className="form5">
        <label>Est. value (comp ARV) · whole property<input value={sh.val} onChange={(e) => setSh({ ...sh, val: e.target.value })} /></label>
        <label>Est. rehab · whole property<input value={sh.rehab} onChange={(e) => setSh({ ...sh, rehab: e.target.value })} /></label>
        <label>Seller ask<input value={u.ask} onChange={set('ask')} /></label>
        <label>Desired return (% of offer)<input value={u.ret} onChange={set('ret')} /></label>
        <label>Months to hold<input value={u.months} onChange={set('months')} /></label>
      </div>
      {open && <div className="form5">{UW_FIELDS.filter(([k]) => !['ask', 'ret', 'months'].includes(k)).map(([k, l, unit]) => <label key={k}>{l} ({unit})<input value={u[k]} onChange={set(k)} /></label>)}</div>}
      <div className="row wrap" style={{ gap: 24 }}>
        <div><span className="hint">Max offer</span><div style={{ fontSize: 24, fontWeight: 800 }}>{ok ? money(M.max) : 'No price works'}</div>
          <span className="hint">{ok && A ? `Est. gross profit of ${money(A.profit)} is ${num(u.ret)}% of the offer, after every cost.` : 'The costs and loan terms leave no price that reaches the return.'}</span></div>
        <div style={{ padding: '10px 14px', borderRadius: 10, background: tone, flex: 1, minWidth: 260 }}><b>{head}</b>
          {K && ok && <div className="hint">At the ask, est. gross profit is {money(K.profit)} ({pct(K.ret)} of the offer).{gap > 0 ? ` A price drop of ${money(gap)} is needed to reach ${num(u.ret)}%.` : ''}</div>}</div>
      </div>
      {A && <table className="grid"><tbody>
        <tr><td>Est. value</td><td>{money(num(sh.val))}</td><td>Loan amount</td><td>{money(A.L)}</td></tr>
        <tr><td>Sales cost</td><td>-{money(M.sale).replace('-', '')}</td><td>Interest ({num(u.months)} mo)</td><td>{money(A.interest)}</td></tr>
        <tr><td>Rehab</td><td>-{money(num(sh.rehab)).replace('-', '')}</td><td>Loan fees</td><td>{money(A.fees)}</td></tr>
        <tr><td>Carry, tax, HOA and other costs</td><td>-{money(A.other + A.loanCosts).replace('-', '')}</td><td>Cash needed</td><td>{money(A.cash)}</td></tr>
        <tr><td>Est. gross profit</td><td>-{money(A.profit).replace('-', '')}</td><td>Return on cash</td><td>{pct(A.roi)}</td></tr>
        <tr><td><b>Max offer</b></td><td><b>{money(A.P)}</b></td><td>Monthly interest</td><td>{money(A.monthly)}</td></tr></tbody></table>}
    </div>
  );
}
