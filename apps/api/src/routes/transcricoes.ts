import { Router, type Request, type Response, type NextFunction, type RequestHandler } from "express";
import { randomUUID } from "node:crypto";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import type { TranscricaoRecord, Tipo, CartaoPontoValue, HoleriteValue } from "@quick-filler/shared";
import { buildCartaoSpreadsheet, buildHoleriteSpreadsheet } from "@quick-filler/shared";
import { upload } from "../upload/multerConfig.js";
import { looksLikePdf } from "../upload/validate.js";
import { uploadsDir, saveRecord, loadRecord } from "../db/store.js";
import { logEvent } from "../logger.js";
import { tableToXlsxBuffer } from "../export/xlsx.js";
import { tableToCsv } from "../export/csv.js";
import { holeriteToPdfBuffer, cartaoToPdfBuffer } from "../export/pdf.js";

export type EnqueueFn = (id: string) => void;

// Names the download after the file the user uploaded ("payroll-04.pdf" ->
// "payroll-04.xlsx") instead of a generic "planilha", so someone downloading
// several transcrições in a row doesn't end up with "planilha(1).xlsx",
// "planilha(2).xlsx"... RFC 6266's filename* covers accented characters for
// browsers that support it; the plain filename= is the ASCII fallback.
function contentDisposition(nomeOriginal: string | undefined, ext: string): string {
  const base = path.parse(nomeOriginal ?? "documento").name.replace(/["\r\n\\]/g, "").trim() || "documento";
  const asciiFallback = (base.replace(/[^\x20-\x7E]/g, "_") || "documento") + `.${ext}`;
  const encoded = encodeURIComponent(`${base}.${ext}`);
  return `attachment; filename="${asciiFallback}"; filename*=UTF-8''${encoded}`;
}

function asyncHandler(handler: (req: Request, res: Response) => Promise<unknown>): RequestHandler {
  return (req, res, next: NextFunction) => {
    handler(req, res).catch(next);
  };
}

export function transcricoesRouter(enqueue: EnqueueFn): Router {
  const router = Router();

  router.post(
    "/transcricoes",
    (req, res, next) => {
      upload.single("arquivo")(req, res, (err) => {
        if (err) {
          return res.status(400).json({ erro: "arquivo excede o limite de tamanho permitido" });
        }
        next();
      });
    },
    asyncHandler(async (req, res) => {
      const tipo = req.body.tipo as string;
      if (tipo !== "cartao-ponto" && tipo !== "holerite") {
        return res.status(400).json({ erro: "tipo inválido: use cartao-ponto ou holerite" });
      }
      const file = req.file;
      if (!file) {
        return res.status(400).json({ erro: "arquivo é obrigatório" });
      }
      if (!looksLikePdf(file.buffer)) {
        return res.status(400).json({ erro: "arquivo não é um PDF válido" });
      }

      const id = randomUUID();
      await writeFile(path.join(uploadsDir(), `${id}.pdf`), file.buffer);
      const record: TranscricaoRecord = {
        id,
        tipo: tipo as Tipo,
        status: "processando",
        erro: null,
        value: null,
        fonte: null,
        createdAt: new Date().toISOString(),
        nomeOriginal: file.originalname || "documento.pdf",
      };
      await saveRecord(record);
      logEvent("upload_recebido", { id, tipo });
      enqueue(id);
      res.status(202).json({ id });
    })
  );

  router.get("/transcricoes/:id", asyncHandler(async (req, res) => {
    const record = await loadRecord(req.params.id);
    if (!record) return res.status(404).json({ erro: "transcrição não encontrada" });
    res.status(200).json(record);
  }));

  router.put("/transcricoes/:id", asyncHandler(async (req, res) => {
    const record = await loadRecord(req.params.id);
    if (!record) return res.status(404).json({ erro: "transcrição não encontrada" });
    const value = req.body?.value;
    if (!value) return res.status(400).json({ erro: "campo value é obrigatório" });
    const updated = { ...record, value };
    await saveRecord(updated);
    res.status(200).json(updated);
  }));

  router.get("/transcricoes/:id/planilha", asyncHandler(async (req, res) => {
    const record = await loadRecord(req.params.id);
    if (!record) return res.status(404).json({ erro: "transcrição não encontrada" });
    if (record.status !== "concluido" || !record.value) {
      return res.status(409).json({ erro: "transcrição ainda não concluída" });
    }

    const table = record.tipo === "cartao-ponto"
      ? buildCartaoSpreadsheet(record.value as any)
      : buildHoleriteSpreadsheet(record.value as any);
    const formato = (req.query.formato as string) ?? "xlsx";

    if (formato === "csv") {
      res.status(200).set("Content-Disposition", contentDisposition(record.nomeOriginal, "csv")).type("text/csv").send(tableToCsv(table));
    } else if (formato === "json") {
      res.status(200).set("Content-Disposition", contentDisposition(record.nomeOriginal, "json")).json(table);
    } else if (formato === "xlsx") {
      const title = record.tipo === "cartao-ponto" ? "Cartão de Ponto" : "Holerite";
      const buffer = await tableToXlsxBuffer(table, title);
      res
        .status(200)
        .set("Content-Disposition", contentDisposition(record.nomeOriginal, "xlsx"))
        .type("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
        .send(buffer);
    } else if (formato === "pdf") {
      const buffer =
        record.tipo === "cartao-ponto"
          ? await cartaoToPdfBuffer(record.value as CartaoPontoValue)
          : await holeriteToPdfBuffer(record.value as HoleriteValue);
      res.status(200).set("Content-Disposition", contentDisposition(record.nomeOriginal, "pdf")).type("application/pdf").send(buffer);
    } else {
      res.status(400).json({ erro: "formato inválido: use xlsx, csv, json ou pdf" });
    }
  }));

  router.get("/transcricoes/:id/arquivo", asyncHandler(async (req, res) => {
    const record = await loadRecord(req.params.id);
    if (!record) return res.status(404).end();
    res.sendFile(path.join(uploadsDir(), `${req.params.id}.pdf`));
  }));

  return router;
}
