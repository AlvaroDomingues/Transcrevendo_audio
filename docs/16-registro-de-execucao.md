# 16 — Registro de execução das melhorias

Data de início: 2026-12-11 (Hora oficial do Brasil, UTC-03)

## Linha de base — Etapa 0 (Preparação e linha de base)

**Objetivo:** ter um ambiente que roda tudo e números de referência para comparar depois.

### O que foi feito
1. Conferida checagem inicial: branch `dev`, último commit `622b1cf Ajustes pontuais`, Node `v26.15.0` (>= 20 OK). `git status` mostrou apenas o esperado (`docs/README.md` modificado, `docs/14-…` e `docs/15-…` não rastreados).
2. Criado `backend/.venv` com Python 3.11.15 e instalado `requirements-dev.txt`.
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
  - `python -m ruff check app tests` → All checks passed!
  - `python -m pytest -q -p no:cacheprovider --basetemp="$TMPDIR/pytest-smoke"` → 18 passed
- Frontend (`frontend/`):
  - `npx tsc --noEmit` → sem erros (exit 0)
  - `npm run build` → build OK (vite 6.4.3, 4s)
  - `npx playwright test` → 6 passed (9s)
- Integração:
  - `docker compose build` → 3 imagens construídas
  - `docker compose up -d` → `/api/v1/ready` HTTP 200
  - `python scripts/smoke_test.py http://localhost:8000 samples/curto.mp3` → OK (completed, TXT 883 B / SRT 1384 B, exclusão → 404)

### Desvios do plano e justificativa
1. `backend/requirements.txt` ajustado: adicionado `kombu==5.4.2` e mantido `redis==5.2.1`. O worker não subia por `kombu.exceptions.VersionMismatch: Redis transport requires redis-py versions 6.1.0 or later. You have 5.2.1`. Forçar `kombu==5.4.2` removeu o VersionMismatch e o worker passou a processar.
2. `scripts/smoke_test.py` corrigido: a primeira versão corrompia o binário do áudio ao montar o multipart como string/UTF-8. Reescrito para bytes puros. Após a correção o smoke test termina com OK.

### Critérios de aceite da Etapa 0
- [x] `node --version` >= 20 (v26.15.0) e `python --version` = 3.11.x dentro do `.venv` (3.11.15).
- [x] Verificação base inteira passando, incluindo o smoke test com OK.
- [x] `samples/` existe, está no `.gitignore` e `git status` não mostra os áudios.
- [x] Registro criado com a linha de base.

### Achados fora do escopo
- Nenhum nesta etapa.

---

## Etapa 1 — Higiene do repositório e ferramentas

Data: 2026-12-11 (Hora oficial do Brasil, UTC-03)

Objetivo: deixar o código fácil de revisar antes de mexer na lógica. Esta etapa não muda comportamento.

### O que foi feito
1. Frontend: adicionado `"engines": {"node": ">=20"}` ao `package.json` e criado `.nvmrc` com `26`.
2. Prettier adicionado como devDependency (`prettier@3.4.2`), com `.prettierrc` (`printWidth: 110`, aspas duplas, ponto e vírgula) e script `"format": "prettier --write src tests"`. Formatado `src/` e `tests/` com `npx prettier --write src tests`.
3. Testes Playwright: caminhos fixos `C:/tmp/...` (linhas 12, 19 e 54 de `tests/home.spec.ts`) trocados por `testInfo.outputPath("nome.png")`.
4. Backend: `requests` mantido no `requirements.txt` (veja desvio abaixo). Trocado `except (MediaValidationError, Exception)` por `except Exception` em `workers/tasks.py` (W8), sem mudar o resto do bloco.

### Comandos de verificação executados e resultados
- Backend (`backend/`, `.venv` ativo):
  - `python -m ruff check app tests` → All checks passed!
  - `python -m pytest -q -p no:cacheprovider --basetemp="$TMPDIR/pytest-etapa1"` → 18 passed
- Frontend (`frontend/`):
  - `npx prettier --check src tests` → All matched files use Prettier code style!
  - `npm run lint` (`tsc --noEmit`) → sem erros (exit 0)
  - `npm run build` → build OK (vite 6.4.3, 5s)
  - `npx playwright test` → 6 passed (10s)
- Integração:
  - `docker compose build` → 3 imagens reconstruídas
  - `docker compose up -d` → `/api/v1/ready` HTTP 200
  - `python scripts/smoke_test.py http://localhost:8000 samples/curto.mp3` → OK (completed, TXT 883 B / SRT 1384 B, exclusão → 404)
  - `docker compose down` → OK
- Busca por `C:/tmp` no repositório → nenhuma ocorrência

### Desvios do plano e justificativa
1. `requests` NÃO foi removido de `backend/requirements.txt`. O `faster_whisper` importa `requests` internamente (`faster_whisper/utils.py:8`); ao removê-lo, o worker no container Docker limpo quebrou com `ModuleNotFoundError`. Mantido `requests==2.34.2`. Busca por `import requests`/`from requests` em `backend/app` retornou 0 (uso é transitório, não direto).
2. A mudança `except (MediaValidationError, Exception)` → `except Exception` foi aplicada conforme o plano (W8).

