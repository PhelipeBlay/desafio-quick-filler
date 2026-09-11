import type { HoleriteValue, HoleritePage, VerbaField, Base } from "@quick-filler/shared";
import { clusterRows, type TextItem, type Row } from "../pdf/rows.js";

const VALUE_RE = /^-?[0-9.]*[0-9?],[0-9?]{2}$/;
const NUMERIC_RE = /^[0-9.,?]+$/;
const CODE_RE = /^[0-9?]{3,5}$/;
const COMPETENCIA_RE = /(0[1-9]|1[0-2])\/([0-9]{4})/;
const HEADER_LABEL_RE = /c[oó]d(igo)?\.?|descri[cç][aã]o|hist[oó]rico|refer[eê]ncia|qtde|valor|proventos|descontos/i;
// A "margem consignável" summary box commonly sits beside the earnings table
// on the same page; its lines can land in the same row-band as real table
// rows. Its vocabulary never overlaps with a verba label, so drop matching
// tokens outright rather than dropping whole rows (which would also lose any
// real verba sharing that row-band).
const SIDEBAR_NOISE_RE = /margem\s*\(|consigna[cç][aã]o|adiantamento\s+13|proventos\s+(retidos|bruto|l[ií]quidos)|provis[aã]o\s+fgts|vl\.?\s*ref\.?:/i;
// The employee/contract info block above the earnings table (Grupo,
// Subgrupo, CTPS, Série, Centro Custo...) can include a monetary-looking
// token (e.g. "Salário Base : 1.678,61") that would otherwise pass VALUE_RE
// and get mistaken for a verba row. These labels are unambiguous — they
// never appear as an actual verba description in the table itself.
const CONTRACT_INFO_RE =
  /\bgrupo\b|\bsubgrupo\b|ctps\s*no|\bs[eé]rie\b|banco\/ag[eê]ncia|centro\s+custo|[aá]rea\s+rh|no\.\s*pessoal|\badmiss[aã]o\b|sal[aá]rio\s+hora|ar\.?\s*de\s+folha/i;

export function extractHolerite(pagesItems: TextItem[][]): HoleriteValue {
  const pages: HoleritePage[] = [];
  let pageCounter = 0;

  for (const rawItems of pagesItems) {
    const items = rawItems.filter((i) => !SIDEBAR_NOISE_RE.test(i.text));

    // "Ficha financeira" templates stack several competências on one
    // physical page (each starting with its own "Mês: abr-17" marker), each
    // with its own 3-column mini-layout (resumo de proventos / descontos
    // codificados / bases de cálculo). This is a distinct document family —
    // signalled unambiguously by the "Mês:" markers, which don't appear in
    // the single-competência-per-page templates — so it's handled as its own
    // path rather than folded into the generic single-table logic below.
    const fichaBlocks = extractFichaFinanceira(items);
    if (fichaBlocks) {
      for (const block of fichaBlocks) {
        pageCounter++;
        pages.push({ ...block, page: pageCounter });
      }
      continue;
    }

    // Some scanned recibos print the same side-by-side Proventos/Descontos
    // table twice on one physical page (an "via empresa / via funcionário"
    // duplicate copy) — a plain x-split can't tell which copy a row belongs
    // to and glues both copies' rows together (e.g. "SALARIO" from copy 1's
    // left column merging with "INSS MES" from copy 2's, or a copy's own
    // total losing its label to the other copy's rows). Detected by more
    // than one row carrying two "Descrição" column headers (one dual-table
    // header per copy) — each such row anchors its own copy's Y-range and
    // its own column split, so copies are extracted independently instead of
    // interleaved.
    const dualBlocks = extractDualTableBlocks(items);
    if (dualBlocks) {
      for (const block of dualBlocks) {
        pageCounter++;
        pages.push({ ...block, page: pageCounter });
      }
      continue;
    }

    const { year, month } = detectCompetencia(items);

    // Some templates print Proventos and Descontos as two separate
    // side-by-side tables (each with its own Descrição/Qtde/Valor columns)
    // instead of one table with two value columns — the same row-band then
    // holds one entry from each table interleaved. Detected generically by
    // the x-position of the two "Proventos"/"Descontos" section labels,
    // rather than assuming any single document's layout.
    const splitX = detectDualTableSplitX(items);
    let fields: VerbaField[];
    let bases: Base[];
    if (splitX !== null) {
      const left = extractSide(items.filter((i) => i.x < splitX), "provento");
      const right = extractSide(items.filter((i) => i.x >= splitX), "desconto");
      fields = [...left.fields, ...right.fields];
      bases = [...left.bases, ...right.bases];
    } else {
      const layout = detectColumnLayout(clusterRows(items));
      const result = extractSide(items, null, layout);
      fields = result.fields;
      bases = result.bases;
    }

    pageCounter++;
    pages.push({ page: pageCounter, year, month, fields, bases });
  }

  return { pages };
}

// Only fires when there are 2+ such rows — a single dual-header row is the
// already-handled one-table-pair-per-page case (detectDualTableSplitX
// below), left untouched so existing single-pair documents never change
// behavior.
function extractDualTableBlocks(items: TextItem[]): HoleritePage[] | null {
  const headerRows = clusterRows(items).filter(
    (row) => row.items.filter((i) => /descri[cç][aã]o/i.test(i.text)).length >= 2
  );
  if (headerRows.length < 2) return null;
  headerRows.sort((a, b) => a.y - b.y);

  // "Descrição" sits flush against the left edge of each mini-table, so the
  // midpoint between the two "Descrição" cells lands inside the LEFT table's
  // own columns (its own "Valor" cell can be much closer to the right table
  // than to its own "Descrição" label) — splitting a real row of the left
  // table apart instead of separating the two tables. The "Proventos"/
  // "Descontos" section titles sit roughly centered over their own table, so
  // their midpoint is the correct split line. A page can also carry a
  // "Total de Proventos/Total de Descontos" recap row with its own bare
  // "Proventos"/"Descontos" tokens — using the title pair nearest above each
  // "Descrição" row (not just any pair on the page) picks the section title
  // over a same-shaped recap row that happens to sit further away.
  const titleRows = clusterRows(items).filter((row) => {
    const proventos = row.items.find((i) => /^proventos$/i.test(i.text.trim()));
    const descontos = row.items.find((i) => /^descontos$/i.test(i.text.trim()));
    return proventos && descontos && proventos.x < descontos.x;
  });

  const blocks: HoleritePage[] = [];
  for (let i = 0; i < headerRows.length; i++) {
    const header = headerRows[i];
    const nearestTitle = titleRows.filter((t) => t.y < header.y).sort((a, b) => b.y - a.y)[0];
    let splitX: number;
    if (nearestTitle) {
      const proventos = nearestTitle.items.find((it) => /^proventos$/i.test(it.text.trim()))!;
      const descontos = nearestTitle.items.find((it) => /^descontos$/i.test(it.text.trim()))!;
      splitX = (proventos.x + descontos.x) / 2;
    } else {
      const descricaoItems = header.items.filter((it) => /descri[cç][aã]o/i.test(it.text));
      splitX = (Math.min(...descricaoItems.map((it) => it.x)) + Math.max(...descricaoItems.map((it) => it.x))) / 2;
    }

    const startY = header.y;
    const endY = i + 1 < headerRows.length ? headerRows[i + 1].y : Infinity;
    const blockItems = items.filter((it) => it.y >= startY && it.y < endY);

    const { year, month } = detectCompetencia(blockItems);
    const left = extractSide(blockItems.filter((it) => it.x < splitX), "provento");
    const right = extractSide(blockItems.filter((it) => it.x >= splitX), "desconto");
    blocks.push({
      page: 0,
      year,
      month,
      fields: [...left.fields, ...right.fields],
      bases: [...left.bases, ...right.bases],
    });
  }
  return blocks;
}

const MES_ABBR_RE = /^(jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)-(\d{2})$/i;
const MES_ABBR: Record<string, string> = {
  jan: "01",
  fev: "02",
  mar: "03",
  abr: "04",
  mai: "05",
  jun: "06",
  jul: "07",
  ago: "08",
  set: "09",
  out: "10",
  nov: "11",
  dez: "12",
};

function parseShortMonthYear(text: string): { month: string; year: string } {
  const m = MES_ABBR_RE.exec(text.trim());
  if (!m) return { month: "?", year: "?" };
  const yy = Number(m[2]);
  return { month: MES_ABBR[m[1].toLowerCase()], year: String(yy + (yy < 70 ? 2000 : 1900)) };
}

// Splits a "ficha financeira" page into one HoleritePage per "Mês:" marker,
// each parsed from its own 3-column band: a small proventos-resumo column
// (label [+ referência] + valor, no code), a coded descontos column
// (código + descrição + referência + valor, like the standard single-table
// templates), and a bases/totais column on the right. Column boundaries are
// derived from this page's own item spread rather than fixed pixel values,
// so it still works whether the page came from the text layer (PDF points)
// or OCR (pixels at render DPI).
function extractFichaFinanceira(items: TextItem[]): HoleritePage[] | null {
  const mesMarkers = items.filter((i) => /^m[eê]s:$/i.test(i.text.trim())).sort((a, b) => a.y - b.y);
  if (mesMarkers.length === 0) return null;

  const maxX = items.reduce((m, i) => Math.max(m, i.x), 0);
  const boundary1 = maxX * 0.38;
  const boundary2 = maxX * 0.73;

  return mesMarkers.map((marker, i) => {
    const blockEndY = i + 1 < mesMarkers.length ? mesMarkers[i + 1].y : Infinity;
    const blockItems = items.filter((it) => it.y >= marker.y && it.y < blockEndY);

    const monthToken = blockItems.find(
      (it) => it !== marker && Math.abs(it.y - marker.y) < 2 && it.x > marker.x && MES_ABBR_RE.test(it.text.trim())
    );
    const { month, year } = parseShortMonthYear(monthToken?.text ?? "");

    const proventosCol = blockItems.filter((it) => it !== marker && it !== monthToken && it.x < boundary1);
    const descontosCol = blockItems.filter((it) => it.x >= boundary1 && it.x < boundary2);
    const basesCol = blockItems.filter((it) => it.x >= boundary2);

    const proventos = extractSide(proventosCol, "provento");
    const descontos = extractSide(descontosCol, "desconto");
    const basesFromCol = extractBasesColumn(basesCol);
    const fields = [...proventos.fields, ...descontos.fields];
    const bases = [...proventos.bases, ...descontos.bases, ...basesFromCol];

    // A handful of "Mês:" blocks in a real ficha financeira aren't a normal
    // competência at all — they're a retroactive 13º salário recap spanning
    // several years, printed as the same handful of códigos (13º Normal, 13º
    // Adicionais, INSS/IRF 13o. Sal...) repeated many times in a row instead
    // of once each. That shape doesn't fit "one page = one competência" —
    // trying to parse it produces a page confidently labeled with one month
    // but summing years of data. A normal competência never repeats the same
    // código 3+ times, so that repetition is the signal to bail out honestly
    // (empty fields/bases, "?" competência) instead of showing merged data.
    const codeCounts = new Map<string, number>();
    for (const f of fields) {
      if (!f.code) continue;
      codeCounts.set(f.code, (codeCounts.get(f.code) ?? 0) + 1);
    }
    const isAnomalousRecap = [...codeCounts.values()].some((n) => n >= 3);

    return isAnomalousRecap
      ? { page: 0, year: "?", month: "?", fields: [], bases: [] }
      : { page: 0, year, month, fields, bases };
  });
}

// The bases column of a ficha financeira has no repeatable label vocabulary
// worth matching against (BASEDECALCULODOINSS, VALORDOFGTS,
// SALARIOLIQUIDONOMES...) — it's structurally the bases/totals section by
// column position alone, so every row in it is a base, not a verba.
function extractBasesColumn(items: TextItem[]): Base[] {
  const bases: Base[] = [];
  for (const row of clusterRows(items)) {
    const valueItem = [...row.items].reverse().find((i) => VALUE_RE.test(i.text));
    if (!valueItem) continue;
    const label = row.items
      .filter((i) => i !== valueItem)
      .map((i) => i.text)
      .join(" ")
      .trim();
    if (label && /\p{L}/u.test(label)) bases.push({ label, value: valueItem.text });
  }
  return bases;
}

// Distinguishing "Proventos"/"Descontos" as two of one table's column
// headers from "Proventos"/"Descontos" as titles over two entirely separate
// side-by-side tables: the latter always repeats its own column headers
// (Descrição/Qtde/Valor) once per side, so two "Descrição" occurrences is
// the signal — not just x-distance, which isn't comparable across a
// text-layer page (PDF points) and an OCR'd page (pixels at render DPI).
function detectDualTableSplitX(items: TextItem[]): number | null {
  const proventosMatches = items.filter((i) => /^proventos$/i.test(i.text.trim()));
  const descontosMatches = items.filter((i) => /^descontos$/i.test(i.text.trim()));
  // More than one "Proventos"/"Descontos" pair means this physical page
  // stacks more than one competência vertically (the same complexity as
  // payroll-01's "ficha financeira" layout) — an x-only split can't tell
  // which vertical block a row belongs to, so it would interleave rows from
  // different competências into one. Bail out rather than produce
  // confidently-wrong duplicated data; this case needs the AI path.
  if (proventosMatches.length !== 1 || descontosMatches.length !== 1) return null;
  const [proventos] = proventosMatches;
  const [descontos] = descontosMatches;
  if (proventos.x >= descontos.x) return null;
  const descricaoCount = items.filter((i) => /descri[cç][aã]o/i.test(i.text)).length;
  if (descricaoCount < 2) return null;
  return (proventos.x + descontos.x) / 2;
}

function extractSide(
  rawItems: TextItem[],
  forcedTipo: "provento" | "desconto" | null,
  layout: ColumnLayout = { proventosX: null, descontosX: null }
): { fields: VerbaField[]; bases: Base[] } {
  const rows = clusterRows(rawItems).filter((row) => !CONTRACT_INFO_RE.test(row.items.map((i) => i.text).join(" ")));
  const fields: VerbaField[] = [];
  const bases: Base[] = [];
  let inBasesSection = false;

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (isHeaderRow(row)) continue;

    const rowText = row.items.map((i) => i.text).join(" ");
    const valueItem = [...row.items].reverse().find((i) => VALUE_RE.test(i.text));

    // On some OCR'd scans a base's label lands one row-band below its value
    // instead of sharing it (e.g. "Líquido a Receber" splitting off from its
    // own total) — low text-line spacing gets lost to OCR noise more easily
    // than it does on a text-layer page. A base row that's missing its own
    // value is otherwise inert (splitBasesRow finds nothing to split), so
    // borrowing the value from here is the only way to keep it; only look
    // when the very next row is unambiguously a bases label to avoid
    // mistaking a genuine verba's value for one. Checked unconditionally
    // (even once already inside the bases section) — otherwise a value row
    // that arrives after an earlier, unrelated bases match falls straight
    // into splitBasesRow and gets labeled from its own (possibly noise-only)
    // tokens instead of borrowing the real label one row down.
    if (valueItem) {
      const nextRow = rows[i + 1];
      if (nextRow) {
        const nextText = nextRow.items.map((it) => it.text).join(" ");
        const nextHasOwnValue = nextRow.items.some((it) => VALUE_RE.test(it.text));
        if (!nextHasOwnValue && isBasesRow(nextText)) {
          const cleanLabel = nextText.replace(/\?+/g, "").replace(/\s+/g, " ").trim();
          if (cleanLabel) {
            bases.push({ label: cleanLabel, value: valueItem.text });
            inBasesSection = true;
            continue;
          }
        }
      }
    }

    if (inBasesSection || isBasesRow(rowText)) {
      inBasesSection = true;
      bases.push(...splitBasesRow(row.items));
      continue;
    }

    if (!valueItem) continue;

    const rest = row.items.filter((i) => i !== valueItem);
    const codeItem = rest.find((i) => CODE_RE.test(i.text));
    const referenceItem = rest.find((i) => i !== codeItem && NUMERIC_RE.test(i.text));
    const labelItems = rest.filter((i) => i !== codeItem && i !== referenceItem);
    const label = labelItems.map((i) => i.text).join(" ").trim();
    // A real verba always has a textual description. A label made up of
    // only leftover digits/punctuation means every token in this row-band
    // was actually a stray number from filtered-out noise (e.g. the
    // "margem consignável" box) — its label text was dropped by
    // SIDEBAR_NOISE_RE but its bare numeric values weren't, since that
    // filter only drops matching text tokens, not whole rows.
    if (label && /\p{L}/u.test(label)) {
      fields.push({
        code: codeItem?.text ?? "",
        label,
        reference: referenceItem?.text ?? "",
        value: valueItem.text,
        tipo: forcedTipo ?? classifyTipo(valueItem, layout),
      });
    }
  }

  return { fields, bases };
}

