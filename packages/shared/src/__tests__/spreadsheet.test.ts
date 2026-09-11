import { describe, it, expect } from "vitest";
import { buildCartaoSpreadsheet, buildHoleriteSpreadsheet } from "../spreadsheet.js";
import type { CartaoPontoValue, HoleriteValue } from "../types.js";

describe("buildCartaoSpreadsheet", () => {
  it("sizes columns by the day with the most punches, in document order", () => {
    const value: CartaoPontoValue = {
      pages: [
        {
          page: 1,
          days: [
            {
              date_raw: "21/05/2019",
              punches: [
                { kind: "IN", time_raw: "08:25", time_hhmm: "08:25" },
                { kind: "OUT", time_raw: "12:00", time_hhmm: "12:00" },
                { kind: "IN", time_raw: "13:00", time_hhmm: "13:00" },
                { kind: "OUT", time_raw: "18:25", time_hhmm: "18:25" },
              ],
            },
            { date_raw: "22/05/2019", punches: [] },
          ],
        },
      ],
    };
    const table = buildCartaoSpreadsheet(value);
    expect(table.headers).toEqual(["Data", "Entrada 1", "Saída 1", "Entrada 2", "Saída 2", "Ocorrências"]);
    expect(table.rows).toHaveLength(2);
    expect(table.rows[0].cells).toEqual(["21/05/2019", "08:25", "12:00", "13:00", "18:25", ""]);
    expect(table.rows[1].cells).toEqual(["22/05/2019", "", "", "", "", ""]);
  });

  it("includes the ocorrências text (banco de horas, hora extra, etc.) without treating it as a punch", () => {
    const value: CartaoPontoValue = {
      pages: [
        {
          page: 1,
          days: [
            {
              date_raw: "02/07/2012 (SEG)",
              punches: [{ kind: "IN", time_raw: "09:03", time_hhmm: "09:03" }],
              ocorrencias: "HE-BCO DE HORAS: 00:13 · HE-REMUNERADA: 00:13",
            },
          ],
        },
      ],
    };
    const table = buildCartaoSpreadsheet(value);
    expect(table.headers.at(-1)).toBe("Ocorrências");
    expect(table.rows[0].cells.at(-1)).toBe("HE-BCO DE HORAS: 00:13 · HE-REMUNERADA: 00:13");
  });

  it("unions page-level totais into their own columns, repeated on every day row of that page", () => {
    const value: CartaoPontoValue = {
      pages: [
        {
          page: 1,
          days: [
            { date_raw: "01/05/2010", punches: [] },
            { date_raw: "02/05/2010", punches: [] },
          ],
          totais: [
            { label: "Total de horas normais prestadas", value: "66,0" },
            { label: "Folgas geradas", value: "0" },
          ],
        },
      ],
    };
    const table = buildCartaoSpreadsheet(value);
    expect(table.headers.slice(-2)).toEqual(["Total de horas normais prestadas", "Folgas geradas"]);
    expect(table.rows[0].cells.slice(-2)).toEqual(["66,0", "0"]);
    expect(table.rows[1].cells.slice(-2)).toEqual(["66,0", "0"]);
  });

  it("highlights odd punches yellow and non-sequential dates red, red wins", () => {
    const value: CartaoPontoValue = {
      pages: [
        {
          page: 1,
          days: [
            { date_raw: "22/05/2019", punches: [{ kind: "IN", time_raw: "08:00", time_hhmm: "08:00" }] },
            { date_raw: "21/05/2019", punches: [{ kind: "IN", time_raw: "08:00", time_hhmm: "08:00" }] },
          ],
        },
      ],
    };
    const table = buildCartaoSpreadsheet(value);
    expect(table.rows[0].highlight).toBe("yellow");
    expect(table.rows[1].highlight).toBe("red");
  });
});

describe("buildHoleriteSpreadsheet", () => {
  it("unions verba labels in order of first appearance across pages", () => {
    const value: HoleriteValue = {
      pages: [
        {
          page: 1,
          year: "2020",
          month: "01",
          fields: [
            { code: "0010", label: "Salário Base", reference: "220,00", value: "2.389,77", tipo: "provento" },
            { code: "0998", label: "INSS", reference: "", value: "262,87", tipo: "desconto" },
          ],
          bases: [{ label: "Valor Líquido", value: "2.126,90" }],
        },
        {
          page: 2,
          year: "2020",
          month: "02",
          fields: [{ code: "5560", label: "Horas Extras - 50%", reference: "8,00", value: "155,91", tipo: "provento" }],
          bases: [],
        },
      ],
    };
    const table = buildHoleriteSpreadsheet(value);
    expect(table.headers).toEqual([
      "Pág.",
      "Mês",
      "Ano",
      "Salário Base",
      "INSS",
      "Horas Extras - 50%",
      "Valor Líquido",
    ]);
    expect(table.rows[0].cells).toEqual(["1", "Janeiro", "2020", "2.389,77", "262,87", "", "2.126,90"]);
    expect(table.rows[1].cells).toEqual(["2", "Fevereiro", "2020", "", "", "155,91", ""]);
  });

  it("highlights an empty page yellow and a non-sequential month red", () => {
    const value: HoleriteValue = {
      pages: [
        { page: 1, year: "2020", month: "01", fields: [{ code: "", label: "X", reference: "", value: "1,00", tipo: "provento" }], bases: [] },
        { page: 2, year: "2020", month: "02", fields: [], bases: [] },
        { page: 3, year: "2020", month: "04", fields: [{ code: "", label: "X", reference: "", value: "1,00", tipo: "provento" }], bases: [] },
      ],
    };
    const table = buildHoleriteSpreadsheet(value);
    expect(table.rows[1].highlight).toBe("yellow");
    expect(table.rows[2].highlight).toBe("red");
  });
});
