import type { CartaoPontoValue, HoleriteValue } from "./types.js";
import { isOddPunches, isDateNonSequential, isEmptyPage, isMonthNonSequential } from "./warnings.js";
import { monthName } from "./months.js";

export interface SpreadsheetRow {
  cells: string[];
  highlight: "yellow" | "red" | null;
}

export interface SpreadsheetTable {
  headers: string[];
  rows: SpreadsheetRow[];
}

export interface HeaderGroup {
  /** Group label (e.g. verba name), or the header itself when not grouped. */
  label: string;
  /** Number of columns this group spans. */
  span: number;
  /** Sub-column labels (e.g. "Ref."/"Proventos"/"Descontos") when span > 1, else null. */
  subLabels: string[] | null;
}

// Headers built as "X — Y" (see buildHoleriteSpreadsheet) encode a two-level
// structure: consecutive columns sharing the same "X" prefix belong to one
// group. Xlsx/pdf renderers use this to draw a merged group header instead
// of repeating the full "X — Y" string in every column, without CSV/JSON
// (which stay flat, per the challenge's required format) needing to know
// about it.
export function groupHeaders(headers: string[]): HeaderGroup[] {
  const groups: HeaderGroup[] = [];
  let i = 0;
  while (i < headers.length) {
    const [prefix, sub] = splitHeader(headers[i]);
    if (sub === null) {
      groups.push({ label: headers[i], span: 1, subLabels: null });
      i++;
      continue;
    }
    const subLabels = [sub];
    let j = i + 1;
    while (j < headers.length) {
      const [nextPrefix, nextSub] = splitHeader(headers[j]);
      if (nextPrefix !== prefix || nextSub === null) break;
      subLabels.push(nextSub);
      j++;
    }
    groups.push({ label: prefix, span: subLabels.length, subLabels });
    i = j;
  }
  return groups;
}

function splitHeader(header: string): [string, string | null] {
  const idx = header.indexOf(" — ");
  if (idx === -1) return [header, null];
  return [header.slice(0, idx), header.slice(idx + 3)];
}

export function buildCartaoSpreadsheet(value: CartaoPontoValue): SpreadsheetTable {
  const maxPunches = value.pages.reduce(
    (max, page) => page.days.reduce((m, d) => Math.max(m, d.punches.length), max),
    0
  );
  const pairCount = Math.max(1, Math.ceil(maxPunches / 2));
  // Page-level totals (e.g. "Total de horas normais prestadas") union across
  // pages into their own columns, same as holerite's bases — repeated on
  // every day row of the page they came from, since this table is one row
  // per day but the totals are printed once per page.
  const totalLabels: string[] = [];
  for (const page of value.pages) {
    for (const total of page.totais ?? []) {
      if (!totalLabels.includes(total.label)) totalLabels.push(total.label);
    }
  }
  const headers = ["Data"];
  for (let i = 1; i <= pairCount; i++) headers.push(`Entrada ${i}`, `Saída ${i}`);
  headers.push("Ocorrências");
  headers.push(...totalLabels);

  const rows: SpreadsheetRow[] = [];
  for (const page of value.pages) {
    page.days.forEach((day, dayIdx) => {
      const cells = [day.date_raw];
      for (let slot = 0; slot < pairCount * 2; slot++) {
        cells.push(day.punches[slot]?.time_hhmm ?? "");
      }
      cells.push(day.ocorrencias ?? "");
      for (const label of totalLabels) {
        cells.push(page.totais?.find((t) => t.label === label)?.value ?? "");
      }
      const nonSeq = isDateNonSequential(page.days, dayIdx);
      const odd = isOddPunches(day);
      const hasUnknown = cells.some((c) => c.includes("?"));
      const highlight = nonSeq ? "red" : odd || hasUnknown ? "yellow" : null;
      rows.push({ cells, highlight });
    });
  }
  return { headers, rows };
}

export function buildHoleriteSpreadsheet(value: HoleriteValue): SpreadsheetTable {
  const verbaOrder: string[] = [];
  const baseOrder: string[] = [];
  for (const page of value.pages) {
    for (const field of page.fields) {
      if (!verbaOrder.includes(field.label)) verbaOrder.push(field.label);
    }
    for (const base of page.bases) {
      if (!baseOrder.includes(base.label)) baseOrder.push(base.label);
    }
  }
  const headers = ["Pág.", "Mês", "Ano"];
  for (const label of verbaOrder) headers.push(label);
  for (const label of baseOrder) headers.push(label);

  const rows: SpreadsheetRow[] = value.pages.map((page, pageIdx) => {
    const cells = [String(page.page), monthName(page.month), page.year];
    for (const label of verbaOrder) {
      const field = page.fields.find((f) => f.label === label);
      cells.push(field?.value ?? "");
    }
    for (const label of baseOrder) {
      const base = page.bases.find((b) => b.label === label);
      cells.push(base?.value ?? "");
    }
    const nonSeq = isMonthNonSequential(value.pages, pageIdx);
    const empty = isEmptyPage(page);
    const hasUnknown = cells.some((c) => c.includes("?"));
    const highlight = nonSeq ? "red" : empty || hasUnknown ? "yellow" : null;
    return { cells, highlight };
  });
  return { headers, rows };
}