function isHeaderRow(row: Row): boolean {
  return row.items.filter((i) => HEADER_LABEL_RE.test(i.text)).length >= 2;
}

interface ColumnLayout {
  proventosX: number | null;
  descontosX: number | null;
}

// The earnings table has separate "Proventos" and "Descontos" columns; a
// verba's x-position relative to those two header labels tells us which one
// it belongs to. Without a recognizable two-column header (some templates
// only have a single "Valor" column), fall back to sign: a leading "-" means
// a deduction, otherwise treat it as an earning.
function detectColumnLayout(rows: Row[]): ColumnLayout {
  for (const row of rows) {
    if (!isHeaderRow(row)) continue;
    const proventosItem = row.items.find((i) => /proventos/i.test(i.text));
    const descontosItem = row.items.find((i) => /descontos/i.test(i.text));
    return { proventosX: proventosItem?.x ?? null, descontosX: descontosItem?.x ?? null };
  }
  return { proventosX: null, descontosX: null };
}

function classifyTipo(valueItem: TextItem, layout: ColumnLayout): "provento" | "desconto" {
  if (layout.proventosX !== null && layout.descontosX !== null) {
    const midpoint = (layout.proventosX + layout.descontosX) / 2;
    return valueItem.x < midpoint ? "provento" : "desconto";
  }
  return valueItem.text.startsWith("-") ? "desconto" : "provento";
}

