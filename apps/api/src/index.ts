import "dotenv/config";
import express, { type ErrorRequestHandler } from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { logEvent } from "./logger.js";
import { ensureDirs } from "./db/store.js";
import { transcricoesRouter } from "./routes/transcricoes.js";
import { enqueue, resumeInterrupted } from "./queue/worker.js";
import { startRetentionJob } from "./retention.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WEB_DIST = path.join(__dirname, "../../web/dist");

export async function buildApp() {
  await ensureDirs();
  await resumeInterrupted();
  startRetentionJob();
  const app = express();
  app.use(express.json());

  app.get("/healthz", (_req, res) => res.status(200).json({ ok: true }));
  app.use("/api", transcricoesRouter(enqueue));

  app.use(express.static(WEB_DIST));
  app.get("*", (req, res, next) => {
    if (req.path.startsWith("/api")) return next();
    res.sendFile(path.join(WEB_DIST, "index.html"));
  });

  const onError: ErrorRequestHandler = (err, _req, res, _next) => {
    logEvent("erro_nao_tratado", { tipo_erro: err instanceof Error ? err.name : "desconhecido" });
    res.status(500).json({ erro: "falha interna ao processar a requisição" });
  };
  app.use(onError);

  return app;
}

if (process.env.NODE_ENV !== "test") {
  const PORT = Number(process.env.PORT ?? 3000);
  buildApp().then((app) => {
    app.listen(PORT, () => logEvent("servidor_iniciado", { port: PORT }));
  });
}
