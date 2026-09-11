import { describe, it, expect } from "vitest";
import { parseHocr } from "../pdf/ocr.js";

function word(
  id: string,
  left: number,
  top: number,
  right: number,
  bottom: number,
  wconf: number,
  chars: Array<[string, number]>
): string {
  const cinfos = chars
    .map(([ch, conf]) => `       <span class='ocrx_cinfo' title='x_bboxes ${left} ${top} ${right} ${bottom}; x_conf ${conf}'>${ch}</span>`)
    .join("\n");
  return `      <span class='ocrx_word' id='${id}' title='bbox ${left} ${top} ${right} ${bottom}; x_wconf ${wconf}'>\n${cinfos}\n      </span>`;
}

const SAMPLE_HOCR = [
  "<div class='ocr_page'>",
  " <span class='ocr_line' title=\"bbox 0 0 0 0\">",
  word("word_1", 10, 20, 90, 35, 96, [
    ["2", 95],
    ["1", 96],
    ["/", 97],
    ["0", 98],
    ["5", 99],
    ["/", 97],
    ["2", 98],
    ["0", 99],
    ["1", 98],
    ["9", 97],
  ]),
  word("word_2", 150, 20, 190, 35, 90, [
    ["0", 92],
    ["8", 91],
    [":", 93],
    ["2", 90],
    ["5", 91],
  ]),
  // Good word confidence overall, but one blurred digit (the "0?:25" case
  // from the challenge spec): the word is trusted, only that char is "?".
  word("word_3", 220, 20, 260, 35, 72, [
    ["1", 95],
    ["8", 12],
    [":", 93],
    ["2", 96],
    ["5", 90],
  ]),
  // Low word confidence: the classifier is confident about each individual
  // glyph shape but the whole word is noise, so it must be fully "?" —
  // trusting the high per-character confidences here would invent text.
  word("word_4", 300, 20, 340, 35, 18, [
    ["E", 91],
    ["S", 88],
  ]),
  " </span>",
  "</div>",
].join("\n");

describe("parseHocr", () => {
  it("converts confident characters into text items", () => {
    const items = parseHocr(SAMPLE_HOCR, 1);
    expect(items[0]).toEqual({ text: "21/05/2019", x: 10, y: 20, page: 1 });
  });

  it("keeps a fully confident word untouched", () => {
    const items = parseHocr(SAMPLE_HOCR, 1);
    const word2 = items.find((i) => i.x === 150);
    expect(word2?.text).toBe("08:25");
  });

  it("replaces only the individual low-confidence character with '?' when the word overall is trusted", () => {
    const items = parseHocr(SAMPLE_HOCR, 1);
    const word3 = items.find((i) => i.x === 220);
    expect(word3?.text).toBe("1?:25");
  });

  it("blanks the whole word when word-level confidence is low, even if each glyph looks confident on its own", () => {
    const items = parseHocr(SAMPLE_HOCR, 1);
    const word4 = items.find((i) => i.x === 300);
    expect(word4?.text).toBe("??");
  });

  it("reports only fully word-level-unreadable words as retry candidates, with their full bbox", () => {
    const lowConfWords: { left: number; top: number; right: number; bottom: number; index: number }[] = [];
    parseHocr(SAMPLE_HOCR, 1, (w) => lowConfWords.push(w));
    expect(lowConfWords).toEqual([{ left: 300, top: 20, right: 340, bottom: 35, index: 3 }]);
  });
});
