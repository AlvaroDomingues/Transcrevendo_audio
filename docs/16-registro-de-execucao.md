# 16 — Registro de execução das melhorias

Data de início: 2026-12-11 (Hora oficial do Brasil, UTC-03)

## Linha de base — Etapa 0 (Preparação e linha de base)

**Objetivo:** ter um ambiente que roda tudo e números de referência para comparar depois.

### O que foi feito
1. Conferida checagem inicial: branch `dev`, último commit `622b1cf Ajustes pontuais`, Node `v26.15.0` (>= 20 OK). `git status` mostrou apenas `docs/README.md` modificado e `docs/14-…` + `docs/15-…` não rastreados, conforme esperado.
2. Criado `backend/.venv` com Python 3.11.15 e instalado `requirements-dev.txt` (pytest 8.3.4, ruff 0.8.4, etc.).
3. No `frontend/`: `npm ci` (146 pacotes) e `npx playwright install chromium`.
4. Criado `samples/` na raiz com 3 áudios reais em português + transcrições de referência revisadas à mão:
   - `samples/curto.mp3` + `samples/curto.txt` (fala limpa, ~1 min) — usado no smoke test.
   - `samples/reuniao-ruido.mp3` + `samples/reuniao-ruido.txt` (reunião com ruído, ~5–10 min).
   - `samples/malasia-3min.mp4` + `samples/malasia-3min.txt` (vídeo MP4, ~3 min).
   - `samples/` adicionada ao `.gitignore` (os áudios não são versionados).
5. Commit dos docs apenas (`docs/README.md`, `docs/14-relatorio-varredura-2026-12.md`, `docs/15-plano-de-implementacao.md`):
   `Docs: relatorio de varredura e plano de implementacao` (commit `5e3748a` na `dev`).
6. Criada a branch `melhorias-2026-12` a partir de `dev`.
7. Criado `scripts/smoke_test.py` (somente stdlib + `urllib`): upload para `{base}/api/v1/transcriptions`, guarda o token, polling de status a cada 2 s (limite 10 min), download TXT e SRT, confere não vazios, exclui o job, confere GET posterior = 404, imprime `OK`.

### Comandos de verificação executados e resultados
- Backend (`backend/`, `.venv` ativo):
  - `python -m ruff check app tests` → **All checks passed!**
  - `python -m pytest -q -p no:cacheprovider --basetemp="$TMPDIR/pytest-smoke"` → **18 passed** (necessário `--basetemp` porque `C:\Users\Negão II\AppData\Local\Temp\pytest-of-Negao` dá `PermissionError` no Windows).
- Frontend (`frontend/`):
  - `npx tsc --noEmit` → **sem erros** (exit 0).
  - `npm run build` → **build OK** (vite 6.4.3, 4.15s).
  - `npx playwright test` → **6 passed** (9.4s).
- Integração:
  - `docker compose build` → 3 imagens construídas (backend, worker, frontend).
  - `docker compose up -d` → `/api/v1/ready` HTTP 200.
  - `python scripts/smoke_test.py http://localhost:8000 samples/curto.mp3` → **OK** (exit 0).
    - Fluxo: `validating` → `preprocessing` → `transcribing` → `completed`.
    - `download .txt`: 883 bytes; `download .srt`: 1384 bytes (ambos não vazios).
    - Job excluído; GET posterior → 404.
    - Texto obtido: corresponde à amostra de referência `samples/curto.txt` (fala limpa ~1 min).
    - Tempo de processamento: múltiplos ciclos de polling de 2 s no estado `transcribing` até `completed`.

### Desvios do plano e justificativa
1. **`backend/requirements.txt` ajustado:** adicionado `kombu==5.4.2` e mantido `redis==5.2.1`. O worker não subia por `kombu.exceptions.VersionMismatch: Redis transport requires redis-py versions 6.1.0 or later. You have 5.2.1` — o `celery[redis]==5.4.0` exige `redis<6.0.0` enquanto o `kombu` resolvido pelo pip (5.7.0) exige `redis>=6.1.0`. Forçar `kombu==5.4.2` (a que o celery 5.4.0 usa naturalmente, compatível com redis<6.0) removeu o `VersionMismatch` e o worker passou a processar (transcrição de teste completou em ~74s). Sem esse ajuste o smoke test da Etapa 0 não pode rodar.
2. **`scripts/smoke_test.py` corrigido:** a primeira versão corrompia o binário do áudio ao montar o `multipart` como string e codificar em UTF-8 (`size` subia de 934520 para 1370836 bytes, gerando `MediaValidationError`). Reescrito para trabalhar em bytes puros. Após a correção o smoke test termina com `OK`.