// "Total"/"Líquido"/"Base X" labels vary a lot across real templates and
// rarely appear as an exact multi-word phrase in a single text item (labels
// get split across several items by the PDF layout), so match against the
// whole row with punctuation/accents stripped instead of per-item exact
// phrases.
function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z]/g, "");
}
const BASES_NORMALIZED_RE = /total|liquido|baseinss|baseirrf|baseir(?!r)|basefgts|fgtsdomes|totrend/;

function isBasesRow(rowText: string): boolean {
  return BASES_NORMALIZED_RE.test(normalize(rowText));
}

// A bases row can glue more than one "rótulo : valor" pair together on the
// same visual line (e.g. "Base I.N.S.S. : F.G.T.S. do Mês :"), and a summary
// row like "Total   1.967,07   859,46" carries two values (proventos total,
// descontos total) under one label. Walk left to right and split on every
// value token instead of assuming one value per row.
function splitBasesRow(rowItems: TextItem[]): Base[] {
  const bases: Base[] = [];
  let labelBuf: TextItem[] = [];
  let lastLabel = "";

  for (const item of rowItems) {
    const value = extractValueToken(item.text);
    if (value === null) {
      labelBuf.push(item);
      continue;
    }
    let label = labelBuf
      .map((i) => i.text)
      .join(" ")
      .replace(/:\s*$/, "")
      .trim();
    if (label) {
      lastLabel = label;
    } else if (lastLabel) {
      const prev = bases[bases.length - 1];
      if (prev && prev.label === lastLabel) prev.label = `${lastLabel} (Proventos)`;
      label = `${lastLabel} (Descontos)`;
    }
    if (label) bases.push({ label, value });
    labelBuf = [];
  }
  return bases;
}

