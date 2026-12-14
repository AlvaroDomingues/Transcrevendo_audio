# 12 — Operação e diagnóstico

## Leitura rápida dos estados

| Estado | Progresso usual | Responsável | Interpretação |
| --- | ---: | --- | --- |
| `pending` | 0 | API | Persistido e publicado; pode aguardar fila |
| `validating` | 10 | worker | FFprobe/localização do original |
| `preprocessing` | 25 | worker | Workdir e FFmpeg |
| `transcribing` | 45 | worker | Inferência Whisper; pode ser longa |
| `post_processing` | 90 | worker | Resultado/commits finais |
| `completed` | 100 | worker | Resultado disponível |
| `failed` | último marco | worker | `error_message` disponível |
| `expired` | variável | cleanup | Efêmero; job é deletado no mesmo commit |

`updated_at` é atualizado a cada transição de status e a cada gravação de progresso durante a transcrição (heartbeat). Um job parado além de `task_time_limit + 15 min` é considerado travado e é recuperado pela task `reconcile_jobs`.

## Saúde de cada serviço

```bash
docker compose ps
docker compose exec db pg_isready -U transcreve -d transcreve
docker compose exec redis redis-cli ping
docker compose exec backend curl -f http://localhost:8000/api/v1/health
docker compose exec worker celery -A app.workers.celery_app.celery_app inspect ping
```

O usuário/senha/database podem ser diferentes se configurados por ambiente. A resposta FastAPI `ok` não comprova banco, Redis ou worker. Para o frontend:

```bash
curl.exe -f http://localhost:3000/
curl.exe -f http://localhost:3000/api/v1/health
```

No PowerShell, `curl.exe` evita o alias histórico de `Invoke-WebRequest`. Dentro do container, o health usa `curl` instalada na imagem backend.

## Reconciliação de jobs travados (`reconcile_jobs`)

Rodada pelo beat a cada 10 min, a task `reconcile_jobs` recupera jobs que pararam de dar sinal de vida e limpa resíduos do storage. Pode ser disparada manualmente para teste ou operação:

```bash
docker compose exec worker celery -A app.workers.celery_app.celery_app call app.workers.tasks.reconcile_jobs
```

O que ela faz:
1. Jobs em estado ativo (`pending`, `validating`, `preprocessing`, `transcribing`, `post_processing`) com `updated_at` mais antigo que `task_time_limit + 15 min` → `failed`, com a mensagem "O processamento foi interrompido. Envie o arquivo novamente.", e o arquivo bruto apagado;
2. Arquivos soltos na raiz do storage com mais de 2 horas que não pertencem a nenhum job → apagados;
3. Diretórios `job-*` com mais de 2 horas → apagados com `storage.delete_workdir`;
4. Retorna contagens e registra o log estruturado `reconcile_done`.

Para testar o caminho de job travado, ajuste temporariamente `updated_at` do job no banco para um valor antigo (ex: `NOW() - INTERVAL '7 hours'`), rode o `reconcile_jobs` e confirme que o job vira `failed` e o arquivo desaparece de `/data/uploads`. Volte o limite ao valor normal depois.

## Logs

```bash
docker compose logs --tail=200 backend
docker compose logs --tail=200 worker
docker compose logs --tail=200 redis db frontend
docker compose logs -f backend worker
```

Procure `transcription_failed` no worker; ele inclui `job_id` e `error_type`. Mensagens Celery indicam recebimento/sucesso/falha de tasks. A aplicação não registra transições normais nem tempos de FFprobe/FFmpeg/Whisper, portanto correlacione pelo job ID e timestamps.

Não cole tokens, texto transcrito, `.env` ou dumps completos em tickets/logs. O token aparece apenas no cliente/resposta inicial, não deve ser necessário para diagnóstico interno de banco.

## Fila indisponível ou congestionada

Sinais:

- POST retorna 503 `Fila de processamento indisponível`: `.delay()` falhou e API apagou job/arquivo.
- Jobs permanecem `pending`: publicação pode ter ocorrido, mas não há worker consumindo.
- Redis retorna OOM: configuração `noeviction` rejeita comandos quando 256 MB se esgotam.

Comandos:

```bash
docker compose exec redis redis-cli info memory
docker compose exec redis redis-cli info persistence
docker compose exec worker celery -A app.workers.celery_app.celery_app inspect active
docker compose exec worker celery -A app.workers.celery_app.celery_app inspect reserved
docker compose exec worker celery -A app.workers.celery_app.celery_app inspect scheduled
docker compose exec worker celery -A app.workers.celery_app.celery_app inspect stats
```

`inspect active` pode ficar sem resposta se o worker estiver travado em uma chamada nativa. Não execute `FLUSHALL`/`FLUSHDB`: o mesmo Redis guarda fila, backend de resultados e rate limit.

## FFprobe e FFmpeg

Confirme binários e versões no worker:

```bash
docker compose exec worker ffprobe -version
docker compose exec worker ffmpeg -version
```

