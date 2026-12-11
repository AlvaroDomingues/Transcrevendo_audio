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
