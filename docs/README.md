# Documentação técnica do Transcreve

O Transcreve recebe áudio ou vídeo no navegador, processa a mídia de forma assíncrona com FFmpeg e faster-whisper e disponibiliza texto, segmentos e exportações. Uma revisão textual via Gemini pode ser solicitada depois da transcrição. Esta documentação foi produzida por engenharia reversa do working tree em 19 de julho de 2026; o código é a fonte primária da verdade.

## Ordem recomendada de leitura

1. [Visão geral](01-visao-geral.md)
2. [Arquitetura](02-arquitetura.md)
3. [Frontend](03-frontend.md) e [backend](04-backend.md)
4. [API](05-api.md), [processamento assíncrono](06-processamento-assincrono.md) e [modelo de dados](07-modelo-de-dados.md)
5. [Segurança e privacidade](08-seguranca-e-privacidade.md) e [infraestrutura](09-infraestrutura-e-execucao.md)
6. [Testes](10-testes-e-qualidade.md), [rastreabilidade](11-rastreabilidade-de-funcoes.md), [operação](12-operacao-e-diagnostico.md) e [riscos](13-riscos-e-evolucao.md)

## Mapa dos documentos

| Documento | Conteúdo |
| --- | --- |
| [01 — Visão geral](01-visao-geral.md) | Problema, atores, escopo, glossário, requisitos funcionais e não funcionais |
| [02 — Arquitetura](02-arquitetura.md) | Containers, comunicação, decisões, acoplamentos e extensibilidade |
| [03 — Frontend](03-frontend.md) | Rotas, páginas, componentes, estado, cliente HTTP e chamadas principais |
| [04 — Backend](04-backend.md) | FastAPI, camadas, configuração, modelos, services, providers e tarefas |
| [05 — API](05-api.md) | Contrato efetivamente implementado, token, respostas e efeitos colaterais |
| [06 — Processamento assíncrono](06-processamento-assincrono.md) | Celery, Redis, mídia, Whisper, Gemini, limpeza, falhas e estados |
| [07 — Modelo de dados](07-modelo-de-dados.md) | Entidades, dicionário de dados, ER e ciclo dos dados |
| [08 — Segurança e privacidade](08-seguranca-e-privacidade.md) | Controles existentes, fronteiras, limitações, riscos e recomendações |
| [09 — Infraestrutura e execução](09-infraestrutura-e-execucao.md) | Compose, imagens, portas, volumes, variáveis e execução |
| [10 — Testes e qualidade](10-testes-e-qualidade.md) | Cobertura localizada, comandos, lacunas e validações |
| [11 — Rastreabilidade](11-rastreabilidade-de-funcoes.md) | Ligações entre componentes, funções, endpoints, serviços e tarefas |
| [12 — Operação e diagnóstico](12-operacao-e-diagnostico.md) | Saúde, logs, banco, Redis, fila, mídia e limpeza segura |
| [13 — Riscos e evolução](13-riscos-e-evolucao.md) | Divergências, riscos priorizados e evolução recomendada |
| [14 — Relatório de varredura (dez/2026)](14-relatorio-varredura-2026-12.md) | Revisão completa, custo da transcrição e recomendação de hospedagem |
| [15 — Plano de implementação](15-plano-de-implementacao.md) | Etapas verificáveis para aplicar as melhorias do relatório 14 |

## Relação dos diagramas

| Diagrama | Local |
| --- | --- |
| Contexto do sistema | [01-visao-geral.md](01-visao-geral.md#diagrama-de-contexto) |
| Containers | [02-arquitetura.md](02-arquitetura.md#diagrama-de-containers) |
| Componentes e dependências do frontend | [03-frontend.md](03-frontend.md#diagramas-do-frontend) |
| Componentes e dependências do backend | [04-backend.md](04-backend.md#diagramas-do-backend) |
| Sequências de download e exclusão | [05-api.md](05-api.md#sequências-da-api) |
| Upload/transcrição, Gemini e máquina de estados | [06-processamento-assincrono.md](06-processamento-assincrono.md#diagramas-dos-fluxos-assíncronos) |
| Entidade-relacionamento e fluxo de dados | [07-modelo-de-dados.md](07-modelo-de-dados.md#diagramas-de-dados) |
| Fronteiras de confiança | [08-seguranca-e-privacidade.md](08-seguranca-e-privacidade.md#diagrama-de-fronteiras-de-confiança) |
| Implantação | [09-infraestrutura-e-execucao.md](09-infraestrutura-e-execucao.md#diagrama-de-implantação) |
| Grafos de chamadas do backend por fluxo | [11-rastreabilidade-de-funcoes.md](11-rastreabilidade-de-funcoes.md#grafos-de-chamadas-do-backend) |

## Convenções de evidência

- **Comprovado:** observado diretamente no código ou configuração citados.
- **Inferência:** conclusão provável, mas sem justificativa registrada pelo autor.
- **Não identificado:** o repositório não fornece a informação.
- **Recomendação:** melhoria ainda não implementada.

Os links para código são relativos a este diretório. Alterações locais preexistentes foram consideradas na análise, especialmente a seleção de versão `original`/`reviewed` em downloads; nenhum arquivo funcional foi modificado pela produção desta documentação.
