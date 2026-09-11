import type { CartaoPontoValue, CartaoPontoPage, CartaoPontoDay, Punch, Base } from "@quick-filler/shared";
import { clusterRows, type TextItem, type Row } from "../pdf/rows.js";

const DATE_RE = /^[0-9?]{2}\/[0-9?]{2}\/[0-9?]{4}$/;
const DAY_ONLY_RE = /^([0-9]{1,2}|\?{1,2})$/;
// Month can be a single digit and the header sometimes has spaces around the
// slash (e.g. "7 / 2012" from a merged run of glyphs); on some pages the
// glyph merge also glues the label's trailing ":" onto the value itself
// (e.g. ": 10 / 2012" instead of a separate ":" token — same document,
// different page). Looser than a strict "MM/AAAA" match — the
// label-proximity check in detectMonthYear keeps it from matching an
// unrelated "N/NNNN" elsewhere.
const MONTH_YEAR_RE = /^:?\s*(\d{1,2})\s*\/\s*(\d{4})$/;
const MES_ANO_LABEL_RE = /m[eê]s\s*\/?\s*ano/i;
const TIME_TOKEN_RE = /[0-9?]{1,2}:[0-9?]{2}/;
const WEEKDAY_RE = /^-?\s*(DOM|SEG|TER|QUA|QUI|SEX|S[AÁ]B)\.?$/i;
// Page-level "Total de horas ... prestadas" / "Folgas geradas" footer,
// printed once per page below the day rows (e.g. time-card-02.pdf). Matched
// against the whole row's joined, accent/case-normalized text rather than a
// single item, since each label is split across several word tokens.
const TOTAIS_PATTERNS: { re: RegExp; label: string }[] = [
  { re: /total\s*de\s*horas\s*normais\s*prestadas/, label: "Total de horas normais prestadas" },
  { re: /total\s*de\s*horas\s*extras\s*diurnas\s*prestadas/, label: "Total de horas extras diurnas prestadas" },
  { re: /total\s*de\s*horas\s*extras\s*noturnas\s*prestadas/, label: "Total de horas extras noturnas prestadas" },
  { re: /total\s*de\s*horas\s*(?:de\s*)?dias\s*nao\s*uteis\s*prestadas/, label: "Total de horas dias não úteis prestadas" },
  { re: /folgas\s*geradas/, label: "Folgas geradas" },
];
const TOTAIS_VALUE_RE = /^[0-9?]+(?:,[0-9?]+)?$/;

// Column labels this extractor knows about. "Jornada" (the day's scheduled
// shift, printed once per row) and "Ocorrência"/"Qtde" (an occurrence
// description plus its duration, e.g. "HE-BCO DE HORAS 00:13") are both
// HH:MM-shaped but are never real clock punches — see detectColumnLayout.
const COLUMN_LABELS = new Set(["dia", "semana", "jornada", "entrada", "saida", "ocorrencia", "qtde", "quantidade"]);
const PUNCH_COLUMN_LABELS = new Set(["entrada", "saida"]);

// Per-day annotation columns (hora extra, atraso, falta, adicional noturno,
// abono) — seen on time-card-03.pdf, whose Entrada/Saída headers are OCR'd
// too badly ("Sail", "Ent2", "?????") to anchor detectColumnLayout at all,
// so this is detected independently of it: any HH:MM-shaped value nearest
// one of these columns is never a punch, regardless of whether a full
// Entrada/Saída layout was found on the same page.
const ANNOTATION_COLUMNS: { key: string; display: string }[] = [
  { key: "hext", display: "H.Ext" },
  { key: "atraso", display: "Atraso" },
  { key: "falta", display: "Falta" },
  { key: "adnot", display: "Ad.Not" },
  { key: "abono", display: "Abono" },
];

interface ColumnLayout {
  columns: { label: string; x: number }[];
}

interface AnnotationColumn {
  display: string;
  x: number;
}

