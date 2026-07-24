# 11 — Rastreabilidade de funções

## Inventário do repositório

Arquivos gerados, lockfile, caches e artefatos de teste foram omitidos individualmente. O lockfile continua sendo a fonte de resolução exata do npm.

| Caminho | Tipo | Responsabilidade | Principais dependências |
| --- | --- | --- | --- |
| [`README.md`](../README.md) | documentação | Visão original e execução | Código/configuração para verificação |
| [`.env.example`](../.env.example) | configuração | Catálogo de ambiente | Pydantic/Compose |
| [`docker-compose.yml`](../docker-compose.yml) | infraestrutura | Cinco serviços e quatro volumes | Docker |
| [`backend/Dockerfile`](../backend/Dockerfile) | build/runtime | API/worker Python, FFmpeg e usuário | requirements |
| [`backend/requirements.txt`](../backend/requirements.txt) | dependências | Runtime Python fixado | pip |
| [`backend/pyproject.toml`](../backend/pyproject.toml) | qualidade | Ruff e pytest | ferramentas dev |
| [`backend/app/main.py`](../backend/app/main.py) | entrada HTTP | FastAPI, lifespan, middleware e health | api/core/provider |
| [`backend/app/core`](../backend/app/core) | núcleo | settings, DB e logging | Pydantic, SQLAlchemy, structlog |
| [`backend/app/api`](../backend/app/api) | adapters HTTP | rotas e dependencies | models/schemas/services/workers |
| [`backend/app/models`](../backend/app/models) | persistência | entidades e estados | SQLAlchemy |
| [`backend/app/schemas`](../backend/app/schemas) | contratos | entrada/saída HTTP | Pydantic |
| [`backend/app/services`](../backend/app/services) | serviços | mídia, storage, segurança e export | stdlib, filetype, FFmpeg |
| [`backend/app/providers`](../backend/app/providers) | integrações | faster-whisper e Gemini | modelo local, httpx |
| [`backend/app/workers`](../backend/app/workers) | assíncrono | Celery e tarefas | Redis, DB, services/providers |
| [`backend/tests`](../backend/tests) | testes | API, jobs, mídia e export | pytest, mocks, SQLite |
| [`frontend/Dockerfile`](../frontend/Dockerfile) | build/runtime | Vite build e Nginx | Node/Nginx |
| [`frontend/nginx.conf`](../frontend/nginx.conf) | proxy | SPA, cache e `/api/` | backend |
| [`frontend/src/main.tsx`](../frontend/src/main.tsx) | entrada SPA | Montagem React | App, CSS |
| [`frontend/src/App.tsx`](../frontend/src/App.tsx) | roteamento | Router e páginas | React Router |
| [`frontend/src/pages`](../frontend/src/pages) | apresentação/orquestração | Upload, polling, resultado e legal | components/lib |
| [`frontend/src/components`](../frontend/src/components) | UI | Layout, upload, progresso e ad slot | React/Tailwind |
| [`frontend/src/lib`](../frontend/src/lib) | integração/contratos | HTTP, token e tipos | Web APIs |
| [`frontend/tests`](../frontend/tests) | testes E2E | Home e resultado mockado | Playwright |
| [`frontend/package.json`](../frontend/package.json) | dependências/scripts | Build, lint e E2E | npm |
| [`frontend/vite.config.ts`](../frontend/vite.config.ts) | dev server | React e proxy | Vite |
| [`frontend/playwright.config.ts`](../frontend/playwright.config.ts) | teste | browsers e preview | Playwright |
| [`docs/design`](design) | ativo visual | Imagem conceitual preexistente | não participa do runtime |

## Matriz geral de símbolos

