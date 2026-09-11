import type { CartaoPontoDay, HoleritePage } from "./types.js";

// Only anchored at the start: date_raw may carry a trailing " (SEG)"-style
// weekday appended by the cartão de ponto extractor, which isn't part of the
// date itself.
export function parseDate(raw: string): Date | null {
  const match = /^([0-9]{2})\/([0-9]{2})\/([0-9]{4})/.exec(raw);
  if (!match) return null;
  const day = Number(match[1]);
  const month = Number(match[2]);
  const year = Number(match[3]);
  if (month < 1 || month > 12) return null;
  const daysInMonth = new Date(year, month, 0).getDate();
  if (day < 1 || day > daysInMonth) return null;
  return new Date(year, month - 1, day);
}

export function isOddPunches(day: CartaoPontoDay): boolean {
  return day.punches.length % 2 === 1;
}

export function isDateNonSequential(days: CartaoPontoDay[], index: number): boolean {
  if (index === 0) return false;
  const prev = parseDate(days[index - 1].date_raw);
  const curr = parseDate(days[index].date_raw);
  if (!prev || !curr) return false;
  return curr.getTime() <= prev.getTime();
}

export function isEmptyPage(page: HoleritePage): boolean {
  return page.fields.length === 0 && page.bases.length === 0;
}

function isReadableCompetencia(page: HoleritePage): boolean {
  return /^[0-9]{4}$/.test(page.year) && /^(0[1-9]|1[0-2])$/.test(page.month);
}

export function isMonthNonSequential(pages: HoleritePage[], index: number): boolean {
  if (index === 0) return false;
  if (!isReadableCompetencia(pages[index])) return false;
  let prevIdx = index - 1;
  while (prevIdx >= 0 && !isReadableCompetencia(pages[prevIdx])) prevIdx--;
  if (prevIdx < 0) return false;
  const prev = pages[prevIdx];
  const curr = pages[index];
  const prevMonth = Number(prev.month);
  const prevYear = Number(prev.year);
  const expectedMonth = prevMonth === 12 ? 1 : prevMonth + 1;
  const expectedYear = prevMonth === 12 ? prevYear + 1 : prevYear;
  return !(Number(curr.month) === expectedMonth && Number(curr.year) === expectedYear);
}
