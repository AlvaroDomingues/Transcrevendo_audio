# 05 — API

## Convenções

Base padrão: `/api/v1`. Todos os recursos de um trabalho, exceto sua criação, exigem o header `X-Transcription-Token`. O token não é uma conta nem JWT: é um segredo opaco associado a um único ID.

Erros esperados usam `{"detail":"mensagem"}`. Erros de validação de request retornam 422 com `Dados enviados são inválidos.`. A dependência [`owned_job`](../backend/app/api/dependencies.py) retorna o mesmo 404 para ID ausente, token ausente e token incorreto.

## Resumo dos endpoints

| Método | Caminho | Token | Sucesso | Efeito principal |
| --- | --- | --- | --- | --- |
| GET | `/health` | Não | 200 | Diagnóstico configuracional |
| POST | `/transcriptions` | Não | 202 | Grava mídia/job e enfileira transcrição |
| GET | `/transcriptions/{job_id}` | Sim | 200 | Lê job e resultado |
| POST | `/transcriptions/{job_id}/enhance` | Sim | 202 | Enfileira Gemini |
| GET | `/transcriptions/{job_id}/download/{format_name}` | Sim | 200 | Serializa arquivo |
| DELETE | `/transcriptions/{job_id}` | Sim | 204 | Remove mídia remanescente e job |

## GET `/health`

- **Finalidade:** informar se o processo HTTP responde, se há chave Gemini e qual modelo Whisper está configurado.
- **Chamadas:** `health` lê `gemini.available` e `settings.whisper_model`.
- **Resposta 200:** `{"status":"ok","gemini_available":false,"whisper_model":"small"}`.
- **Efeitos:** nenhum.

O endpoint não testa PostgreSQL, Redis, worker, filesystem, FFmpeg, FFprobe, download/carregamento do modelo ou Gemini remoto. Portanto não é um readiness check integral.

## POST `/transcriptions`

- **Content-Type:** `multipart/form-data`.
- **Partes:** `file` obrigatório; `language` string opcional. `null`, vazio e `auto` são persistidos como `null`; outros valores não são validados contra uma lista.
- **Ordem:** calcula hash do IP → rate limit → sanitiza filename → grava em blocos → valida tamanho/vazio/extensão/MIME → gera token → cria job → publica `transcribe_job`.
- **Banco:** insere `TranscriptionJob` em `pending`, progresso 0 e expiração calculada.
- **Storage:** cria `<uuid-sem-hífens><sufixo>` com modo exclusivo `xb`.
- **Fila:** publica apenas `job.id`.

Resposta 202 conforme `JobCreated`:

```json
{
  "id": "11111111-1111-4111-8111-111111111111",
  "access_token": "segredo-opaco-retornado-uma-vez",
  "status": "pending",
  "expires_at": "2026-07-20T12:00:00Z"
}
```

| Código | Condição implementada |
| --- | --- |
| 400 | Arquivo vazio, extensão/MIME não aceito ou `MediaValidationError` inicial |
| 413 | Bytes ultrapassam `max_file_size_bytes` durante streaming |
| 422 | `file` ausente ou multipart/form inválido |
| 429 | Contador horário acima do limite ou trabalhos ativos por IP no limite |
| 503 | Publicação Celery falhou; API compensa apagando arquivo e job |
| 500 | Outras falhas não capturadas, como certos erros de filesystem/banco |

## GET `/transcriptions/{job_id}`

- **Header obrigatório:** `X-Transcription-Token`.
- **Chamadas:** `owned_job` → `serialize_job`.
- **Banco:** leitura por chave primária; o relacionamento `result` é carregado quando acessado.
- **Efeitos:** nenhum.

Resposta 200 conforme `JobOut`:

```json
{
  "id": "11111111-1111-4111-8111-111111111111",
  "original_filename": "reuniao.wav",
  "mime_type": "audio/wav",
  "size": 1024,
  "duration": 4.5,
  "language": null,
  "status": "completed",
  "progress": 100,
  "error_message": null,
  "created_at": "2026-07-19T12:00:00Z",
  "completed_at": "2026-07-19T12:00:05Z",
  "expires_at": "2026-07-20T12:00:00Z",
  "result": {
    "raw_text": "Olá, este é um teste.",
    "reviewed_text": null,
    "summary": null,
    "title": null,
    "topics": null,
    "tasks": null,
    "decisions": null,
    "detected_language": "pt",
    "segments": [{"start": 0.0, "end": 4.5, "text": "Olá, este é um teste.", "speaker": null}],
    "ai_processed": false,
    "ai_status": null
  }
}
```

`result` é `null` até ser criado. `duration` é `null` antes do FFprobe; `completed_at` só é preenchido no sucesso. Erro de autorização/ausência é 404.

## POST `/transcriptions/{job_id}/enhance`

- **Header obrigatório:** token.
- **Content-Type:** `application/json`.
- **Corpo:** `actions`, lista de 1 a 6 valores entre `review`, `summary`, `topics`, `tasks`, `decisions`, `title`.
- **Pré-condições:** chave Gemini configurada; job `completed`; resultado existente.
- **Fila:** `enhance_result.delay(job.id, payload.actions)`.
- **Resposta 202:** `{"status":"processing"}`.

