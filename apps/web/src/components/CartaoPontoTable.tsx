import type { CartaoPontoValue, CartaoPontoDay, CartaoPontoPage } from "@quick-filler/shared";
import { isOddPunches, isDateNonSequential } from "@quick-filler/shared";

interface Props {
  value: CartaoPontoValue;
  onChange: (value: CartaoPontoValue) => void;
}

export default function CartaoPontoTable({ value, onChange }: Props) {
  function updatePage(pageIdx: number, next: CartaoPontoPage) {
    onChange({ pages: value.pages.map((p, i) => (i === pageIdx ? next : p)) });
  }

  function updateDay(pageIdx: number, dayIdx: number, next: CartaoPontoDay) {
    const page = value.pages[pageIdx];
    const days = page.days.map((d, i) => (i === dayIdx ? next : d));
    updatePage(pageIdx, { ...page, days });
  }

  function updateTotal(pageIdx: number, totalIdx: number, newValue: string) {
    const page = value.pages[pageIdx];
    const totais = (page.totais ?? []).map((t, i) => (i === totalIdx ? { ...t, value: newValue } : t));
    updatePage(pageIdx, { ...page, totais });
  }

  return (
    <div className="doc-cards">
      {value.pages.map((page, pageIdx) => {
        const maxPunches = page.days.reduce((m, d) => Math.max(m, d.punches.length), 0);
        const pairCount = Math.max(1, Math.ceil(maxPunches / 2));
        return (
          <section key={pageIdx} className="doc-card">
            <header className="doc-card__header">
              <span className="doc-card__pagina">Página {page.page}</span>
            </header>

            {page.days.length > 0 ? (
              <div className="doc-card__table-wrap">
              <table className="doc-card__table">
                <thead>
                  <tr>
                    <th className="doc-card__data">Data</th>
                    {Array.from({ length: pairCount }, (_, i) => (
                      <th key={i}>{`Entrada ${i + 1} / Saída ${i + 1}`}</th>
                    ))}
                    <th className="doc-card__ocorrencias">Ocorrências</th>
                  </tr>
                </thead>
                <tbody>
                  {page.days.map((day, dayIdx) => {
                    const odd = isOddPunches(day);
                    const nonSeq = isDateNonSequential(page.days, dayIdx);
                    const hasUnknown =
                      day.date_raw.includes("?") ||
                      day.punches.some((p) => p.time_hhmm.includes("?")) ||
                      (day.ocorrencias?.includes("?") ?? false);
                    const rowClass = nonSeq ? "row-red" : odd || hasUnknown ? "row-yellow" : "";
                    const title = nonSeq
                      ? "Data fora de sequência"
                      : odd
                        ? "Número ímpar de batidas"
                        : hasUnknown
                          ? "Caractere não reconhecido"
                          : undefined;
                    return (
                      <tr key={dayIdx} className={rowClass} title={title}>
                        <td className="doc-card__data">
                          <input
                            value={day.date_raw}
                            onChange={(e) => updateDay(pageIdx, dayIdx, { ...day, date_raw: e.target.value })}
                          />
                        </td>
                        {Array.from({ length: pairCount }, (_, pairIdx) => {
                          const inP = day.punches[pairIdx * 2];
                          const outP = day.punches[pairIdx * 2 + 1];
                          return (
                            <td key={pairIdx}>
                              <div className="doc-card__punch-pair">
                                <input
                                  value={inP?.time_hhmm ?? ""}
                                  placeholder="Entrada"
                                  onChange={(e) => {
                                    const punches = [...day.punches];
                                    punches[pairIdx * 2] = {
                                      kind: "IN",
                                      time_raw: inP?.time_raw ?? e.target.value,
                                      time_hhmm: e.target.value,
                                    };
                                    updateDay(pageIdx, dayIdx, { ...day, punches });
                                  }}
                                />
                                <span>·</span>
                                <input
                                  value={outP?.time_hhmm ?? ""}
                                  placeholder="Saída"
                                  onChange={(e) => {
                                    const punches = [...day.punches];
                                    punches[pairIdx * 2 + 1] = {
                                      kind: "OUT",
                                      time_raw: outP?.time_raw ?? e.target.value,
                                      time_hhmm: e.target.value,
                                    };
                                    updateDay(pageIdx, dayIdx, { ...day, punches });
                                  }}
                                />
                              </div>
                            </td>
                          );
                        })}
                        <td className="doc-card__ocorrencias">
                          <input
                            value={day.ocorrencias ?? ""}
                            placeholder="—"
                            title={day.ocorrencias}
                            onChange={(e) => updateDay(pageIdx, dayIdx, { ...day, ocorrencias: e.target.value })}
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              </div>
            ) : (
              <p className="doc-card__empty">Nenhum dia reconhecido nesta página.</p>
            )}

            {page.totais && page.totais.length > 0 && (
              <footer className="doc-card__bases">
                {page.totais.map((total, totalIdx) => (
                  <label key={totalIdx} className="doc-card__base">
                    <span>{total.label}</span>
                    <input value={total.value} onChange={(e) => updateTotal(pageIdx, totalIdx, e.target.value)} />
                  </label>
                ))}
              </footer>
            )}
          </section>
        );
      })}
    </div>
  );
}
