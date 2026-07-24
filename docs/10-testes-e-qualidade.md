# 10 — Testes e qualidade

## Organização e ferramentas

| Área | Ferramenta | Configuração | Comando |
| --- | --- | --- | --- |
| Backend | pytest 8, pytest-cov | [`pyproject.toml`](../backend/pyproject.toml), `testpaths=tests`, `-q` | `pytest` |
| Backend | Ruff 0.8.4 | Python 3.11, linha 110, E/F/I/B/UP | `ruff check app tests` |
| Frontend | TypeScript 5.7 + Vite 6 | strict conforme [`tsconfig.json`](../frontend/tsconfig.json) | `npm run build` ou `npm run lint` |
| Frontend | Playwright 1.55 | desktop Chrome e mobile Chromium | `npm run test:e2e` |

Não foram localizados pipeline CI, pre-commit, testes unitários React, ESLint, formatter, teste de contrato/OpenAPI, migrations testadas ou limite mínimo de cobertura.

## Fixtures e isolamento

[`conftest.py`](../backend/tests/conftest.py) define `DATABASE_URL` SQLite, storage temporário e um Redis inexistente em `127.0.0.1:6399/15` antes de importar a app. Cada teste cria e derruba as tabelas; `TestClient` executa o lifespan. `wav_bytes` gera WAV mono curto em memória.

Tarefas e subprocessos são chamados diretamente ou mockados. O upload válido mocka `.delay`, evitando Redis/worker real. O diretório temporário de storage é criado uma vez no import e não tem fixture de remoção ao fim da sessão.

## Cobertura localizada

| Arquivo/teste | Cenário realmente coberto | Tipo |
| --- | --- | --- |
| `test_api.py::test_valid_upload_status_and_delete` | upload, leitura pending, DELETE e 404 posterior | integração HTTP com DB/storage, fila mockada |
| `test_wrong_token_hides_job` | token incorreto retorna 404 | integração HTTP |
| `test_invalid_upload` | extensão `.exe` rejeitada | integração HTTP |
| `test_file_above_limit` | 413 e alteração temporária de setting | integração HTTP |
| `test_gemini_unavailable` | endpoint retorna 503 sem chave | integração HTTP |
| `test_queue_failure_removes_job_and_returns_503` | compensação quando `.delay` falha | integração HTTP |
| `test_jobs.py::test_expired_job_and_file_are_deleted` | limpeza remove arquivo/registro | tarefa + DB/storage |
| `test_whisper_failure_marks_job_and_removes_source` | falha do provider marca failed e apaga original | tarefa com FFprobe/FFmpeg mockados |
| `test_download_txt_and_subtitles` | TXT/SRT/VTT original; TXT/JSON revisado; SRT revisado 409 | integração HTTP |
| `test_rate_limit_returns_429` | contador Redis acima do limite | integração HTTP com mock |
| `test_media.py` | mensagens controladas em falha FFprobe/FFmpeg | unidade com subprocesso mockado |
| `test_export.py` | timestamps SRT/VTT e JSON Unicode | unidade |
| `home.spec.ts` primeiro teste | render, seleção e responsividade básica | E2E sem backend |
| `home.spec.ts` segundo teste | upload mockado, navegação, original, revisão e download TXT revisado | E2E com API mockada |

## Cenários críticos sem cobertura aparente

- Caminho de sucesso integral de `transcribe_job` e persistência de segmentos.
- FFprobe real, FFmpeg real e faster-whisper real.
- Duração excedida, arquivo vazio, MIME declarado falso com extensão aceita e todos os containers suportados.
- Limite de trabalhos ativos e falha do Redis no rate limit.
- Linguagem inválida/longa e validação de `EnhanceRequest`.
- Gemini com sucesso, JSON inválido, tipos errados, timeout e concorrência/duplicação.
- Polling nos estados intermediários, falha, expiração e erro transitório.
- DELETE enquanto worker está em FFmpeg/Whisper.
- Crash entre commits, redelivery com `acks_late`, idempotência, beat duplicado e stuck jobs.
- Headers de segurança, CORS, IP atrás de proxy e expiração antes do beat.
- JSON original, formatos inválidos, revisão ausente, `version` inválida e Content-Disposition com nomes especiais.
- Teclado, leitor de tela, clipboard/download/delete com erro e rotas inválidas.
- Integração real Nginx → FastAPI → Redis → Celery → PostgreSQL → volume.

## Testes pesados e de integração recomendados

1. Uma fixture WAV de poucos segundos percorre Compose real e verifica texto/estado/limpeza.
2. Matriz de codecs/containers válida e arquivos truncados/corrompidos.
3. Worker morto durante cada fase, reiniciado com `acks_late`, verificando idempotência.
4. Dois workers e solicitações simultâneas ao mesmo job/enhancement.
5. Teste de retenção com relógio controlado e reconciliador de órfãos quando implementado.
6. E2E via Nginx com polling gradual, erros 429/503/409/404 e sessão sem token.
7. Carga com arquivos longos para memória, disco, tempo e backlog.

## Comandos compatíveis

A partir de `backend/` em ambiente com dependências:

```bash
pytest
pytest --cov=app --cov-report=term-missing
ruff check app tests
```

A partir de `frontend/`:

```bash
npm run lint
npm run build
npm run test:e2e
```

O `webServer` do Playwright executa `npm run preview`, que pressupõe `dist` já construído. Portanto execute `npm run build` antes de `npm run test:e2e`. O Node indicado no Dockerfile é 20; Vite 6 não deve ser validado com runtimes antigos.

Com Compose:

```bash
docker compose run --rm backend pytest
docker compose run --rm backend ruff check app tests
docker compose run --rm frontend npm run build
```

O serviço frontend da imagem runtime não contém dependências/testes no estágio final; `docker compose run frontend npm run build` usa o entrypoint Nginx da imagem final e não é garantido. Para builds, `docker compose build frontend` é a validação coerente com o Dockerfile.

## Critérios de regressão por mudança

- API/schema/model: pytest e comparação OpenAPI/TypeScript.
- Mídia/provider: testes unitários mais fixture real em ambiente com FFmpeg/modelo.
- Worker/consistência: pytest e teste Compose com falha injetada.
- Frontend: TypeScript build e Playwright desktop/mobile.
- Compose/Nginx: build, health checks e smoke test pela porta 3000.
