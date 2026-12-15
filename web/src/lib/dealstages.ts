// Deal stages ported from the approved design: Verbal Negotiation, Inspection, Offer Submitted, Acquisition Escrow, Purchased.
// Values are saved per opportunity in opportunities.data.ds.
import { model, money, num, pct, type UwInputs } from './underwriting';
import { localToday } from './dates';

export type FieldType = 'date' | 'money' | 'text' | 'pct' | 'sel' | 'calc' | 'crm';
export interface DsField { k: string; l: string; t: FieldType; span?: number; o?: string[]; ct?: string[]; hint?: string }
export interface DsStage { id: string; title: string; sum: string[]; fields: DsField[]; checks?: string[]; inv?: boolean }
export interface DsData { v: Record<string, string>; ck: Record<string, boolean>; stamps: Record<string, string>; inv: { n: string; p: string }[] }

const YN = ['Yes', 'No', 'Unknown'];
const DAYS = ['1 day', '2 days', '3 days', '5 days', '7 days', '10 days', '14 days'];

export const addDays = (iso: string, n: number): string => { const d = new Date(iso + 'T00:00:00'); d.setDate(d.getDate() + n); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
/** The date a response is due for the stage the opportunity is in (Verbal Negotiation or Offer Submitted), or null when none is set. */
export function responseDue(stage: string, V: Record<string, string> | undefined): { due: string; received: boolean; rec: string } | null {
  const [d, n, r] = stage === 'Verbal Negotiation' ? ['vDate', 'vDays', 'vResp'] : stage === 'Offer Submitted' ? ['oDate', 'oDays', 'oResp'] : ['', '', ''];
  const days = parseInt((V ?? {})[n] ?? '', 10);
  if (!d || !(V ?? {})[d] || !Number.isFinite(days)) return null;
  return { due: addDays((V ?? {})[d], days), received: !!(V ?? {})[r], rec: (V ?? {})[r] ?? '' };
}
export const DS_STAGES: DsStage[] = [
  { id: 'verbal', title: 'Verbal Negotiation', sum: ['vPrice', 'vTerms'], fields: [
    { k: 'vDate', l: 'Verbal date', t: 'date' }, { k: 'vPrice', l: 'Verbal price', t: 'money' }, { k: 'vTerms', l: 'Terms discussed', t: 'text', span: 2 },
    { k: 'vDays', l: 'Days reminder (response due in)', t: 'sel', o: DAYS }, { k: 'vDue', l: 'Response due by', t: 'calc' }, { k: 'vResp', l: 'Response received (date)', t: 'date' }] },
  { id: 'insp', title: 'Inspection', sum: ['rBid', 'cond', 'inspBy'], fields: [
    { k: 'inspBy', l: 'Inspected by', t: 'crm', ct: ['Contractor', 'Landscaping', 'Concrete', 'Paving', 'Architect', 'Pool', 'Trash out', 'Other'] }, { k: 'inspDate', l: 'Inspection date', t: 'date' },
    { k: 'cond', l: 'Condition', t: 'sel', o: ['Excellent', 'Good', 'Fair', 'Poor', 'Teardown'] }, { k: 'permits', l: 'Permits required', t: 'sel', o: YN },
    { k: 'rBid', l: 'Rehab bid', t: 'money', hint: 'rehab' }, { k: 'days', l: 'Days to complete', t: 'text' }, { k: 'approvedBy', l: 'Bid approved by', t: 'text' }, { k: 'photos', l: 'Walk photos link', t: 'text' },
    { k: 'inspNotes', l: 'Notes', t: 'text', span: 4 }] },
  { id: 'offer', title: 'Offer Submitted', sum: ['oAmt', 'oDate'], fields: [
    { k: 'oDate', l: 'Offer date', t: 'date' }, { k: 'oAmt', l: 'Offer amount', t: 'money', hint: 'max' }, { k: 'oCredit', l: 'Agent credit (%)', t: 'pct' }, { k: 'oNet', l: 'Net offer', t: 'calc' },
    { k: 'oDeposit', l: 'Deposit amount', t: 'money' }, { k: 'oFin', l: 'Financing', t: 'sel', o: ['Cash', 'Conventional', 'Hard money', 'Seller carry'] }, { k: 'oVest', l: 'Vesting', t: 'text' }, { k: 'oSigner', l: 'Signer', t: 'text' },
    { k: 'oCont', l: 'Contingency removal (days)', t: 'text' }, { k: 'oCoe', l: 'COE date (target)', t: 'date' }, { k: 'oStatus', l: 'Status', t: 'calc' }, { k: 'oTerms', l: 'Terms', t: 'text', span: 2 },
    { k: 'oDays', l: 'Days reminder (response due in)', t: 'sel', o: DAYS }, { k: 'oDue', l: 'Response due by', t: 'calc' }, { k: 'oResp', l: 'Response received (date)', t: 'date' }] },
  { id: 'esc', title: 'Acquisition Escrow', sum: ['eCo', 'eClose'], checks: ['eDisc', 'ePrelim', 'eHoa', 'eBinder', 'eFcs'], fields: [
    { k: 'eCo', l: 'Escrow company', t: 'crm', ct: ['Escrow'] }, { k: 'eNum', l: 'Escrow #', t: 'text' }, { k: 'eOfficer', l: 'Escrow officer', t: 'text' }, { k: 'eContact', l: 'Officer phone / email', t: 'text' },
    { k: 'eStart', l: 'Escrow start', t: 'date' }, { k: 'eClose', l: 'Close date', t: 'date' }, { k: 'eNet', l: 'Contract net', t: 'calc' }, { k: 'eWire', l: 'Deposit wire sent', t: 'date' },
    { k: 'eIns', l: 'Insurance policy #', t: 'text' }, { k: 'eUtil', l: 'Utilities', t: 'text' }, { k: 'eDeath', l: 'Death on property', t: 'sel', o: YN }, { k: 'eFolder', l: 'Folder link', t: 'text' },
    { k: 'eMajor', l: 'Major disclosure items', t: 'text', span: 2 }, { k: 'eNotes', l: 'Notes', t: 'text', span: 2 }] },
];
export const DS_CHECKS: Record<string, string> = { eDisc: 'Disclosures received and uploaded', ePrelim: 'Prelim uploaded', eHoa: 'HOA docs approved', eBinder: 'Binder policy ordered', eFcs: 'FCS uploaded' };
export const dsEmpty = (): DsData => ({ v: {}, ck: {}, stamps: {}, inv: [] });
export const stageIndex = (stage: string, outcome: string): number => outcome === 'purchased' || outcome === 'rental' ? 5 : Math.max(['Comp-ARV', 'Verbal Negotiation', 'Inspection', 'Offer Submitted', 'Acquisition Escrow'].indexOf(stage), 0);

// Calculated values, the same arithmetic as the design.
const dueTxt = (date: string | undefined, days: string | undefined, resp: string | undefined): string => {
  const n = parseInt(days ?? '', 10); if (!date || !Number.isFinite(n)) return 'Set the date and days reminder';
  const due = addDays(date, n), late = !resp && due < localToday();
  return due.slice(5, 7) + '/' + due.slice(8, 10) + '/' + due.slice(0, 4) + (resp ? ' · response received' : late ? ' · OVERDUE' : '');
};

export function dsCalcs(V: Record<string, string>, uw: UwInputs, shared: { val: string; rehab: string }) {
  const M = model({ ...uw, ...shared });
  const m = (n: number) => (Number.isFinite(n) && n !== 0 ? money(n) : '—');
  const net = num(V.oAmt) > 0 ? num(V.oAmt) * (1 - num(V.oCredit) / 100) : 0;
  const P = num(V.bPrice), A = P > 0 ? M.at(P) : null;
  const total = P + num(V.bMisc), loan = A ? A.L : 0, invest = Math.max(total - loan, 0);
  const rehab = num(shared.rehab);
  const exp = A ? total + rehab + M.sale + num(V.bTax) + num(V.bLien) + A.loanCosts : 0;
  const pnet = A ? num(shared.val) - total - rehab - M.sale - num(V.bTax) - num(V.bLien) - A.loanCosts : 0;
  const calcs: Record<string, string> = {
    oNet: m(net), eNet: m(net), vDue: dueTxt(V.vDate, V.vDays, V.vResp), oDue: dueTxt(V.oDate, V.oDays, V.oResp), oStatus: V.oDate && num(V.oAmt) > 0 ? 'Offer submitted' : 'Not submitted yet',
    bLoan: A ? m(A.L) : '—', bInt: A ? m(A.monthly) : '—', bDebt: A ? m(A.L + num(V.bLoan2)) : '—', bNet: P > 0 ? m(P - num(V.bCredit)) : '—',
    bTotal: P > 0 ? m(total) : '—', bRehab: m(rehab), bInvest: P > 0 ? (invest > 0 ? m(invest) : '$0') : '—',
    bList: m(num(shared.val)), bSales: m(M.sale), bLcost: A ? m(A.loanCosts) : '—', bPnet: A ? m(pnet) : '—',
    bExp: A ? m(exp) : '—', bProjRoi: A && exp > 0 ? pct(pnet / exp) : '—', bProjAnn: A && exp > 0 && num(uw.months) > 0 ? pct((pnet / exp) * 12 / num(uw.months)) : '—',
  };
  const hints: Record<string, string> = { ltp: A ? Math.round(num(uw.ltp)) + '% of price' : '', rehabsrc: 'From the shared est. rehab', listsrc: 'The comp value', salesrc: 'Default $4,500 + 3.5%', expsrc: 'Price, closing, rehab, sales, taxes, loan cost',
    rehab: 'Est. rehab in the price block is ' + m(rehab), max: Number.isFinite(M.max) ? 'Max offer is ' + m(M.max) : '' };
  return { calcs, hints, invest, total, pnet };
}
