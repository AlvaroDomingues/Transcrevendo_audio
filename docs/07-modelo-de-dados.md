# 07 — Modelo de dados

## Entidades e relacionamentos

Há duas entidades SQLAlchemy em [`backend/app/models/transcription.py`](../backend/app/models/transcription.py): `TranscriptionJob` representa ciclo de vida/propriedade; `TranscriptionResult` guarda a saída. O relacionamento é um-para-zero-ou-um durante o processamento e um-para-um depois da criação do resultado. `job_id` é FK única e o relacionamento ORM usa `cascade="all, delete-orphan"`; a FK declara `ON DELETE CASCADE`.

O schema inicial é versionado por Alembic em `backend/alembic/versions`. `Base.metadata.create_all` permanece apenas para desenvolvimento e testes quando `AUTO_CREATE_SCHEMA=true`. Em produção, o Compose executa `alembic upgrade head` antes da API; o banco é PostgreSQL e os testes usam SQLite.

## Enumerações e objetos JSON

`JobStatus`: `pending`, `validating`, `preprocessing`, `transcribing`, `post_processing`, `completed`, `failed`, `expired`.

`segments` é uma lista JSON. O schema público define cada item como `start: float`, `end: float`, `text: string`, `speaker?: string|null`; o provider atual grava somente os três primeiros. `topics`, `tasks` e `decisions` deveriam ser listas de string segundo Pydantic/TypeScript, mas a resposta Gemini não passa por validação de tipo antes do banco.

## Dicionário de dados

| Entidade | Campo | Tipo | Obrigatório | Descrição |
| --- | --- | --- | --- | --- |
| `TranscriptionJob` | `id` | `String(36)` PK | Sim | UUID textual gerado no ORM |
| `TranscriptionJob` | `access_token_hash` | `String(64)` | Sim | SHA-256 hexadecimal do token |
| `TranscriptionJob` | `client_ip_hash` | `String(64)`, índice | Sim | SHA-256 do IP observado pela API |
| `TranscriptionJob` | `original_filename` | `String(255)` | Sim | Nome sanitizado para exibição/download |
| `TranscriptionJob` | `stored_filename` | `String(255)`, único | Sim | UUID hex mais sufixo, usado no volume |
| `TranscriptionJob` | `mime_type` | `String(100)` | Sim | MIME detectado ou declarado aceito |
| `TranscriptionJob` | `size` | `Integer` | Sim | Bytes lidos no upload |
| `TranscriptionJob` | `duration` | `Float` | Não | Segundos retornados pelo FFprobe |
| `TranscriptionJob` | `language` | `String(20)` | Não | Idioma solicitado; nulo para autodetecção |
| `TranscriptionJob` | `status` | `Enum(JobStatus)`, índice | Sim | Estado; default `pending` |
| `TranscriptionJob` | `progress` | `Integer` | Sim | Marco 0, 10, 25, 45, 90 ou 100 |
| `TranscriptionJob` | `error_message` | `Text` | Não | Erro controlado ou mensagem interna genérica |
| `TranscriptionJob` | `created_at` | `DateTime(tz)`, índice | Sim | UTC na criação |
| `TranscriptionJob` | `completed_at` | `DateTime(tz)` | Não | UTC após conclusão |
| `TranscriptionJob` | `expires_at` | `DateTime(tz)`, índice | Sim | UTC calculado no upload |
| `TranscriptionResult` | `id` | `String(36)` PK | Sim | UUID textual |
| `TranscriptionResult` | `job_id` | `String(36)` FK única | Sim | Referência a `transcription_jobs.id` |
| `TranscriptionResult` | `raw_text` | `Text` | Sim | Texto concatenado do Whisper; default vazio |
| `TranscriptionResult` | `reviewed_text` | `Text` | Não | Revisão opcional Gemini |
| `TranscriptionResult` | `summary` | `Text` | Não | Resumo opcional |
| `TranscriptionResult` | `title` | `String(500)` | Não | Título opcional |
| `TranscriptionResult` | `topics` | `JSON` | Não | Tópicos opcionais |
| `TranscriptionResult` | `tasks` | `JSON` | Não | Tarefas opcionais |
| `TranscriptionResult` | `decisions` | `JSON` | Não | Decisões opcionais |
| `TranscriptionResult` | `detected_language` | `String(20)` | Não | Idioma retornado pelo Whisper |
| `TranscriptionResult` | `segments` | `JSON` | Sim | Lista de segmentos; default lista vazia |
| `TranscriptionResult` | `ai_processed` | `Boolean` | Sim | `true` após aprimoramento bem-sucedido |
| `TranscriptionResult` | `ai_status` | `String(30)` | Não | `processing`, `completed` ou `failed` por convenção |
| `TranscriptionResult` | `created_at` | `DateTime(tz)` | Sim | UTC na criação do resultado bruto |

