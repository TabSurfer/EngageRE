import { useEffect, useState } from 'react';
import { UW_DEFAULT, UW_FIELDS, model, money, num, pct, type UwInputs } from '../lib/underwriting';

// Per-opportunity inputs live in opportunities.data.uw. Comp value and est. rehab are shared by the whole property (properties.data.val / rehab).
export interface AskEntry { d: string; p: string }
export interface PhotoLink { id: string; name: string; url: string }
const mdy = (d: string) => (/^\d{4}-\d{2}-\d{2}/.test(d) ? `${d.slice(5, 7)}/${d.slice(8, 10)}/${d.slice(0, 4)}` : d);
const VISIBLE = ['ask', 'ret', 'months', 'buyEsc', 'staging', 'rmf'];

export default function Underwriting({ saved, val, rehab, askHist, nextDefault, photos, onSaveOpp, onSaveShared, onAddPhoto }: {
  saved: Partial<UwInputs> | undefined; val: string; rehab: string; askHist: AskEntry[]; nextDefault: string; photos: PhotoLink[];
  onSaveOpp: (v: UwInputs, hist: AskEntry[]) => void; onSaveShared: (v: { val: string; rehab: string }) => void; onAddPhoto: (url: string) => void;
}) {
  const [u, setU] = useState<UwInputs>({ ...UW_DEFAULT, ...(saved ?? {}) });
  const [sh, setSh] = useState({ val, rehab });
  const [open, setOpen] = useState(false); const [calc, setCalc] = useState(false);
  const [photo, setPhoto] = useState('');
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
  const save = () => {
    const was = saved?.ask ?? '';
    const hist = ask > 0 && u.ask.trim() !== String(was).trim() ? [...askHist, { d: new Date().toISOString().slice(0, 10), p: u.ask.trim() }] : askHist; // every ask change is dated
    onSaveShared(sh); onSaveOpp(u, hist);
  };
  const L = (k: keyof UwInputs, label: string, extra?: React.CSSProperties) => <label style={extra}>{label}<input value={u[k]} onChange={set(k)} /></label>;
  return (
    <div className="stack">
      <div className="row wrap"><b>ARV and underwriting</b><span className="grow" /><button className="btn" onClick={() => setOpen(!open)}>{open ? 'Hide assumptions' : 'Show assumptions'}</button>
        <button className="btn pri" disabled={!dirty} onClick={save}>Save</button></div>
      <div className="lbl">The deal</div>
      <div className="form5">
        {L('ask', 'Seller ask')}
        <label>Comp value (exit price) · whole property<input value={sh.val} onChange={(e) => setSh({ ...sh, val: e.target.value })} /></label>
        <label>Est. rehab · whole property<input value={sh.rehab} onChange={(e) => setSh({ ...sh, rehab: e.target.value })} /></label>
        {L('agentArv', 'Agent ARV')}{L('agentRehab', 'Agent est. rehab')}{L('depReq', 'Deposit required')}
        <label style={{ gridColumn: 'span 2' }}>Next step<input placeholder={nextDefault} value={u.next} onChange={set('next')} /></label>
      </div>
      {askHist.length > 0 && <div className="hint">Ask history: {askHist.map((h, i) => <span key={i}>{i ? ' → ' : ''}<b>{money(num(h.p))}</b> ({mdy(h.d)})</span>)}. Each change to the seller ask is dated when you Save.</div>}
      <div className="lbl">Return and timing</div>
      <div className="form5">{L('ret', 'Desired return (% of offer)')}{L('months', 'Est. hold (months)')}
        <span className="hint" style={{ alignSelf: 'end' }}>{num(u.months) > 0 ? `About ${Math.round(num(u.months) * 30.4)} days. ` : ''}Whole number, not annualized.</span></div>
      <div className="lbl">Costs</div>
      <div className="form5">{L('buyEsc', 'HOA monthly ($ a month)')}{L('staging', 'Sales staging ($)')}{L('rmf', 'Rehab management fee ($)')}</div>
      {open && <div className="form5">{UW_FIELDS.filter(([k]) => !VISIBLE.includes(k)).map(([k, l, unit]) => <label key={k}>{l} ({unit})<input value={u[k]} onChange={set(k)} /></label>)}</div>}
      <div className="lbl">Photos sent with the offer</div>
      <div className="row wrap"><input style={{ flex: 1, minWidth: 260 }} placeholder="Photo link from the wholesaler or agent (https://…)" value={photo} onChange={(e) => setPhoto(e.target.value)} />
        <button className="btn" disabled={!/^https?:\/\//i.test(photo.trim())} onClick={() => { onAddPhoto(photo.trim()); setPhoto(''); }}>Add photo link</button>
        {photos.map((x) => <a key={x.id} className="chip" href={x.url} target="_blank" rel="noreferrer">📷 {x.name}</a>)}</div>
      <div className="row wrap" style={{ gap: 24, alignItems: 'stretch' }}>
        <div style={{ padding: '12px 18px', borderRadius: 12, background: ok ? '#E6F6EC' : '#F8FAFD', border: '1px solid ' + (ok ? '#AEDDC0' : '#E1E6F0'), minWidth: 280 }}><span className="lbl" style={{ color: '#0B5A31' }}>Max offer price</span>
          <div style={{ fontSize: 28, fontWeight: 800, color: ok ? '#0B5A31' : undefined }}>{ok ? money(M.max) : 'No price works'}</div>
          <span className="hint">{ok && A ? `Est. gross profit of ${money(A.profit)} is ${num(u.ret)}% of the offer, after every cost.` : 'The costs and loan terms leave no price that reaches the return.'}</span></div>
        <div style={{ padding: '12px 16px', borderRadius: 12, background: tone, flex: 1, minWidth: 260 }}><b>{head}</b>
          {K && ok && <div className="hint">At the ask, est. gross profit is {money(K.profit)} ({pct(K.ret)} of the offer){gap > 0 ? `. A price drop of ${money(gap)} is needed to reach ${num(u.ret)}%.` : `, above the ${num(u.ret)}% target.`}</div>}</div>
      </div>
      {A && <><button className="link" style={{ alignSelf: 'flex-start' }} onClick={() => setCalc(!calc)}>{calc ? 'Hide calculation' : 'Show calculation'}</button>
        {calc && <table className="grid"><tbody>
          <tr><td>Est. value</td><td>{money(num(sh.val))}</td><td>Loan amount</td><td>{money(A.L)}</td></tr>
          <tr><td>Sales cost</td><td>-{money(M.sale).replace('-', '')}</td><td>Interest ({num(u.months)} mo)</td><td>{money(A.interest)}</td></tr>
          <tr><td>Rehab</td><td>-{money(num(sh.rehab)).replace('-', '')}</td><td>Loan fees</td><td>{money(A.fees)}</td></tr>
          <tr><td>Carry, tax, HOA, management fee and other costs</td><td>-{money(A.other + A.loanCosts).replace('-', '')}</td><td>Cash needed</td><td>{money(A.cash)}</td></tr>
          <tr><td>Est. gross profit</td><td>{money(A.profit)}</td><td>Return on cash</td><td>{pct(A.roi)}</td></tr>
          <tr><td><b>Max offer</b></td><td><b>{money(A.P)}</b></td><td>Monthly interest</td><td>{money(A.monthly)}</td></tr></tbody></table>}</>}
    </div>
  );
}
