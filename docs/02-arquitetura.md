# 02 — Arquitetura

## Estilo e limites

O código forma um monólito modular com separação de processos. O frontend é uma Single-Page Application (SPA); a FastAPI é o limite HTTP e de autorização; o worker Celery concentra operações longas. O banco e o volume compartilhado são os pontos de coordenação. Não há comunicação direta navegador–Redis, navegador–banco ou API–Whisper.

No backend, a divisão observada é `api` → `services/providers/workers` → `models/core`. Controllers são relativamente finos, embora [`create_transcription`](../backend/app/api/transcriptions.py) também faça streaming para disco, transação do job e compensação de falha da fila. O worker usa sessões SQLAlchemy próprias, não uma camada de repositório.

## Diagrama de containers

As arestas distinguem HTTP, fila, persistência, arquivo e integração externa. Nginx entrega o frontend e encaminha `/api/`; a porta 8000 da API também é publicada pelo Compose.

```mermaid
flowchart TB
    Browser["Navegador"] -->|HTTP porta 3000| Nginx["Nginx e SPA React"]
    Nginx -->|proxy HTTP /api| API["API FastAPI porta 8000"]
    API -->|SQL| DB[("PostgreSQL")]
    API -->|publica tarefa e rate limit| Redis[("Redis")]
    API -->|grava e remove mídia| Storage[("Volume uploads")]
    Redis -->|entrega tarefa| Worker["Celery worker e beat"]
    Worker -->|SQL| DB
    Worker -->|lê e remove arquivos| Storage
    Worker -->|subprocesso| Probe["FFprobe"]
    Worker -->|subprocesso| FFmpeg["FFmpeg"]
    Worker -->|chamada Python local| Whisper["faster-whisper"]
    Worker -->|HTTPS somente texto| Gemini["Google Gemini API"]
    Whisper -->|cache de modelo| Cache[("Volume whisper_cache")]
```

### Como interpretar

O upload entra pela API e é gravado antes da publicação. A mensagem Celery contém o ID, não os bytes. O worker encontra a mídia pelo `stored_filename`, escreve o resultado no banco e apaga a mídia; o navegador observa essas mudanças por polling HTTP.

## Comunicação síncrona e assíncrona

| Comunicação | Tipo | Dados | Implementação |
| --- | --- | --- | --- |
| Navegador → API | Síncrona HTTP | multipart, idioma, token, ações | XHR/fetch em [`api.ts`](../frontend/src/lib/api.ts) |
| API → PostgreSQL | Síncrona SQL | job, status e resultado | SQLAlchemy em [`database.py`](../backend/app/core/database.py) |
| API → Redis | Síncrona no ato de publicar | ID do job, ações; contador de IP | `.delay()`, `Redis.incr` |
| Redis → worker | Assíncrona | tarefa serializada em JSON | [`celery_app.py`](../backend/app/workers/celery_app.py) |
| API/worker → disco | Síncrona local | original e WAV temporário | [`storage.py`](../backend/app/services/storage.py) |
| Worker → Gemini | Síncrona dentro da tarefa | prompt contendo texto | `httpx.post`, timeout de 90 s |
| Navegador → API | Polling HTTP | ID + token | timer de 2 s nas páginas |

## Módulos e responsabilidades

| Área | Responsabilidade | Dependências relevantes |
| --- | --- | --- |
| `frontend/src/pages` | Orquestrar fluxos e estado de tela | Router, componentes, `lib/api` |
| `frontend/src/components` | Layout, upload, progresso e publicidade placeholder | React, lucide-react |
| `frontend/src/lib` | Contratos TypeScript, HTTP e token de sessão | XHR, Fetch, Web APIs |
| `backend/app/api` | Endpoints, autorização, upload, rate limit e serialização | SQLAlchemy, Redis, services, tarefas |
| `backend/app/core` | Settings, engine/sessões e logging | Pydantic Settings, SQLAlchemy, structlog |
| `backend/app/models` | Entidades e enum persistidos | SQLAlchemy |
| `backend/app/schemas` | Contratos HTTP | Pydantic |
| `backend/app/services` | Segurança, storage, mídia e exportação | hashlib, filesystem, subprocess, filetype |
| `backend/app/providers` | Whisper e Gemini | faster-whisper, httpx |
| `backend/app/workers` | Celery e processos de transcrição, IA e limpeza | Redis, banco, services/providers |

