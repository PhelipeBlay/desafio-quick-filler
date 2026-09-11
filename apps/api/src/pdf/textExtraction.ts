import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import type { TextItem } from "./rows.js";

export async function extractTextLayer(pdfBuffer: Buffer): Promise<TextItem[][]> {
  const loadingTask = getDocument({ data: new Uint8Array(pdfBuffer) });
  const doc = await loadingTask.promise;
  const pages: TextItem[][] = [];
  for (let pageNum = 1; pageNum <= doc.numPages; pageNum++) {
    const page = await doc.getPage(pageNum);
    const content = await page.getTextContent();
    const items: TextItem[] = content.items
      .filter((it: any) => typeof it.str === "string" && it.str.trim().length > 0)
      .map((it: any) => ({
        text: it.str,
        x: it.transform[4],
        // pdf.js reports y in PDF space (origin bottom-left, increases upward);
        // negate so it matches the top-down convention every TextItem producer uses.
        y: -it.transform[5],
        page: pageNum,
      }));
    pages.push(items);
  }
  await doc.destroy();
  return pages;
}

// Some scanned pages carry a thin overlay of stamp/signature text (e.g. court
// e-filing systems) that isn't the document content itself — require a minimum
// item count, not just non-empty text, before trusting the page as text-bearing.
const MIN_ITEMS_FOR_TEXT_LAYER = 10;

export function pageHasTextLayer(items: TextItem[]): boolean {
  const joined = items.map((i) => i.text).join("").trim();
  return joined.length > 0 && items.length >= MIN_ITEMS_FOR_TEXT_LAYER;
}
