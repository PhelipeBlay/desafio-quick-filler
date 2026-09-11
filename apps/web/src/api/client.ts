import type { TranscricaoRecord } from "@quick-filler/shared";

const BASE = "/api";

export async function uploadDocumento(file: File, tipo: string): Promise<{ id: string }> {
  const form = new FormData();
  form.append("arquivo", file);
  form.append("tipo", tipo);
  const res = await fetch(`${BASE}/transcricoes`, { method: "POST", body: form });
  const body = await res.json();
  if (!res.ok) throw new Error(body.erro ?? "falha no envio");
  return body;
}

export async function getTranscricao(id: string): Promise<TranscricaoRecord> {
  const res = await fetch(`${BASE}/transcricoes/${id}`);
  if (!res.ok) throw new Error("transcrição não encontrada");
  return res.json();
}

export async function saveTranscricao(id: string, value: unknown): Promise<TranscricaoRecord> {
  const res = await fetch(`${BASE}/transcricoes/${id}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ value }),
  });
  if (!res.ok) throw new Error("falha ao salvar correções");
  return res.json();
}

export function planilhaUrl(id: string, formato: "xlsx" | "csv" | "json" | "pdf"): string {
  return `${BASE}/transcricoes/${id}/planilha?formato=${formato}`;
}

export function arquivoUrl(id: string): string {
  return `${BASE}/transcricoes/${id}/arquivo`;
}
