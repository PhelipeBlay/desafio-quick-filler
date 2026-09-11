# Quick Filler

Aplicação web para transcrever cartões de ponto e holerites em PDF para planilhas estruturadas: envio do PDF → processamento assíncrono → revisão editável lado a lado com o documento original → download da planilha corrigida.

## Como rodar

```bash
docker compose up
```

Detalhes de configuração, variáveis de ambiente, decisões técnicas e limitações conhecidas estão em [`SOLUCAO.md`](SOLUCAO.md). O processo de desenvolvimento e uso de IA está documentado em [`PROCESSO.md`](PROCESSO.md). As planilhas geradas a partir dos PDFs de exemplo (`Exemplos/`) ficam em [`deliverables/planilhas/`](deliverables/planilhas/).

## Estrutura

- `apps/api` — backend Express (upload, fila de processamento, extração, exportação)
- `apps/web` — frontend React (upload, revisão, edição, download)
- `packages/shared` — tipos e lógica de planilha/avisos compartilhados entre API e web
