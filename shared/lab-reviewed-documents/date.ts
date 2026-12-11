/** Date-only normalization shared by the future form and server validation.
 * The caller supplies the current calendar year in the agreed corporate time zone.
 * Saved dates are never reinterpreted as abbreviated input.
 */
export function normalizeReviewDate(input: string, currentYear: number): { iso: string; display: string } | null {
  const match = /^(\d{1,2})([./-])(\d{1,2})(?:\2(\d{4}))?$/.exec(input.trim());
  if (!match) return null;
  const day = Number(match[1]);
  const month = Number(match[3]);
  const year = match[4] === undefined ? currentYear : Number(match[4]);
  if (!Number.isInteger(year) || year < 1 || year > 9999 || month < 1 || month > 12 || day < 1) return null;
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  if (day > days[month - 1]!) return null;
  const d = String(day).padStart(2, '0');
  const m = String(month).padStart(2, '0');
  const y = String(year).padStart(4, '0');
  return { iso: `${y}-${m}-${d}`, display: `${d}.${m}.${y}` };
}
