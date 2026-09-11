import { writeFile, mkdir } from "node:fs/promises";
import path from "node:path";

const BASE = process.env.QF_BASE_URL ?? "http://localhost:3000";
const OUT_DIR = "deliverables/planilhas";

const DOCS: Array<{ file: string; tipo: "cartao-ponto" | "holerite" }> = [
  { file: "Exemplos/time-card-01.pdf", tipo: "cartao-ponto" },
  { file: "Exemplos/time-card-02.pdf", tipo: "cartao-ponto" },
  { file: "Exemplos/time-card-03.pdf", tipo: "cartao-ponto" },
  { file: "Exemplos/time-card-04.pdf", tipo: "cartao-ponto" },
  { file: "Exemplos/payroll-01.pdf", tipo: "holerite" },
  { file: "Exemplos/payroll-02.pdf", tipo: "holerite" },
  { file: "Exemplos/payroll-03.pdf", tipo: "holerite" },
  { file: "Exemplos/payroll-04.pdf", tipo: "holerite" },
];

async function main() {
  await mkdir(OUT_DIR, { recursive: true });
  for (const doc of DOCS) {
    const form = new FormData();
    const bytes = await (await import("node:fs/promises")).readFile(doc.file);
    form.append("arquivo", new Blob([bytes]), path.basename(doc.file));
    form.append("tipo", doc.tipo);

    const uploadRes = await fetch(`${BASE}/api/transcricoes`, { method: "POST", body: form });
    const { id } = await uploadRes.json();

    let status = "processando";
    let attempts = 0;
    while (status === "processando" && attempts < 400) {
      await new Promise((r) => setTimeout(r, 1500));
      const getRes = await fetch(`${BASE}/api/transcricoes/${id}`);
      const body = await getRes.json();
      status = body.status;
      attempts++;
    }

    if (status !== "concluido") {
      console.error(`${doc.file}: não concluído (status=${status})`);
      continue;
    }

    const xlsxRes = await fetch(`${BASE}/api/transcricoes/${id}/planilha?formato=xlsx`);
    const buffer = Buffer.from(await xlsxRes.arrayBuffer());
    const outName = path.basename(doc.file, ".pdf") + ".xlsx";
    await writeFile(path.join(OUT_DIR, outName), buffer);
    console.log(`${doc.file} -> ${OUT_DIR}/${outName}`);
  }
}

main();
