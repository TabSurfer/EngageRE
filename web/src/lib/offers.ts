import { supabase } from './supabase';
import { addDays } from './dealstages';
import { localToday } from './dates';

/** We owe the buyer an answer within this many days of an offer (or a buyer counter) arriving. */
export const RESPOND_DAYS = 3;
/** Choices for how long the buyer has to answer one of our counters. */
export const COUNTER_DAYS = [1, 2, 3, 5, 7, 10, 14];

/** One round of counter-offers. sent = we sent a counter; recv = the buyer answered (and bamt = their counter price, if any); terms = the counter terms typed in. */
export interface Counter { sent: string; amt: string; days: number; recv: string; bamt: string; terms?: string }

/** Every offer status: database value, label. New values need migration 0028. */
export const OFFER_STATUS: [string, string][] = [['new', 'New Offer'], ['accepted', 'Accepted'], ['first_backup', 'First Back Up'], ['backup_2', 'Back up 2'], ['backup_3', 'Back up 3'], ['backup', 'Back up'], ['countered', 'Countered'],
  ['escrow_fell_out', 'Escrow Fell Out'], ['not_accepted', 'Not Accepted'], ['no_response_to_counter', 'No Response to Counter'], ['rejected', 'Rejected'], ['withdrawn', 'Withdrawn'],
  ['not_countered_low_fha', 'Not Countered – Low FHA Appraisal on file'], ['not_countered_community', 'Not Countered – Community not FHA Approved'], ['contingent', 'Contingent'], ['asked_to_resubmit', 'Asked to re-submit'], ['notified_property_bom', 'Notified Property BOM'], ['expired', 'Expired']];
/** Change an offer's status. Accepting goes through accept_offer (moves the listing to Pending); leaving Accepted goes through undo_accepted_offer. Returns an error message, or '' on success. */
export async function setOfferStatus(id: string, from: string, to: string): Promise<string> {
  if (from === to) return '';
  if (to === 'accepted') return (await supabase.rpc('accept_offer', { p_offer: id })).error?.message ?? '';
  if (from === 'accepted') { const u = await supabase.rpc('undo_accepted_offer', { p_offer: id }); if (u.error) return u.error.message; }
  if (to === 'new' && from === 'accepted') return '';
  return (await supabase.from('listing_offers').update({ status: to }).eq('id', id)).error?.message ?? '';
}
export const offerLabel = (s: string) => OFFER_STATUS.find((x) => x[0] === s)?.[1] ?? s;
/** Offers that are over: shown grey and counted under the "Rejected / closed" filter. */
export const CLOSED_ST = ['rejected', 'expired', 'withdrawn', 'not_accepted', 'no_response_to_counter', 'not_countered_low_fha', 'not_countered_community', 'escrow_fell_out', 'notified_property_bom'];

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
