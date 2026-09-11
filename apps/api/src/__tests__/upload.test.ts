import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import request from "supertest";

let dataDir: string;

beforeEach(async () => {
  dataDir = await mkdtemp(path.join(tmpdir(), "qf-upload-"));
  process.env.DATA_DIR = dataDir;
});

afterEach(async () => {
  await rm(dataDir, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
});

describe("POST /api/transcricoes", () => {
  it("accepts a PDF with a valid tipo and returns 202 with an id", async () => {
    const { buildApp } = await import("../index.js");
    const app = await buildApp();
    const pdfBytes = Buffer.from("%PDF-1.4\n%%EOF");
    const res = await request(app)
      .post("/api/transcricoes")
      .field("tipo", "cartao-ponto")
      .attach("arquivo", pdfBytes, "documento.pdf");
    expect(res.status).toBe(202);
    expect(typeof res.body.id).toBe("string");
  });

  it("rejects a non-PDF file even with a .pdf extension", async () => {
    const { buildApp } = await import("../index.js");
    const app = await buildApp();
    const res = await request(app)
      .post("/api/transcricoes")
      .field("tipo", "cartao-ponto")
      .attach("arquivo", Buffer.from("isto nao e um pdf"), "documento.pdf");
    expect(res.status).toBe(400);
  });

  it("rejects an invalid tipo", async () => {
    const { buildApp } = await import("../index.js");
    const app = await buildApp();
    const res = await request(app)
      .post("/api/transcricoes")
      .field("tipo", "nao-existe")
      .attach("arquivo", Buffer.from("%PDF-1.4"), "documento.pdf");
    expect(res.status).toBe(400);
  });
});
