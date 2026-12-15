// Underwriting model ported from the approved design (Section 5, ARV and Underwriting).
// Est. gross profit = comp value minus every acquisition, carry, financing and sales cost.
// The desired return is a whole number (not annualized) taken on the offer price.
export const num = (v: unknown): number => { const x = parseFloat(String(v ?? '').replace(/[^0-9.\-]/g, '')); return Number.isFinite(x) ? x : 0; };
export const money = (n: number): string => (Number.isFinite(n) ? (n < 0 ? '-$' : '$') + Math.abs(Math.round(n)).toLocaleString('en-US') : '—');
export const pct = (n: number): string => (Number.isFinite(n) ? (n * 100).toFixed(1) + '%' : '—');

export interface UwInputs {
  ask: string; ret: string; months: string; ltp: string; rate: string; fee: string; flat: string; tax: string; carry: string; buyEsc: string; comm: string; acq: string; sFlat: string; sPct: string;
  staging: string; rmf: string; agentArv: string; agentRehab: string; depReq: string; next: string;
}
export const UW_DEFAULT: UwInputs = { ask: '', ret: '20', months: '', ltp: '100', rate: '10', fee: '1', flat: '0', tax: '0', carry: '0', buyEsc: '0', comm: '0', acq: '0', sFlat: '4,500', sPct: '3.5', staging: '0', rmf: '0', agentArv: '', agentRehab: '', depReq: '', next: '' };
export const UW_FIELDS: [keyof UwInputs, string, string][] = [
  ['ask', 'Seller ask', '$'], ['ret', 'Desired return', '% of offer'], ['months', 'Months to hold', 'months'], ['ltp', 'Loan to price', '%'], ['rate', 'Loan rate', '% a year'], ['fee', 'Loan fee', '%'], ['flat', 'Loan flat fee', '$'],
  ['tax', 'Property tax', '% a year'], ['carry', 'Carrying cost', '$ a month'], ['buyEsc', 'HOA monthly', '$ a month'], ['comm', 'Agent credit', '%'], ['acq', 'Acquisition costs', '$'], ['sFlat', 'Sales cost, flat', '$'], ['sPct', 'Sales cost', '% of value'], ['staging', 'Sales staging', '$'], ['rmf', 'Rehab management fee', '$']
];

export function model(i: UwInputs & { val: string; rehab: string }) {
  const m = Math.max(num(i.months), 0.0001), X = num(i.val), l = num(i.ltp) / 100, r = num(i.rate) / 100, f = num(i.fee) / 100, flat = l > 0 ? num(i.flat) : 0;
  const t = num(i.tax) / 100, carry = num(i.carry), buyEsc = num(i.buyEsc), c = num(i.comm) / 100, acq = num(i.acq), rehab = num(i.rehab);
  const sale = num(i.sFlat) + (num(i.sPct) / 100) * X + num(i.staging); // sales staging is a flat dollar amount
  const rmf = num(i.rmf); // rehab management fee: flat dollars
  const p = num(i.ret) / 100;
  const F = (buyEsc + carry) * m + acq + flat + rmf;
  const bf = l > 0 ? 0 : 0.06;
  const max = (X - sale - rehab - F) / (1 + p + bf + l * ((r * m) / 12 + f) + (t * m) / 12 - c);
  const at = (P: number) => {
    const L = l * P, taxC = (P * t * m) / 12, carryC = carry * m, comm = P * c;
    const interest = (L * r * m) / 12, fees = f * L + flat + P * bf;
    const hoaC = buyEsc * m, other = hoaC + taxC + carryC + acq + rmf - comm;
    const costs = P + rehab + sale + other + interest + fees;
    const profit = X - costs;
    const cash = P + hoaC + taxC + carryC + rehab + rmf - comm + acq - L;
    return { P, L, interest, fees, loanCosts: interest + fees, other, costs, profit, ret: P > 0 ? profit / P : NaN, cash, roi: cash > 0 ? profit / cash : NaN, monthly: (L * r) / 12 };
  };
  return { max, at, sale };
}
