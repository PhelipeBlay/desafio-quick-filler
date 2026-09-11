import PDFDocument from "pdfkit";
import type { CartaoPontoValue, HoleriteValue, HoleritePage, CartaoPontoPage } from "@quick-filler/shared";
import { monthName, isEmptyPage, isMonthNonSequential, isOddPunches, isDateNonSequential } from "@quick-filler/shared";

const NAVY = "#173772";
const YELLOW_BG = "#FFF3CD";
const RED_BG = "#F8D7DA";
const RED_BORDER = "#DC3545";
const MUTED = "#6B6558";
const PROVENTOS_COLOR = "#1A7A3C";
const DESCONTOS_COLOR = "#B3261E";
const MARGIN = 28;
const ROW_H = 16;
const CARD_HEADER_H = 20;
const CARD_GAP = 12;

// Both PDF exports mirror the on-screen card layout — one section per página
// with a small fixed-width table — instead of the wide "one row per página"
// pivot used by xlsx/csv/json. A holerite can have a dozen+ distinct verbas
// across its pages; flattened into columns that no longer fits legibly on an
// A4 page, but rendered as rows (like the source PDF itself) it always does.
// A single página's card can itself be taller than one A4 page (30+ days of
// cartão de ponto, or a holerite with many verbas), so row drawing has to
// paginate mid-card — never just "does the whole card fit" up front.

class Cursor {
  y = MARGIN;
  constructor(private doc: PDFKit.PDFDocument) {}

  ensure(rowH: number, redrawHeader: (y: number) => number): void {
    if (this.y + rowH > this.doc.page.height - MARGIN) {
      this.doc.addPage();
      this.y = redrawHeader(MARGIN);
    }
  }
}

export async function holeriteToPdfBuffer(value: HoleriteValue): Promise<Buffer> {
  const doc = new PDFDocument({ margin: MARGIN, size: "A4", layout: "landscape" });
  const chunks: Buffer[] = [];
  doc.on("data", (c) => chunks.push(c));
  const done = new Promise<Buffer>((resolve) => doc.on("end", () => resolve(Buffer.concat(chunks))));

  const contentWidth = doc.page.width - MARGIN * 2;
  const colWidths = { codigo: 50, descricao: contentWidth - 50 - 90 * 3, ref: 90, proventos: 90, descontos: 90 };
  const cursor = new Cursor(doc);

  value.pages.forEach((page, pageIdx) => {
    if (pageIdx > 0) cursor.y += CARD_GAP;
    const nonSeq = isMonthNonSequential(value.pages, pageIdx);
    const empty = isEmptyPage(page);
    // Reserve room for the full header block (navy title bar + column-header
    // row), not just the title bar — otherwise a card starting near the
    // bottom of a page gets its title bar drawn but the column-header row
    // that follows has nowhere to go, and pdfkit silently fragments each
    // text() call in that row onto its own page.
    const headerHeight = CARD_HEADER_H + (page.fields.length > 0 ? ROW_H : 0);
    if (cursor.y + headerHeight > doc.page.height - MARGIN) {
      doc.addPage();
      cursor.y = MARGIN;
    }
    drawHoleriteCard(doc, cursor, page, contentWidth, colWidths, nonSeq, empty);
  });

  doc.end();
  return done;
}

function holeriteCardTitle(page: HoleritePage): string {
  return `Página ${page.page} — ${monthName(page.month)} / ${page.year}`;
}

