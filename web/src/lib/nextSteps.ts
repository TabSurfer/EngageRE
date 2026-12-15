import { localToday } from './dates';
// Default "next step" for each stage. A typed next step (opportunities.data.uw.next) overrides it.
export const NEXT: Record<string, string> = { 'Comp-ARV': 'Finish comps and max offer', 'Verbal Negotiation': 'Get a verbal price', Inspection: 'Inspect and get a rehab bid', 'Offer Submitted': 'Follow up on the offer', 'Acquisition Escrow': 'Close escrow' };

/** Opportunity data for a new opportunity that starts with an asking price and/or a required deposit (Section 5 reads these). */
export function dealStart(ask: string, dep: string): { uw: Record<string, string>; askHist: { d: string; p: string }[] } | undefined {
  const a = ask.trim(), d = dep.trim(); if (!a && !d) return undefined;
  return { uw: { ...(a ? { ask: a } : {}), ...(d ? { depReq: d } : {}) }, askHist: a ? [{ d: localToday(), p: a }] : [] };
}
