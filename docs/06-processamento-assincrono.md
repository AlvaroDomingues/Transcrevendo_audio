# 06 — Processamento assíncrono

## Redis e aplicação Celery

[`celery_app`](../backend/app/workers/celery_app.py) usa a mesma `REDIS_URL` como broker e result backend. Mensagens/resultados aceitam somente JSON, timezone é UTC, `task_track_started=true`, prefetch é 1, acknowledgements são tardios e há retry de conexão no startup. Isso não equivale a retry da tarefa.

O Compose inicia `celery worker --beat --concurrency=1`: worker e scheduler periódico dividem o processo/container. O beat publica `cleanup_expired` a cada 3600 s. Escalar esse comando para várias réplicas também cria vários schedulers, a menos que a topologia seja alterada.

Redis ainda mantém o contador `upload-rate:<sha256-ip>` com TTL de uma hora. O código ignora falha do Redis nesse contador e continua com o limite concorrente do banco; falha do broker ao publicar a transcrição gera compensação e 503.

## Fluxo da transcrição

1. API grava a mídia e job `pending` e publica `transcribe_job(job_id)`.
2. `update_job` muda para `validating`, progresso 10.
3. `probe_media` executa FFprobe com timeout 30 s, extrai duração, rejeita zero/corrupção/excesso.
4. Worker persiste duração, `preprocessing`, 25.
5. Cria `job-<id>-<aleatório>/audio.wav` sob a raiz compartilhada.
6. `preprocess_audio` executa FFmpeg: sem stdin, sem vídeo, mono, 16 kHz, loudnorm e PCM 16-bit.
7. `update_job` muda para `transcribing`, 45.
8. `provider.transcribe` carrega/reutiliza `WhisperModel`, aplica VAD e produz texto/segmentos.
9. Worker muda para `post_processing`, 90, insere `TranscriptionResult` e commita.
10. Em outro commit, muda para `completed`, 100 e define `completed_at`.
11. `finally` remove workdir e original.

O progresso não mede percentuais internos do FFmpeg/Whisper; são marcos fixos. A mensagem contém o ID, por isso API e worker precisam do mesmo banco e volume.

## Aprimoramento Gemini

API publica `enhance_result(job_id, actions)`. O worker lê `raw_text`, marca `ai_status=processing`, chama `gemini.enhance` e atualiza somente campos não nulos. No sucesso, `ai_processed=true` e `ai_status=completed`; em `GeminiUnavailableError`, `ai_status=failed`. O original, segmentos e mídia não são alterados. A mídia já foi apagada no fim da transcrição e não participa desse fluxo.

A chamada usa HTTP síncrono e timeout de 90 s dentro da tarefa. Não há retry, backoff, circuito, idempotência nem validação Pydantic do JSON gerado.

## Limpeza e expiração

`cleanup_expired` seleciona todos os jobs com `expires_at <= now`, remove cada `stored_filename`, atribui `expired`, chama `db.delete` e commita o lote. Resultados caem por cascade ORM. Como atribuição e DELETE estão na mesma transação, `expired` não permanece consultável.

A nova task periódica `reconcile_jobs` (beat a cada 10 min) varre:
- jobs em estado ativo (`pending`, `validating`, `preprocessing`, `transcribing`, `post_processing`) com `updated_at` mais antigo que `task_time_limit + 15 min` → marcam `failed` com a mensagem "O processamento foi interrompido. Envie o arquivo novamente." e o arquivo bruto é apagado;
- arquivos soltos na raiz do storage com mais de 2 horas que não pertencem a nenhum job → apagados;
- diretórios `job-*` com mais de 2 horas → apagados com `storage.delete_workdir`.

Registra um log estruturado `reconcile_done` com as contagens.

Workdirs órfãos não são varridos pelo `cleanup_expired`; apenas o nome original conhecido pelo job é removido.

## Concorrência, confirmação e falhas

- `concurrency=1` limita uma tarefa por container no Compose; não há roteamento entre filas de transcrição, IA e limpeza.
- `worker_prefetch_multiplier=1` reduz reserva antecipada de mensagens pesadas.
- `task_acks_late=true` pode permitir redelivery após queda antes do ack. A idempotência no início de `transcribe_job` protege contra reentrega: jobs já em `completed`/`failed` ou em estado ativo com `updated_at` recente (< 2 min) são pulados com log `transcription_duplicate_skipped`.
- `transcribe_job` declara `autoretry_for=()` e `max_retries=0`.
- `broker_transport_options.visibility_timeout` = `max_duration_minutes * 60 * 3 + 1800` s (pior caso RTF 3x + 30 min de margem).
- `task_time_limit` (hard) = `max_duration_minutes * 60 * 3` s; `task_soft_time_limit` = 0,9 × hard. Ambas definidas na task `transcribe_job`.
- `SoftTimeLimitExceeded` é capturado: o job vira `failed` com "O processamento excedeu o tempo máximo." e arquivos são apagados no `finally`.
- Exceção em validação/conversão/transcrição marca `failed`; erro de mídia é exibível, demais erros recebem mensagem genérica.
- Morte abrupta do processo impede blocos `finally`, podendo deixar original/workdir. O `reconcile_jobs` limpa esses resíduos.
- Falha entre os dois commits finais pode deixar job em `post_processing` com resultado.
- Falha de DB dentro do handler de erro pode impedir a marcação `failed`.
- Falha não convertida em `GeminiUnavailableError` pode deixar `ai_status=processing`.
- Não há DLQ nem revogação no DELETE.

## Separação dos cinco mecanismos