function drawHoleriteCard(
  doc: PDFKit.PDFDocument,
  cursor: Cursor,
  page: HoleritePage,
  contentWidth: number,
  colWidths: { codigo: number; descricao: number; ref: number; proventos: number; descontos: number },
  nonSeq: boolean,
  empty: boolean
): void {
  const x0 = MARGIN;
  const cols: Array<[string, number]> = [
    ["Cód.", colWidths.codigo],
    ["Descrição", colWidths.descricao],
    ["Ref.", colWidths.ref],
    ["Proventos", colWidths.proventos],
    ["Descontos", colWidths.descontos],
  ];

  function drawCardHeader(y: number, continued: boolean): number {
    doc.rect(x0, y, contentWidth, CARD_HEADER_H).fill(nonSeq ? RED_BORDER : NAVY);
    doc
      .fillColor("#FFFFFF")
      .font("Helvetica-Bold")
      .fontSize(9)
      .text(holeriteCardTitle(page) + (continued ? " (cont.)" : ""), x0 + 8, y + 6);
    y += CARD_HEADER_H;
    if (page.fields.length > 0) {
      doc.font("Helvetica-Bold").fontSize(7.5);
      let x = x0;
      for (const [label, w] of cols) {
        doc.fillColor(MUTED).text(label, x + 4, y + 3, { width: w - 6 });
        x += w;
      }
      y += ROW_H;
      doc.moveTo(x0, y).lineTo(x0 + contentWidth, y).strokeColor("#E3DED1").stroke();
    }
    return y;
  }

  cursor.y = drawCardHeader(cursor.y, false);

  if (page.fields.length > 0) {
    doc.font("Helvetica").fontSize(7.5);
    for (const field of page.fields) {
      cursor.ensure(ROW_H, (y) => drawCardHeader(y, true));
      const y = cursor.y;
      let x = x0;
      doc.fillColor("#000000").text(field.code, x + 4, y + 3, { width: colWidths.codigo - 6 });
      x += colWidths.codigo;
      doc.text(field.label, x + 4, y + 3, { width: colWidths.descricao - 6, ellipsis: true });
      x += colWidths.descricao;
      doc.text(field.reference, x + 4, y + 3, { width: colWidths.ref - 6 });
      x += colWidths.ref;
      doc
        .fillColor(field.tipo === "provento" ? PROVENTOS_COLOR : "#000000")
        .text(field.tipo === "provento" ? field.value : "", x + 4, y + 3, { width: colWidths.proventos - 6 });
      x += colWidths.proventos;
      doc
        .fillColor(field.tipo === "desconto" ? DESCONTOS_COLOR : "#000000")
        .text(field.tipo === "desconto" ? field.value : "", x + 4, y + 3, { width: colWidths.descontos - 6 });
      cursor.y += ROW_H;
    }
  } else if (!empty) {
    cursor.ensure(ROW_H, (y) => drawCardHeader(y, true));
    doc.font("Helvetica").fontSize(7.5).fillColor(MUTED).text("Sem verbas reconhecidas nesta página.", x0 + 4, cursor.y + 3);
    cursor.y += ROW_H;
  }

  if (page.bases.length > 0) {
    cursor.ensure(ROW_H, (y) => drawCardHeader(y, true));
    doc.font("Helvetica-Bold").fontSize(7.5).fillColor(NAVY);
    const summary = page.bases.map((b) => `${b.label}: ${b.value}`).join("     ");
    doc.text(summary, x0 + 4, cursor.y + 4, { width: contentWidth - 8 });
    cursor.y += ROW_H;
  }

  if (page.fields.length === 0 && page.bases.length === 0) {
    cursor.ensure(ROW_H, (y) => drawCardHeader(y, true));
    doc.font("Helvetica-Oblique").fontSize(7.5).fillColor(MUTED).text("Nenhum dado reconhecido nesta página.", x0 + 4, cursor.y + 3);
    cursor.y += ROW_H;
  }

  if (nonSeq) doc.rect(x0, cursor.y - 2, 3, 2).fill(RED_BORDER);
}

export async function cartaoToPdfBuffer(value: CartaoPontoValue): Promise<Buffer> {
  const doc = new PDFDocument({ margin: MARGIN, size: "A4", layout: "landscape" });
  const chunks: Buffer[] = [];
  doc.on("data", (c) => chunks.push(c));
  const done = new Promise<Buffer>((resolve) => doc.on("end", () => resolve(Buffer.concat(chunks))));

  const contentWidth = doc.page.width - MARGIN * 2;
  const cursor = new Cursor(doc);

  value.pages.forEach((page, pageIdx) => {
    if (pageIdx > 0) cursor.y += CARD_GAP;
    const maxPunches = page.days.reduce((m, d) => Math.max(m, d.punches.length), 0);
    const pairCount = Math.max(1, Math.ceil(maxPunches / 2));
    // Reserve room for the full header block (navy title bar + column-header
    // row), not just the title bar — see the same fix in holeriteToPdfBuffer.
    const headerHeight = CARD_HEADER_H + (page.days.length > 0 ? ROW_H : 0);
    if (cursor.y + headerHeight > doc.page.height - MARGIN) {
      doc.addPage();
      cursor.y = MARGIN;
    }
    drawCartaoCard(doc, cursor, page, contentWidth, pairCount);
  });

  doc.end();
  return done;
}

