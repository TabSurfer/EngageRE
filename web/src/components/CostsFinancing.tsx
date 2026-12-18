import { sureClose } from '../lib/ui';
import { useState } from 'react';
import { supabase } from '../lib/supabase';
import { UW_DEFAULT, money, num, pct, type UwInputs } from '../lib/underwriting';
import { bidModel, fcOf, tierOf, type Fc } from '../lib/nts';

// The Costs & Financing pop-out. Everything here changes the bid to numbers (and the max offer on other opportunity types).
// Costs and financing are saved on the opportunity (data.uw); senior liens, taxes and other liens on an NTS are saved with the foreclosure details (data.fc).
export default function CostsFinancing({ oppId, label, isNts, prop, opp, onClose, onSaved }: { oppId: string; label: string; isNts: boolean; prop: Record<string, unknown>; opp: Record<string, unknown> | null; onClose: () => void; onSaved: () => void }) {
  const [u, setU] = useState<UwInputs>({ ...UW_DEFAULT, ...((opp?.uw ?? {}) as Partial<UwInputs>) });
  const [fc, setFc] = useState<Fc>(fcOf(opp)); const [err, setErr] = useState('');
  const tier = tierOf(opp);
  const live = { ...(opp ?? {}), uw: u, fc };
  const R = bidModel(prop, live, tier), A = R.at;
  const su = (k: keyof UwInputs) => (e: React.ChangeEvent<HTMLInputElement>) => setU({ ...u, [k]: e.target.value });
  const sf = (k: keyof Fc) => (e: React.ChangeEvent<HTMLInputElement>) => setFc({ ...fc, [k]: e.target.value.replace(/[^0-9.]/g, '') });
  const save = async () => {
    const { error } = await supabase.from('opportunities').update({ data: { ...(opp ?? {}), uw: u, ...(isNts ? { fc } : {}) } }).eq('id', oppId);
    if (error) setErr(error.message); else { onSaved(); onClose(); }
  };
  const fld = (l: string, input: React.ReactNode) => <label className="fld"><span className="lbl">{l}</span>{input}</label>;
  const scDef = num(u.sFlat) === 4500 && num(u.sPct) === 3.5;
  const fin = num(u.ltp) > 0;
  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,.45)', zIndex: 950, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }} onClick={() => { if (sureClose()) onClose(); }}>
      <div className="pp" style={{ width: 'min(980px,100%)', maxHeight: '94vh', display: 'flex', flexDirection: 'column', background: '#fff', borderRadius: 12, overflow: 'hidden', boxShadow: '0 24px 60px rgba(16,24,40,.35)' }} onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '13px 20px', background: '#1D4ED8', color: '#fff' }}><b style={{ fontSize: 15 }}>Costs &amp; financing</b><span style={{ fontSize: 12, opacity: .85 }}>{label} · changes the {isNts ? 'bid to numbers' : 'max offer'}</span><span style={{ flex: 1 }} />
          <button type="button" aria-label="Close" onClick={onClose} style={{ border: 'none', background: 'none', color: '#fff', fontSize: 20, cursor: 'pointer' }}>×</button></div>
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) minmax(0,1fr)', overflow: 'auto' }}>
          <div style={{ padding: '16px 20px', display: 'flex', flexDirection: 'column', gap: 14, borderRight: '1px solid #E1E6F0' }}>
            <b>Additional costs &amp; assumptions</b>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px 12px' }}>
              {isNts && <>{fld('Sr liens ($)', <input className="in" value={fc.sr ?? ''} onChange={sf('sr')} />)}{fld('Taxes ($)', <input className="in" value={fc.taxes ?? ''} onChange={sf('taxes')} />)}{fld('Other liens ($)', <input className="in" value={fc.liens ?? ''} onChange={sf('liens')} />)}</>}
              {fld('HOA · per month ($)', <input className="in" value={u.buyEsc} onChange={su('buyEsc')} />)}
              {fld('Agent credit (% of offer)', <input className="in" value={u.comm} onChange={su('comm')} />)}
              {fld('Acquisition fee ($)', <input className="in" value={u.acq} onChange={su('acq')} />)}
              {fld('Carrying cost ($ a month)', <input className="in" value={u.carry} onChange={su('carry')} />)}
              {fld('Property tax (% a year)', <input className="in" value={u.tax} onChange={su('tax')} />)}
              {fld('Months to hold', <input className="in" value={u.months} placeholder={String(R.months)} onChange={su('months')} />)}
              {fld('Sales staging ($)', <input className="in" value={u.staging} onChange={su('staging')} />)}
              {fld('Rehab management fee ($)', <input className="in" value={u.rmf} onChange={su('rmf')} />)}</div>
            <span className="hint">Months to hold is blank for the default: 7 occupied, 3.5 vacant or unknown. Sr liens, taxes and other liens are added to the acquisition cost.</span>
            <div style={{ borderTop: '1px solid #E1E6F0', paddingTop: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', alignItems: 'baseline' }}><b>Sales cost <span style={{ fontWeight: 500, color: '#556070' }}>{scDef ? '(default)' : '(modified)'}</span></b><span style={{ flex: 1 }} /><b>{money(R.sale)}</b></div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px 12px' }}>
                {fld('Flat · default $4,500', <input className="in" value={u.sFlat} onChange={su('sFlat')} />)}{fld('Percent · default 3.5%', <input className="in" value={u.sPct} onChange={su('sPct')} />)}</div>
              <button type="button" className="bt" style={{ alignSelf: 'flex-start' }} onClick={() => setU({ ...u, sFlat: '4,500', sPct: '3.5' })}>Use default</button></div></div>
          <div style={{ padding: '16px 20px', display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}><b>Financing {fin ? num(u.ltp) + '%' : '(none)'}</b><span style={{ flex: 1 }} /><button type="button" className="bt" onClick={() => setU({ ...u, ltp: '' })}>No financing</button></div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px 12px' }}>
              {fld('Loan to price (%)', <input className="in" value={u.ltp} onChange={su('ltp')} />)}{fld('Interest rate (% a year)', <input className="in" value={u.rate} onChange={su('rate')} />)}
              {fld('Loan fee (%)', <input className="in" value={u.fee} onChange={su('fee')} />)}{fld('Loan flat fees ($)', <input className="in" value={u.flat} onChange={su('flat')} />)}</div>
            <div style={{ padding: '12px 14px', border: '1px solid #E1E6F0', borderRadius: 10, background: '#F8FAFD', display: 'grid', gridTemplateColumns: '1fr auto', gap: '4px 12px', fontSize: 13 }}>
              <span>Bid @ {tier}%</span><b>{A ? money(R.max) : '—'}</b><span>Loan amount</span><span>{A ? money(A.L) : '—'}</span><span>Monthly interest</span><span>{A ? money(A.monthly) : '—'}</span>
              <span>Loan fees</span><span>{A ? money(A.fees) : '—'}</span><span>Interest · {R.months} mo</span><span>{A ? money(A.interest) : '—'}</span><span>Cash needed</span><span>{A ? money(A.cash) : '—'}</span><span>Return on cash</span><span>{A ? pct(A.roi) : '—'}</span></div>
            {err && <p className="err" style={{ margin: 0 }}>{err}</p>}</div></div>
        <div style={{ display: 'flex', gap: 8, padding: '12px 20px', borderTop: '1px solid #E1E6F0', justifyContent: 'flex-end' }}><button type="button" className="bt" onClick={onClose}>Cancel</button><button type="button" className="bt pri" onClick={() => void save()}>Save</button></div>
      </div></div>);
}
