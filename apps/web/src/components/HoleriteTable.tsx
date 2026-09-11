import type { HoleriteValue, HoleritePage } from "@quick-filler/shared";
import { isEmptyPage, isMonthNonSequential, monthName } from "@quick-filler/shared";

interface Props {
  value: HoleriteValue;
  onChange: (value: HoleriteValue) => void;
}

export default function HoleriteTable({ value, onChange }: Props) {
  function updatePage(pageIdx: number, next: HoleritePage) {
    onChange({ pages: value.pages.map((p, i) => (i === pageIdx ? next : p)) });
  }

  function updateField(pageIdx: number, fieldIdx: number, key: "reference" | "value", newValue: string) {
    const page = value.pages[pageIdx];
    const fields = page.fields.map((f, i) => (i === fieldIdx ? { ...f, [key]: newValue } : f));
    updatePage(pageIdx, { ...page, fields });
  }

  function updateBase(pageIdx: number, baseIdx: number, newValue: string) {
    const page = value.pages[pageIdx];
    const bases = page.bases.map((b, i) => (i === baseIdx ? { ...b, value: newValue } : b));
    updatePage(pageIdx, { ...page, bases });
  }

  return (
    <div className="doc-cards">
      {value.pages.map((page, pageIdx) => {
        const empty = isEmptyPage(page);
        const nonSeq = isMonthNonSequential(value.pages, pageIdx);
        const cardClass = nonSeq ? "doc-card--red" : empty ? "doc-card--yellow" : "";
        const title = nonSeq ? "Competência fora de sequência" : empty ? "Página sem dados" : undefined;
        return (
          <section key={pageIdx} className={`doc-card ${cardClass}`.trim()} title={title}>
            <header className="doc-card__header">
              <span className="doc-card__pagina">Página {page.page}</span>
              <span className="doc-card__competencia">{monthName(page.month)} /</span>
              <input
                className="doc-card__ano"
                value={page.year}
                onChange={(e) => updatePage(pageIdx, { ...page, year: e.target.value })}
              />
            </header>

            {page.fields.length > 0 && (
              <table className="doc-card__table">
                <thead>
                  <tr>
                    <th>Cód.</th>
                    <th>Descrição</th>
                    <th>Ref.</th>
                    <th>Proventos</th>
                    <th>Descontos</th>
                  </tr>
                </thead>
                <tbody>
                  {page.fields.map((field, fieldIdx) => (
                    <tr key={fieldIdx}>
                      <td className="doc-card__code">{field.code}</td>
                      <td className="doc-card__label">{field.label}</td>
                      <td>
                        <input
                          value={field.reference}
                          onChange={(e) => updateField(pageIdx, fieldIdx, "reference", e.target.value)}
                        />
                      </td>
                      <td className="doc-card__proventos">
                        {field.tipo === "provento" && (
                          <input
                            value={field.value}
                            onChange={(e) => updateField(pageIdx, fieldIdx, "value", e.target.value)}
                          />
                        )}
                      </td>
                      <td className="doc-card__descontos">
                        {field.tipo === "desconto" && (
                          <input
                            value={field.value}
                            onChange={(e) => updateField(pageIdx, fieldIdx, "value", e.target.value)}
                          />
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {page.bases.length > 0 && (
              <footer className="doc-card__bases">
                {page.bases.map((base, baseIdx) => (
                  <label key={baseIdx} className="doc-card__base">
                    <span>{base.label}</span>
                    <input value={base.value} onChange={(e) => updateBase(pageIdx, baseIdx, e.target.value)} />
                  </label>
                ))}
              </footer>
            )}

            {page.fields.length === 0 && page.bases.length === 0 && (
              <p className="doc-card__empty">Nenhum dado reconhecido nesta página.</p>
            )}
          </section>
        );
      })}
    </div>
  );
}