| Código | Condição |
| --- | --- |
| 404 | Job/token inválido |
| 409 | Transcrição ainda não concluída ou sem resultado |
| 422 | Lista vazia, longa ou literal inválido |
| 503 | `GEMINI_API_KEY` vazio |
| 500 | Falha de publicação não capturada |

O endpoint não altera `ai_status` antes de publicar; o worker faz isso ao iniciar. Não há idempotency key nem bloqueio contra tarefas duplicadas.

## GET `/transcriptions/{job_id}/download/{format_name}`

- **Header obrigatório:** token.
- **Path:** `format_name` é string e validado manualmente como `txt`, `srt`, `vtt` ou `json`.
- **Query:** `version=original|reviewed`, default `original`; outros valores geram 422.
- **Pré-condição:** job `completed` e resultado existente.
- **Banco/storage/fila:** somente leitura de banco; não cria arquivo no servidor nem toca na fila/storage.

| Versão | TXT | JSON | SRT | VTT |
| --- | --- | --- | --- | --- |
| `original` | `raw_text` | texto, versão, idioma, duração e segmentos | segmentos originais | segmentos originais |
| `reviewed` | `reviewed_text` | texto revisado, versão, idioma, duração e `segments: []` | 409 | 409 |

MIME e nomes: TXT `text/plain`, SRT `application/x-subrip`, VTT `text/vtt`, JSON `application/json`, todos UTF-8. `Content-Disposition` usa o stem do nome original limitado a 100 caracteres; revisão acrescenta `-revisada`. Formato inválido retorna 404; trabalho não pronto ou revisão ausente/incompatível retorna 409.

## DELETE `/transcriptions/{job_id}`

- **Header obrigatório:** token.
- **Chamadas:** `owned_job` → `storage.delete` → `db.delete` → `commit`.
- **Banco:** remove job e, pela cascade ORM `all, delete-orphan`, seu resultado.
- **Storage:** remove o original se ainda existir; workdir em execução não é removido pelo endpoint.
- **Fila:** tarefas já publicadas não são revogadas.
- **Resposta:** 204 sem corpo.

Se o worker estiver ativo, ele pode concluir a etapa corrente; ao reabrir o job e não encontrá-lo, retorna. Seus `finally` tentam limpar workdir/original.

## Ciclo de vida e autorização do token

1. `new_access_token()` usa `secrets.token_urlsafe(32)`.
2. O hash SHA-256 é persistido; o token puro aparece somente na resposta 202.
3. `HomePage` grava `sessionStorage["transcription:<id>"]`.
4. `authorized` envia o token no header.
5. `owned_job` compara hashes com `hmac.compare_digest`.
6. DELETE bem-sucedido chama `clearToken`. Expiração automática não consegue limpar o navegador.

O token representa propriedade por posse. Não há rotação, revogação isolada, escopo além de um job, recuperação ou validade criptograficamente embutida. A expiração é aplicada removendo o registro, não examinando data em `owned_job`.

## Estados retornados

Os únicos literais de `JobStatus` são `pending`, `validating`, `preprocessing`, `transcribing`, `post_processing`, `completed`, `failed` e `expired`. Na implementação atual, `expired` é atribuído e o job é deletado no mesmo commit de `cleanup_expired`; normalmente um GET posterior recebe 404, não um payload `expired`.

## Sequências da API

### Download

O servidor serializa em memória; só o navegador materializa o arquivo baixado.

```mermaid
sequenceDiagram
    actor User as Usuário
    participant UI as ResultPage
    participant API as FastAPI download
    participant Auth as owned_job
    participant DB as Banco
    participant Export as export service
    participant Browser as Navegador
    User->>UI: escolhe formato e versão
    UI->>API: GET download com token
    API->>Auth: resolve OwnedJob
    Auth->>DB: busca job por ID
    Auth->>Auth: token_matches
    Auth-->>API: job autorizado
    alt TXT
        API->>API: seleciona raw_text ou reviewed_text
    else SRT VTT JSON
        API->>Export: to_srt, to_vtt ou to_json
        Export-->>API: string UTF-8
    end
    API-->>UI: bytes e Content-Disposition
    UI->>Browser: createObjectURL e anchor.click
```

#### Como interpretar

O header é verificado antes da escolha do formato. SRT/VTT derivam dos segmentos originais; nenhum export é persistido no servidor.

### Exclusão

Esta sequência inclui os efeitos no browser e a possível mídia remanescente.

```mermaid
sequenceDiagram
    actor User as Usuário
    participant UI as ProcessingPage ou ResultPage
    participant API as delete_transcription
    participant Auth as owned_job
    participant Storage as Storage
    participant DB as Banco
    User->>UI: confirma exclusão
    UI->>API: DELETE com token
    API->>Auth: valida ID e token
    Auth->>DB: busca job
    Auth-->>API: job autorizado
    API->>Storage: delete stored_filename
    API->>DB: delete job e cascade result
    DB-->>API: commit
    API-->>UI: 204
    UI->>UI: clearToken
    UI->>UI: navigate para início
```

#### Como interpretar

O token só é removido depois do 204. O DELETE não cancela a mensagem Celery; a cooperação do worker ocorre indiretamente quando ele deixa de encontrar o registro.
