// Dates are stored as YYYY-MM-DD and shown as MM/DD/YY. Anything else is shown as typed.
export const fmtDate = (v: string | null | undefined): string => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v ?? ''));
  return m ? `${m[2]}/${m[3]}/${m[1].slice(2)}` : v && String(v).trim() ? String(v) : '—';
};
export const isIso = (v: string | null | undefined): boolean => /^\d{4}-\d{2}-\d{2}$/.test(String(v ?? ''));
