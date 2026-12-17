import { BID_TIERS, bidCalc, tierOf } from '../lib/nts';
import { money } from '../lib/underwriting';

// "Bid to numbers": the highest bid that still returns 10, 15, 20, 25, 30 or 40% of the bid, with the profit at that bid. The picked tier drives Section 1.
export default function BidToBar({ prop, opp, label, canPick, onPick, onCosts }: { prop: Record<string, unknown> | null; opp: Record<string, unknown> | null; label: string; canPick: boolean; onPick: (t: number) => void; onCosts?: () => void }) {
  const sel = tierOf(opp);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: '12px 14px', border: '1px solid #E1E6F0', borderRadius: 10, background: '#fff' }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}><span className="lbl">Bid to numbers · {label}</span>
        <span style={{ fontSize: 12.5, color: '#556070', flex: 1 }}>Generated from est. value, rehab, sales cost, financing, liens, taxes and the cost assumptions</span>
        {onCosts && <button type="button" className="bt" onClick={onCosts}>Costs &amp; Financing ▾</button>}</div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>{BID_TIERS.map((t) => { const x = bidCalc(prop, opp, t);
        return <button key={t} type="button" disabled={!canPick} className={'bidbtn' + (sel === t ? ' sel' : '')} onClick={() => onPick(t)} title={canPick ? 'Use this number in the summary' : ''}><span className="p">{t}%</span><span className="n"><span className="a">{Number.isFinite(x.max) ? money(x.max) : '—'}</span><span className="s">{Number.isFinite(x.profit) ? money(x.profit) : '—'}</span></span></button>; })}</div>
      <span className="hint">Each box: the bid, then the gross profit at that bid. The blue box feeds Bid To in Section 1 and on the Auctions list.</span>
    </div>);
}