| Símbolo | Arquivo | Chamado por | Chama/depende de | Responsabilidade/efeito |
| --- | --- | --- | --- | --- |
| `lifespan` | `main.py` | FastAPI | settings, `create_all` | Cria storage/tabelas |
| `health` | `main.py` | GET health | settings, Gemini | Resposta configuracional |
| `owned_job` | `api/dependencies.py` | endpoints por job | DB, `token_matches` | Autoriza por posse |
| `create_transcription` | `api/transcriptions.py` | POST | rate, storage, mídia, DB, Celery | Cria trabalho |
| `get_transcription` | mesmo | GET | `serialize_job` | Consulta trabalho |
| `enhance` | mesmo | POST | settings, `enhance_result.delay` | Publica IA |
| `download` | mesmo | GET | export service | Serializa resultado |
| `delete_transcription` | mesmo | DELETE | storage, DB | Exclui trabalho |
| `enforce_rate_limit` | mesmo | create | Redis, query SQL | Controla abuso |
| `serialize_job` | mesmo | get | schemas/models | Oculta campos internos |
| `sniff_media` | `services/media.py` | create | filetype/allowlists | Validação inicial |
| `probe_media` | mesmo | worker | FFprobe | Duração/integridade |
| `preprocess_audio` | mesmo | worker | FFmpeg | WAV mono 16 kHz |
| `FasterWhisperProvider.transcribe` | `providers/transcription.py` | worker | `_get_model`, Whisper | Texto/segmentos |
| `GeminiProvider.enhance` | `providers/gemini.py` | enhancement | httpx, JSON | Aprimora texto |
| `update_job` | `workers/tasks.py` | transcribe | SessionLocal | Estado/progresso |
| `transcribe_job` | mesmo | Celery | mídia, provider, storage, DB | Pipeline principal |
| `enhance_result` | mesmo | Celery | Gemini, DB | Pipeline opcional |
| `cleanup_expired` | mesmo | Celery beat | DB, storage | Retenção |
| `HomePage.submit` | `HomePage.tsx` | UploadCard | upload, saveToken, navigate | Orquestra upload |
| `ProcessingPage.poll` | `ProcessingPage.tsx` | timer | getJob, navigate | Polling principal |
| `ResultPage.load` | `ResultPage.tsx` | effect/enhance/timer | getJob | Carrega e observa IA |
| `authorized` | `lib/api.ts` | get/remove/enhance/download | tokenFor, fetch | Request protegido |

## Fluxo de upload

| Ordem | Símbolo | Arquivo | Chamado por | Chama | Resultado |
| ---: | --- | --- | --- | --- | --- |
| 1 | `UploadCard` | `components/UploadCard.tsx` | usuário | `onSubmit` | File + idioma |
| 2 | `HomePage.submit` | `pages/HomePage.tsx` | UploadCard | `uploadTranscription` | loading/erro |
| 3 | `uploadTranscription` | `lib/api.ts` | submit | XHR POST | `CreatedJob` |
| 4 | `create_transcription` | `api/transcriptions.py` | FastAPI | `client_ip`, rate, storage | arquivo gravado |
| 5 | `enforce_rate_limit` | mesmo | create | Redis e SQL count | permite ou 429 |
| 6 | `safe_display_filename` | `services/security.py` | create | sanitização | nome exibível |
| 7 | `sniff_media` | `services/media.py` | create | filetype | MIME ou erro |
| 8 | `new_access_token`/`hash_value` | `services/security.py` | create | secrets/SHA-256 | token + hash |
| 9 | `Session.commit` | SQLAlchemy | create | PostgreSQL | job pending |
| 10 | `transcribe_job.delay` | `workers/tasks.py` | create | Redis/Celery | tarefa publicada |
| 11 | `saveToken` | `lib/api.ts` | submit | sessionStorage | token local |
| 12 | `navigate` | `HomePage.tsx` | submit | React Router | tela processando |

## Fluxo de transcrição

| Ordem | Símbolo | Arquivo | Chamado por | Chama | Resultado |
| ---: | --- | --- | --- | --- | --- |
| 1 | `transcribe_job` | `workers/tasks.py` | Celery | `update_job` | validating 10 |
| 2 | `storage.path_for` | `services/storage.py` | task | pathlib | source seguro |
| 3 | `probe_media` | `services/media.py` | task | FFprobe | duração |
| 4 | bloco DB | `workers/tasks.py` | task | SessionLocal | preprocessing 25 |
| 5 | `tempfile.mkdtemp` | stdlib | task | volume | workdir |
| 6 | `preprocess_audio` | `services/media.py` | task | FFmpeg | audio.wav |
| 7 | `update_job` | `workers/tasks.py` | task | DB | transcribing 45 |
| 8 | `provider.transcribe` | `providers/transcription.py` | task | Whisper | `TranscriptionData` |
| 9 | `TranscriptionResult` | `models/transcription.py` | task | DB | texto/segmentos |
| 10 | commits finais | `workers/tasks.py` | task | DB | post_processing 90 → completed 100 |
| 11 | `storage.delete_workdir` | `services/storage.py` | finally | shutil | WAV removido |
| 12 | `source.unlink` | pathlib | finally | filesystem | original removido |

