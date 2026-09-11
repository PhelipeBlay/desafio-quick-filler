import { readFile } from "node:fs/promises";
import type { Tipo, DocumentValue, Fonte } from "@quick-filler/shared";
import { extractTextLayer, pageHasTextLayer } from "../pdf/textExtraction.js";
import { ocrPage } from "../pdf/ocr.js";
import { extractCartaoPonto } from "./cartaoPonto.js";
import { extractHolerite } from "./holerite.js";
import { mergeCharacterRuns, type TextItem } from "../pdf/rows.js";
import { extractWithAI } from "./ai.js";
import { logEvent } from "../logger.js";

export interface ExtractionResult {
  value: DocumentValue;
  fonte: Fonte;
}

// Claude is used only if ANTHROPIC_API_KEY is configured; any failure
// (missing key, network error, rate limit, refusal, bad response) falls
// through to the regex-based extractor, so the app is always fully
// functional even with no AI configured.
async function extractWithAnyAI(tipo: Tipo, pdfPath: string): Promise<ExtractionResult | null> {
  if (process.env.ANTHROPIC_API_KEY) {
    try {
      return { value: await extractWithAI(tipo, pdfPath), fonte: "anthropic" };
    } catch (err) {
      logEvent("ia_extracao_falhou", { tipo, provedor: "anthropic", tipo_erro: err instanceof Error ? err.name : "desconhecido" });
    }
  }
  return null;
}

export async function extractDocument(tipo: Tipo, pdfPath: string): Promise<ExtractionResult> {
  const aiResult = await extractWithAnyAI(tipo, pdfPath);
  if (aiResult) return aiResult;
  return { value: await extractDeterministico(tipo, pdfPath), fonte: "deterministico" };
}

// Cartão de ponto punches/dates are always digits plus ":" "/" — this is a
// property of the document type, so the same whitelist applies to every
// card model/template, never a fixed layout or coordinates.
const CARTAO_PONTO_RETRY_WHITELIST = "0123456789:/,.-";

async function extractDeterministico(tipo: Tipo, pdfPath: string): Promise<DocumentValue> {
  const pdfBuffer = await readFile(pdfPath);
  const textLayerPages = await extractTextLayer(pdfBuffer);
  const pagesItems: TextItem[][] = [];
  const ocrOptions = tipo === "cartao-ponto" ? { retryWhitelist: CARTAO_PONTO_RETRY_WHITELIST } : {};

  for (let i = 0; i < textLayerPages.length; i++) {
    const pageItems = textLayerPages[i];
    if (pageHasTextLayer(pageItems)) {
      pagesItems.push(mergeCharacterRuns(pageItems));
    } else {
      logEvent("ocr_fallback_acionado", { pagina: i + 1 });
      pagesItems.push(await ocrPage(pdfPath, i + 1, ocrOptions));
    }
  }

  return tipo === "cartao-ponto" ? extractCartaoPonto(pagesItems) : extractHolerite(pagesItems);
}
