import { addDays } from './dealstages';
import { localToday } from './dates';

/** The choices for "response expected in" on a bid (the same list as the ACQ Dash reminder, plus longer waits for big jobs). */
export const BID_DAYS = [1, 2, 3, 5, 7, 10, 14, 21, 30];

/** When a bid response is due, whether it is overdue, and when it came in. Null until a bid date and a number of days are set. */
export function bidDue(b: { bid_date: string | null; response_days: number | null; status: string; received_date: string | null }): { due: string; overdue: boolean; late: number; received: boolean; rec: string } | null {
  if (b.status === 'approved' || b.status === 'declined') return null;
  if (b.status === 'received') return { due: b.bid_date && b.response_days != null ? addDays(b.bid_date, b.response_days) : '', overdue: false, late: 0, received: true, rec: b.received_date ?? '' };
  if (!b.bid_date || b.response_days == null) return null;
  const due = addDays(b.bid_date, b.response_days), t = localToday();
  const late = due < t ? Math.round((Date.parse(t) - Date.parse(due)) / 86400000) : 0;
  return { due, overdue: late > 0, late, received: false, rec: '' };
}
export const mdy = (iso: string) => iso ? `${iso.slice(5, 7)}/${iso.slice(8, 10)}/${iso.slice(0, 4)}` : '';
