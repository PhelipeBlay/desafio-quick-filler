import { describe, it, expect } from "vitest";
import { parseDate, isOddPunches, isDateNonSequential, isEmptyPage, isMonthNonSequential } from "../warnings.js";
import type { CartaoPontoDay, HoleritePage } from "../types.js";

describe("parseDate", () => {
  it("parses a valid date", () => {
    expect(parseDate("21/05/2019")).toEqual(new Date(2019, 4, 21));
  });
  it("rejects an impossible day", () => {
    expect(parseDate("38/07/2019")).toBeNull();
  });
  it("rejects an impossible month", () => {
    expect(parseDate("10/13/2019")).toBeNull();
  });
  it("rejects unreadable characters", () => {
    expect(parseDate("2?/05/2019")).toBeNull();
  });
});

describe("isOddPunches", () => {
  it("flags an odd number of punches", () => {
    const day: CartaoPontoDay = { date_raw: "21/05/2019", punches: [{ kind: "IN", time_raw: "08:00", time_hhmm: "08:00" }] };
    expect(isOddPunches(day)).toBe(true);
  });
  it("does not flag an even number of punches", () => {
    const day: CartaoPontoDay = {
      date_raw: "21/05/2019",
      punches: [
        { kind: "IN", time_raw: "08:00", time_hhmm: "08:00" },
        { kind: "OUT", time_raw: "18:00", time_hhmm: "18:00" },
      ],
    };
    expect(isOddPunches(day)).toBe(false);
  });
});

describe("isDateNonSequential", () => {
  it("does not flag the first row", () => {
    const days: CartaoPontoDay[] = [{ date_raw: "21/05/2019", punches: [] }];
    expect(isDateNonSequential(days, 0)).toBe(false);
  });
  it("flags a date that goes backwards", () => {
    const days: CartaoPontoDay[] = [
      { date_raw: "22/05/2019", punches: [] },
      { date_raw: "21/05/2019", punches: [] },
    ];
    expect(isDateNonSequential(days, 1)).toBe(true);
  });
  it("does not flag an increasing date", () => {
    const days: CartaoPontoDay[] = [
      { date_raw: "21/05/2019", punches: [] },
      { date_raw: "22/05/2019", punches: [] },
    ];
    expect(isDateNonSequential(days, 1)).toBe(false);
  });
  it("does not flag when the date is unreadable (nothing to compare)", () => {
    const days: CartaoPontoDay[] = [
      { date_raw: "21/05/2019", punches: [] },
      { date_raw: "2?/05/2019", punches: [] },
    ];
    expect(isDateNonSequential(days, 1)).toBe(false);
  });
});

describe("isEmptyPage", () => {
  it("flags a page with no fields and no bases", () => {
    const page: HoleritePage = { page: 1, year: "2020", month: "01", fields: [], bases: [] };
    expect(isEmptyPage(page)).toBe(true);
  });
  it("does not flag a page with fields", () => {
    const page: HoleritePage = {
      page: 1,
      year: "2020",
      month: "01",
      fields: [{ code: "0010", label: "Salário Base", reference: "", value: "2.000,00", tipo: "provento" }],
      bases: [],
    };
    expect(isEmptyPage(page)).toBe(false);
  });
});

describe("isMonthNonSequential", () => {
  const page = (month: string, year: string): HoleritePage => ({ page: 1, year, month, fields: [], bases: [] });

  it("does not flag the first page", () => {
    expect(isMonthNonSequential([page("01", "2020")], 0)).toBe(false);
  });
  it("treats december to january as consecutive", () => {
    const pages = [page("12", "2019"), page("01", "2020")];
    expect(isMonthNonSequential(pages, 1)).toBe(false);
  });
  it("flags a skipped month", () => {
    const pages = [page("01", "2020"), page("03", "2020")];
    expect(isMonthNonSequential(pages, 1)).toBe(true);
  });
  it("skips unreadable pages when finding the previous comparable page", () => {
    const pages = [page("01", "2020"), page("?", "?"), page("02", "2020")];
    expect(isMonthNonSequential(pages, 2)).toBe(false);
  });
});
