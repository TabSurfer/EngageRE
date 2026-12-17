import { supabase } from './supabase';
import { UW_DEFAULT, model, num } from './underwriting';

// NTS (trustee sale) opportunity data. Everything about the foreclosure lives in opportunities.data.fc (Section 3).
export interface Td { pos: string; amt: string; date: string; p: boolean }
export interface SaleHist { d: string; t?: string; at: string }
export interface Fc {
  saleDate?: string; saleTime?: string; place?: string; trustor?: string; owner?: string; trustee?: string; trusteePh?: string; saleNo?: string; bene?: string; benePh?: string; bk?: string;
  loanBal?: string; loanPos?: string; minBid?: string; openBid?: string; openBidDate?: string; nod?: string; nts?: string; defAmt?: string; winBid?: string;
  sr?: string; taxes?: string; liens?: string; hist?: SaleHist[]; tds?: Td[]; priorSale?: string;
}
export const fcOf = (d: Record<string, unknown> | null | undefined): Fc => ((d?.fc ?? {}) as Fc);

/** Status labels. "Active" is any NTS with no result yet (outcome open). */
export const NTS_OUT: [string, string][] = [['open', 'Active'], ['purchased', 'Purchased'], ['third_party', '3rd Party'], ['reverted', 'Reverted'], ['canceled', 'Canceled']];
export const outLabel = (o: string) => NTS_OUT.find((x) => x[0] === o)?.[1] ?? o;
export const OUT_STYLE: Record<string, string> = { open: '#E6F6EC|#0B6B3A', purchased: '#12A150|#fff', third_party: '#FBD5D2|#8A1C14', reverted: '#FBD5D2|#8A1C14', canceled: '#FBD5D2|#8A1C14' };

/** '09:00:00', '9:00', '1:00 PM' -> '13:00' (what the time input and sorting use). */
export const t24 = (t: string | undefined | null): string => {
  const m = String(t ?? '').trim().match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)?$/i); if (!m) return '';
  let h = Number(m[1]); const ap = m[3]?.toUpperCase(); if (ap === 'PM' && h < 12) h += 12; if (ap === 'AM' && h === 12) h = 0;
  return String(h).padStart(2, '0') + ':' + m[2];
};
export const tm = (t: string | undefined | null): string => { const x = t24(t); if (!x) return '—'; const h = Number(x.slice(0, 2)); return (h % 12 || 12) + ':' + x.slice(3) + ' ' + (h < 12 ? 'AM' : 'PM'); };
export const mdy = (iso: string | undefined | null) => (iso && /^\d{4}-\d{2}-\d{2}/.test(iso) ? `${iso.slice(5, 7)}/${iso.slice(8, 10)}/${iso.slice(0, 4)}` : iso ?? '');
export const dayName = (iso: string) => ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][new Date(iso + 'T12:00:00').getDay()];

export const BID_TIERS = [10, 15, 20, 25, 30, 40];
export const DEFAULT_TIER = 20;
/** The "Bid to" number: the highest bid that still returns `tier`% of the bid, from the same underwriting model as the offer price.
 *  Senior liens, taxes and other liens add to acquisition cost; months to hold default to 7 occupied or 3.5 otherwise. Rounded down to $1,000. */
export function bidModel(prop: Record<string, unknown> | null | undefined, opp: Record<string, unknown> | null | undefined, tier = DEFAULT_TIER) {
  const pd = (prop ?? {}) as Record<string, string>, uw = { ...UW_DEFAULT, ...((opp?.uw ?? {}) as object) }, fc = fcOf(opp);
  const months = String(uw.months ?? '').trim() ? uw.months : pd.occ === 'Occupied' ? '7' : '3.5';
  const acq = String(num(uw.acq) + num(fc.sr) + num(fc.taxes) + num(fc.liens));
  const M = model({ ...uw, ret: String(tier), months, acq, ask: '', val: pd.val ?? '', rehab: pd.rehab ?? '' });
  const ok = Number.isFinite(M.max) && M.max > 0;
  return { max: ok ? M.max : NaN, at: ok ? M.at(M.max) : null, sale: M.sale, months: num(months) };
}
export function bidCalc(prop: Record<string, unknown> | null | undefined, opp: Record<string, unknown> | null | undefined, tier = DEFAULT_TIER): { max: number; profit: number } {
  const m = bidModel(prop, opp, tier); return { max: m.max, profit: m.at ? m.at.profit : NaN };
}
export function bidTo(prop: Record<string, unknown> | null | undefined, opp: Record<string, unknown> | null | undefined, tier = DEFAULT_TIER): number {
  const m = bidCalc(prop, opp, tier).max; return Number.isFinite(m) ? Math.floor(m / 1000) * 1000 : NaN;
}
/** The tier picked on the opportunity (10 to 40). 20 until someone picks another. */
export const tierOf = (opp: Record<string, unknown> | null | undefined): number => { const t = Number(opp?.bidTier); return BID_TIERS.includes(t) ? t : DEFAULT_TIER; };
/** Bid To with a fallback: with no comp value but a PR Est. value, the estimate is PR Est. value x 0.72 (shown grey). */
export function bidShow(prop: Record<string, unknown> | null | undefined, opp: Record<string, unknown> | null | undefined, tier?: number): { v: number; est: boolean } {
  const t = tier ?? tierOf(opp), v = bidTo(prop, opp, t);
  if (Number.isFinite(v)) return { v, est: false };
  const pr = num((prop as Record<string, string> | undefined)?.pr), valSet = num((prop as Record<string, string> | undefined)?.val) > 0;
  return !valSet && pr > 0 ? { v: Math.floor((pr * 0.72) / 1000) * 1000, est: true } : { v: NaN, est: false };
}