export function extractCartaoPonto(pagesItems: TextItem[][]): CartaoPontoValue {
  const pages: CartaoPontoPage[] = pagesItems.map((items, idx) => {
    const rows = clusterRows(items);
    const { month, year } = detectMonthYear(items);
    const layout = detectColumnLayout(rows);
    const annotationColumns = detectAnnotationColumns(rows);
    const days: CartaoPontoDay[] = [];
    let current: CartaoPontoDay | null = null;
    let currentKey: string | null = null;

    for (const row of rows) {
      // A real day row always starts with its date/day number in the
      // leftmost column — only checking row.items[0] (not "anywhere in the
      // row") keeps report metadata like "Período: 16/12/2019 à 05/06/2025"
      // or "Data: 09/03/2026" (an emission timestamp, not a work day) from
      // being mistaken for a day anchor just because a DD/MM/AAAA-shaped
      // value happens to appear somewhere in that row.
      const leading = row.items[0]?.text ?? "";
      const dateItem = DATE_RE.test(leading) ? row.items[0] : undefined;
      // A lone "?"/"??" from OCR noise (a stray glyph fragment, not actually
      // in the Dia column) can otherwise pass DAY_ONLY_RE and become a fully
      // empty phantom day between two real ones — when we know where the
      // Dia column actually is, require the token to sit in that leading
      // area. Checking "nearest is exactly dia" is too brittle: a
      // single-digit day (narrower glyph than double-digit ones) can land
      // almost exactly halfway between the Dia and Semana header x's — a
      // fraction of a pixel from tipping the nearest-neighbor either way —
      // so both dia and semana (always adjacent, both left of the real
      // data columns) count as "the leading area"; only a token nearest to
      // one of the actual data columns (Entrada/Saída/Jornada/Ocorrência/
      // Qtde) gets rejected.
      const looksLikeDay = !dateItem && DAY_ONLY_RE.test(leading);
      const hasDiaColumn = layout?.columns.some((c) => c.label === "dia") ?? false;
      const inLeadingArea = !hasDiaColumn || ["dia", "semana"].includes(nearestColumnLabel(row.items[0]?.x ?? 0, layout!));
      const dayItem = looksLikeDay && inLeadingArea ? row.items[0] : undefined;
      const anchor = dateItem ?? dayItem;

      if (anchor) {
        const anchorKey = anchor.text;
        if (current && anchorKey === currentKey) {
          // Same day printed across two anchor rows (observed on some pages
          // for a second shift) — merge instead of duplicating the day.
          appendPunches(current, row, anchor, layout, annotationColumns);
          appendOcorrencia(current, row, layout);
          continue;
        }
        const weekday = findWeekday(row.items);
        const dateBase = maskImplausibleDate(dateItem ? dateItem.text : `${padDay(dayItem!.text)}/${month}/${year}`);
        current = { date_raw: weekday ? `${dateBase} (${weekday})` : dateBase, punches: [] };
        currentKey = anchorKey;
        days.push(current);
        appendPunches(current, row, anchor, layout, annotationColumns);
        appendOcorrencia(current, row, layout);
        continue;
      }

      // A row with no day anchor is only trusted as a continuation of the
      // current day when either (a) we've confidently identified real punch
      // columns on this page (a second Entrada/Saída pair printed on its own
      // line), or (b) the row's own leading token is a weekday abbreviation
      // — a date-then-weekday+punches split across two OCR rows, seen on
      // pages too noisy for (a) to trigger (time-card-03.pdf). Neither
      // signal fires for an unrelated row (footer, signature line), which
      // could otherwise have an HH:MM-shaped substring misread as a punch.
      const isWeekdayContinuation = WEEKDAY_RE.test(row.items[0]?.text?.trim() ?? "");
      if (current && ((layout && rowHasPunch(row, layout)) || isWeekdayContinuation)) {
        if (!current.date_raw.includes("(")) {
          const weekday = findWeekday(row.items);
          if (weekday) current.date_raw = `${current.date_raw} (${weekday})`;
        }
        appendPunches(current, row, null, layout, annotationColumns);
        appendOcorrencia(current, row, layout);
      }
    }
    const totais = detectTotais(rows);
    return totais.length > 0 ? { page: idx + 1, days, totais } : { page: idx + 1, days };
  });
  return { pages };
}

function detectTotais(rows: Row[]): Base[] {
  const totais: Base[] = [];
  for (const row of rows) {
    const normalized = normalizeLabel(row.items.map((i) => i.text).join(" "));
    const pattern = TOTAIS_PATTERNS.find((p) => p.re.test(normalized));
    if (!pattern) continue;
    const last = row.items[row.items.length - 1];
    if (last && TOTAIS_VALUE_RE.test(last.text)) {
      totais.push({ label: pattern.label, value: last.text });
    }
  }
  return totais;
}