### Critérios de aceite da Etapa 0
- [x] `node --version` >= 20 (v26.15.0) e `python --version` = 3.11.x dentro do `.venv` (3.11.15).
- [x] Verificação base inteira passando, incluindo o smoke test com `OK`.
- [x] `samples/` existe, está no `.gitignore` e `git status` não mostra os áudios.
- [x] Registro criado com a linha de base (este documento).

### Achados fora do escopo
- Nenhum nesta etapa.

---\n\n## Etapa 1 — Higiene do repositório e ferramentas\n\nData: 2026-12-11 (Hora oficial do Brasil, UTC-03)\n\n**Objetivo:** deixar o código fácil de revisar antes de mexer na lógica. Esta etapa **não muda comportamento**.\n\n### O que foi feito\n1. Frontend: adicionado `\"engines\": {\"node\": \">=20\"}` ao `package.json` e criado `.nvmrc` com `26`.\n2. Prettier adicionado como devDependency (`prettier@3.4.2`), com `.prettierrc` (`printWidth: 110`, aspas duplas, ponto e vírgula) e script `\"format\": \"prettier --write src tests\"`. Formatado `src/` e `tests/` com `npx prettier --write src tests`.\n3. Testes Playwright: caminhos fixos `C:/tmp/...` (linhas 12, 19 e 54 de `tests/home.spec.ts`) trocados por `testInfo.outputPath(\"nome.png\")` (F10).\n4. Backend: `requests` mantido no `requirements.txt` (veja desvio abaixo). Trocado `except (MediaValidationError, Exception)` por `except Exception` em `workers/tasks.py` (W8), sem mudar o resto do bloco.\n\n### Comandos de verificação executados e resultados\n- Backend (`backend/`, `.venv` ativo):\n  - `python -m ruff check app tests` → **All checks passed!**\n  - `python -m pytest -q -p no:cacheprovider --basetemp=\"$TMPDIR/pytest-etapa1\"` → **18 passed**\n- Frontend (`frontend/`):\n  - `npx prettier --check src tests` → **All matched files use Prettier code style!**\n  - `npm run lint` (`tsc --noEmit`) → **sem erros** (exit 0)\n  - `npm run build` → **build OK** (vite 6.4.3, 5s)\n  - `npx playwright test` → **6 passed** (10.2s)\n- Integração:\n  - `docker compose build` → 3 imagens reconstruídas\n  - `docker compose up -d` → `/api/v1/ready` HTTP 200\n  - `python scripts/smoke_test.py http://localhost:8000 samples/curto.mp3` → **OK** (completed, TXT 883 B / SRT 1384 B, exclusão → 404)\n  - `docker compose down` → OK\n- Busca por `C:/tmp` no repositório → **nenhuma ocorrência**\n\n### Desvios do plano e justificativa\n1. **`requests` NÃO foi removido de `backend/requirements.txt`.** O plano pedia remoção (W8), mas o `faster_whisper` importa `requests` internamente (`faster_whisper/utils.py:8`). No container Docker limpo (sem dependências transitórias do Windows), a remoção causou `ModuleNotFoundError: No module named 'requests'` e quebrou o worker. Mantido `requests==2.34.2`. A busca por `import requests`/`from requests` em `backend/app` retornou 0 (uso é transitório, não direto).\n2. A mudança `except (MediaValidationError, Exception)` → `except Exception` foi aplicada conforme o plano (W8).\n\n### Critérios de aceite da Etapa 1\n- [x] Verificação base passando (ruff, pytest, tsc, build, playwright, smoke test `OK`).\n- [x] `npx prettier --check src tests` sem divergências.\n- [x] `git diff` contém apenas formatação Prettier, as configurações citadas (`.nvmrc`, `.prettierrc`, `engines`, script `format`), o `package-lock.json` decorrente e a mudança do `except` no backend.\n- [x] Busca por `C:/tmp` no repositório não encontra nada em testes.\n- [x] `frontend/.nvmrc` contém `26`.\n- [x] `frontend/package.json` tem `\"engines\": {\"node\": \">=20\"}` e script `format`.\n\n### Achados fora do escopo\n- Nenhum nesta etapa.
