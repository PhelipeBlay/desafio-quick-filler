import { useState, type FormEvent, type DragEvent } from "react";
import { useNavigate } from "react-router-dom";
import { uploadDocumento } from "../api/client.js";

const TIPOS = [
  {
    value: "cartao-ponto" as const,
    titulo: "Cartão de Ponto",
    descricao: "Extrai data e horários de entrada e saída de cada jornada.",
  },
  {
    value: "holerite" as const,
    titulo: "Holerite",
    descricao: "Extrai verbas, valores e bases de cada competência.",
  },
];

export default function UploadPage() {
  const [tipo, setTipo] = useState<"cartao-ponto" | "holerite">("cartao-ponto");
  const [file, setFile] = useState<File | null>(null);
  const [arrastando, setArrastando] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const navigate = useNavigate();

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!file) {
      setErro("Escolha um arquivo PDF.");
      return;
    }
    setEnviando(true);
    setErro(null);
    try {
      const { id } = await uploadDocumento(file, tipo);
      navigate(`/revisar/${id}`);
    } catch (err) {
      setErro(err instanceof Error ? err.message : "falha no envio");
      setEnviando(false);
    }
  }

  function onDrop(e: DragEvent) {
    e.preventDefault();
    setArrastando(false);
    const dropped = e.dataTransfer.files?.[0];
    if (dropped) setFile(dropped);
  }

  return (
    <main className="upload-page">
      <div className="upload-card">
        <p className="eyebrow">Transcrição de documentos trabalhistas</p>
        <h1>Quick Filler</h1>
        <p className="lede">Envie um cartão de ponto ou holerite em PDF. Revise os dados extraídos e baixe a planilha.</p>

        <form onSubmit={onSubmit}>
          <div className="tipo-cards" role="radiogroup" aria-label="Tipo de documento">
            {TIPOS.map((t) => (
              <button
                type="button"
                key={t.value}
                className={`tipo-card${tipo === t.value ? " selecionado" : ""}`}
                role="radio"
                aria-checked={tipo === t.value}
                onClick={() => setTipo(t.value)}
              >
                <span className="tipo-titulo">{t.titulo}</span>
                <span className="tipo-descricao">{t.descricao}</span>
              </button>
            ))}
          </div>

          <label
            className={`dropzone${arrastando ? " arrastando" : ""}${file ? " preenchida" : ""}`}
            onDragOver={(e) => {
              e.preventDefault();
              setArrastando(true);
            }}
            onDragLeave={() => setArrastando(false)}
            onDrop={onDrop}
          >
            <input
              type="file"
              accept="application/pdf"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            />
            <span className="dropzone-texto">
              {file ? file.name : "Solte o PDF aqui ou clique para escolher o arquivo"}
            </span>
          </label>

          <button type="submit" className="botao-enviar" disabled={enviando}>
            {enviando ? "Enviando…" : "Enviar para transcrição"}
          </button>
          {erro && <p className="mensagem-erro" role="alert">{erro}</p>}
        </form>
      </div>
    </main>
  );
}
