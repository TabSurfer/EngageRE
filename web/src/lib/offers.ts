import { addDays } from './dealstages';
import { localToday } from './dates';

/** We owe the buyer an answer within this many days of an offer (or a buyer counter) arriving. */
export const RESPOND_DAYS = 3;
/** Choices for how long the buyer has to answer one of our counters. */
export const COUNTER_DAYS = [1, 2, 3, 5, 7, 10, 14];

/** One round of counter-offers. sent = we sent a counter; recv = the buyer answered (and bamt = their counter price, if any). */
export interface Counter { sent: string; amt: string; days: number; recv: string; bamt: string }

/** The counter log of an offer. Older offers kept a single counter in three loose fields; those read as round one. */
export function counters(d: Record<string, unknown> | null | undefined): Counter[] {
  const D = d ?? {};
  if (Array.isArray(D.counters)) return D.counters as Counter[];
  if (D.counterSent || D.bcDate) return [{ sent: String(D.counterSent ?? ''), amt: '', days: RESPOND_DAYS, recv: String(D.bcDate ?? ''), bamt: String(D.bcAmount ?? '') }];
  return [];
}

export interface Clock { who: 'us' | 'buyer'; due: string; late: number; overdue: boolean }
/** Who owes the next answer, by when, and how late it is. Null once the offer is accepted, rejected, expired or withdrawn. */
export function offerClock(o: { status: string; offer_date: string; data: Record<string, unknown> | null }): Clock | null {
  if (o.status !== 'new' && o.status !== 'countered') return null;
  const cs = counters(o.data), last = cs[cs.length - 1];
  let who: Clock['who'] = 'us', due: string;
  if (!last) { if (o.status === 'countered') return null; due = addDays(o.offer_date, RESPOND_DAYS); }
  else if (last.recv) due = addDays(last.recv, RESPOND_DAYS);
  else if (last.sent) { who = 'buyer'; due = addDays(last.sent, last.days ?? RESPOND_DAYS); }
  else due = addDays(o.offer_date, RESPOND_DAYS);
  const t = localToday(), late = due < t ? Math.round((Date.parse(t) - Date.parse(due)) / 86400000) : 0;
  return { who, due, late, overdue: late > 0 };
}