| Mecanismo | Início | Canal | Término observado |
| --- | --- | --- | --- |
| Upload HTTP | `HomePage.submit` | XHR multipart → API | Resposta 202 |
| Processamento | `transcribe_job.delay` | Redis/Celery | Job `completed` ou `failed` |
| Polling HTTP | `ProcessingPage.poll` | GET a cada 2 s | completed/failed/expired/erro |
| Aprimoramento | `enhance_result.delay` | Redis/Celery + Gemini HTTPS | `ai_status` completed/failed |
| Limpeza | Celery beat horário | Redis/Celery | registros vencidos deletados |

## Diagramas dos fluxos assíncronos

### Upload, transcrição e polling

O fluxo abaixo acompanha a mídia desde a seleção até o resultado observável.

```mermaid
sequenceDiagram
    actor User as Usuário
    participant FE as Frontend
    participant API as FastAPI
    participant FS as Volume uploads
    participant DB as PostgreSQL
    participant Q as Redis e Celery
    participant W as Worker
    participant Probe as FFprobe
    participant FFM as FFmpeg
    participant Whisper as faster-whisper
    User->>FE: seleciona arquivo e idioma
    FE->>API: POST multipart com progresso
    API->>FS: grava arquivo aleatório
    API->>API: sniff_media
    API->>DB: INSERT job pending
    API->>Q: transcribe_job com job_id
    API-->>FE: 202 com ID e token
    FE->>FE: saveToken e navega
    Q->>W: entrega tarefa
    W->>DB: validating 10
    W->>Probe: inspeciona original
    Probe-->>W: duração ou erro
    W->>DB: preprocessing 25
    W->>FFM: converte para audio.wav
    W->>DB: transcribing 45
    W->>Whisper: transcribe
    Whisper-->>W: texto, idioma e segmentos
    W->>DB: resultado e post_processing 90
    W->>DB: completed 100
    W->>FS: remove WAV e original
    loop enquanto ativo
        FE->>API: GET job com token
        API->>DB: lê status e resultado
        API-->>FE: JobOut
    end
    FE->>FE: navega para resultado
```

#### Como interpretar

A resposta do upload não aguarda mídia nem Whisper. Polling lê a fonte persistida de status; Redis não retorna progresso ao frontend. Qualquer falha do worker segue para `failed` se o handler conseguir persistir.

### Aprimoramento Gemini

O arquivo de mídia não aparece porque esse fluxo começa de `raw_text` persistido.

```mermaid
sequenceDiagram
    actor User as Usuário
    participant FE as ResultPage
    participant API as enhance
    participant Q as Redis e Celery
    participant W as enhance_result
    participant DB as PostgreSQL
    participant Gemini as Google Gemini
    User->>FE: Revisar e resumir
    FE->>API: POST enhance com token e actions
    API->>DB: valida job completed e result
    API->>Q: publica enhance_result
    API-->>FE: 202 processing
    Q->>W: entrega tarefa
    W->>DB: lê raw_text e marca processing
    W->>Gemini: HTTPS com prompt e texto
    alt sucesso
        Gemini-->>W: JSON de campos
        W->>DB: atualiza campos e completed
    else indisponível conhecido
        Gemini-->>W: erro
        W->>DB: ai_status failed
    end
    FE->>API: GET job em polling condicional
    API->>DB: lê resultado atualizado
    API-->>FE: JobOut
```

#### Como interpretar

O texto bruto é preservado. O polling de IA só se repete depois que um GET observa `processing`; existe uma janela entre o 202 e essa atualização no banco.

### Máquina de estados

Somente estados definidos em `JobStatus` aparecem. Expiração é mostrada como ação efêmera que conduz à remoção; exclusão não é um estado do enum.

```mermaid
stateDiagram-v2
    [*] --> pending: create_transcription
    pending --> validating: update_job
    validating --> preprocessing: probe_media válido
    preprocessing --> transcribing: preprocess_audio concluído
    transcribing --> post_processing: provider retorna
    post_processing --> completed: resultado persistido
    pending --> failed: exceção capturada
    validating --> failed: exceção capturada
    preprocessing --> failed: exceção capturada
    transcribing --> failed: exceção capturada
    post_processing --> failed: exceção capturada
    pending --> expired: cleanup_expired
    validating --> expired: cleanup_expired
    preprocessing --> expired: cleanup_expired
    transcribing --> expired: cleanup_expired
    post_processing --> expired: cleanup_expired
    completed --> expired: cleanup_expired
    failed --> expired: cleanup_expired
    expired --> [*]: registro deletado no mesmo commit
    pending --> [*]: delete_transcription
    validating --> [*]: delete_transcription
    preprocessing --> [*]: delete_transcription
    transcribing --> [*]: delete_transcription
    post_processing --> [*]: delete_transcription
    completed --> [*]: delete_transcription
    failed --> [*]: delete_transcription
```

#### Como interpretar

Transições normais são escritas pelo worker. Qualquer etapa dentro do `try` pode cair em `failed`. `cleanup_expired` pode selecionar qualquer status vencido e deleta em seguida; o diagrama não sugere que o cliente conseguirá observar `expired`.

## Respostas ao usuário por classe de falha

| Falha | Persistência/limpeza | Resposta observável |
| --- | --- | --- |
| Upload vazio/tamanho/MIME | Arquivo parcial removido | HTTP 400/413 |
| Publicação inicial | Job e arquivo removidos | HTTP 503 |
| FFprobe/duração | Job `failed`; original removido | Polling mostra mensagem de mídia |
| FFmpeg | Job `failed`; temporários removidos | Polling mostra mensagem FFmpeg |
| Whisper/erro interno | Job `failed`; temporários removidos | Mensagem genérica |
| Gemini sem chave | Sem tarefa | HTTP 503 |
| Gemini remoto/JSON inválido | `ai_status=failed` | UI deixa de processar após polling |
| Redis apenas no rate limit | Contador ignorado; DB ainda limita ativos | Upload pode prosseguir |
