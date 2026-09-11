import { describe, it, expect } from "vitest";
import { extractCartaoPonto } from "../extractors/cartaoPonto.js";
import type { TextItem } from "../pdf/rows.js";

describe("extractCartaoPonto", () => {
  it("pairs punches IN/OUT left to right and preserves document order", () => {
    const page1: TextItem[] = [
      { text: "Data", x: 10, y: 0, page: 1 },
      { text: "Batidas", x: 150, y: 0, page: 1 },
      { text: "21/05/2019", x: 10, y: 20, page: 1 },
      { text: "08:25", x: 150, y: 20, page: 1 },
      { text: "18:25", x: 220, y: 20, page: 1 },
      { text: "25/05/2019", x: 10, y: 40, page: 1 },
    ];
    const value = extractCartaoPonto([page1]);
    expect(value.pages).toHaveLength(1);
    expect(value.pages[0].page).toBe(1);
    expect(value.pages[0].days).toEqual([
      {
        date_raw: "21/05/2019",
        punches: [
          { kind: "IN", time_raw: "08:25", time_hhmm: "08:25" },
          { kind: "OUT", time_raw: "18:25", time_hhmm: "18:25" },
        ],
      },
      { date_raw: "25/05/2019", punches: [] },
    ]);
  });

  it("keeps an odd number of punches instead of dropping or inventing one", () => {
    const page1: TextItem[] = [{ text: "01/06/2019", x: 10, y: 0, page: 1 }, { text: "08:00", x: 150, y: 0, page: 1 }];
    const value = extractCartaoPonto([page1]);
    expect(value.pages[0].days[0].punches).toHaveLength(1);
    expect(value.pages[0].days[0].punches[0].kind).toBe("IN");
  });

  it("preserves unreadable characters as '?' in both raw and normalized time", () => {
    const page1: TextItem[] = [{ text: "21/05/2019", x: 10, y: 0, page: 1 }, { text: "0?:25", x: 150, y: 0, page: 1 }];
    const value = extractCartaoPonto([page1]);
    expect(value.pages[0].days[0].punches[0]).toEqual({ kind: "IN", time_raw: "0?:25", time_hhmm: "0?:25" });
  });

  it("zero-pads a single-digit hour when normalizing", () => {
    const page1: TextItem[] = [{ text: "21/05/2019", x: 10, y: 0, page: 1 }, { text: "8:25", x: 150, y: 0, page: 1 }];
    const value = extractCartaoPonto([page1]);
    expect(value.pages[0].days[0].punches[0].time_hhmm).toBe("08:25");
  });

  it("ignores rows with no recognizable date instead of inventing a day", () => {
    const page1: TextItem[] = [
      { text: "Total do mês", x: 10, y: 0, page: 1 },
      { text: "160:00", x: 150, y: 0, page: 1 },
      { text: "21/05/2019", x: 10, y: 20, page: 1 },
    ];
    const value = extractCartaoPonto([page1]);
    expect(value.pages[0].days).toHaveLength(1);
  });

  it("builds date_raw from a leading day number plus a page-level Mês/Ano header", () => {
    const page1: TextItem[] = [
      { text: "Mês/Ano:", x: 10, y: 0, page: 1 },
      { text: "05/2010", x: 100, y: 0, page: 1 },
      { text: "Dia", x: 10, y: 20, page: 1 },
      { text: "Semana", x: 60, y: 20, page: 1 },
      { text: "Entrada", x: 110, y: 20, page: 1 },
      { text: "Saida", x: 160, y: 20, page: 1 },
      { text: "1", x: 10, y: 40, page: 1 },
      { text: "SEG", x: 60, y: 40, page: 1 },
      { text: "08:00", x: 110, y: 40, page: 1 },
      { text: "18:00", x: 160, y: 40, page: 1 },
    ];
    const value = extractCartaoPonto([page1]);
    expect(value.pages[0].days).toEqual([
      {
        date_raw: "01/05/2010 (SEG)",
        punches: [
          { kind: "IN", time_raw: "08:00", time_hhmm: "08:00" },
          { kind: "OUT", time_raw: "18:00", time_hhmm: "18:00" },
        ],
      },
    ]);
  });

  it("reads a single-digit month with spaces around the slash (e.g. 'Mes/Ano : 7 / 2012')", () => {
    const page1: TextItem[] = [
      { text: "Mes/Ano", x: 10, y: 0, page: 1 },
      { text: ":", x: 60, y: 0, page: 1 },
      { text: "7 / 2012", x: 70, y: 0, page: 1 },
      { text: "1", x: 10, y: 20, page: 1 },
      { text: "- DOM", x: 30, y: 20, page: 1 },
      { text: "08:00", x: 110, y: 20, page: 1 },
    ];
    const value = extractCartaoPonto([page1]);
    expect(value.pages[0].days[0].date_raw).toBe("01/07/2012 (DOM)");
  });

  it("reads month/year when the glyph merge glues the label's colon onto the value (e.g. 'Mes/Ano' + ': 10 / 2012')", () => {
    const page1: TextItem[] = [
      { text: "Mes/Ano", x: 10, y: 0, page: 1 },
      { text: ": 10 / 2012", x: 60, y: 0, page: 1 },
      { text: "1", x: 10, y: 20, page: 1 },
      { text: "- SEG", x: 30, y: 20, page: 1 },
      { text: "08:00", x: 110, y: 20, page: 1 },
    ];
    const value = extractCartaoPonto([page1]);
    expect(value.pages[0].days[0].date_raw).toBe("01/10/2012 (SEG)");
  });

  it("ignores an unrelated N/NNNN-shaped token that isn't near a Mês/Ano label", () => {
    const page1: TextItem[] = [
      { text: "Ref:", x: 10, y: 0, page: 1 },
      { text: "3/2024", x: 60, y: 0, page: 1 },
      { text: "1", x: 10, y: 20, page: 1 },
      { text: "08:00", x: 110, y: 20, page: 1 },
    ];
    const value = extractCartaoPonto([page1]);
    expect(value.pages[0].days[0].date_raw).toBe("01/??/????");
  });

  it("masks an impossible day or month (e.g. 38/07, month 13) instead of trusting it as a real date", () => {
    const page1: TextItem[] = [
      { text: "38/07/2024", x: 10, y: 0, page: 1 },
      { text: "08:00", x: 110, y: 0, page: 1 },
      { text: "05/13/2024", x: 10, y: 20, page: 1 },
      { text: "08:00", x: 110, y: 20, page: 1 },
    ];
    const value = extractCartaoPonto([page1]);
    expect(value.pages[0].days[0].date_raw).toBe("??/07/2024");
    expect(value.pages[0].days[1].date_raw).toBe("05/??/2024");
  });

  it("falls back to '?' month/year when no header is found for a day-number row", () => {
    const page1: TextItem[] = [{ text: "3", x: 10, y: 0, page: 1 }, { text: "08:00", x: 110, y: 0, page: 1 }];
    const value = extractCartaoPonto([page1]);
    expect(value.pages[0].days[0].date_raw).toBe("03/??/????");
  });

  it("excludes the 'Jornada' (scheduled shift) and 'Qtde' (occurrence duration) columns from punches, and merges a continuation row with no day anchor into the same day", () => {
    // Mirrors time-card-01.pdf's real layout: day 2 prints Jornada=08:00 (not
    // a punch), Entrada/Saida=09:03/14:05, then "HE-BCO DE HORAS 00:13" (an
    // occurrence + duration, not a punch) on the anchor row, and a second
    // Entrada/Saida pair plus another occurrence+duration on the row below,
    // with no day number of its own.
    const header: TextItem[] = [
      { text: "Dia", x: 10, y: 0, page: 1 },
      { text: "Semana", x: 30, y: 0, page: 1 },
      { text: "Jornada", x: 70, y: 0, page: 1 },
      { text: "Entrada", x: 110, y: 0, page: 1 },
      { text: "Saida", x: 150, y: 0, page: 1 },
      { text: "Ocorrencia", x: 190, y: 0, page: 1 },
      { text: "Qtde", x: 260, y: 0, page: 1 },
    ];
    const page1: TextItem[] = [
      ...header,
      { text: "2", x: 10, y: 20, page: 1 },
      { text: "- SEG", x: 30, y: 20, page: 1 },
      { text: "08:00", x: 70, y: 20, page: 1 },
      { text: "09:03", x: 110, y: 20, page: 1 },
      { text: "14:05", x: 150, y: 20, page: 1 },
      { text: "HE-BCO DE HORAS", x: 190, y: 20, page: 1 },
      { text: "00:13", x: 260, y: 20, page: 1 },
      { text: "15:12", x: 110, y: 40, page: 1 },
      { text: "18:36", x: 150, y: 40, page: 1 },
      { text: "HE-REMUNERADA", x: 190, y: 40, page: 1 },
      { text: "00:13", x: 260, y: 40, page: 1 },
    ];
    const value = extractCartaoPonto([page1]);
    expect(value.pages[0].days).toHaveLength(1);
    expect(value.pages[0].days[0].punches).toEqual([
      { kind: "IN", time_raw: "09:03", time_hhmm: "09:03" },
      { kind: "OUT", time_raw: "14:05", time_hhmm: "14:05" },
      { kind: "IN", time_raw: "15:12", time_hhmm: "15:12" },
      { kind: "OUT", time_raw: "18:36", time_hhmm: "18:36" },
    ]);
  });

  it("masks a punch whose hour or minute is out of clock range instead of trusting it as a real time", () => {
    // "35:15" clears the HH:MM shape regex but no clock ever reads past
    // 23:59 — likely two adjacent digits fused by OCR noise, not a real
    // reading. Presenting it as-is would itself be inventing a value.
    const header: TextItem[] = [
      { text: "Dia", x: 10, y: 0, page: 1 },
      { text: "Entrada", x: 110, y: 0, page: 1 },
      { text: "Saida", x: 150, y: 0, page: 1 },
    ];
    const page1: TextItem[] = [
      ...header,
      { text: "1", x: 10, y: 20, page: 1 },
      { text: "35:15", x: 110, y: 20, page: 1 },
      { text: "10:75", x: 150, y: 20, page: 1 },
    ];
    const value = extractCartaoPonto([page1]);
    expect(value.pages[0].days[0].punches).toEqual([
      { kind: "IN", time_raw: "??:??", time_hhmm: "??:??" },
      { kind: "OUT", time_raw: "??:??", time_hhmm: "??:??" },
    ]);
  });

  it("trusts an already-partially-masked punch time without second-guessing the illegible character", () => {
    const header: TextItem[] = [
      { text: "Dia", x: 10, y: 0, page: 1 },
      { text: "Entrada", x: 110, y: 0, page: 1 },
    ];
    const page1: TextItem[] = [...header, { text: "1", x: 10, y: 20, page: 1 }, { text: "0?:25", x: 110, y: 20, page: 1 }];
    const value = extractCartaoPonto([page1]);
    expect(value.pages[0].days[0].punches).toEqual([{ kind: "IN", time_raw: "0?:25", time_hhmm: "0?:25" }]);
  });

  it("keeps the occurrence description + duration (banco de horas, hora extra) as informational text, never as a punch", () => {
    const header: TextItem[] = [
      { text: "Dia", x: 10, y: 0, page: 1 },
      { text: "Semana", x: 30, y: 0, page: 1 },
      { text: "Jornada", x: 70, y: 0, page: 1 },
      { text: "Entrada", x: 110, y: 0, page: 1 },
      { text: "Saida", x: 150, y: 0, page: 1 },
      { text: "Ocorrencia", x: 190, y: 0, page: 1 },
      { text: "Qtde", x: 260, y: 0, page: 1 },
    ];
    const page1: TextItem[] = [
      ...header,
      { text: "2", x: 10, y: 20, page: 1 },
      { text: "- SEG", x: 30, y: 20, page: 1 },
      { text: "08:00", x: 70, y: 20, page: 1 },
      { text: "09:03", x: 110, y: 20, page: 1 },
      { text: "14:05", x: 150, y: 20, page: 1 },
      { text: "HE-BCO DE HORAS", x: 190, y: 20, page: 1 },
      { text: "00:13", x: 260, y: 20, page: 1 },
      { text: "15:12", x: 110, y: 40, page: 1 },
      { text: "18:36", x: 150, y: 40, page: 1 },
      { text: "HE-REMUNERADA", x: 190, y: 40, page: 1 },
      { text: "00:13", x: 260, y: 40, page: 1 },
    ];
    const value = extractCartaoPonto([page1]);
    expect(value.pages[0].days[0].ocorrencias).toBe("HE-BCO DE HORAS: 00:13 · HE-REMUNERADA: 00:13");
    expect(value.pages[0].days[0].punches.every((p) => p.time_raw !== "00:13")).toBe(true);
  });

  it("leaves ocorrencias undefined for a day with no occurrence column content", () => {
    const header: TextItem[] = [
      { text: "Dia", x: 10, y: 0, page: 1 },
      { text: "Entrada", x: 110, y: 0, page: 1 },
      { text: "Saida", x: 150, y: 0, page: 1 },
    ];
    const page1: TextItem[] = [...header, { text: "4", x: 10, y: 20, page: 1 }, { text: "09:34", x: 110, y: 20, page: 1 }, { text: "13:35", x: 150, y: 20, page: 1 }];
    const value = extractCartaoPonto([page1]);
    expect(value.pages[0].days[0].ocorrencias).toBeUndefined();
  });

  it("merges two anchor rows that repeat the same day number instead of duplicating the day", () => {
    const header: TextItem[] = [
      { text: "Dia", x: 10, y: 0, page: 1 },
      { text: "Entrada", x: 110, y: 0, page: 1 },
      { text: "Saida", x: 150, y: 0, page: 1 },
      { text: "Qtde", x: 260, y: 0, page: 1 },
    ];
    const page1: TextItem[] = [
      ...header,
      { text: "27", x: 10, y: 20, page: 1 },
      { text: "09:16", x: 110, y: 20, page: 1 },
      { text: "14:46", x: 150, y: 20, page: 1 },
      { text: "00:05", x: 260, y: 20, page: 1 },
      { text: "27", x: 10, y: 40, page: 1 },
      { text: "15:51", x: 110, y: 40, page: 1 },
      { text: "18:32", x: 150, y: 40, page: 1 },
      { text: "00:06", x: 260, y: 40, page: 1 },
    ];
    const value = extractCartaoPonto([page1]);
    expect(value.pages[0].days).toHaveLength(1);
    expect(value.pages[0].days[0].punches.map((p) => p.time_raw)).toEqual(["09:16", "14:46", "15:51", "18:32"]);
  });

  it("does not treat an unrelated trailing row as a punch continuation even with a column layout detected", () => {
    const header: TextItem[] = [
      { text: "Dia", x: 10, y: 0, page: 1 },
      { text: "Entrada", x: 110, y: 0, page: 1 },
      { text: "Saida", x: 150, y: 0, page: 1 },
      { text: "Qtde", x: 260, y: 0, page: 1 },
    ];
    const page1: TextItem[] = [
      ...header,
      { text: "1", x: 10, y: 20, page: 1 },
      { text: "09:00", x: 110, y: 20, page: 1 },
      { text: "18:00", x: 150, y: 20, page: 1 },
      // Footer-style row far to the right of every known column, with an
      // embedded HH:MM-shaped substring (e.g. a signature timestamp).
      { text: "Assinado em 12/03/2018 08:34:23", x: 600, y: 40, page: 1 },
    ];
    const value = extractCartaoPonto([page1]);
    expect(value.pages[0].days).toHaveLength(1);
    expect(value.pages[0].days[0].punches).toHaveLength(2);
  });

  it("does not create a phantom empty day from a stray OCR '?' that isn't actually in the Dia column", () => {
    // Mirrors a real time-card-02.pdf row: a lone "?" glyph (OCR noise, not
    // a real day-column entry) sitting near the Entrada column, between two
    // real consecutive days.
    const header: TextItem[] = [
      { text: "Dia", x: 10, y: 0, page: 1 },
      { text: "Entrada", x: 110, y: 0, page: 1 },
      { text: "Saida", x: 150, y: 0, page: 1 },
    ];
    const page1: TextItem[] = [
      ...header,
      { text: "18", x: 10, y: 20, page: 1 },
      { text: "09:00", x: 110, y: 20, page: 1 },
      { text: "18:00", x: 150, y: 20, page: 1 },
      { text: "?", x: 95, y: 40, page: 1 },
      { text: "19", x: 10, y: 60, page: 1 },
      { text: "09:00", x: 110, y: 60, page: 1 },
      { text: "18:00", x: 150, y: 60, page: 1 },
    ];
    const value = extractCartaoPonto([page1]);
    expect(value.pages[0].days.map((d) => d.date_raw)).toEqual(["18/??/????", "19/??/????"]);
  });

  it("still recognizes a single-digit day even when it lands almost exactly between the Dia and Semana header x's", () => {
    // Real documents can render a single-digit day glyph closer to the
    // midpoint between Dia and Semana than to Dia itself (narrower glyph,
    // different padding than double-digit days) — must not be rejected as
    // "not really in the Dia column".
    const header: TextItem[] = [
      { text: "Dia", x: 10, y: 0, page: 1 },
      { text: "Semana", x: 30, y: 0, page: 1 },
      { text: "Entrada", x: 110, y: 0, page: 1 },
      { text: "Saida", x: 150, y: 0, page: 1 },
    ];
    const page1: TextItem[] = [
      ...header,
      { text: "5", x: 20.1, y: 20, page: 1 }, // fractionally closer to "Semana"@30 than "Dia"@10
      { text: "- QUI", x: 40, y: 20, page: 1 },
      { text: "09:00", x: 110, y: 20, page: 1 },
      { text: "18:00", x: 150, y: 20, page: 1 },
    ];
    const value = extractCartaoPonto([page1]);
    expect(value.pages[0].days).toHaveLength(1);
    expect(value.pages[0].days[0].punches).toHaveLength(2);
  });

  it("extracts a time embedded in a token with trailing OCR noise", () => {
    const page1: TextItem[] = [{ text: "21/05/2019", x: 10, y: 0, page: 1 }, { text: "07:00d", x: 150, y: 0, page: 1 }];
    const value = extractCartaoPonto([page1]);
    expect(value.pages[0].days[0].punches[0]).toEqual({ kind: "IN", time_raw: "07:00", time_hhmm: "07:00" });
  });

  it("captures the page-level totals footer (horas normais/extras, folgas) separately from the days", () => {
    const page1: TextItem[] = [
      { text: "21/05/2019", x: 10, y: 0, page: 1 },
      { text: "08:00", x: 150, y: 0, page: 1 },
      { text: "Total", x: 10, y: 100, page: 1 },
      { text: "de", x: 40, y: 100, page: 1 },
      { text: "horas", x: 60, y: 100, page: 1 },
      { text: "normais", x: 90, y: 100, page: 1 },
      { text: "prestadas", x: 130, y: 100, page: 1 },
      { text: "66,0", x: 180, y: 100, page: 1 },
      { text: "Total", x: 10, y: 120, page: 1 },
      { text: "de", x: 40, y: 120, page: 1 },
      { text: "horas", x: 60, y: 120, page: 1 },
      { text: "extras", x: 90, y: 120, page: 1 },
      { text: "diurnas", x: 130, y: 120, page: 1 },
      { text: "prestadas", x: 170, y: 120, page: 1 },
      { text: "17,6", x: 220, y: 120, page: 1 },
      { text: "Folgas", x: 10, y: 140, page: 1 },
      { text: "geradas", x: 50, y: 140, page: 1 },
      { text: "0", x: 90, y: 140, page: 1 },
    ];
    const value = extractCartaoPonto([page1]);
    expect(value.pages[0].totais).toEqual([
      { label: "Total de horas normais prestadas", value: "66,0" },
      { label: "Total de horas extras diurnas prestadas", value: "17,6" },
      { label: "Folgas geradas", value: "0" },
    ]);
    // The footer must never leak into a day's punches.
    expect(value.pages[0].days[0].punches).toHaveLength(1);
  });

  it("leaves totais undefined for a page with no totals footer", () => {
    const page1: TextItem[] = [{ text: "21/05/2019", x: 10, y: 0, page: 1 }, { text: "08:00", x: 150, y: 0, page: 1 }];
    const value = extractCartaoPonto([page1]);
    expect(value.pages[0].totais).toBeUndefined();
  });

  it("excludes H.Ext/Atraso/Falta/Ad.Not/Abono column values from punches and surfaces them as ocorrencias, even without a recognizable Entrada/Saída header", () => {
    // Mirrors time-card-03.pdf: its Entrada/Saída headers are OCR'd too
    // badly ("Sail", "Ent2", "?????") to trigger detectColumnLayout at all,
    // but H.Ext/Atraso/Falta/Ad.Not/Abono come through legibly and must
    // still be kept out of punches independently of that layout.
    const header: TextItem[] = [
      { text: "Data", x: 64, y: 0, page: 1 },
      { text: "H.Ext", x: 1752, y: 0, page: 1 },
      { text: "Atraso", x: 1902, y: 0, page: 1 },
      { text: "Falta", x: 2066, y: 0, page: 1 },
      { text: "Ad.Not", x: 2236, y: 0, page: 1 },
      { text: "Abono", x: 2389, y: 0, page: 1 },
    ];
    const page1: TextItem[] = [
      ...header,
      { text: "26/12/2019", x: 67, y: 20, page: 1 },
      { text: "QUI", x: 298, y: 20, page: 1 },
      { text: "14:59", x: 397, y: 20, page: 1 },
      { text: "19:00", x: 519, y: 20, page: 1 },
      { text: "20:00", x: 640, y: 20, page: 1 },
      { text: "23:00", x: 762, y: 20, page: 1 },
      { text: "01:00", x: 2245, y: 20, page: 1 }, // nearest Ad.Not (2236)
    ];
    const value = extractCartaoPonto([page1]);
    const day = value.pages[0].days[0];
    expect(day.punches.map((p) => p.time_raw)).toEqual(["14:59", "19:00", "20:00", "23:00"]);
    expect(day.ocorrencias).toBe("Ad.Not: 01:00");
  });

  it("merges a continuation row whose leading token is a bare weekday, recovering punches (and the weekday) split across two OCR rows", () => {
    // Mirrors time-card-03.pdf, where the date sometimes lands on its own
    // OCR row and the weekday + all four punches land on the row below —
    // without this, that day's punches were silently lost entirely.
    const page1: TextItem[] = [
      { text: "19/12/2019", x: 67, y: 0, page: 1 },
      { text: "QUI", x: 298, y: 20, page: 1 },
      { text: "07:00", x: 397, y: 20, page: 1 },
      { text: "12:00", x: 519, y: 20, page: 1 },
      { text: "13:00", x: 641, y: 20, page: 1 },
      { text: "16:59", x: 763, y: 20, page: 1 },
    ];
    const value = extractCartaoPonto([page1]);
    const day = value.pages[0].days[0];
    expect(day.date_raw).toBe("19/12/2019 (QUI)");
    expect(day.punches.map((p) => p.time_raw)).toEqual(["07:00", "12:00", "13:00", "16:59"]);
  });
});
