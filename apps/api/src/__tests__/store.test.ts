import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { TranscricaoRecord } from "@quick-filler/shared";

let dataDir: string;

beforeEach(async () => {
  dataDir = await mkdtemp(path.join(tmpdir(), "qf-store-"));
  process.env.DATA_DIR = dataDir;
});

afterEach(async () => {
  await rm(dataDir, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
});

describe("store", () => {
  it("round-trips a record and omits it from pending once concluded", async () => {
    const { ensureDirs, saveRecord, loadRecord, listPendingRecords } = await import("../db/store.js");
    await ensureDirs();
    const record: TranscricaoRecord = {
      id: "abc123",
      tipo: "cartao-ponto",
      status: "processando",
      erro: null,
      value: null,
      fonte: null,
      createdAt: new Date().toISOString(),
      nomeOriginal: "cartao.pdf",
    };
    await saveRecord(record);
    expect(await loadRecord("abc123")).toEqual(record);
    expect(await listPendingRecords()).toEqual([record]);

    await saveRecord({ ...record, status: "concluido", value: { pages: [] } });
    expect(await listPendingRecords()).toEqual([]);
  });

  it("returns null for a missing record", async () => {
    const { ensureDirs, loadRecord } = await import("../db/store.js");
    await ensureDirs();
    expect(await loadRecord("does-not-exist")).toBeNull();
  });
});