## Índices e cardinalidade

Índices explícitos existem em `client_ip_hash`, `status`, `created_at` e `expires_at`; constraints únicas em `stored_filename` e `TranscriptionResult.job_id` também normalmente criam índices no PostgreSQL. O limite concorrente filtra `client_ip_hash` e `status`, mas não há índice composto. A limpeza filtra `expires_at` e está suportada por índice simples.

## Ciclo de vida dos registros

1. Upload cria job sem resultado.
2. Worker atualiza duração/status/progresso.
3. Pós-processamento cria resultado em commit separado.
4. Conclusão atualiza job.
5. Gemini modifica o mesmo resultado; não cria versão/auditoria.
6. DELETE ou limpeza remove job e resultado.

Não há soft delete, histórico de estado, versionamento da revisão, trilha de auditoria ou campo de tentativa Celery.

## Diagramas de dados

### Entidade-relacionamento

O ER reflete somente tabelas persistidas; Redis e arquivos não são entidades relacionais.

```mermaid
erDiagram
    TRANSCRIPTION_JOBS ||--o| TRANSCRIPTION_RESULTS : possui
    TRANSCRIPTION_JOBS {
        string id PK
        string access_token_hash
        string client_ip_hash
        string original_filename
        string stored_filename UK
        string mime_type
        int size
        float duration
        string language
        enum status
        int progress
        text error_message
        datetime created_at
        datetime completed_at
        datetime expires_at
    }
    TRANSCRIPTION_RESULTS {
        string id PK
        string job_id FK,UK
        text raw_text
        text reviewed_text
        text summary
        string title
        json topics
        json tasks
        json decisions
        string detected_language
        json segments
        boolean ai_processed
        string ai_status
        datetime created_at
    }
```

#### Como interpretar

Um job pode não ter resultado enquanto processa ou falha antes da transcrição. Um resultado pertence obrigatoriamente a um job e sua unicidade impede duas linhas de resultado para o mesmo trabalho.

### Fluxo dos dados

Este diagrama distingue dados efêmeros, persistidos, enviados ao exterior e materializados apenas no cliente.

```mermaid
flowchart TB
    Browser["Navegador"] -->|mídia original e idioma| API["create_transcription"]
    API -->|nome aleatório e bytes| Original[("Mídia no volume")]
    API -->|hash do token e hash do IP| Job[("TranscriptionJob")]
    API -->|token puro| Session[("sessionStorage")]
    Original --> Probe["FFprobe gera metadados"]
    Probe -->|duração| Job
    Original --> FFM["FFmpeg"]
    FFM -->|audio.wav temporário| Audio[("Workdir")]
    Audio --> Whisper["Whisper"]
    Whisper -->|texto bruto, idioma e segmentos| Result[("TranscriptionResult")]
    Result -->|raw_text sob ação explícita| Gemini["Google Gemini"]
    Gemini -->|texto revisado e sínteses| Result
    Result --> Export["Serialização TXT SRT VTT JSON"]
    Export -->|bytes em memória| Browser
    Original -->|finally| Deleted1["apagado"]
    Audio -->|finally| Deleted2["apagado"]
    Job -->|expiração ou DELETE| Deleted3["job e resultado apagados"]
    Session -->|DELETE ou fim da sessão| Deleted4["token puro removido"]
```

#### Como interpretar

O token puro nunca vai ao banco; hashes não voltam no contrato público. Áudio convertido só existe no workdir. Exportações não são salvas no servidor. O texto bruto é o único conteúdo de usuário que sai do ambiente, e somente no fluxo Gemini.

## Consistência e limitações

- Resultado e status `completed` não são atômicos entre si.
- `expired` não é preservado, pois o job é deletado no mesmo commit.
- PostgreSQL guarda JSON sem schema de banco; tipos dependem da aplicação/provider.
- O valor do enum SQLAlchemy é dependente da criação atual e não há migration para evoluí-lo.
- `create_all` não oferece rollback/versionamento e, por isso, fica desabilitado em produção; alterações futuras devem ser migrations Alembic revisadas.
