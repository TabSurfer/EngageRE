// Dates are stored as YYYY-MM-DD and shown as MM/DD/YY. Anything else is shown as typed.
export const fmtDate = (v: string | null | undefined): string => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v ?? ''));
  return m ? `${m[2]}/${m[3]}/${m[1].slice(2)}` : v && String(v).trim() ? String(v) : '—';
};
export const isIso = (v: string | null | undefined): boolean => /^\d{4}-\d{2}-\d{2}$/.test(String(v ?? ''));
/** "15:00" -> "3:00 PM". Older drive logs that hold text such as "20 min" are shown as typed. */
export const fmtTime = (v: string | null | undefined): string => {
  const m = /^(\d{1,2}):(\d{2})/.exec(String(v ?? '').trim());
  if (!m) return v && String(v).trim() ? String(v) : '—';
  const h = Number(m[1]);
  return `${h % 12 || 12}:${m[2]} ${h < 12 ? 'AM' : 'PM'}`;
};
/** Today's date in the user's own time zone, as YYYY-MM-DD (toISOString would roll to tomorrow in the evening). */
export const localToday = (): string => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
