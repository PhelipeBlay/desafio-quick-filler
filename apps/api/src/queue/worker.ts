import path from "node:path";
import { loadRecord, saveRecord, listPendingRecords, uploadsDir } from "../db/store.js";
import { extractDocument } from "../extractors/index.js";
import { logEvent } from "../logger.js";

const CONCURRENCY = Number(process.env.WORKER_CONCURRENCY ?? 2);
const queue: string[] = [];
let active = 0;

export function enqueue(id: string): void {
  queue.push(id);
  pump();
}

function pump(): void {
  while (active < CONCURRENCY && queue.length > 0) {
    const id = queue.shift();
    if (!id) continue;
    active++;
    processOne(id)
      .catch((err) => logEvent("worker_erro_inesperado", { id, tipo_erro: err instanceof Error ? err.name : "desconhecido" }))
      .finally(() => {
        active--;
        pump();
      });
  }
}

async function processOne(id: string): Promise<void> {
  const record = await loadRecord(id);
  if (!record) return;
  const start = Date.now();
  try {
    const pdfPath = path.join(uploadsDir(), `${id}.pdf`);
    const { value, fonte } = await extractDocument(record.tipo, pdfPath);
    await saveRecord({ ...record, status: "concluido", value, fonte });
    logEvent("processamento_concluido", { id, duracao_ms: Date.now() - start });
  } catch (err) {
    await saveRecord({
      ...record,
      status: "erro",
      erro: err instanceof Error ? err.message : "falha desconhecida no processamento",
    });
    logEvent("processamento_erro", { id, tipo_erro: err instanceof Error ? err.name : "desconhecido" });
  }
}

export async function resumeInterrupted(): Promise<void> {
  const pending = await listPendingRecords();
  for (const record of pending) enqueue(record.id);
}
