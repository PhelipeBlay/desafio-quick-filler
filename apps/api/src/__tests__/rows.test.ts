import { describe, it, expect } from "vitest";
import { clusterRows, mergeCharacterRuns, type TextItem } from "../pdf/rows.js";

describe("clusterRows", () => {
  it("groups items with close y into the same row, sorted left to right", () => {
    const items: TextItem[] = [
      { text: "08:25", x: 150, y: 100, page: 1 },
      { text: "21/05/2019", x: 10, y: 102, page: 1 },
      { text: "18:25", x: 220, y: 99, page: 1 },
      { text: "22/05/2019", x: 10, y: 140, page: 1 },
    ];
    const rows = clusterRows(items, 4);
    expect(rows).toHaveLength(2);
    expect(rows[0].items.map((i) => i.text)).toEqual(["21/05/2019", "08:25", "18:25"]);
    expect(rows[1].items.map((i) => i.text)).toEqual(["22/05/2019"]);
  });

  it("keeps rows separate when y differs by more than the tolerance", () => {
    const items: TextItem[] = [
      { text: "A", x: 0, y: 0, page: 1 },
      { text: "B", x: 0, y: 50, page: 1 },
    ];
    expect(clusterRows(items, 4)).toHaveLength(2);
  });

  it("returns rows sorted top to bottom", () => {
    const items: TextItem[] = [
      { text: "later", x: 0, y: 200, page: 1 },
      { text: "earlier", x: 0, y: 10, page: 1 },
    ];
    const rows = clusterRows(items, 4);
    expect(rows[0].items[0].text).toBe("earlier");
    expect(rows[1].items[0].text).toBe("later");
  });
});

describe("mergeCharacterRuns", () => {
  it("merges adjacent single-character items into words when a page is glyph-level", () => {
    const items: TextItem[] = [
      { text: "A", x: 0, y: 0, page: 1 },
      { text: "B", x: 7, y: 0, page: 1 },
      { text: "C", x: 27, y: 0, page: 1 },
      { text: "D", x: 34, y: 0, page: 1 },
    ];
    const merged = mergeCharacterRuns(items);
    expect(merged.map((i) => i.text)).toEqual(["AB", "CD"]);
  });

  it("leaves normal word-level items untouched", () => {
    const items: TextItem[] = [
      { text: "a", x: 0, y: 0, page: 1 },
      { text: "b", x: 7, y: 0, page: 1 },
      { text: "Salário Base", x: 20, y: 0, page: 1 },
      { text: "2.389,77", x: 200, y: 0, page: 1 },
      { text: "220,00", x: 100, y: 0, page: 1 },
    ];
    expect(mergeCharacterRuns(items)).toEqual(items);
  });

  it("returns an empty array unchanged", () => {
    expect(mergeCharacterRuns([])).toEqual([]);
  });
});
