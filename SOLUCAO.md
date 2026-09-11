# SOLUCAO.md — Quick Filler

## Aplicação publicada

https://desafio-quick-filler-n347.onrender.com (Render.com, plano Free, build via `Dockerfile`).

Conectado ao repositório GitHub como "Public Git Repository" — sem atualização automática: um push em `main` não atualiza a instância sozinho, é preciso disparar "Manual Deploy → Deploy latest commit" no painel do Render depois de cada push.

No plano Free do Render a instância hiberna após um período sem tráfego (a primeira requisição depois de hibernar demora ~1 minuto para acordar) e o filesystem não é persistente — os arquivos voltam vazios a cada deploy/restart. Aceitável para esta entrega: a própria política de retenção da aplicação já apaga tudo em 24h (ver abaixo), então não há expectativa de guardar dados por muito tempo mesmo em produção real.

## Como rodar

```bash
docker compose up
```

Sobe um único container (backend + frontend, sem serviços externos) em `http://localhost:3000`. A imagem já inclui as ferramentas necessárias para ler PDFs escaneados — nada precisa ser instalado no host além do Docker.

Para desenvolvimento sem Docker: `npm install` na raiz, depois `npm run dev --workspace=apps/api` e `npm run dev --workspace=apps/web` em terminais separados.

Para regenerar as planilhas de `deliverables/planilhas/` a partir de `Exemplos/` contra uma instância rodando:

```bash
docker compose up --build -d
QF_BASE_URL=http://127.0.0.1:3000 npx tsx scripts/gerar-planilhas-exemplo.ts
docker compose down
```

## Decisões técnicas

**Arquivo por registro em vez de banco de dados.** Cada transcrição é um arquivo `data/transcricoes/<id>.json`; os PDFs originais ficam em `data/uploads/<id>.pdf`. O uso é simples (buscar/salvar por um id), então um arquivo por registro resolve sem precisar de um banco de dados dentro da imagem Docker. Trade-off: não funciona bem se o app rodar em mais de uma instância ao mesmo tempo — aceitável para o escopo deste desafio, mas seria o primeiro ponto a mudar antes de um uso real maior.

**Fila de processamento dentro do próprio processo.** Os uploads são processados em segundo plano (não durante a requisição HTTP, que corta a conexão em muitos serviços se demorar demais), com um limite de quantos PDFs processam ao mesmo tempo. Se o container reiniciar no meio de um processamento, o trabalho é retomado sozinho ao subir de novo. Trade-off: essa fila só existe dentro de um processo — não é compartilhada entre múltiplas instâncias.

**OCR local em vez de um serviço de terceiros.** PDFs escaneados (sem texto selecionável) passam por reconhecimento de caracteres feito localmente, sem custo por chamada e sem depender de nenhum serviço externo. Cada caractere reconhecido vem com um nível de confiança; quando esse nível é baixo, o caractere vira `?` em vez de arriscar um palpite errado — essa é a base de como a aplicação garante nunca inventar um valor que não conseguiu ler de verdade.

## Cada holerite tem seu próprio layout — o que generaliza e o que não

Os 4 exemplos de holerite caem em duas famílias reais, reconhecidas pela própria estrutura da página (nunca pelo nome do arquivo):

- **Tabela única** (2 de 4 exemplos): uma tabela com colunas Código/Descrição/Referência/Proventos-ou-Valor/Descontos, uma verba por linha.
- **Página com mais de um bloco** (2 de 4 exemplos, dois formatos diferentes): um deles imprime várias competências empilhadas numa única página; o outro imprime Proventos e Descontos como duas tabelas lado a lado, com a página inteira duplicada (via empresa/via funcionário). Cada um tem um jeito de ler dedicado, ativado por um sinal que aparece na própria página — nunca por um caso especial pra um arquivo específico.

## O que ficou de fora / cortado