### Critérios de aceite da Etapa 1
- [x] Verificação base passando (ruff, pytest, tsc, build, playwright, smoke test OK).
- [x] `npx prettier --check src tests` sem divergências.
- [x] `git diff` contém apenas formatação Prettier, as configurações citadas, o `package-lock.json` decorrente e a mudança do `except` no backend.
- [x] Busca por `C:/tmp` no repositório não encontra nada em testes.

### Achados fora do escopo
- Nenhum nesta etapa.

---

## Etapa 2 — Benchmark de transcrição

Data: 2026-12-11 (Hora oficial do Brasil, UTC-03)

Objetivo: medir velocidade e qualidade de forma repetível, dentro do container do worker (ambiente de produção: Linux, FFmpeg, int8).

### O que foi feito
1. Adicionado `jiwer==3.1.0` ao `backend/requirements-dev.txt` (3.1.3 não existe no PyPI; usada a 3.1.0).
2. Criado `backend/scripts/benchmark_transcription.py`: recebe pasta de amostras, modelos, beams, idioma, loudnorm/condition on/off; roda pré-processamento FFmpeg + `WhisperModel` diretamente (sem API nem Celery), medindo separadamente tempo de FFmpeg, carga do modelo (primeira vez) e transcrição; calcula WER contra o `.txt` de referência com normalização simples (minúsculas, sem pontuação, espaços colapsados) e RTF (tempo de transcrição ÷ duração); grava JSON e imprime tabela Markdown.
3. Executado dentro do container do worker:
   `docker compose run --rm --no-deps -v ./samples:/samples -v ./backend/scripts/benchmark_transcription.py:/app/scripts/benchmark_transcription.py worker python scripts/benchmark_transcription.py ...`
   (com `pip install jiwer==3.1.0` no mesmo comando, pois o container só tem `requirements.txt`).
4. Configurações rodadas: `small` e `base`, beam 5, loudnorm on, condition on, idioma pt, cpu/int8, batch 1.

### Comandos de verificação executados e resultados
- `pip install jiwer==3.1.0` no venv local → OK
- `python scripts/benchmark_transcription.py --samples-dir ../samples --models small ...` (local, validação) → OK
- `docker compose run --rm ... worker python scripts/benchmark_transcription.py --models small base --beams 5 --language pt --loudnorm on --condition on --output /samples/benchmark-20261211.json` → exit 0, 6 combinações processadas com sucesso

### Tabela de resultados (benchmark-20261211.json)

| Amostra | Modelo | Beam | Duração(s) | FFmpeg(s) | CargaModelo(s) | Transcrição(s) | WER | RTF |
|---|---|---|---|---|---|---|---|---|
| curto.mp3 | small | 5 | 60.03 | 3.23 | 2.92 | 28.32 | 0.0000 | 0.4718 |
| malasia-3min.mp4 | small | 5 | 184.04 | 8.60 | 2.92 | 75.50 | 0.0000 | 0.4102 |
| reuniao-ruido.mp3 | small | 5 | 400.04 | 16.46 | 2.92 | 142.52 | 0.0000 | 0.3563 |
| curto.mp3 | base | 5 | 60.03 | 2.56 | 9.95 | 8.43 | 0.2282 | 0.1404 |
| malasia-3min.mp4 | base | 5 | 184.04 | 7.92 | 9.95 | 23.09 | 0.1557 | 0.1254 |
| reuniao-ruido.mp3 | base | 5 | 400.04 | 16.05 | 9.95 | 65.93 | 0.4166 | 0.1648 |

Relatório gravado em: `samples/benchmark-20261211.json` (não versionado por `samples/` no `.gitignore`).

### Observações sobre os números
- O modelo `small` obteve WER 0,0000 em todas as amostras — resultado inesperado (a referência tem ~221 tokens; a transcrição obtida deve coincidir após normalização). Pode ser efeito da normalização simples remover pontuação e colapsar espaços, mas merece confirmação na Etapa 3.
- O modelo `base` é ~3x mais rápido (RTF 0,12–0,16 vs 0,36–0,47) mas com WER bem maior (0,16–0,42), especialmente na reunião com ruído (0,4166). Isso inverte a expectativa de que maior = melhor e deve ser investigado antes de decidir o modelo de produção.

### Critérios de aceite da Etapa 2
- [x] O script roda do começo ao fim com todas as amostras sem erro.
- [x] Tabela da linha de base registrada acima. Memória de pico via `docker stats` ainda não capturada.
- [x] `scripts/benchmark_transcription.py` válido com `ruff check scripts`.

### Desvios do plano e justificativa
1. `jiwer==3.1.3` não existe; usada `jiwer==3.1.0` (última da linha 3.x).
2. O plano previa medir "carga do modelo só na primeira vez"; o script mede e registra o tempo de carga por modelo (2,92s para small, 9,95s para base no worker).

### Achados fora do escopo
- WER do `small` em 0,0000 parece suspeito; levantar na Etapa 3 antes de decidir o modelo padrão.
- Memória de pico via `docker stats` não capturada ainda.
