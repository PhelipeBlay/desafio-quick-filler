import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import request from "supertest";

let dataDir: string;

beforeEach(async () => {
  dataDir = await mkdtemp(path.join(tmpdir(), "qf-api-"));
  process.env.DATA_DIR = dataDir;
});

afterEach(async () => {
  await rm(dataDir, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
  vi.restoreAllMocks();
});

describe("full upload -> get -> put cycle", () => {
  it("processes an upload asynchronously and lets the client poll status, then edit it", async () => {
    const { buildApp } = await import("../index.js");
    const app = await buildApp();

    const uploadRes = await request(app)
      .post("/api/transcricoes")
      .field("tipo", "cartao-ponto")
      .attach("arquivo", Buffer.from("%PDF-1.4\n%%EOF"), "documento.pdf");
    expect(uploadRes.status).toBe(202);
    const { id } = uploadRes.body;

    let getRes = await request(app).get(`/api/transcricoes/${id}`);
    expect(getRes.status).toBe(200);
    expect(["processando", "concluido", "erro"]).toContain(getRes.body.status);

    for (let i = 0; i < 20 && getRes.body.status === "processando"; i++) {
      await new Promise((r) => setTimeout(r, 50));
      getRes = await request(app).get(`/api/transcricoes/${id}`);
    }
    expect(["concluido", "erro"]).toContain(getRes.body.status);
    if (getRes.body.status === "erro") {
      expect(typeof getRes.body.erro).toBe("string");
    }

    const putRes = await request(app)
      .put(`/api/transcricoes/${id}`)
      .send({ value: { pages: [{ page: 1, days: [] }] } });
    expect(putRes.status).toBe(200);

    const afterPut = await request(app).get(`/api/transcricoes/${id}`);
    expect(afterPut.body.value).toEqual({ pages: [{ page: 1, days: [] }] });
  });

  it("returns 404 for an unknown id", async () => {
    const { buildApp } = await import("../index.js");
    const app = await buildApp();
    const res = await request(app).get("/api/transcricoes/does-not-exist");
    expect(res.status).toBe(404);
  });
});
