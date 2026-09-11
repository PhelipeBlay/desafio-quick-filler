import ExcelJS from "exceljs";
import type { SpreadsheetTable } from "@quick-filler/shared";
import { groupHeaders } from "@quick-filler/shared";

const HEADER_BG = "FF173772";
const YELLOW_BG = "FFFFF3CD";
const RED_BG = "FFF8D7DA";
const RED_BORDER = "FFDC3545";
const ZEBRA_BG = "FFF7F8FA";
const GRID_COLOR = "FFD9DEE4";
const TITLE_COLOR = "FF173772";

const MIN_COL_WIDTH = 9;
const MAX_COL_WIDTH = 28;

export async function tableToXlsxBuffer(table: SpreadsheetTable, title?: string): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Quick Filler";
  workbook.created = new Date();
  const sheet = workbook.addWorksheet("Planilha");

  const groups = groupHeaders(table.headers);
  const hasGroups = groups.some((g) => g.span > 1);
  const subLabelPerColumn = expandSubLabels(groups);
  const groupLabelPerColumn = expandGroupLabels(groups);

  sheet.columns = table.headers.map((_, i) => {
    const headerLabel = subLabelPerColumn[i] ?? groupLabelPerColumn[i];
    const longestCell = table.rows.reduce((max, row) => Math.max(max, (row.cells[i] ?? "").length), headerLabel.length);
    return { width: Math.min(MAX_COL_WIDTH, Math.max(MIN_COL_WIDTH, longestCell + 3)) };
  });

  let groupRowNumber = 1;
  if (title) {
    sheet.mergeCells(1, 1, 1, table.headers.length);
    const titleCell = sheet.getCell(1, 1);
    titleCell.value = title;
    titleCell.font = { bold: true, size: 14, color: { argb: TITLE_COLOR } };
    titleCell.alignment = { vertical: "middle" };
    sheet.getRow(1).height = 26;
    sheet.addRow([]);
    groupRowNumber = 3;
  }
  const subRowNumber = groupRowNumber + 1;
  const lastHeaderRow = hasGroups ? subRowNumber : groupRowNumber;

  let col = 1;
  for (const group of groups) {
    if (group.span > 1 && group.subLabels) {
      sheet.mergeCells(groupRowNumber, col, groupRowNumber, col + group.span - 1);
      sheet.getCell(groupRowNumber, col).value = group.label;
      group.subLabels.forEach((sub, k) => {
        sheet.getCell(subRowNumber, col + k).value = sub;
      });
    } else if (hasGroups) {
      sheet.mergeCells(groupRowNumber, col, subRowNumber, col);
      sheet.getCell(groupRowNumber, col).value = group.label;
    } else {
      sheet.getCell(groupRowNumber, col).value = group.label;
    }
    col += group.span;
  }

  for (let r = groupRowNumber; r <= lastHeaderRow; r++) {
    const row = sheet.getRow(r);
    for (let c = 1; c <= table.headers.length; c++) {
      const cell = row.getCell(c);
      cell.font = { bold: true, color: { argb: "FFFFFFFF" }, size: r === groupRowNumber ? 11 : 10 };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: HEADER_BG } };
      cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
      cell.border = borderAll(GRID_COLOR);
    }
    row.height = r === groupRowNumber ? 20 : 16;
  }
  sheet.autoFilter = { from: { row: lastHeaderRow, column: 1 }, to: { row: lastHeaderRow, column: table.headers.length } };
  sheet.views = [{ state: "frozen", ySplit: lastHeaderRow }];

  table.rows.forEach((row, rowIdx) => {
    const excelRow = sheet.addRow(row.cells);
    const zebra = row.highlight === null && rowIdx % 2 === 1;
    excelRow.eachCell((cell, colNumber) => {
      cell.border = borderAll(GRID_COLOR);
      cell.alignment = { horizontal: colNumber === 1 ? "center" : "right", vertical: "middle" };
      cell.font = { size: 10.5 };
      if (row.highlight === "yellow") {
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: YELLOW_BG } };
      } else if (row.highlight === "red") {
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: RED_BG } };
        if (colNumber === 1) {
          cell.border = { ...cell.border, left: { style: "thick", color: { argb: RED_BORDER } } };
        }
      } else if (zebra) {
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: ZEBRA_BG } };
      }
    });
  });

  return Buffer.from(await workbook.xlsx.writeBuffer());
}

function expandSubLabels(groups: ReturnType<typeof groupHeaders>): (string | null)[] {
  const out: (string | null)[] = [];
  for (const group of groups) {
    if (group.subLabels) out.push(...group.subLabels);
    else out.push(null);
  }
  return out;
}

function expandGroupLabels(groups: ReturnType<typeof groupHeaders>): string[] {
  const out: string[] = [];
  for (const group of groups) {
    for (let k = 0; k < group.span; k++) out.push(group.label);
  }
  return out;
}

function borderAll(color: string): Partial<ExcelJS.Borders> {
  const side: Partial<ExcelJS.Border> = { style: "thin", color: { argb: color } };
  return { top: side, left: side, bottom: side, right: side };
}