## Fluxo de polling

| Ordem | Símbolo | Arquivo | Chamado por | Chama | Resultado |
| ---: | --- | --- | --- | --- | --- |
| 1 | `ProcessingPage.useEffect` | `ProcessingPage.tsx` | mount | `poll` | execução imediata |
| 2 | `ProcessingPage.poll` | mesmo | effect/timer | `getJob` | `Job` |
| 3 | `getJob` | `lib/api.ts` | poll/load | `authorized` | JSON tipado estaticamente |
| 4 | `tokenFor` | `lib/api.ts` | authorized | sessionStorage | token ou erro |
| 5 | `owned_job` | `api/dependencies.py` | FastAPI | DB/token | job autorizado |
| 6 | `get_transcription` | `api/transcriptions.py` | router | `serialize_job` | JobOut |
| 7 | `setTimeout` | `ProcessingPage.tsx` | poll true | poll após 2 s | repetição |
| 8 | `navigate` | mesmo | status completed | router | resultado |

## Fluxo de aprimoramento com IA

| Ordem | Símbolo | Arquivo | Chamado por | Chama | Resultado |
| ---: | --- | --- | --- | --- | --- |
| 1 | `ResultPage.enhance` | `ResultPage.tsx` | usuário | `enhanceJob` | request de 6 ações |
| 2 | `enhanceJob` | `lib/api.ts` | page | `authorized` POST | 202 ou erro |
| 3 | `enhance` | `api/transcriptions.py` | FastAPI | precondições, `.delay` | tarefa publicada |
| 4 | `enhance_result` | `workers/tasks.py` | Celery | DB | processing + raw_text |
| 5 | `GeminiProvider.enhance` | `providers/gemini.py` | task | `httpx.post` | seis campos filtrados |
| 6 | bloco DB | `workers/tasks.py` | task | `setattr`, commit | completed/failed |
| 7 | `ResultPage.load` | `ResultPage.tsx` | enhance/timer | `getJob` | UI atualizada se polling continuar |

## Fluxo de exportação

| Ordem | Símbolo | Arquivo | Chamado por | Chama | Resultado |
| ---: | --- | --- | --- | --- | --- |
| 1 | `downloadJob` | `lib/api.ts` | botão ResultPage | `authorized` | Response |
| 2 | `download` | `api/transcriptions.py` | FastAPI | precondições/seleção | texto escolhido |
| 3 | `to_srt`/`to_vtt`/`to_json` | `services/export.py` | download | `_timestamp`/json | conteúdo UTF-8 |
| 4 | `Response` | FastAPI | download | header attachment | bytes |
| 5 | `URL.createObjectURL` | Web API | downloadJob | Blob | URL temporária |
| 6 | `anchor.click` | Web API | downloadJob | navegador | arquivo local |

## Fluxo de exclusão

| Ordem | Símbolo | Arquivo | Chamado por | Chama | Resultado |
| ---: | --- | --- | --- | --- | --- |
| 1 | `ProcessingPage.cancel` ou `ResultPage.remove` | páginas | usuário | confirm, `removeJob` | confirmação |
| 2 | `removeJob` | `lib/api.ts` | página | `authorized` DELETE | 204 |
| 3 | `delete_transcription` | `api/transcriptions.py` | FastAPI | storage, DB | arquivo/job removidos |
| 4 | `clearToken` | `lib/api.ts` | removeJob | sessionStorage | token removido |
| 5 | `navigate` | página | handler | router | início |

## Fluxo de limpeza automática

| Ordem | Símbolo | Arquivo | Chamado por | Chama | Resultado |
| ---: | --- | --- | --- | --- | --- |
| 1 | `beat_schedule` | `workers/celery_app.py` | Celery beat | publica task horária | mensagem |
| 2 | `cleanup_expired` | `workers/tasks.py` | worker | query `expires_at <= now` | lista de jobs |
| 3 | `storage.delete` | `services/storage.py` | cleanup | unlink | original removido |
| 4 | atribuição `expired` | `workers/tasks.py` | cleanup | model | estado efêmero |
| 5 | `db.delete`/`commit` | SQLAlchemy | cleanup | cascade | job/result removidos |

## Grafos de chamadas do backend

### Criação e processamento

