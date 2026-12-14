# 04 — Backend

## Inicialização FastAPI

[`backend/app/main.py`](../backend/app/main.py) configura logging na importação, cria a aplicação e registra CORS, middleware de headers, handler de `RequestValidationError`, health/readiness e router de transcrições. No `lifespan`, cria o diretório de storage e chama `Base.metadata.create_all(bind=engine)` somente quando `AUTO_CREATE_SCHEMA=true`. Produção desabilita essa opção e executa migrations Alembic antes da API.

O OpenAPI fica em `/api/openapi.json` e Swagger UI em `/api/docs`. O health real é `/api/v1/health` porque usa `settings.api_prefix`.

## Configuração, banco e logging

`Settings` usa Pydantic Settings, lê `.env`, ignora chaves extras e valida limites numéricos. `get_settings` é cacheado; `settings` é um singleton importado por todos os módulos. O default fora do Compose é SQLite, Redis local e `./storage`.

[`database.py`](../backend/app/core/database.py) cria engine com `pool_pre_ping`, argumento especial para SQLite e sessões com `expire_on_commit=False`. `get_db` fecha a sessão por request. Tarefas usam `SessionLocal` em blocos contextuais.

[`logging.py`](../backend/app/core/logging.py) produz JSON para chamadas via structlog. O único evento de negócio explícito encontrado é `transcription_failed`, com `job_id` e `error_type`. Logs padrão de Uvicorn, FastAPI, Celery, httpx e subprocessos não são unificados por esse wrapper.

## Middleware, CORS e exceções

CORS aceita somente `settings.frontend_url`, sem credenciais, com métodos GET/POST/DELETE/OPTIONS e headers Content-Type/X-Transcription-Token. O middleware adiciona `nosniff`, `DENY`, referrer/permissions policy e CSP `default-src 'none'` a todas as respostas da API. Nginx repete parte dos headers no frontend.

Erros de validação Pydantic são reduzidos a uma mensagem 422 sem detalhes. Erros esperados de domínio são convertidos em `HTTPException` nos endpoints/services. Não há handler global de exceção; falhas não capturadas seguem o comportamento padrão da FastAPI.

## Diagramas do backend

### Componentes

O diagrama mostra as relações arquiteturais, não cada import utilitário.

```mermaid
flowchart TB
    App["FastAPI app"] --> Router["router transcriptions"]
    App --> Config["Settings"]
    App --> DB["database e lifespan"]
    Router --> Deps["owned_job e DbSession"]
    Router --> Schemas["schemas transcription"]
    Router --> Models["models transcription"]
    Router --> Security["services security"]
    Router --> Storage["services storage"]
    Router --> Media["services media"]
    Router --> Export["services export"]
    Router --> Tasks["Celery tasks"]
    Tasks --> Models
    Tasks --> Storage
    Tasks --> Media
    Tasks --> Whisper["TranscriptionProvider"]
    Tasks --> Gemini["GeminiProvider"]
    DB --> SQL[("PostgreSQL ou SQLite")]
    Tasks --> Redis[("Redis e Celery")]
    Storage --> Files[("Filesystem compartilhado")]
```

#### Como interpretar

O router coordena o request e publica tarefas. A execução pesada sai do processo HTTP, mas tarefas acessam diretamente modelos, sessões, storage, mídia e providers.

### Dependências internas

Este grafo enfatiza direção de imports. `tasks` é um ponto de convergência e `transcriptions` importa as próprias tarefas para publicação.

```mermaid
flowchart LR
    Main["main"] --> API["api/transcriptions"]
    Main --> Core["core"]
    API --> Deps["api/dependencies"]
    API --> Schemas["schemas"]
    API --> Models["models"]
    API --> Services["services"]
    API --> Tasks["workers/tasks"]
    Deps --> Models
    Deps --> Security["services/security"]
    Tasks --> Celery["workers/celery_app"]
    Tasks --> Models
    Tasks --> Media["services/media"]
    Tasks --> Storage["services/storage"]
    Tasks --> Providers["providers"]
    Models --> Database["core/database"]
    Services --> Config["core/config"]
    Providers --> Config
    Celery --> Config
```

#### Como interpretar

Não existe camada de application service ou repositório. Endpoints e tarefas são os orquestradores; models são compartilhados diretamente. A dependência `main → api → tasks → celery_app` inicializa cliente Redis/Celery durante imports.

## Inventário de módulos e símbolos