function appendPunches(
  day: CartaoPontoDay,
  row: Row,
  anchor: TextItem | undefined | null,
  layout: ColumnLayout | null,
  annotationColumns: AnnotationColumn[]
): void {
  for (const item of row.items) {
    if (item === anchor) continue;
    const raw = TIME_TOKEN_RE.exec(item.text)?.[0];
    if (!raw) continue;
    const annotation = nearestAnnotationColumn(item.x, annotationColumns);
    if (annotation) {
      const entry = `${annotation.display}: ${raw}`;
      day.ocorrencias = day.ocorrencias ? `${day.ocorrencias} · ${entry}` : entry;
      continue;
    }
    if (layout && !isPunchColumn(item.x, layout)) continue;
    // A punch is a clock time — hour 0-23, minute 0-59 — never an
    // accumulated duration. A shape like "35:15" that clears the regex is
    // OCR noise (often two adjacent digits fused together), not a real
    // reading; presenting it as a confident value would itself be
    // inventing data, so it's masked the same way an illegible character
    // already is instead of being trusted verbatim.
    const time_raw = isPlausibleClockTime(raw) ? raw : raw.replace(/[0-9]/g, "?");
    const position = day.punches.length;
    day.punches.push({
      kind: position % 2 === 0 ? "IN" : "OUT",
      time_raw,
      time_hhmm: normalizeTime(time_raw),
    });
  }
}

function rowHasPunch(row: Row, layout: ColumnLayout): boolean {
  return row.items.some((item) => TIME_TOKEN_RE.test(item.text) && isPunchColumn(item.x, layout));
}

// "Ocorrência" (e.g. "HE-BCO DE HORAS") and its "Qtde" duration (e.g.
// "00:13") are real information from the time card — banco de horas, hora
// extra, etc. — just never a punch (see appendPunches). Kept as a plain
// string per day since it's informational rather than something the app
// computes with; a day with two shifts can have one entry per shift, joined.
function appendOcorrencia(day: CartaoPontoDay, row: Row, layout: ColumnLayout | null): void {
  if (!layout) return;
  let descricao: string | null = null;
  let valor: string | null = null;
  for (const item of row.items) {
    const label = nearestColumnLabel(item.x, layout);
    const text = item.text.trim();
    if (!text) continue;
    if (label === "ocorrencia") descricao = text;
    else if (label === "qtde" || label === "quantidade") valor = text;
  }
  if (!descricao && !valor) return;
  const entry = descricao && valor ? `${descricao}: ${valor}` : (descricao ?? valor ?? "");
  day.ocorrencias = day.ocorrencias ? `${day.ocorrencias} · ${entry}` : entry;
}

// A date like "38/07/2024" or month "13" clears the DD/MM/AAAA shape but no
// calendar has it — almost certainly a digit OCR read wrong, not a real
// date. Masking only the numeric day/month (never the "/" separators, and
// never a part already showing "?") keeps this consistent with how any
// other illegible digit is already presented — same pattern as
// isPlausibleClockTime for punches.
function maskImplausibleDate(dateStr: string): string {
  const match = /^([0-9?]{2})\/([0-9?]{2})\/([0-9?]{4})$/.exec(dateStr);
  if (!match) return dateStr;
  let [, day, month, year] = match;
  if (!day.includes("?") && (Number(day) < 1 || Number(day) > 31)) day = "??";
  if (!month.includes("?") && (Number(month) < 1 || Number(month) > 12)) month = "??";
  return `${day}/${month}/${year}`;
}

function padDay(raw: string): string {
  if (raw.length !== 1) return raw;
  return raw === "?" ? "??" : `0${raw}`;
}

function findWeekday(items: TextItem[]): string | null {
  for (const item of items) {
    const match = WEEKDAY_RE.exec(item.text.trim());
    if (match) return match[1].toUpperCase();
  }
  return null;
}