export interface NtsRow {
  id: string; label: string; outcome: string; outcome_date: string | null; data: Record<string, unknown> | null;
  properties: { id: string; street: string; unit: string | null; city: string; zip: string | null; county: string | null; apn: string | null; flag: string; data: Record<string, string> | null } | null;
}
const SEL = 'id,label,outcome,outcome_date,data,properties(id,street,unit,city,zip,county,apn,flag,data)';
/** Loads NTS opportunities in pages of 1000 (the API's limit). Dates are filtered in the database on data.fc.saleDate. */
export async function loadNts(q: { from?: string; to?: string; before?: string; outcomes?: string[] }): Promise<{ rows: NtsRow[]; error: string }> {
  const out: NtsRow[] = [];
  for (let a = 0; a < 20000; a += 1000) {
    let b = supabase.from('opportunities').select(SEL).eq('type', 'nts');
    if (q.outcomes?.length) b = b.in('outcome', q.outcomes);
    if (q.from) b = b.filter('data->fc->>saleDate', 'gte', q.from);
    if (q.to) b = b.filter('data->fc->>saleDate', 'lte', q.to);
    if (q.before) b = b.filter('data->fc->>saleDate', 'lt', q.before);
    const { data, error } = await b.order('created_at').range(a, a + 999);
    if (error) return { rows: out, error: error.message };
    out.push(...((data ?? []) as unknown as NtsRow[]));
    if ((data ?? []).length < 1000) break;
  }
  return { rows: out, error: '' };
}
export const addrOf = (p: { street: string; unit: string | null } | null) => (p ? p.street + (p.unit ? ' ' + p.unit : '') : '');
export const titleFlag = (pd: Record<string, unknown> | null | undefined): 'none' | 'clear' | 'bad' => {
  const s = String(((pd?.title as { f?: Record<string, string> } | undefined)?.f?.status) ?? '').toLowerCase();
  return !s ? 'none' : /clear|good|ok/.test(s) ? 'clear' : /bad|issue|problem|cloud/.test(s) ? 'bad' : 'none';
};

export const ORD = ['1st', '2nd', '3rd', '4th', '5th'];
/** Trust deeds from a Radar row. 1st..5th Amount + Rec Date fill the rows. The row at the Foreclosing loan position gets the star. If that position has no amount of its own,
 *  the foreclosing loan (FCL Loan Amt / FCL Loan Date) is added as its own row with no star. A position with no amount stays blank. */
export function buildTds(get: (name: string) => string, fclPos: number): Td[] {
  const out: Td[] = []; const clean = (v: string) => v.replace(/[$,]/g, '').trim();
  for (let i = 0; i < 5; i++) { const amt = clean(get(`${ORD[i]} Amount`)); if (!amt) continue; out.push({ pos: ORD[i], amt, date: get(`${ORD[i]} Rec Date`).trim(), p: fclPos === i + 1 }); }
  const fa = clean(get('FCL Loan Amt'));
  if (fclPos >= 1 && fclPos <= 5 && fa && !out.some((t) => t.pos === ORD[fclPos - 1])) { out.push({ pos: ORD[fclPos - 1], amt: fa, date: get('FCL Loan Date').trim(), p: false }); out.sort((a, b) => ORD.indexOf(a.pos) - ORD.indexOf(b.pos)); }
  return out;
}
/** Prior Sale Date goes under BK #; a new date is appended after a comma. */
export const addPrior = (cur: string | undefined, d: string) => !d ? cur ?? '' : !cur ? d : cur.split(',').map((x) => x.trim()).includes(d) ? cur : cur + ', ' + d;
