# PROCESSO.md — como o Quick Filler foi construído

## Ferramentas usadas

O aplicativo foi construído com a ajuda do Claude Code, um assistente de programação. O fluxo de trabalho foi:

1. Ler o enunciado e os exemplos, planejar as etapas, escrever teste antes do código e só então implementar.
2. Rodar os testes e conferir o build depois de cada etapa.
3. No fim de cada parte grande (backend, depois frontend), testar manualmente usando o aplicativo de verdade com os PDFs de exemplo — não só os testes automatizados.
4. Gerar as 8 planilhas finais a partir dos PDFs de exemplo e conferir cada uma de perto. A maioria dos problemas reais só apareceu aqui — os testes automatizados usavam dados simplificados, não os PDFs de verdade.

## Dois erros encontrados e corrigidos durante o desenvolvimento

**1. Uma correção quebrou outra coisa, e isso foi percebido antes de seguir em frente.** Ao corrigir um problema em que uma linha vazia aparecia sem motivo num cartão de ponto, a primeira tentativa acabou rejeitando também dias válidos por engano. Antes de aceitar essa mudança, os testes completos foram rodados de novo por hábito — e um dos cartões de ponto tinha perdido 45 dias que antes apareciam certos. A causa: dois números de colunas diferentes ficavam muito próximos na posição em que apareciam na página, e a checagem estava usando só "qual está mais perto" pra decidir, o que dava errado num caso específico. Corrigido tratando as duas colunas como uma zona só, em vez de escolher entre elas. Sem esse hábito de re-testar tudo antes de aceitar uma mudança, esse problema teria passado sem ninguém notar.

**2. Três tentativas diferentes de resolver o mesmo problema, nenhuma boa o suficiente, até vir a solução certa.** Alguns holerites têm um layout mais confuso, com valores de proventos e descontos em colunas que nem sempre ficam no mesmo lugar. Foram tentadas três formas diferentes de adivinhar qual coluna cada valor pertence, só pela posição dele na linha — nenhuma funcionou de forma confiável em todos os casos, cada uma quebrava algum exemplo que a anterior tinha acertado. As três foram descartadas. A solução que funcionou veio depois: em vez de adivinhar pela posição do valor, usar os próprios títulos das colunas impressos na página pra saber onde cada uma começa e termina.

## O que foi reescrito

Nada foi escrito por fora do processo — toda a implementação, incluindo as correções acima, foi feita dentro do mesmo fluxo de trabalho, revisando cada mudança antes de aplicar. As correções encontradas ao testar contra os exemplos reais foram *reescritas* de um jeito genérico (por exemplo, uma lista de palavras a ignorar, não um caso especial só pra um arquivo), seguindo a orientação do próprio enunciado de não se prender aos exemplos.

## As 3 decisões com mais de uma resposta razoável

1. **Guardar cada transcrição num arquivo, em vez de um banco de dados.** Escolhido por não precisar de mais nenhum serviço rodando junto com o aplicativo, e porque o uso é simples (buscar/salvar por id). Um banco de dados embutido seria igualmente razoável e aguentaria melhor várias cópias do aplicativo rodando ao mesmo tempo — não foi necessário neste escopo.
2. **Como decidir se um caractere foi lido corretamente.** O enunciado pede que cada caractere ilegível vire `?`. A ferramenta de reconhecimento de texto dá dois níveis de confiança: um por palavra inteira e um por caractere individual. Usar só a confiança por caractere foi testado e descartado: a ferramenta às vezes fica bastante "confiante" no formato de um traço mesmo quando a palavra inteira não faz sentido nenhuma — usar só isso teria piorado a garantia de nunca inventar valor, não melhorado. A solução foi combinar os dois: se a palavra inteira tem confiança baixa, ela vira `?` inteira; só dentro de uma palavra confiável é que um caractere individual pode virar `?` sozinho.
3. **Processar os uploads numa fila dentro do próprio processo, em vez de um serviço externo.** Evita precisar rodar mais um serviço junto com o aplicativo, ao custo de essa fila não ser compartilhada se o aplicativo rodar em mais de uma cópia ao mesmo tempo. Para o tamanho deste desafio, a simplicidade valeu mais a pena.

## O que quebra primeiro em produção

- **Rodar mais de uma cópia do aplicativo ao mesmo tempo.** A fila de processamento e o armazenamento de arquivos são locais a cada processo — rodar duas cópias apontando pro mesmo lugar sem coordenação causaria processamento duplicado e risco de duas escritas ao mesmo tempo no mesmo arquivo. Seria o primeiro ponto a resolver antes de um uso real maior.
- **Um holerite com um layout bem diferente dos 4 exemplos.** Cada um dos 4 formatos conhecidos é reconhecido por um sinal específico que aparece na própria página; um layout realmente novo pode não bater com nenhum desses sinais e cair no formato mais simples por padrão, arriscando produzir um dado errado em vez de `?`.

## Onde a solução ainda não é perfeita

- **Um dos holerites tem partes com texto difícil de ler.** Quando até o próprio rótulo de um valor vem ilegível (não só o número), o valor sempre vai pro lugar certo, mas o texto do rótulo pode sair menos claro do que o ideal. É honesto, mas não é bonito.
- **Um dos cartões de ponto continua com boa parte dos horários ilegível**, mesmo depois de uma tentativa dedicada de melhorar isso. Foi confirmado, testando bastante, que é uma limitação de como aquele documento específico foi impresso (uma fonte de carimbo mecânico), não um problema do código. Fica honesto (`?`), mas não fica completo.
- **Quando a página não tem nenhuma coluna reconhecível, todo texto no formato de horário é tratado como uma batida.** Isso cobre os exemplos testados, mas um cartão de ponto com um layout realmente novo, com uma coluna de duração em outro lugar, ainda poderia cair nessa regra mais simples e contar algo que não é uma batida.
