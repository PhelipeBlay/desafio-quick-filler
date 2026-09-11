import Anthropic from "@anthropic-ai/sdk";
import type { Tipo, DocumentValue } from "@quick-filler/shared";
import { CARTAO_PONTO_JSON_SCHEMA, HOLERITE_JSON_SCHEMA } from "./aiSchemas.js";
import { renderPages, promptFor, AiUnavailableError } from "./aiShared.js";
import { logEvent } from "../logger.js";

export { AiUnavailableError };

export async function extractWithAI(tipo: Tipo, pdfPath: string): Promise<DocumentValue> {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) throw new AiUnavailableError("ANTHROPIC_API_KEY não configurada");

  const images = await renderPages(pdfPath);
  const client = new Anthropic({ apiKey });
  const schema = tipo === "cartao-ponto" ? CARTAO_PONTO_JSON_SCHEMA : HOLERITE_JSON_SCHEMA;
  const prompt = promptFor(tipo);

  const stream = client.messages.stream({
    model: "claude-opus-5",
    max_tokens: 32000,
    output_config: { effort: "medium", format: { type: "json_schema", schema } },
    messages: [
      {
        role: "user",
        content: [
          ...images.map((img) => ({
            type: "image" as const,
            source: { type: "base64" as const, media_type: "image/png" as const, data: img.toString("base64") },
          })),
          { type: "text" as const, text: prompt },
        ],
      },
    ],
  });
  const response = await stream.finalMessage();

  if (response.stop_reason === "refusal") {
    throw new AiUnavailableError("modelo recusou a transcrição");
  }
  if (response.stop_reason === "max_tokens") {
    throw new AiUnavailableError("resposta da IA truncada por limite de tokens");
  }

  const textBlock = response.content.find((b): b is Anthropic.TextBlock => b.type === "text");
  if (!textBlock) throw new AiUnavailableError("resposta da IA sem conteúdo de texto");

  const value = JSON.parse(textBlock.text) as DocumentValue;
  if (!Array.isArray((value as { pages?: unknown }).pages)) {
    throw new AiUnavailableError("resposta da IA fora do formato esperado");
  }

  logEvent("ia_extracao_concluida", { tipo, provedor: "anthropic", paginas: images.length });
  return value;
}
