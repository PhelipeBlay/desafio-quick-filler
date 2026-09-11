export type Tipo = "cartao-ponto" | "holerite";
export type Status = "processando" | "concluido" | "erro";
export type Fonte = "anthropic" | "deterministico";

export interface Punch {
  kind: "IN" | "OUT";
  time_raw: string;
  time_hhmm: string;
}

export interface CartaoPontoDay {
  date_raw: string;
  punches: Punch[];
  // Occurrence text printed alongside the day (e.g. "HE-BCO DE HORAS: 00:13")
  // — banco de horas, hora extra, etc. Never a punch (see extractCartaoPonto),
  // kept as free text since it's informational, not a value the app computes with.
  ocorrencias?: string;
}

export interface CartaoPontoPage {
  page: number;
  days: CartaoPontoDay[];
  // Page-level summary printed once at the bottom of the page (e.g. "Total
  // de horas normais prestadas: 66,0", "Folgas geradas: 0") — not a day's
  // punches/ocorrência, so kept separate, the same way holerite keeps
  // "bases" apart from per-verba "fields".
  totais?: Base[];
}

export interface CartaoPontoValue {
  pages: CartaoPontoPage[];
}

export type VerbaTipo = "provento" | "desconto";

export interface VerbaField {
  code: string;
  label: string;
  reference: string;
  value: string;
  tipo: VerbaTipo;
}

export interface Base {
  label: string;
  value: string;
}

export interface HoleritePage {
  page: number;
  year: string;
  month: string;
  fields: VerbaField[];
  bases: Base[];
}

export interface HoleriteValue {
  pages: HoleritePage[];
}

export type DocumentValue = CartaoPontoValue | HoleriteValue;

export interface TranscricaoRecord {
  id: string;
  tipo: Tipo;
  status: Status;
  erro: string | null;
  value: DocumentValue | null;
  fonte: Fonte | null;
  createdAt: string;
  nomeOriginal: string;
}
