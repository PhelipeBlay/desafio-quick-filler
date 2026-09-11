import { describe, it, expect } from "vitest";
import ExcelJS from "exceljs";
import { tableToXlsxBuffer } from "../export/xlsx.js";
import { tableToCsv } from "../export/csv.js";
import { cartaoToPdfBuffer, holeriteToPdfBuffer } from "../export/pdf.js";
import type { SpreadsheetTable, CartaoPontoValue, HoleriteValue } from "@quick-filler/shared";

const table: SpreadsheetTable = {
  headers: ["Data", "Entrada 1", "Saída 1"],
  rows: [
    { cells: ["21/05/2019", "08:25", "18:25"], highlight: null },
    { cells: ["22/05/2019", "08:00", ""], highlight: "yellow" },
    { cells: ["21/05/2019", "08:00", ""], highlight: "red" },
  ],
};

describe("tableToCsv", () => {
  it("serializes headers and rows with ';' separators", () => {
    const csv = tableToCsv(table);
    const lines = csv.split("\n");
    expect(lines[0]).toBe("Data;Entrada 1;Saída 1");
    expect(lines[1]).toBe("21/05/2019;08:25;18:25");
  });
});

describe("tableToXlsxBuffer", () => {
  it("writes a bold white header on #173772 and fills highlighted rows", async () => {
    const buffer = await tableToXlsxBuffer(table);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer as any);
    const sheet = workbook.worksheets[0];

    const headerCell = sheet.getRow(1).getCell(1);
    expect(headerCell.font?.bold).toBe(true);
    expect((headerCell.fill as any).fgColor.argb).toBe("FF173772");

    const yellowRowCell = sheet.getRow(3).getCell(1);
    expect((yellowRowCell.fill as any).fgColor.argb).toBe("FFFFF3CD");

    const redRowCell = sheet.getRow(4).getCell(1);
    expect((redRowCell.fill as any).fgColor.argb).toBe("FFF8D7DA");
    expect(redRowCell.border?.left?.color?.argb).toBe("FFDC3545");
  });
});

describe("cartaoToPdfBuffer", () => {
  it("produces a valid PDF document", async () => {
    const value: CartaoPontoValue = {
      pages: [
        {
          page: 1,
          days: [{ date_raw: "21/05/2019", punches: [{ kind: "IN", time_raw: "08:25", time_hhmm: "08:25" }] }],
        },
      ],
    };
    const buffer = await cartaoToPdfBuffer(value);
    expect(buffer.subarray(0, 5).toString("latin1")).toBe("%PDF-");
    expect(buffer.length).toBeGreaterThan(100);
  });
});

describe("holeriteToPdfBuffer", () => {
  it("produces a valid PDF document", async () => {
    const value: HoleriteValue = {
      pages: [
        {
          page: 1,
          year: "2020",
          month: "01",
          fields: [{ code: "0010", label: "Salário Base", reference: "220,00", value: "2.389,77", tipo: "provento" }],
          bases: [{ label: "Valor Líquido", value: "2.126,90" }],
        },
      ],
    };
    const buffer = await holeriteToPdfBuffer(value);
    expect(buffer.subarray(0, 5).toString("latin1")).toBe("%PDF-");
    expect(buffer.length).toBeGreaterThan(100);
  });
});