function drawCartaoCard(doc: PDFKit.PDFDocument, cursor: Cursor, page: CartaoPontoPage, contentWidth: number, pairCount: number): void {
  const x0 = MARGIN;
  const dataColWidth = 95; // wide enough for a "(DOM)"-style weekday suffix
  const ocorrenciaColWidth = 150;
  const pairColWidth = (contentWidth - dataColWidth - ocorrenciaColWidth) / pairCount;

  function drawCardHeader(y: number, continued: boolean): number {
    doc.rect(x0, y, contentWidth, CARD_HEADER_H).fill(NAVY);
    doc
      .fillColor("#FFFFFF")
      .font("Helvetica-Bold")
      .fontSize(9)
      .text(`Página ${page.page}` + (continued ? " (cont.)" : ""), x0 + 8, y + 6);
    y += CARD_HEADER_H;
    if (page.days.length > 0) {
      doc.font("Helvetica-Bold").fontSize(7.5).fillColor(MUTED);
      let x = x0;
      doc.text("Data", x + 4, y + 3, { width: dataColWidth - 6 });
      x += dataColWidth;
      for (let i = 0; i < pairCount; i++) {
        doc.text(`Entrada ${i + 1} / Saída ${i + 1}`, x + 4, y + 3, { width: pairColWidth - 6 });
        x += pairColWidth;
      }
      doc.text("Ocorrências", x + 4, y + 3, { width: ocorrenciaColWidth - 6 });
      y += ROW_H;
      doc.moveTo(x0, y).lineTo(x0 + contentWidth, y).strokeColor("#E3DED1").stroke();
    }
    return y;
  }

  cursor.y = drawCardHeader(cursor.y, false);

  if (page.days.length > 0) {
    doc.font("Helvetica").fontSize(7.5);
    page.days.forEach((day, dayIdx) => {
      cursor.ensure(ROW_H, (y) => drawCardHeader(y, true));
      const y = cursor.y;
      const odd = isOddPunches(day);
      const nonSeq = isDateNonSequential(page.days, dayIdx);
      const hasUnknown = day.date_raw.includes("?") || day.punches.some((p) => p.time_hhmm.includes("?"));
      if (nonSeq) doc.rect(x0, y, contentWidth, ROW_H).fill(RED_BG);
      else if (odd || hasUnknown) doc.rect(x0, y, contentWidth, ROW_H).fill(YELLOW_BG);

      let x = x0;
      doc.fillColor("#000000").text(day.date_raw, x + 4, y + 3, { width: dataColWidth - 6 });
      x += dataColWidth;
      for (let i = 0; i < pairCount; i++) {
        const inP = day.punches[i * 2];
        const outP = day.punches[i * 2 + 1];
        doc.text(`${inP?.time_hhmm ?? "—"}  ·  ${outP?.time_hhmm ?? "—"}`, x + 4, y + 3, { width: pairColWidth - 6 });
        x += pairColWidth;
      }
      doc
        .fontSize(6.5)
        .text(day.ocorrencias ?? "", x + 4, y + 3, { width: ocorrenciaColWidth - 6, height: ROW_H - 6, ellipsis: true });
      doc.fontSize(7.5);
      cursor.y += ROW_H;
    });
  } else {
    doc.font("Helvetica-Oblique").fontSize(7.5).fillColor(MUTED).text("Nenhum dia reconhecido nesta página.", x0 + 4, cursor.y + 3);
    cursor.y += ROW_H;
  }
}