## Decisões arquiteturais

| Decisão | Evidência | Benefício | Trade-off | Classificação |
| --- | --- | --- | --- | --- |
| Separar API e worker | Serviços `backend` e `worker`; `.delay()` | API não executa Whisper no request | Operação distribuída e consistência eventual | explícita no código |
| Transportar só o ID na fila | `transcribe_job.delay(job.id)` | Mensagem pequena | Exige banco e volume acessíveis ao worker | explícita |
| Persistir status para polling | `JobStatus`, `ProcessingPage.poll` | Cliente simples e recuperável na sessão | Consultas repetidas e latência de até 2 s | explícita |
| Autorização por token sem conta | `JobCreated`, `owned_job`, `sessionStorage` | Fluxo anônimo | Token perdido não é recuperável | explícita |
| Processar Whisper localmente | `FasterWhisperProvider` no worker | Mídia não sai para transcrição | CPU/RAM e cache pesados | explícita |
| Tornar Gemini opcional e textual | `settings.gemini_api_key`, `enhance_result` | Função principal independe de IA externa | Texto passa a terceiro quando acionado | explícita |
| Guardar segmentos em JSON | coluna `segments` | Leitura/gravação conjunta simples | Busca e edição por segmento são difíceis | explícita; justificativa é inferência |
| Usar providers | ABC de transcrição e classe Gemini | Centraliza integrações | `provider` e `gemini` são singletons globais | explícita |
| Usar storage local compartilhado | volume `uploads`, `LocalStorageService` | Implementação simples | Acopla API/worker ao mesmo filesystem | explícita |
| Criar tabelas no startup | `Base.metadata.create_all` no `lifespan`, apenas quando `AUTO_CREATE_SCHEMA=true` | Inicialização simples em desenvolvimento/testes | Produção usa Alembic | explícita |
| Introduzir migrations Alembic | Ausentes no repositório | Evolução controlada | Custo operacional adicional | recomendada |

Não há Architecture Decision Records (ADRs); benefícios e trade-offs acima são análise técnica, não justificativas atribuídas ao autor.

## Acoplamentos e extensibilidade

`TranscriptionProvider` é uma abstração real e `provider` pode ser substituído em código/testes. `StorageService` é um `Protocol`, mas os consumidores importam o singleton concreto `storage`; mudar para S3 requer tratar APIs baseadas em `Path`, FFprobe/FFmpeg e download/limpeza. `GeminiProvider` não implementa uma interface comum. `DbSession` desacopla a sessão dos endpoints via FastAPI, enquanto tarefas abrem `SessionLocal` diretamente.

Os principais acoplamentos são:

- job e arquivo unidos por `stored_filename`;
- API e worker dependentes das mesmas configurações e schema;
- Redis usado simultaneamente como broker, result backend e contador de rate limit;
- worker e beat executados no mesmo container/comando;
- frontend dependente dos literais de estado e do formato Pydantic, sem geração automática de cliente.

## Dependências externas comprovadas

As versões Python estão fixadas em [`backend/requirements.txt`](../backend/requirements.txt); as versões web, em [`frontend/package.json`](../frontend/package.json) e no lock. FFmpeg/FFprobe vêm do pacote `ffmpeg` instalado no [`backend/Dockerfile`](../backend/Dockerfile). PostgreSQL 16, Redis 7, Node 20, Python 3.11 e Nginx 1.27 são definidos pelos Dockerfiles/Compose. O endpoint Gemini usa `generativelanguage.googleapis.com/v1beta` e o modelo configurável.

## Comportamento transacional

No upload, o arquivo é concluído antes do `INSERT`; o job é commitado antes da publicação. Se `.delay()` falhar, há compensação que apaga arquivo e registro. Não há compensação explícita se o commit inicial falhar. No worker, criação do resultado e conclusão do job ocorrem em commits distintos; uma interrupção entre eles pode deixar `post_processing` com resultado persistido. O aprimoramento também usa commits distintos para `processing` e `completed/failed`.
