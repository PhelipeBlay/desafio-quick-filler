import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { readFile, readdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { TextItem } from "./rows.js";

const execFileAsync = promisify(execFile);
const WORD_CONF_THRESHOLD = 50;
const CHAR_CONF_THRESHOLD = 50;
const SOURCE_DPI = 300;
// Some card models print punches with a mechanical stamp font instead of a
// normal typeface; at 300dpi Tesseract's language model rejects the whole
// word (low x_wconf) even though the shape is legible to a human. Re-render
// just that word's own bbox straight from the source PDF at much higher DPI
// (instead of upscaling the already-rasterized 300dpi crop, which just
// enlarges the same blur) and give Tesseract another try in isolation. This
// is keyed entirely off bboxes Tesseract itself reports as low-confidence,
// never off fixed coordinates, so it applies to any page/template.
const RETRY_DPI = 1200;
const RETRY_SCALE = RETRY_DPI / SOURCE_DPI;
const RETRY_PADDING = 6; // px at 300dpi, margin around the word bbox so the crop doesn't clip strokes

interface LowConfWord {
  left: number;
  top: number;
  right: number;
  bottom: number;
  index: number;
}

export interface OcrPageOptions {
  // Restricts the *second* recovery attempt (only tried when the unrestricted
  // retry still comes back unreadable) to a known character set. This is a
  // property of the document type, not of any single file — e.g. cartão de
  // ponto punches/dates are always digits plus ":" "/" — so callers pass it
  // per tipo, never per filename.
  retryWhitelist?: string;
}

export async function ocrPage(pdfPath: string, pageNum: number, options: OcrPageOptions = {}): Promise<TextItem[]> {
  const dir = await mkdtemp(path.join(tmpdir(), "qf-ocr-"));
  try {
    const imagePrefix = path.join(dir, "page");
    await execFileAsync("pdftoppm", ["-r", String(SOURCE_DPI), "-png", "-f", String(pageNum), "-l", String(pageNum), pdfPath, imagePrefix]);
    const files = await readdir(dir);
    const imageFile = files.find((f) => f.endsWith(".png"));
    if (!imageFile) throw new Error(`OCR: nenhuma imagem gerada para a página ${pageNum}`);
    const hocrPrefix = path.join(dir, "ocr");
    // hocr_char_boxes makes Tesseract emit one ocrx_cinfo span per recognized
    // character, each with its own confidence (Tesseract's TSV output only
    // has word-level confidence) — this is what lets an illegible character
    // become "?" without blanking the rest of a correctly-read word.
    await execFileAsync("tesseract", [path.join(dir, imageFile), hocrPrefix, "-l", "por", "-c", "hocr_char_boxes=1", "hocr"]);
    const hocrContent = await readFile(`${hocrPrefix}.hocr`, "utf-8");
    const lowConfWords: LowConfWord[] = [];
    const items = parseHocr(hocrContent, pageNum, (word) => lowConfWords.push(word));
    if (lowConfWords.length > 0) {
      await recoverLowConfidenceWords(pdfPath, pageNum, dir, items, lowConfWords, options.retryWhitelist);
    }
    return items;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

// Each candidate is an independent pdftoppm+tesseract round trip (~1-2s);
// running them serially made a page with many low-confidence words (a
// heavily degraded scan) take minutes. They don't share state, so a bounded
// worker pool cuts wall-clock time roughly by RETRY_CONCURRENCY without
// changing what gets recovered.
const RETRY_CONCURRENCY = 8;

async function recoverLowConfidenceWords(
  pdfPath: string,
  pageNum: number,
  dir: string,
  items: TextItem[],
  candidates: LowConfWord[],
  retryWhitelist: string | undefined,
): Promise<void> {
  let next = 0;
  async function worker(): Promise<void> {
    while (next < candidates.length) {
      const candidate = candidates[next++];
      await recoverOneWord(pdfPath, pageNum, dir, items, candidate, retryWhitelist);
    }
  }
  await Promise.all(Array.from({ length: Math.min(RETRY_CONCURRENCY, candidates.length) }, worker));
}

async function recoverOneWord(
  pdfPath: string,
  pageNum: number,
  dir: string,
  items: TextItem[],
  candidate: LowConfWord,
  retryWhitelist: string | undefined,
): Promise<void> {
  const left = Math.max(0, candidate.left - RETRY_PADDING);
  const top = Math.max(0, candidate.top - RETRY_PADDING);
  const width = candidate.right - candidate.left + RETRY_PADDING * 2;
  const height = candidate.bottom - candidate.top + RETRY_PADDING * 2;
  if (width <= 0 || height <= 0) return;

  const cropX = Math.round(left * RETRY_SCALE);
  const cropY = Math.round(top * RETRY_SCALE);
  const cropW = Math.round(width * RETRY_SCALE);
  const cropH = Math.round(height * RETRY_SCALE);
  const cropPrefix = path.join(dir, `retry-${candidate.index}`);
  try {
    await execFileAsync("pdftoppm", [
      "-r", String(RETRY_DPI),
      "-x", String(cropX),
      "-y", String(cropY),
      "-W", String(cropW),
      "-H", String(cropH),
      "-png",
      "-f", String(pageNum),
      "-l", String(pageNum),
      pdfPath,
      cropPrefix,
    ]);
    // pdftoppm always suffixes a single -f/-l page with "-1", regardless of
    // the PDF's actual page number, so the crop's filename is deterministic.
    const cropImage = `retry-${candidate.index}-1.png`;

    // First try unrestricted — keeps this useful for non-numeric low-confidence
    // words. Only if that still comes back unreadable do we narrow the
    // character set, since a wrong whitelist can turn a legible word into
    // garbage.
    const plain = await ocrCrop(dir, cropImage, candidate.index, pageNum, "plain");
    if (plain) {
      items[candidate.index].text = plain;
      return;
    }
    if (retryWhitelist) {
      const restricted = await ocrCrop(dir, cropImage, candidate.index, pageNum, "wl", retryWhitelist);
      if (restricted) items[candidate.index].text = restricted;
    }
  } catch {
    // Best-effort recovery pass — any failure just keeps the original "?" placeholder.
  }
}

// psm 7 = treat the crop as a single text line, which is what an isolated
// word/cell crop always is.
async function ocrCrop(
  dir: string,
  cropImage: string,
  index: number,
  pageNum: number,
  tag: string,
  whitelist?: string,
): Promise<string | null> {
  const hocrPrefix = path.join(dir, `retry-${index}-${tag}`);
  const args = [path.join(dir, cropImage), hocrPrefix, "-l", "por", "--psm", "7"];
  if (whitelist) args.push("-c", `tessedit_char_whitelist=${whitelist}`);
  args.push("-c", "hocr_char_boxes=1", "hocr");
  await execFileAsync("tesseract", args);
  const hocr = await readFile(`${hocrPrefix}.hocr`, "utf-8");
  const recovered = parseHocr(hocr, pageNum);
  const best = recovered.find((item) => item.text.length > 0 && !item.text.includes("?"));
  return best ? best.text : null;
}

const WORD_OPEN_RE = /class='ocrx_word'[^>]*title='bbox (-?\d+) (-?\d+) (-?\d+) (-?\d+); x_wconf (\d+)'/;
const CINFO_RE = /class='ocrx_cinfo' title='x_bboxes[^']*x_conf ([\d.]+)'>(.*)<\/span>/;
const CLOSE_SPAN_RE = /^\s*<\/span>\s*$/;

// Tesseract's hOCR renderer emits one line per element (word open, each
// character span, word close), so this walks it as a small state machine
// instead of pulling in an XML parser dependency for one file format.
//
// Word confidence (x_wconf, language-model aware) and per-character
// confidence (x_conf, raw glyph-classifier confidence) are gated
// differently on purpose: a low word confidence means the classifier is
// reading a shape it isn't sure represents real text at all — in that
// regime the per-character confidences are useless (the classifier is
// often >90% "confident" about the wrong letter, e.g. reading a noise
// blob as "ES"), so the whole word is marked unreadable, same as the old
// word-level-only approach. Only once a word clears that bar do
// individual low-confidence characters inside it become "?" — this is
// the actual "0?:25" per-character case the challenge describes: a
// mostly legible word with one blurred digit, not a garbled region.
export function parseHocr(hocr: string, page: number, onLowConfWord?: (word: LowConfWord) => void): TextItem[] {
  const items: TextItem[] = [];
  let wordLeft: number | null = null;
  let wordTop: number | null = null;
  let wordRight: number | null = null;
  let wordBottom: number | null = null;
  let wordConf: number | null = null;
  let chars: string[] = [];

  for (const line of hocr.split("\n")) {
    const wordMatch = line.match(WORD_OPEN_RE);
    if (wordMatch) {
      wordLeft = Number(wordMatch[1]);
      wordTop = Number(wordMatch[2]);
      wordRight = Number(wordMatch[3]);
      wordBottom = Number(wordMatch[4]);
      wordConf = Number(wordMatch[5]);
      chars = [];
      continue;
    }
    if (wordLeft === null || wordTop === null || wordConf === null) continue;
    const cinfoMatch = line.match(CINFO_RE);
    if (cinfoMatch) {
      const charConf = Number(cinfoMatch[1]);
      const content = decodeHocrEntities(cinfoMatch[2]);
      const unreadable = wordConf < WORD_CONF_THRESHOLD || (charConf >= 0 && charConf < CHAR_CONF_THRESHOLD);
      chars.push(unreadable ? "?".repeat([...content].length) : content);
      continue;
    }
    if (CLOSE_SPAN_RE.test(line)) {
      const text = chars.join("");
      if (text.trim().length > 0) {
        items.push({ text, x: wordLeft, y: wordTop, page });
        if (wordConf < WORD_CONF_THRESHOLD && wordRight !== null && wordBottom !== null && onLowConfWord) {
          onLowConfWord({ left: wordLeft, top: wordTop, right: wordRight, bottom: wordBottom, index: items.length - 1 });
        }
      }
      wordLeft = null;
      wordTop = null;
      wordRight = null;
      wordBottom = null;
      wordConf = null;
      chars = [];
    }
  }
  return items;
}

function decodeHocrEntities(text: string): string {
  return text
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&");
}
