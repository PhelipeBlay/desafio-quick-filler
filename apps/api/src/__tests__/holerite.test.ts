import { describe, it, expect } from "vitest";
import { extractHolerite } from "../extractors/holerite.js";
import type { TextItem } from "../pdf/rows.js";

function row(y: number, items: Array<{ text: string; x: number }>): TextItem[] {
  return items.map((i) => ({ text: i.text, x: i.x, y, page: 1 }));
}

describe("extractHolerite", () => {
  it("splits fields from bases and never mixes them", () => {
    const items: TextItem[] = [
      { text: "Período", x: 10, y: 0, page: 1 },
      { text: "01/2020", x: 60, y: 0, page: 1 },
      ...row(20, [
        { text: "Cód." as string, x: 10 },
        { text: "Descrição", x: 60 },
        { text: "Referência", x: 200 },
        { text: "Valor", x: 280 },
      ]),
      ...row(40, [{ text: "0010", x: 10 }, { text: "Salário Base", x: 60 }, { text: "220,00", x: 200 }, { text: "2.389,77", x: 280 }]),
      ...row(60, [{ text: "5560", x: 10 }, { text: "Horas Extras - 50%", x: 60 }, { text: "8,00", x: 200 }, { text: "155,91", x: 280 }]),
      ...row(80, [{ text: "0998", x: 10 }, { text: "INSS", x: 60 }, { text: "262,87", x: 280 }]),
      ...row(120, [{ text: "Base INSS", x: 60 }, { text: "2.545,68", x: 280 }]),
      ...row(140, [{ text: "Total Vencimentos", x: 60 }, { text: "2.545,68", x: 280 }]),
      ...row(160, [{ text: "Valor Líquido", x: 60 }, { text: "2.282,81", x: 280 }]),
    ];
    const value = extractHolerite([items]);
    const page = value.pages[0];
    expect(page.year).toBe("2020");
    expect(page.month).toBe("01");
    expect(page.fields).toEqual([
      { code: "0010", label: "Salário Base", reference: "220,00", value: "2.389,77", tipo: "provento" },
      { code: "5560", label: "Horas Extras - 50%", reference: "8,00", value: "155,91", tipo: "provento" },
      { code: "0998", label: "INSS", reference: "", value: "262,87", tipo: "provento" },
    ]);
    expect(page.bases).toEqual([
      { label: "Base INSS", value: "2.545,68" },
      { label: "Total Vencimentos", value: "2.545,68" },
      { label: "Valor Líquido", value: "2.282,81" },
    ]);
  });

  it("keeps monetary values as strings in Brazilian format, never floats", () => {
    const items: TextItem[] = [
      { text: "01/2020", x: 10, y: 0, page: 1 },
      ...row(20, [{ text: "Cód.", x: 10 }, { text: "Descrição", x: 60 }, { text: "Valor", x: 280 }]),
      ...row(40, [{ text: "0010", x: 10 }, { text: "Salário Base", x: 60 }, { text: "2.389,77", x: 280 }]),
    ];
    const value = extractHolerite([items]);
    expect(value.pages[0].fields[0].value).toBe("2.389,77");
    expect(typeof value.pages[0].fields[0].value).toBe("string");
  });

  it("marks the competencia as '?' when it cannot find a mm/yyyy token", () => {
    const items: TextItem[] = [...row(40, [{ text: "0010", x: 10 }, { text: "Salário Base", x: 60 }, { text: "2.389,77", x: 280 }])];
    const value = extractHolerite([items]);
    expect(value.pages[0].year).toBe("?");
    expect(value.pages[0].month).toBe("?");
  });

  it("classifies each verba as provento or desconto by column position", () => {
    const items: TextItem[] = [
      { text: "Período", x: 10, y: 0, page: 1 },
      { text: "01/2020", x: 60, y: 0, page: 1 },
      ...row(20, [
        { text: "Cód.", x: 10 },
        { text: "Descrição", x: 60 },
        { text: "Proventos", x: 280 },
        { text: "Descontos", x: 400 },
      ]),
      ...row(40, [{ text: "0010", x: 10 }, { text: "Salário Base", x: 60 }, { text: "2.389,77", x: 280 }]),
      ...row(60, [{ text: "0998", x: 10 }, { text: "INSS", x: 60 }, { text: "262,87", x: 400 }]),
    ];
    const value = extractHolerite([items]);
    expect(value.pages[0].fields).toEqual([
      { code: "0010", label: "Salário Base", reference: "", value: "2.389,77", tipo: "provento" },
      { code: "0998", label: "INSS", reference: "", value: "262,87", tipo: "desconto" },
    ]);
  });

  it("splits a bases row that glues two values under one label", () => {
    const items: TextItem[] = [
      { text: "Período", x: 10, y: 0, page: 1 },
      { text: "01/2020", x: 60, y: 0, page: 1 },
      ...row(20, [{ text: "Cód.", x: 10 }, { text: "Descrição", x: 60 }, { text: "Valor", x: 280 }]),
      ...row(40, [{ text: "0010", x: 10 }, { text: "Salário Base", x: 60 }, { text: "2.389,77", x: 280 }]),
      ...row(80, [{ text: "Total", x: 60 }, { text: "2.389,77", x: 280 }, { text: "262,87", x: 400 }]),
    ];
    const value = extractHolerite([items]);
    expect(value.pages[0].bases).toEqual([
      { label: "Total (Proventos)", value: "2.389,77" },
      { label: "Total (Descontos)", value: "262,87" },
    ]);
  });

  it("marks a page with no recognizable data as empty rather than guessing", () => {
    const items: TextItem[] = [{ text: "01/2020", x: 10, y: 0, page: 1 }];
    const value = extractHolerite([items]);
    expect(value.pages[0].fields).toEqual([]);
    expect(value.pages[0].bases).toEqual([]);
  });

  it("does not mistake a 'Folha de Pagamento: MÊS' value for a ficha financeira 'Mês:' marker", () => {
    // Regression: the bare word "MÊS" (no colon) is a legitimate field value on
    // some single-competência templates (distinguishing a regular monthly run
    // from an "ACERTO" settlement run) and was previously matched by the ficha
    // financeira marker regex, causing the whole page to parse as empty.
    const items: TextItem[] = [
      { text: "Mês/Ano:", x: 10, y: 0, page: 1 },
      { text: "08/2018", x: 60, y: 0, page: 1 },
      { text: "Folha de Pagamento:", x: 100, y: 0, page: 1 },
      { text: "MÊS", x: 200, y: 0, page: 1 },
      ...row(40, [{ text: "010", x: 10 }, { text: "VENCIMENTO PADRAO-VP", x: 60 }, { text: "3.059,94", x: 280 }]),
    ];
    const value = extractHolerite([items]);
    expect(value.pages[0].year).toBe("2018");
    expect(value.pages[0].month).toBe("08");
    expect(value.pages[0].fields).toEqual([
      { code: "010", label: "VENCIMENTO PADRAO-VP", reference: "", value: "3.059,94", tipo: "provento" },
    ]);
  });

  it("detects a competência written as a Portuguese month name, tolerating a dropped leading letter from OCR", () => {
    const items: TextItem[] = [
      ...row(40, [{ text: "0010", x: 10 }, { text: "Salário Base", x: 60 }, { text: "953,36", x: 280 }]),
      { text: "UTUBRO/2019", x: 100, y: 80, page: 1 },
    ];
    const value = extractHolerite([items]);
    expect(value.pages[0].year).toBe("2019");
    expect(value.pages[0].month).toBe("10");
  });

  it("treats a total whose label lands one OCR row below its value as a base, never a desconto field", () => {
    // Regression: on some OCR'd scans a total's label (e.g. "Líquido a
    // Receber") splits off into its own row-band below the value, instead of
    // sharing a row with it. With no label in its own row, the value used to
    // fall through to the generic field parser and get classified as a
    // desconto by column position alone.
    const items: TextItem[] = [
      { text: "Período", x: 10, y: 0, page: 1 },
      { text: "01/2020", x: 60, y: 0, page: 1 },
      ...row(20, [
        { text: "Cód.", x: 10 },
        { text: "Descrição", x: 60 },
        { text: "Proventos", x: 280 },
        { text: "Descontos", x: 700 },
      ]),
      ...row(40, [{ text: "0010", x: 10 }, { text: "Salário Base", x: 60 }, { text: "2.389,77", x: 280 }]),
      ...row(60, [{ text: "?", x: 720 }, { text: "A", x: 760 }, { text: "2.015,61", x: 900 }]),
      ...row(68, [{ text: "LIQUIDO", x: 700 }, { text: "RECEBER", x: 800 }, { text: "?", x: 900 }]),
    ];
    const value = extractHolerite([items]);
    expect(value.pages[0].fields).toEqual([
      { code: "0010", label: "Salário Base", reference: "", value: "2.389,77", tipo: "provento" },
    ]);
    expect(value.pages[0].bases).toEqual([{ label: "LIQUIDO RECEBER", value: "2.015,61" }]);
  });

  it("still borrows the next row's label for a split total even after an earlier row already entered the bases section", () => {
    // Regression: once a row sets inBasesSection = true, every later value-only
    // row used to be swept straight into splitBasesRow using its OWN (possibly
    // noise-only) row text as the label, bypassing the next-row lookahead above
    // — e.g. a genuine "Total ... 211,43" a few rows above "Líquido a Receber"
    // put the parser in bases mode early, so by the time the split líquido
    // value ("?" "A" "2.015,61") was reached, it got labeled "? A" instead of
    // borrowing "LIQUIDO RECEBER" from the row right below it.
    const items: TextItem[] = [
      { text: "Período", x: 10, y: 0, page: 1 },
      { text: "01/2020", x: 60, y: 0, page: 1 },
      ...row(20, [{ text: "Cód.", x: 10 }, { text: "Descrição", x: 60 }, { text: "Valor", x: 280 }]),
      ...row(40, [{ text: "0010", x: 10 }, { text: "Salário Base", x: 60 }, { text: "2.389,77", x: 280 }]),
      ...row(60, [{ text: "Total", x: 60 }, { text: "2.389,77", x: 280 }]),
      ...row(80, [{ text: "?", x: 60 }, { text: "A", x: 100 }, { text: "2.015,61", x: 280 }]),
      ...row(88, [{ text: "LIQUIDO", x: 60 }, { text: "RECEBER", x: 160 }, { text: "?", x: 280 }]),
    ];
    const value = extractHolerite([items]);
    expect(value.pages[0].bases).toEqual([
      { label: "Total", value: "2.389,77" },
      { label: "LIQUIDO RECEBER", value: "2.015,61" },
    ]);
  });

  it("splits a page that prints the same dual-table holerite twice (via empresa / via funcionário) into two logical pages", () => {
    // Regression: the "Proventos"/"Descontos" split point must come from the
    // section-title pair's x-position (roughly centered over each table),
    // not from the "Descrição" column header's x-position (flush against
    // each table's own left edge) — using "Descrição" put the split line
    // inside the left table's own columns, gluing "SALARIO" (left) together
    // with "INSS MES" (right) into one row and losing the left table's
    // fields entirely.
    function copy(y0: number) {
      return [
        { text: "Proventos", x: 100, y: y0, page: 1 },
        { text: "Descontos", x: 900, y: y0, page: 1 },
        ...row(y0 + 20, [
          { text: "Descrição", x: 10 },
          { text: "Valor", x: 300 },
          { text: "Descrição", x: 700 },
          { text: "Valor", x: 1000 },
        ]),
        ...row(y0 + 40, [{ text: "SALARIO", x: 10 }, { text: "953,36", x: 300 }, { text: "INSS", x: 700 }, { text: "200,43", x: 1000 }]),
      ];
    }
    const items: TextItem[] = [...copy(0), ...copy(200)];
    const value = extractHolerite([items]);
    expect(value.pages).toHaveLength(2);
    for (const page of value.pages) {
      expect(page.fields).toEqual([
        { code: "", label: "SALARIO", reference: "", value: "953,36", tipo: "provento" },
        { code: "", label: "INSS", reference: "", value: "200,43", tipo: "desconto" },
      ]);
    }
  });
});