function extractValueToken(text: string): string | null {
  const stripped = text.replace(/^:/, "");
  return VALUE_RE.test(stripped) ? stripped : null;
}

const PERIODO_LABEL_RE = /per[ií]odo|compet[eê]ncia|m[eê]s\s*\/\s*ano|m[eê]s\s*:/i;

// Some scanned templates print the competência as a Portuguese month name
// instead of MM/YYYY (e.g. "SETEMBRO/2019"). OCR on these scans has been
// observed to drop the month's leading letter on some pages but not others
// (same document, "SETEMBRO" intact but "OUTUBRO" -> "UTUBRO"), so the first
// letter of each name is matched as optional rather than trusting it to
// always survive.
const MES_NOME_RE =
  /\b(j?aneiro|f?evereiro|m?ar[cç]o|a?bril|m?aio|j?unho|j?ulho|a?gosto|s?etembro|o?utubro|n?ovembro|d?ezembro)\/(\d{4})\b/i;
const MES_NOME_TO_NUM: Record<string, string> = {
  janeiro: "01",
  fevereiro: "02",
  marco: "03",
  abril: "04",
  maio: "05",
  junho: "06",
  julho: "07",
  agosto: "08",
  setembro: "09",
  outubro: "10",
  novembro: "11",
  dezembro: "12",
};

