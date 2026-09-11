import { mkdir, readFile, writeFile, readdir, unlink } from "node:fs/promises";
import path from "node:path";
import type { TranscricaoRecord } from "@quick-filler/shared";

function dataDir(): string {
  return process.env.DATA_DIR ?? path.join(process.cwd(), "data");
}

function recordsDir(): string {
  return path.join(dataDir(), "transcricoes");
}

export function uploadsDir(): string {
  return path.join(dataDir(), "uploads");
}

export async function ensureDirs(): Promise<void> {
  await mkdir(recordsDir(), { recursive: true });
  await mkdir(uploadsDir(), { recursive: true });
}

function recordPath(id: string): string {
  return path.join(recordsDir(), `${id}.json`);
}

export async function saveRecord(record: TranscricaoRecord): Promise<void> {
  await writeFile(recordPath(record.id), JSON.stringify(record), "utf-8");
}

export async function loadRecord(id: string): Promise<TranscricaoRecord | null> {
  try {
    const raw = await readFile(recordPath(id), "utf-8");
    return JSON.parse(raw) as TranscricaoRecord;
  } catch {
    return null;
  }
}

export async function listPendingRecords(): Promise<TranscricaoRecord[]> {
  const files = await readdir(recordsDir()).catch(() => [] as string[]);
  const records = await Promise.all(files.map((f) => loadRecord(f.replace(/\.json$/, ""))));
  return records.filter((r): r is TranscricaoRecord => r !== null && r.status === "processando");
}

export async function listAllRecords(): Promise<TranscricaoRecord[]> {
  const files = await readdir(recordsDir()).catch(() => [] as string[]);
  const records = await Promise.all(files.map((f) => loadRecord(f.replace(/\.json$/, ""))));
  return records.filter((r): r is TranscricaoRecord => r !== null);
}

export async function deleteRecordFiles(id: string): Promise<void> {
  await unlink(recordPath(id)).catch(() => {});
  await unlink(path.join(uploadsDir(), `${id}.pdf`)).catch(() => {});
}