Itens bônus explicitamente não implementados, por falta de tempo dentro do prazo do desafio:
- Rastreabilidade visual (destacar no PDF de onde veio cada valor extraído).
- Detecção automática de tipo de documento (cartão de ponto vs. holerite) — hoje o usuário escolhe no upload.
- Ficha financeira anual (agregação de múltiplos holerites).
- Detecção de layout desconhecido com um comportamento próprio.

## Qualidade da extração contra os 8 exemplos reais

Cartão de ponto: os 4 exemplos produzem dias com datas e horários corretos, exceto `time-card-04.pdf` — uma digitalização com uma fonte de carimbo mecânico onde boa parte dos horários é fisicamente ilegível, mesmo depois de tentar recortar e reler cada trecho em alta resolução direto do PDF original (testado à exaustão: mais resolução, mais contraste, várias formas de tratar a imagem — sem sucesso). O comportamento nesse caso é honesto (`?` em vez de um valor inventado), mas incompleto — o usuário confirmou que é aceitável completar manualmente na tela de revisão, que já é editável célula a célula.

Holerite: 2 dos 4 exemplos extraem limpo com o formato de tabela única; os outros 2 tinham uma estrutura de página mais complexa (mais de uma competência ou cópia na mesma página) e ganharam um jeito de ler dedicado cada um. Imperfeição conhecida e aceita em ambos: em algumas linhas, um segundo número que está na mesma linha do rótulo acaba colado nele em vez de virar seu próprio campo — não afeta o valor financeiro, só deixa o rótulo um pouco mais longo que o ideal.

## Política de retenção

PDFs originais e transcrições são apagados automaticamente `RETENTION_HOURS` horas (24 por padrão) depois do upload, por uma verificação que roda a cada hora dentro do próprio processo. Nenhum log grava o conteúdo de um documento, a mensagem de um erro ou o corpo de uma transcrição — só id, tipo, status, duração e o nome da classe do erro (nunca a mensagem, que poderia repetir texto extraído do PDF).

## Extra: exportação em PDF

Além dos três formatos obrigatórios (`.xlsx`, `.csv`, `.json`), a página de revisão também oferece "Baixar .pdf" — a mesma tabela corrigida, com o mesmo cabeçalho e destaques de cor, paginada automaticamente. Não substitui nenhum dos três formatos exigidos, é um quarto botão a mais.

## Testes escolhidos

10 arquivos de teste (58 casos no total), um por parte do sistema com lógica não trivial o suficiente pra dar confiança:

- Regras de aviso (data impossível, número ímpar de batidas, mês fora de sequência, página vazia) — o enunciado é explícito sobre nunca produzir uma data impossível.
- Transformação dos dados extraídos no formato de planilha — a lógica mais fácil de quebrar sem perceber ao mexer em outra coisa.
- Salvar e recuperar uma transcrição do disco, e retomar um processamento interrompido.
- Validação de upload (arquivo é realmente um PDF, não só tem a extensão certa) — primeira linha de defesa contra um upload malicioso ou corrompido.
- O ciclo completo da API (upload → processando → concluído/erro → editar).
- Agrupamento do texto extraído em linhas e junção de letras soltas em palavras — a base geométrica de que o resto depende.
- Conversão do reconhecimento de caracteres em texto, incluindo quando um caractere vira `?` por baixa confiança.
- A extração do cartão de ponto: como o dia é identificado na linha e como cada horário é classificado, incluindo os casos de borda do enunciado (número ímpar de batidas mantido, caractere ilegível vira `?`, valor implausível como hora 35 não é aceito).
- A separação entre verbas (proventos/descontos) e bases (INSS, líquido...) no holerite, que o enunciado pede pra nunca misturar.
- As cores exatas exigidas pelo enunciado no `.xlsx`.

## Entrega

`deliverables/planilhas/` (as 8 planilhas geradas a partir de `Exemplos/`) está versionado no repositório — regenerar com o comando na seção "Como rodar" sempre que a extração mudar. Há um workflow de CI (`.github/workflows/ci.yml`) que roda o build e os testes em todo push/PR.