Este grafo conecta o endpoint aos controles, fila e worker sem misturar enhancement/download.

```mermaid
flowchart TB
    Create["create_transcription"] --> IP["client_ip"]
    Create --> Rate["enforce_rate_limit"]
    Rate --> Redis["redis_client.incr e expire"]
    Rate --> Count["SQL count active jobs"]
    Create --> Safe["safe_display_filename"]
    Create --> Path["storage.path_for"]
    Create --> Sniff["sniff_media"]
    Create --> Token["new_access_token e hash_value"]
    Create --> Delay["transcribe_job.delay"]
    Delay --> Task["transcribe_job"]
    Task --> Update["update_job"]
    Task --> Probe["probe_media"]
    Task --> Pre["preprocess_audio"]
    Task --> Provider["provider.transcribe"]
    Provider --> Model["FasterWhisperProvider._get_model"]
    Task --> Result["TranscriptionResult"]
    Task --> Cleanup["storage.delete_workdir e source.unlink"]
```

#### Como interpretar

Validação inicial ocorre antes da fila; duração e decodificação ocorrem depois. Compensação na falha de `delay` está no endpoint, enquanto falhas do pipeline são persistidas pelo task.

### Consulta, exportação e exclusão

Todos os ramos passam pela mesma dependência de propriedade.

```mermaid
flowchart TB
    Owned["owned_job"] --> Match["token_matches"]
    Match --> Hash["hash_value"]
    Get["get_transcription"] --> Owned
    Get --> Serialize["serialize_job"]
    Download["download"] --> Owned
    Download --> SRT["to_srt"]
    Download --> VTT["to_vtt"]
    Download --> JSON["to_json"]
    Delete["delete_transcription"] --> Owned
    Delete --> Storage["storage.delete"]
    Delete --> DB["db.delete e commit"]
```

#### Como interpretar

`OwnedJob` é resolvido pelo FastAPI antes da função endpoint. Export é apenas serialização; delete afeta storage e banco, mas não a fila.

### IA e expiração

O grafo separa as duas tarefas auxiliares.

```mermaid
flowchart TB
    Enhance["enhance"] --> Delay["enhance_result.delay"]
    Delay --> Task["enhance_result"]
    Task --> Gemini["gemini.enhance"]
    Gemini --> HTTP["httpx.post"]
    Task --> Persist["setattr e commit"]
    Beat["beat_schedule"] --> Cleanup["cleanup_expired"]
    Cleanup --> Query["select expires_at"]
    Cleanup --> DeleteFile["storage.delete"]
    Cleanup --> DeleteDB["db.delete e commit"]
```

#### Como interpretar

IA e limpeza compartilham worker/fila/banco com a transcrição. Não há fila ou prioridade distinta para impedir que uma transcrição longa atrase a limpeza.

## Índice de símbolos

- Frontend: [`App`, router](../frontend/src/App.tsx); [`HomePage`, `submit`](../frontend/src/pages/HomePage.tsx); [`ProcessingPage`, `poll`, `cancel`](../frontend/src/pages/ProcessingPage.tsx); [`ResultPage`, `load`, `copy`, `remove`, `enhance`, `Segments`](../frontend/src/pages/ResultPage.tsx); [`UploadCard`](../frontend/src/components/UploadCard.tsx); [`StatusProgress`](../frontend/src/components/StatusProgress.tsx); [`uploadTranscription`, `authorized`, `getJob`, `removeJob`, `enhanceJob`, `downloadJob`, token helpers](../frontend/src/lib/api.ts).
- API: [`client_ip`, `enforce_rate_limit`, `serialize_job`, endpoints](../backend/app/api/transcriptions.py); [`owned_job`](../backend/app/api/dependencies.py); [`health`, `lifespan`, middleware/handlers](../backend/app/main.py).
- Domínio/dados: [`JobStatus`, `TranscriptionJob`, `TranscriptionResult`](../backend/app/models/transcription.py); [schemas](../backend/app/schemas/transcription.py).
- Services: [segurança](../backend/app/services/security.py), [storage](../backend/app/services/storage.py), [mídia](../backend/app/services/media.py), [exportação](../backend/app/services/export.py).
- Providers/workers: [transcrição](../backend/app/providers/transcription.py), [Gemini](../backend/app/providers/gemini.py), [Celery](../backend/app/workers/celery_app.py), [tarefas](../backend/app/workers/tasks.py).
