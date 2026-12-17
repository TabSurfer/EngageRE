import { useEffect, useState } from 'react';
import { UW_DEFAULT, UW_FIELDS, model, money, num, pct, type UwInputs } from '../lib/underwriting';
import { localToday } from '../lib/dates';

// Per-opportunity inputs live in opportunities.data.uw. Comp value and est. rehab are shared by the whole property (properties.data.val / rehab).
// Layout follows the Property Page model: inputs and values on the left, the Max offer and Ask boxes at the upper right.
export interface AskEntry { d: string; p: string }
export interface PhotoLink { id: string; name: string; url: string }
const mdy = (d: string) => (/^\d{4}-\d{2}-\d{2}/.test(d) ? `${d.slice(5, 7)}/${d.slice(8, 10)}/${d.slice(0, 4)}` : d);
const VISIBLE = ['ask', 'ret', 'months', 'buyEsc', 'staging', 'rmf'];
const usd = (v: string) => (num(v) ? money(num(v)) : '—');

export default function Underwriting({ nts, saved, val, rehab, askHist, nextDefault, photos, onSaveOpp, onSaveShared, onAddPhoto }: {
  nts?: boolean; saved: Partial<UwInputs> | undefined; val: string; rehab: string; askHist: AskEntry[]; nextDefault: string; photos: PhotoLink[];
  onSaveOpp: (v: UwInputs, hist: AskEntry[]) => void; onSaveShared: (v: { val: string; rehab: string }) => void; onAddPhoto: (url: string) => void;
}) {
  const base: UwInputs = { ...UW_DEFAULT, ...(saved ?? {}) };
  const [u, setU] = useState<UwInputs>(base);
  const [sh, setSh] = useState({ val, rehab });
  const [edit, setEdit] = useState(false); const [open, setOpen] = useState(false); const [calc, setCalc] = useState(false);
  const [photo, setPhoto] = useState('');
  useEffect(() => { if (!edit) setU({ ...UW_DEFAULT, ...(saved ?? {}) }); }, [saved, edit]);
  useEffect(() => { if (!edit) setSh({ val, rehab }); }, [val, rehab, edit]);
  const M = model({ ...u, ...sh });
  const ok = Number.isFinite(M.max) && M.max > 0;
  const A = ok ? M.at(M.max) : null;
  const ask = num(u.ask);
  const K = ask > 0 ? M.at(ask) : null;
  const gap = ask > 0 && ok ? ask - M.max : NaN;
  const dirty = JSON.stringify(u) !== JSON.stringify(base) || sh.val !== val || sh.rehab !== rehab;
  const set = (k: keyof UwInputs) => (e: React.ChangeEvent<HTMLInputElement>) => setU({ ...u, [k]: e.target.value });
  const head = !(ask > 0) ? 'Enter the seller ask' : !ok ? 'No offer price works' : gap > 0 ? `Ask is ${money(gap)} over the max offer` : `Ask is ${money(-gap)} under the max offer`;
  const tone = !ok || !(ask > 0) ? ['#F8FAFD', '#E1E6F0', '#344054'] : gap > 0 ? ['#FFF3E0', '#F4C98A', '#8A4300'] : ['#E6F6EC', '#AEDDC0', '#0B5A31'];
  const save = () => {
    const was = saved?.ask ?? '';
    const hist = ask > 0 && u.ask.trim() !== String(was).trim() ? [...askHist, { d: localToday(), p: u.ask.trim() }] : askHist; // every ask change is dated
    onSaveShared(sh); onSaveOpp(u, hist); setEdit(false);
  };
  const cancel = () => { setU(base); setSh({ val, rehab }); setEdit(false); };

  // one row of the left column: a value in view mode, an input in edit mode
  const row = (label: string, v: string, input: React.ReactNode, span2?: boolean) => (
    <div className="ln" style={span2 ? { gridColumn: '1 / -1', gridTemplateColumns: 'minmax(110px,21%) minmax(0,1fr)' } : undefined}><span className="lk">{label}</span>{edit ? <span>{input}</span> : <span className="lv">{v}</span>}</div>);
  const inp = (k: keyof UwInputs, ph?: string) => <input value={u[k]} placeholder={ph} onChange={set(k)} />;
  const days = num(u.months) > 0 ? `${num(u.months)} months (about ${Math.round(num(u.months) * 30.4)} days)` : '—';

  return (
    <div className="stack">
      <div className="row wrap"><span className="hint" style={{ flex: 1 }}>{edit ? 'Editing. Max offer and the ask comparison update as you type.' : 'Max offer is worked from the comp value, rehab, return and costs.'}</span>
        {edit && <button className="btn sm" onClick={() => setOpen(!open)}>{open ? 'Hide assumptions' : 'Show assumptions'}</button>}
        {!edit ? <button className="btn sm" onClick={() => setEdit(true)}>Edit</button> : <><button className="btn sm" onClick={cancel}>Cancel</button><button className="btn sm pri" disabled={!dirty} onClick={save}>Save</button></>}</div>
      <div style={{ display: 'grid', gridTemplateColumns: nts ? 'minmax(0, 1fr)' : 'minmax(0, 1.5fr) minmax(0, 1fr)', gap: 20, alignItems: 'start' }}>
        <div className="stack">
          <div><div className="lnh">The deal</div><div className="lngrid">
            {!nts && row('Seller ask', usd(u.ask), inp('ask'))}
            {row('Comp value (exit price)', usd(sh.val), <input value={sh.val} onChange={(e) => setSh({ ...sh, val: e.target.value })} />)}
            {row('Est. rehab', usd(sh.rehab), <input value={sh.rehab} onChange={(e) => setSh({ ...sh, rehab: e.target.value })} />)}
            {row('Agent ARV', usd(u.agentArv), inp('agentArv'))}
            {row('Agent est. rehab', usd(u.agentRehab), inp('agentRehab'))}
            {row('Deposit required', usd(u.depReq), inp('depReq'))}
            {row('Next step', u.next.trim() || nextDefault || '—', <input placeholder={nextDefault} value={u.next} onChange={set('next')} />, true)}
          </div>
            {askHist.length > 0 && <div className="hint" style={{ padding: '4px 4px 0' }}>Ask history: {askHist.map((h, i) => <span key={i}>{i ? ' → ' : ''}<b>{money(num(h.p))}</b> ({mdy(h.d)})</span>)}{edit ? '. A change to the seller ask is dated when you Save.' : ''}</div>}</div>
          <div><div className="lnh">Return and timing</div><div className="lngrid">
            {!nts && row('Desired return (% of offer)', num(u.ret) ? num(u.ret) + '%' : '—', inp('ret'))}
            {row('Est. hold', days, inp('months', 'months'))}
          </div><div className="hint" style={{ padding: '4px 4px 0' }}>Whole number, not annualized. Gross profit is this % of the offer.</div></div>
          <div><div className="lnh">Costs</div><div className="lngrid">
            {row('HOA monthly', usd(u.buyEsc), inp('buyEsc'))}
            {row('Sales staging', usd(u.staging), inp('staging'))}
            {row('Rehab management fee', usd(u.rmf), inp('rmf'))}
          </div></div>
          {edit && open && <div><div className="lnh">Assumptions</div><div className="lngrid">{UW_FIELDS.filter(([k]) => !VISIBLE.includes(k)).map(([k, l, unit]) => row(`${l} (${unit})`, u[k] || '—', inp(k)))}</div></div>}
          <div><div className="lnh">Photos sent with the offer</div>
            <div className="row wrap" style={{ padding: '6px 4px' }}>
              {edit && <><input style={{ flex: 1, minWidth: 240 }} placeholder="Photo link from the wholesaler or agent (https://…)" value={photo} onChange={(e) => setPhoto(e.target.value)} />
                <button className="btn sm" disabled={!/^https?:\/\//i.test(photo.trim())} onClick={() => { onAddPhoto(photo.trim()); setPhoto(''); }}>Add photo link</button></>}
              {photos.map((x) => <a key={x.id} className="chip" href={x.url} target="_blank" rel="noreferrer">📷 {x.name}</a>)}
              {!photos.length && !edit && <span className="hint">No photo links yet. Use Edit to add one.</span>}</div></div>
        </div>
        {!nts && <div className="stack" style={{ gap: 12 }}>
          <div style={{ padding: '12px 16px', borderRadius: 14, background: ok ? '#E8F7EE' : '#F8FAFD', border: '1px solid ' + (ok ? '#AEDDC0' : '#E1E6F0'), display: 'flex', flexDirection: 'column', gap: 4 }}>
            <span style={{ fontSize: 12, fontWeight: 700, letterSpacing: '.04em', textTransform: 'uppercase', color: '#0B5A31' }}>Max offer price</span>
            <span style={{ fontSize: 26, fontWeight: 800, color: ok ? '#0B5A31' : '#344054', lineHeight: 1.2 }}>{ok ? money(M.max) : 'No price works'}</span>
            <span style={{ fontSize: 12.5, color: '#0B5A31' }}>{ok && A ? `Est. Gross Profit of ${money(A.profit)} is ${num(u.ret)}% of the offer, after every cost.` : 'The costs and loan terms leave no price that reaches the return.'}</span></div>
          <div style={{ padding: '12px 14px', borderRadius: 12, border: '1px solid ' + tone[1], background: tone[0], color: tone[2], fontSize: 13, display: 'flex', flexDirection: 'column', gap: 3 }}><b>{head}</b>
            <span>{!(ask > 0) ? 'It is compared to the max offer here.' : !ok || !K ? 'Check the comp value, rehab and return.' : `At the ask, Est. Gross Profit is ${money(K.profit)} (${pct(K.ret)} of the offer)${gap > 0 ? `. A price drop of ${money(gap)} is needed to reach ${num(u.ret)}%.` : `, above the ${num(u.ret)}% target.`}`}</span></div>
          {A && <><button className="link" style={{ alignSelf: 'flex-start' }} onClick={() => setCalc(!calc)}>{calc ? 'Hide calculation' : 'Show calculation'}</button>
            {calc && <table className="grid"><tbody>
              <tr><td>Est. value</td><td>{money(num(sh.val))}</td></tr>
              <tr><td>Sales cost (incl. staging)</td><td>-{money(M.sale).replace('-', '')}</td></tr>
              <tr><td>Rehab</td><td>-{money(num(sh.rehab)).replace('-', '')}</td></tr>
              <tr><td>Carry, tax, HOA, mgmt fee and other costs</td><td>-{money(A.other).replace('-', '')}</td></tr>
              <tr><td>Interest and loan fees</td><td>-{money(A.loanCosts).replace('-', '')}</td></tr>
              <tr><td>Est. gross profit</td><td>{money(A.profit)}</td></tr>
              <tr><td><b>Max offer</b></td><td><b>{money(A.P)}</b></td></tr>
              <tr><td>Loan amount</td><td>{money(A.L)}</td></tr>
              <tr><td>Cash needed</td><td>{money(A.cash)}</td></tr>
              <tr><td>Return on cash</td><td>{pct(A.roi)}</td></tr></tbody></table>}</>}
        </div>}
      </div>
    </div>
  );
}