| Módulo | Símbolos principais | Responsabilidade | Dependências |
| --- | --- | --- | --- |
| `app.main` | `lifespan`, `security_headers`, `validation_error`, `health`, `app` | Bootstrap HTTP | FastAPI, settings, DB, Gemini |
| `core.config` | `Settings`, `get_settings`, `settings` | Configuração por ambiente | Pydantic Settings |
| `core.database` | `Base`, `engine`, `SessionLocal`, `get_db` | Persistência e sessões | SQLAlchemy |
| `core.logging` | `configure_logging` | Logging JSON | logging, structlog |
| `api.dependencies` | `owned_job`, `DbSession`, `OwnedJob` | Sessão e autorização de propriedade | FastAPI, models, security |
| `api.transcriptions` | endpoints, `client_ip`, `enforce_rate_limit`, `serialize_job` | API e orquestração de upload | Redis, SQLAlchemy, services, tasks |
| `models.transcription` | `JobStatus`, `TranscriptionJob`, `TranscriptionResult`, `utcnow` | Modelo persistido | SQLAlchemy |
| `schemas.transcription` | `SegmentOut`, `ResultOut`, `JobCreated`, `JobOut`, `EnhanceRequest`, `HealthOut` | Contratos HTTP | Pydantic, model enum |
| `services.security` | `new_access_token`, `hash_value`, `token_matches`, `safe_display_filename` | Token, hash e filename exibível | stdlib |
| `services.storage` | `StorageService`, `LocalStorageService`, `storage` | Paths e remoção segura | pathlib, shutil, settings |
| `services.media` | `sniff_media`, `probe_media`, `preprocess_audio`, tipos/constantes | Validação e conversão | filetype, FFprobe, FFmpeg |
| `services.export` | `_timestamp`, `to_srt`, `to_vtt`, `to_json` | Serialização de download | json |
| `providers.base` | `TranscriptionData`, `TranscriptionProvider` | Contrato base de provedores | stdlib |
| `providers.groq` | `GroqProvider`, `GroqUnavailableError`, `groq` | Transcrição externa via Groq API | httpx, pydantic, subprocess |
| `providers.transcription` | `TranscriptionData`, `TranscriptionProvider`, `FasterWhisperProvider`, `FallbackProvider`, `provider` | Inferência Whisper + fallback Groq/local | faster-whisper, settings |
| `providers.gemini` | `GeminiUnavailableError`, `GeminiProvider`, `gemini` | Integração textual externa | httpx, settings |
| `workers.celery_app` | `celery_app` | Broker/backend e beat | Celery, settings |
| `workers.tasks` | `update_job`, `transcribe_job`, `enhance_result`, `cleanup_expired` | Processamento assíncrono | DB, services, providers |

## Models, schemas e serialização

Os models SQLAlchemy e schemas Pydantic são distintos. `serialize_job` constrói `ResultOut`/`JobOut` explicitamente, excluindo campos internos como hashes, stored filename e IDs do resultado. `SegmentOut` aceita `speaker`, embora o provider atual nunca o produza. `EnhanceRequest.actions` aceita somente seis literais e de uma a seis entradas; não impede duplicatas.

## Services e providers

`LocalStorageService.path_for` reduz o nome a `Path.name`, resolve o caminho e exige que o pai seja a raiz. `delete_workdir` só aceita descendentes da raiz. `sniff_media` combina extensão e assinatura via `filetype`, mas usa o MIME declarado se a biblioteca não reconhecer o conteúdo. A validação definitiva ocorre no worker com FFprobe.

`FasterWhisperProvider` carrega o modelo uma vez por processo, sob `Lock`, e produz segmentos arredondados a milissegundos. `GeminiProvider` monta um prompt com delimitação do transcript, chama REST v1beta e filtra seis chaves da resposta; os tipos do JSON retornado não são validados antes de persistir.

## Workers e tratamento de erro

`transcribe_job` não tem retry (`max_retries=0`). Atualiza estados em commits sucessivos, cria um workdir, converte e transcreve. Qualquer `Exception` capturada marca `failed`; erros de mídia preservam mensagem controlada, outros viram mensagem genérica. Workdir e original são removidos em `finally`, se o processo continuar executando.

`enhance_result` marca `processing`, chama Gemini e marca `completed`; apenas `GeminiUnavailableError` muda para `failed`. `cleanup_expired` apaga mídia e registro. Embora atribua `JobStatus.expired`, a entidade é deletada no mesmo commit, portanto esse estado não permanece para consulta.