// A bare "N/NNNN" could in principle match something unrelated elsewhere on
// the page, so only trust a match that sits near a "Mês/Ano" label — same
// precedent as detectCompetencia in holerite.ts.
function detectMonthYear(items: TextItem[]): { month: string; year: string } {
  for (let i = 0; i < items.length; i++) {
    const match = MONTH_YEAR_RE.exec(items[i].text);
    if (!match) continue;
    const monthNum = Number(match[1]);
    if (monthNum < 1 || monthNum > 12) continue;
    const context = items
      .slice(Math.max(0, i - 2), i + 1)
      .map((it) => it.text)
      .join(" ");
    if (MES_ANO_LABEL_RE.test(context)) {
      return { month: String(monthNum).padStart(2, "0"), year: match[2] };
    }
  }
  return { month: "??", year: "????" };
}

// Only trusted when a row spells out both "Entrada" and "Saída" headers —
// pages without that (OCR noise, or a different template entirely) keep the
// old "every HH:MM token in the row is a punch" behavior untouched.
function detectColumnLayout(rows: Row[]): ColumnLayout | null {
  for (const row of rows) {
    const columns: { label: string; x: number }[] = [];
    for (const item of row.items) {
      const label = normalizeLabel(item.text);
      if (COLUMN_LABELS.has(label)) columns.push({ label, x: item.x });
    }
    const hasEntrada = columns.some((c) => c.label === "entrada");
    const hasSaida = columns.some((c) => c.label === "saida");
    if (hasEntrada && hasSaida) return { columns };
  }
  return null;
}

function isPunchColumn(x: number, layout: ColumnLayout): boolean {
  return PUNCH_COLUMN_LABELS.has(nearestColumnLabel(x, layout));
}

// Requires >= 2 matches (not just 1) before trusting this page has these
// columns at all, so a single coincidental label match elsewhere on the
// page can't turn on exclusion/annotation behavior by itself.
function detectAnnotationColumns(rows: Row[]): AnnotationColumn[] {
  for (const row of rows) {
    const found: AnnotationColumn[] = [];
    for (const item of row.items) {
      const key = normalizeLabel(item.text);
      const match = ANNOTATION_COLUMNS.find((c) => c.key === key);
      if (match) found.push({ display: match.display, x: item.x });
    }
    if (found.length >= 2) return found;
  }
  return [];
}

// Nearest-neighbor among just the annotation columns, gated by a threshold
// (half the smallest gap between two adjacent annotation columns) rather
// than accepting any nearest match unconditionally — these columns sit far
// to the right of the real punch columns, with nothing else to naturally
// bound the zone the way Ocorrência/Qtde are bounded by Entrada/Saída on
// one side and the page edge on the other.
function nearestAnnotationColumn(x: number, columns: AnnotationColumn[]): AnnotationColumn | null {
  if (columns.length === 0) return null;
  const sorted = [...columns].sort((a, b) => a.x - b.x);
  let minGap = Infinity;
  for (let i = 1; i < sorted.length; i++) minGap = Math.min(minGap, sorted[i].x - sorted[i - 1].x);
  const threshold = minGap / 2;
  let best = columns[0];
  let bestDist = Math.abs(x - best.x);
  for (const col of columns) {
    const dist = Math.abs(x - col.x);
    if (dist < bestDist) {
      best = col;
      bestDist = dist;
    }
  }
  return bestDist <= threshold ? best : null;
}

function nearestColumnLabel(x: number, layout: ColumnLayout): string {
  let best = layout.columns[0];
  let bestDist = Math.abs(x - best.x);
  for (const col of layout.columns) {
    const dist = Math.abs(x - col.x);
    if (dist < bestDist) {
      best = col;
      bestDist = dist;
    }
  }
  return best.label;
}

function normalizeLabel(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]/g, "");
}

// Only checks parts that are fully digits — a token already partially
// masked (e.g. "0?:25") is already honest about its own uncertainty and
// doesn't need this second-guessing.
function isPlausibleClockTime(raw: string): boolean {
  const [h, m] = raw.split(":");
  if (!h.includes("?") && Number(h) > 23) return false;
  if (!m.includes("?") && Number(m) > 59) return false;
  return true;
}

function normalizeTime(raw: string): string {
  const [h, m] = raw.split(":");
  const hh = h.length === 1 ? `0${h}` : h;
  return `${hh}:${m}`;
}
