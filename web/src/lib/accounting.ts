import { parseCsv } from './csv';

// QuickBooks lines: Type, Date, Num, Name (the job), Memo ("Vendor-Description"), Amount. The Balance column is worked out here, never read.
export interface QbLine { key: string; date: string; type: string; num: string; name: string; memo: string; amount: number; cat: string }

const iso = (v: string): string => { const t = v.trim(); let m = t.match(/^(\d{4})-(\d{2})-(\d{2})/); if (m) return `${m[1]}-${m[2]}-${m[3]}`; m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/); if (!m) return ''; const y = m[3].length === 2 ? '20' + m[3] : m[3]; return `${y}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`; };
const amt = (v: string): number => { const t = v.trim(); const neg = /^\(.*\)$/.test(t) || t.startsWith('-'); const n = parseFloat(t.replace(/[^0-9.]/g, '')); return Number.isFinite(n) ? (neg ? -n : n) : NaN; };

/** Suggested category from the memo ("Vendor-Description"), limited to categories that exist in Settings. The person can change it afterwards. */
export function guessCategory(memo: string, cats: string[]): string {
  const m = memo.toLowerCase(), has = (c: string) => cats.find((x) => x.toLowerCase() === c.toLowerCase());
  const rules: [RegExp, string][] = [[/evict/, 'Eviction'], [/\bdeed\b|title|escrow/, 'Title / Deed'], [/insurance/, 'Insurance'], [/water|electric|\bsce\b|\bgas\b|utilit|sewer/, 'Utilities'], [/\btax(es)?\b/, 'Taxes'],
    [/progress payment|change order|\bfinal\b|\bdraw\b|aac professional|rehab|contractor/, 'Rehab']];
  for (const [re, c] of rules) if (re.test(m) && has(c)) return has(c)!;
  return has('Other') ?? 'Other';
}

/** Reads a QuickBooks "transactions by job" CSV. Skips blank, Total and dateless rows. Identical lines get a counter so none collapse into one. */
export function parseQb(text: string, cats: string[]): { lines: QbLine[]; job: string; error: string } {
  const g = parseCsv(text); const hi = g.findIndex((r) => r.some((c) => c.trim().toLowerCase() === 'memo') && r.some((c) => c.trim().toLowerCase() === 'amount'));
  if (hi < 0) return { lines: [], job: '', error: 'This does not look like a QuickBooks transaction list. It needs Type, Date, Memo and Amount columns.' };
  const h = g[hi].map((c) => c.trim().toLowerCase()), ix = (n: string) => h.indexOf(n);
  const seen = new Map<string, number>(); const lines: QbLine[] = []; let job = '';
  for (const r of g.slice(hi + 1)) {
    const col = (n: string) => (ix(n) >= 0 ? (r[ix(n)] ?? '').trim() : '');
    const date = iso(col('date')), a = amt(col('amount')), memo = col('memo');
    if (!date || !Number.isFinite(a) || !memo) continue;
    if (!job) job = col('name');
    const base = [date, col('type'), col('num'), memo, a.toFixed(2)].join('|'), n = (seen.get(base) ?? 0) + 1; seen.set(base, n);
    lines.push({ key: `${base}|${n}`, date, type: col('type') || 'Check', num: col('num'), name: col('name'), memo, amount: a, cat: guessCategory(memo, cats) });
  }
  return { lines, job, error: lines.length ? '' : 'No transaction lines were found in that file.' };
}
export const m2 = (n: number) => (n < 0 ? '-' : '') + '$' + Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const dmy = (d: string) => (d ? `${d.slice(5, 7)}/${d.slice(8, 10)}/${d.slice(2, 4)}` : '');
