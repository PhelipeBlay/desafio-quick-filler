export interface TextItem {
  text: string;
  x: number;
  y: number;
  page: number;
}

export interface Row {
  y: number;
  items: TextItem[];
}

// Convention: y increases downward (top of page = smallest y) for every
// producer of TextItem, whether from the embedded text layer or from OCR,
// so this function never needs to know which source a page came from.
export function clusterRows(items: TextItem[], yTolerance = 4): Row[] {
  const sorted = [...items].sort((a, b) => a.y - b.y || a.x - b.x);
  const rows: Row[] = [];
  for (const item of sorted) {
    const last = rows[rows.length - 1];
    if (last && Math.abs(item.y - last.y) <= yTolerance) {
      last.items.push(item);
      last.y = (last.y * (last.items.length - 1) + item.y) / last.items.length;
    } else {
      rows.push({ y: item.y, items: [item] });
    }
  }
  for (const row of rows) row.items.sort((a, b) => a.x - b.x);
  return rows;
}

// Some PDF generators emit one text item per glyph instead of per word/run
// (observed on real payroll examples). When that happens, no regex ever
// matches a whole date/value token. Detect that shape (page is overwhelmingly
// single-character items) and merge adjacent same-row glyphs back into words,
// using each word's own run of intra-glyph gaps to decide where the next gap
// is "too big" (i.e. a real space) rather than a fixed pixel threshold, since
// gap size scales with font size.
const SINGLE_CHAR_PAGE_RATIO = 0.8;
const GAP_GROWTH_FACTOR = 1.8;
const DEFAULT_GAP_THRESHOLD = 12;

export function mergeCharacterRuns(items: TextItem[]): TextItem[] {
  if (items.length === 0) return items;
  const singleCharCount = items.filter((i) => i.text.length === 1).length;
  if (singleCharCount / items.length < SINGLE_CHAR_PAGE_RATIO) return items;

  const rows = clusterRows(items);
  const merged: TextItem[] = [];
  for (const row of rows) {
    let word: TextItem | null = null;
    let prevX = 0;
    let prevGap = 0;
    for (const item of row.items) {
      if (!word) {
        word = { ...item };
        prevX = item.x;
        continue;
      }
      const gap = item.x - prevX;
      const threshold = prevGap > 0 ? prevGap * GAP_GROWTH_FACTOR : DEFAULT_GAP_THRESHOLD;
      if (gap <= threshold) {
        word.text += item.text;
      } else {
        merged.push(word);
        word = { ...item };
      }
      prevGap = gap;
      prevX = item.x;
    }
    if (word) merged.push(word);
  }
  return merged;
}
