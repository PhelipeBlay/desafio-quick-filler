import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { readFile, readdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

const execFileAsync = promisify(execFile);

export class AiUnavailableError extends Error {}

export async function renderPages(pdfPath: string): Promise<Buffer[]> {
  const dir = await mkdtemp(path.join(tmpdir(), "qf-ai-"));
  try {
    const prefix = path.join(dir, "page");
    await execFileAsync("pdftoppm", ["-r", "150", "-png", pdfPath, prefix]);
    const files = (await readdir(dir)).filter((f) => f.endsWith(".png")).sort();
    if (files.length === 0) throw new AiUnavailableError("nenhuma página renderizada");
    return Promise.all(files.map((f) => readFile(path.join(dir, f))));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

const REGRAS_COMUNS = `
Regras obrigatórias:
- Nunca invente um valor. Se um caractere estiver ilegível, substitua-o por "?" (a incerteza é por caractere, não por linha/campo inteiro).
- Nunca produza uma data impossível (ex.: dia 38, mês 13). Se a data estiver ilegível ou impossível, preserve o texto original em date_raw com "?" nos caracteres ilegíveis.
- Valores monetários são strings no formato brasileiro (ex.: "2.389,77"), nunca números.
- Responda apenas com o JSON pedido, sem markdown, sem comentários.`;

export const CARTAO_PROMPT = `Você está transcrevendo um cartão de ponto em PDF. As imagens anexadas são as páginas do documento, em ordem.

Para cada página, extraia cada dia (linha) na ORDEM EM QUE APARECE NO DOCUMENTO (nunca reordene por data). Para cada dia, extraia date_raw (a data exatamente como aparece; se houver um dia da semana abreviado — DOM/SEG/TER/QUA/QUI/SEX/SAB — impresso ao lado do dia/data, inclua-o no final entre parênteses, ex. "01/07/2012 (DOM)"; use "?" para caracteres ilegíveis) e a lista de punches (batidas de ponto) na ordem em que aparecem na linha: cada batida é IN (entrada) ou OUT (saída), alternando, com time_raw (horário como aparece) e time_hhmm (horário normalizado HH:MM). Um dia sem nenhuma batida registrada é válido: punches deve ser uma lista vazia — nunca descarte dias sem batida. Não inclua colunas de banco de horas/hora extra/jornada prevista como se fossem batidas de entrada/saída: se o dia tiver uma coluna de ocorrência (ex. "HE-BCO DE HORAS", "HE-REMUNERADA") com sua respectiva duração, coloque o texto dela em ocorrencias no formato "Descrição: duração" (ex. "HE-BCO DE HORAS: 00:13"; se houver mais de uma, junte com " · "); sem ocorrência nenhuma, ocorrencias é uma string vazia "".

Além dos dias, extraia totais: um resumo de totais impresso uma vez no rodapé da página (fora da tabela de dias), com linhas como "Total de horas normais prestadas", "Total de horas extras diurnas prestadas", "Total de horas extras noturnas prestadas", "Total de horas dias não úteis prestadas", "Folgas geradas" — cada uma com seu label (o texto exatamente como impresso) e value (o número, ex. "66,0"). Se a página não tiver esse rodapé de totais, totais é uma lista vazia — nunca invente um total que não está impresso.
${REGRAS_COMUNS}`;

export const HOLERITE_PROMPT = `Você está transcrevendo um holerite (folha de pagamento) em PDF. As imagens anexadas são as páginas do documento, em ordem.

Para cada página, extraia year (ano da competência) e month (mês da competência, 2 dígitos). fields deve conter APENAS as verbas da tabela principal de proventos/descontos (cada uma com code, label, reference, value e tipo). tipo é "provento" se o valor está na coluna "Proventos"/"Vencimentos" (crédito, soma no total) ou "desconto" se está na coluna "Descontos" (débito, subtrai do total) — use a POSIÇÃO HORIZONTAL do valor em relação às colunas do cabeçalho da tabela para decidir, nunca o sinal do número ou o nome da verba. bases deve conter APENAS a seção separada de bases de cálculo/totais (ex.: Base INSS, Base IR, FGTS, Total de Vencimentos, Valor Líquido) — cada uma com label e value. NUNCA misture fields e bases. Ignore texto de caixas laterais/margem consignável que não faz parte da tabela principal nem da seção de bases.

Atenção especial a colunas: alguns layouts têm mais de um número na mesma linha visual (ex.: "Referência" e "Valor" lado a lado, ou dois blocos de dados lado a lado como "Salário Base" e "Salário Hora" na mesma linha). Use a POSIÇÃO HORIZONTAL de cada número na imagem para associá-lo à coluna/rótulo correta — nunca associe um número ao rótulo mais próximo no texto se ele visualmente pertence a outra coluna. Se um rótulo parece conter vários campos colados por ":" (ex.: "Base I.N.S.S. : F.G.T.S. do Mês :"), separe-os em entradas distintas, cada uma com seu próprio label e value corretos, em vez de gerar um único campo confuso com o valor errado.
${REGRAS_COMUNS}`;

export function promptFor(tipo: "cartao-ponto" | "holerite"): string {
  return tipo === "cartao-ponto" ? CARTAO_PROMPT : HOLERITE_PROMPT;
}
