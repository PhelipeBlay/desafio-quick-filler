import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import type { TranscricaoRecord, CartaoPontoValue, HoleriteValue } from "@quick-filler/shared";
import { getTranscricao, saveTranscricao, planilhaUrl, arquivoUrl } from "../api/client.js";
import CartaoPontoTable from "../components/CartaoPontoTable.js";
import HoleriteTable from "../components/HoleriteTable.js";

const TITULOS: Record<string, string> = {
  "cartao-ponto": "Cartão de ponto",
  holerite: "Holerite",
};

export default function ReviewPage() {
  const { id } = useParams<{ id: string }>();
  const [record, setRecord] = useState<TranscricaoRecord | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;

    async function poll() {
      const r = await getTranscricao(id!);
      if (cancelled) return;
      setRecord(r);
      if (r.status === "processando") {
        timer = setTimeout(poll, 1500);
      }
    }
    poll();

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [id]);

  useEffect(() => {
    if (record?.status !== "processando") return;
    const start = Date.now();
    const interval = setInterval(() => setElapsedSec(Math.floor((Date.now() - start) / 1000)), 1000);
    return () => clearInterval(interval);
  }, [record?.status]);

  if (!id) return <main className="status-page">Id inválido.</main>;
  if (!record) return <main className="status-page">Carregando…</main>;
  if (record.status === "processando") {
    const mensagem =
      elapsedSec < 15
        ? "Processando o documento…"
        : elapsedSec < 60
          ? "Ainda processando… documentos com várias páginas podem levar um pouco mais."
          : "Documentos grandes (muitas páginas ou competências) podem levar alguns minutos. Pode deixar essa aba aberta.";
    return (
      <main className="status-page">
        <div className="spinner" aria-hidden="true" />
        {mensagem}
      </main>
    );
  }
  if (record.status === "erro") {
    return <main className="status-page erro">Falha no processamento: {record.erro}</main>;
  }

  async function onChange(value: CartaoPontoValue | HoleriteValue) {
    setRecord((r) => (r ? { ...r, value } : r));
  }

  async function onSave() {
    if (!record?.value || !id) return;
    setSalvando(true);
    await saveTranscricao(id, record.value);
    setSalvando(false);
  }

  return (
    <div className="review-layout">
      <iframe src={arquivoUrl(id)} title="Documento original" />
      <div className="review-table-wrap">
        <header className="review-toolbar">
          <Link to="/" className="link-voltar">← Novo envio</Link>
          <h1>{TITULOS[record.tipo] ?? record.tipo}</h1>
          <div className="toolbar-acoes">
            <button onClick={onSave} disabled={salvando} className="botao-salvar">
              {salvando ? "Salvando…" : "Salvar correções"}
            </button>
            <div className="downloads">
              <a href={planilhaUrl(id, "xlsx")}>.xlsx</a>
              <a href={planilhaUrl(id, "csv")}>.csv</a>
              <a href={planilhaUrl(id, "json")}>.json</a>
              <a href={planilhaUrl(id, "pdf")}>.pdf</a>
            </div>
          </div>
        </header>
        {record.tipo === "cartao-ponto" ? (
          <CartaoPontoTable value={record.value as CartaoPontoValue} onChange={onChange} />
        ) : (
          <HoleriteTable value={record.value as HoleriteValue} onChange={onChange} />
        )}
      </div>
    </div>
  );
}