function monthNameToNumber(fragment: string): string | null {
  const normalized = fragment
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");
  for (const [name, num] of Object.entries(MES_NOME_TO_NUM)) {
    if (name.endsWith(normalized) || normalized.endsWith(name)) return num;
  }
  return null;
}

// A bare MM/YYYY can also match unrelated dates on the page (export
// timestamps, e-signature/juntada footers), so only trust a match that sits
// near a "Período"/"Competência"/"Mês/Ano" label instead of taking the first
// MM/YYYY found anywhere on the page. The month-name form has no such
// ambiguity on these documents (nothing else looks like "word/year"), so it
// doesn't need the same label-proximity check.
function detectCompetencia(items: TextItem[]): { year: string; month: string } {
  for (let i = 0; i < items.length; i++) {
    const match = COMPETENCIA_RE.exec(items[i].text);
    if (!match) continue;
    const context = items
      .slice(Math.max(0, i - 2), i + 1)
      .map((it) => it.text)
      .join(" ");
    if (PERIODO_LABEL_RE.test(context)) return { month: match[1], year: match[2] };
  }
  for (const item of items) {
    const match = MES_NOME_RE.exec(item.text);
    if (!match) continue;
    const month = monthNameToNumber(match[1]);
    if (month) return { month, year: match[2] };
  }
  return { year: "?", month: "?" };
}