`MediaValidationError` de FFprobe produz `Arquivo corrompido ou impossível de processar.`, duração não identificada ou limite excedido. FFmpeg produz `Falha ao preparar o áudio com FFmpeg.`. O stderr é capturado, mas não logado; para reprodução use uma cópia autorizada e não sensível da mídia em ambiente isolado, aplicando os argumentos de [`media.py`](../backend/app/services/media.py). Evite registrar conteúdo/filename real.

## Whisper

Sinais comuns: job longo em `transcribing`, download inicial do modelo, falta de memória, device/compute incompatível ou `transcription_failed` com tipo interno. Verifique:

```bash
docker compose logs --tail=300 worker
docker stats
docker compose exec worker sh -lc 'ls -lah /home/appuser/.cache/huggingface'
```

O modelo é lazy-loaded na primeira tarefa e o health não o carrega. `WHISPER_DEVICE=cuda` exige imagem/runtime CUDA não fornecidos pelo Dockerfile atual; mudar apenas a variável não basta.

## Gemini

O health informa `gemini_available=true` apenas quando a chave é não vazia. Diagnóstico:

```bash
curl.exe -s http://localhost:8000/api/v1/health
docker compose logs --tail=200 worker
```

Sem chave, POST enhancement retorna 503. Falha HTTP/JSON controlada deixa `ai_status=failed`; falhas fora de `GeminiUnavailableError` podem deixar `processing`. Não imprima a chave/prompt. Verifique rede/DNS do worker e nome do modelo por configuração segura.

## Banco de dados

Consultas operacionais, executadas dentro do container com credenciais do ambiente:

```bash
docker compose exec db psql -U transcreve -d transcreve -c "select status, count(*) from transcription_jobs group by status order by status;"
docker compose exec db psql -U transcreve -d transcreve -c "select id,status,progress,created_at,expires_at from transcription_jobs order by created_at desc limit 20;"
docker compose exec db psql -U transcreve -d transcreve -c "select count(*) from transcription_results;"
```

Essas queries não retornam texto, token hash, IP hash ou filename. Para identificar stuck jobs, compare `created_at`, status e atividade Celery. Não atualize status manualmente sem entender tarefa/arquivo e sem procedimento aprovado; não há histórico para desfazer.

## Redis e rate limit

```bash
docker compose exec redis redis-cli info clients
docker compose exec redis redis-cli info stats
docker compose exec redis redis-cli --scan --pattern 'upload-rate:*'
```

As chaves contêm hash do IP, não IP bruto. Evite `KEYS *` em produção. O problema de IP do proxy pode fazer poucos hashes concentrarem todo tráfego; confirme cardinalidade, logs de rede e topologia sem tentar reverter hashes.

## Arquivos e diretórios temporários

No Compose, raiz é `/data/uploads` nos containers API/worker. Originais têm UUID hex e sufixo; workdirs começam `job-<uuid>-` e contêm `audio.wav`.

Inspeção não destrutiva:

```bash
docker compose exec worker find /data/uploads -maxdepth 2 -type f -printf '%p %s bytes\n'
docker compose exec worker find /data/uploads -maxdepth 1 -type d -name 'job-*' -print
```

**Limpeza segura:** prefira DELETE autenticado ou `cleanup_expired.delay()`/beat. Antes de remover órfãos manualmente, pare o worker de forma controlada, confirme que não há tasks ativas, faça backup/metadados necessários e reconcilie cada filename com o banco. Não há script de reconciliação no projeto; remoção manual em massa não é um comando suportado e não deve usar globs não revisados.

Para disparar a tarefa registrada sem modificar banco diretamente:

```bash
docker compose exec worker celery -A app.workers.celery_app.celery_app call app.workers.tasks.cleanup_expired
```

O retorno significa publicação, não conclusão. Verifique logs e contagens depois.

## Diagnóstico por sintoma

| Sintoma | Verificações | Causa provável |
| --- | --- | --- |
| Upload 413 no Nginx | tamanho, `client_max_body_size`, API logs | limite fixo 500m ou backend configurado menor |
| Todos recebem 429 | hashes/cardinalidade, topologia proxy | API vê IP do Nginx |
| 202 e pending indefinido | Redis, worker ping/active, logs | worker indisponível/backlog |
| validating → failed | mensagem e FFprobe | mídia/duração |
| preprocessing → failed | FFmpeg/version/disk | conversão, timeout ou espaço |
| transcribing indefinido | worker CPU/RAM/cache | modelo lento/travado |
| post_processing indefinido | banco/log worker | falha entre commits |
| IA nunca aparece | `ai_status`, worker, corrida de polling | task atrasada/falha/UI não repollou |
| Resultado 404 | token ausente/incorreto, job excluído/expirado | posse ou retenção |
| Storage cresce | tasks mortas, workdirs órfãos, cleanup | `finally` não executado |

## Reinício e manutenção

`restart: unless-stopped` reinicia processos, mas não repara jobs inconsistentes. Antes de reiniciar worker, registre tarefas ativas e espere quando possível. Após reinício, verifique redelivery, uniqueness de resultados e jobs em estados intermediários. Não há migration; atualizar imagem contra banco existente requer revisão manual de compatibilidade de schema.
