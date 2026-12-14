# 15 — Plano de implementação das melhorias

Este documento é a ordem de serviço para o agente que vai implementar as melhorias apontadas em [14-relatorio-varredura-2026-12.md](14-relatorio-varredura-2026-12.md). Os códigos entre parênteses (T1, W3, F2…) apontam para os itens daquele relatório: leia-o antes de começar.

---

## Regras gerais (valem para todas as etapas)

1. **Uma etapa por vez, sem pular.** Uma etapa só termina quando **todos** os seus critérios de aceite foram executados e passaram. Se algo falhar, corrija dentro da própria etapa. Nunca comece a próxima com uma verificação vermelha nem "deixe para depois".
2. **Não quebre o que já funciona.** Ao fim de cada etapa rode a **verificação base** (abaixo) além dos critérios da etapa. Todo teste que passava antes continua passando; teste existente só pode ser alterado se a etapa mudou de propósito o comportamento que ele cobre, e isso deve ser dito no registro.
3. **Branch e commits.** Trabalhe na branch `melhorias-2026-12`, criada a partir de `dev`. Faça **um commit por etapa** (ou mais, se ficar grande), com mensagem em português começando por `Etapa N:`. **Não faça push, merge nem PR** sem autorização explícita do usuário.
4. **Registro de execução.** Mantenha `docs/16-registro-de-execucao.md` com, para cada etapa: data, o que foi feito, comandos de verificação executados, resultado resumido (por exemplo `pytest: 31 passed`), números de benchmark quando houver, e desvios do plano com justificativa. Esse registro é a prova de que a etapa está correta.
5. **Decisões do usuário.** Onde o plano diz **"PARE e pergunte"**, não decida sozinho. Pare, explique as opções em uma frase cada e espere a resposta.
6. **Escopo.** Não faça refatorações ou "melhorias extras" fora do que a etapa pede. Se encontrar outro problema, anote no registro em uma seção "Achados fora do escopo".
7. **Segredos.** Nunca coloque chaves reais em arquivos versionados. `.env` e `.env.production` são ignorados pelo Git e devem continuar assim.
8. **Textos para o usuário final** continuam em português do Brasil, no tom atual do site.

### Ambiente (máquina do usuário)

- Windows 11, com Git Bash e PowerShell. O caminho do projeto tem acento (`C:\Users\Negão II\...`): prefira caminhos relativos em scripts e confira a codificação UTF-8 ao ler e gravar arquivos.
- O `python` do PATH aponta para o ambiente virtual de **outra ferramenta** (`AppData\Local\hermes\...`). Crie um ambiente próprio: `backend/.venv`.
- A pasta `backend/.pytest_cache` dá "Acesso negado". Rode o pytest com `-p no:cacheprovider` ou apague essa pasta, se conseguir.
- Node local já atualizado para **v26.15.0** (o mesmo major é usado no `.nvmrc`, no Dockerfile e no CI).
- O Docker está instalado (29.x). Use-o para Postgres, Redis, FFmpeg e o fluxo completo.

### Verificação base (rodar ao fim de toda etapa)

Backend (dentro de `backend/`, com o `.venv` ativo):

```
python -m ruff check app tests
python -m pytest -q -p no:cacheprovider
```

Frontend (dentro de `frontend/`):

```
npm run lint        # tsc --noEmit
npm run build
npx playwright test
```

Integração (na raiz, a partir da Etapa 0):

```
docker compose build
docker compose up -d
# esperar ficar saudável, então:
curl -fsS http://localhost:8000/api/v1/ready
python scripts/smoke_test.py http://localhost:3000 samples/curto.mp3    # criado na Etapa 0
docker compose down
```

**Esperado:** zero erros no ruff e no tsc, todos os testes passando, build concluído e o smoke test terminando com `OK`.

---

## Etapa 0 — Preparação e linha de base

**Objetivo:** ter um ambiente que roda tudo e números de referência para comparar depois.

**Passos**

1. Confira `node --version`: o esperado é v26.x. Se for menor que 20, **PARE e avise o usuário**. Não tente instalar sozinho.
2. Crie `backend/.venv` com Python 3.11 e instale `requirements-dev.txt`. Em `frontend/`, rode `npm ci` e `npx playwright install chromium`.
3. As mudanças do usuário no `ResultPage.tsx` e no `home.spec.ts` (estado "IA processando") já estão commitadas em `dev` (commit `622b1cf`, "Ajustes pontuais"). Rode a verificação do frontend sobre esse estado. Se algo falhar, **PARE e pergunte** ao usuário antes de mexer nesses arquivos. Os documentos `docs/14-…`, `docs/15-…` e a alteração em `docs/README.md` podem ainda não estar commitados: se `git status` os mostrar, faça um commit só com eles (`Docs: relatório de varredura e plano de implementação`) antes de criar a branch.
4. Crie a branch `melhorias-2026-12` a partir desse ponto.
5. **Amostras de áudio.** Crie `samples/` na raiz e acrescente-a ao `.gitignore`. **PARE e peça ao usuário** de 3 a 5 arquivos reais em português (idealmente: uma fala limpa de ~1 min, uma reunião com ruído de ~5–10 min, um vídeo MP4 de ~3 min). Para cada um, um `.txt` com a transcrição de referência revisada à mão (mesmo nome do arquivo). Um deles deve se chamar `curto.mp3` (ou ser convertido para esse nome), com menos de 1 minuto, para o smoke test.
6. Crie `scripts/smoke_test.py` (só biblioteca padrão + `urllib`). Ele envia o arquivo para `{base}/api/v1/transcriptions`, guarda o token, consulta o status a cada 2 s até `completed`/`failed` (limite de 10 min), baixa TXT e SRT, confere que não estão vazios, exclui o job, confere que um GET posterior devolve 404 e imprime `OK`. Qualquer falha: código de saída diferente de 0 e mensagem clara.
7. Rode a verificação base completa e anote no registro: versão dos testes, tempo de processamento do `curto.mp3` no Compose e o texto obtido.

**Critérios de aceite**
- [ ] `node --version` ≥ 20 e `python --version` = 3.11.x dentro do `.venv`.
- [ ] Verificação base inteira passando, incluindo o smoke test com `OK`.
- [ ] `samples/` existe, está no `.gitignore` e `git status` não mostra os áudios.
- [ ] Registro criado com a linha de base.

---

## Etapa 1 — Higiene do repositório e ferramentas

**Objetivo:** deixar o código fácil de revisar antes de mexer na lógica. Esta etapa **não muda comportamento**.

**Passos**

1. Frontend: adicione `"engines": {"node": ">=20"}` ao `package.json` e crie `.nvmrc` com `26`.
2. Adicione o Prettier como devDependency, com `.prettierrc` (`printWidth: 110`, aspas duplas, ponto e vírgula) e o script `"format": "prettier --write src tests"`. Formate `src/` e `tests/`. As linhas únicas de 300+ caracteres em `pages/*.tsx` passam a ficar legíveis.
3. Testes Playwright: troque os caminhos fixos `C:/tmp/...` (linhas 12, 19 e 54 de `tests/home.spec.ts`) por `testInfo.outputPath("nome.png")` (F10).
4. Backend: remova `requests` do `requirements.txt` (não é usado: confirme com uma busca por `import requests` / `from requests`). Troque `except (MediaValidationError, Exception)` em `workers/tasks.py` por `except Exception` (W8), sem mudar o resto do bloco.

**Critérios de aceite**
- [ ] Verificação base passando.
- [ ] `npx prettier --check src tests` sem divergências.
- [ ] `git diff` desta etapa só contém formatação, as configurações citadas e as duas mudanças do backend (revise o diff antes do commit).
- [ ] Busca por `C:/tmp` no repositório não encontra nada em testes.

---

## Etapa 2 — Benchmark de transcrição

**Objetivo:** medir velocidade e qualidade de forma repetível. As Etapas 3 e 13 dependem disso para decidir com números, não com palpites.

**Passos**

1. Adicione `jiwer` ao `requirements-dev.txt`.
2. Crie `backend/scripts/benchmark_transcription.py`. Ele:
   - recebe a pasta de amostras e uma ou mais "configurações" (modelo, beam, batch, loudnorm on/off, condition_on_previous_text, idioma);
   - para cada amostra e configuração: roda o pré-processamento FFmpeg e o provider **diretamente** (sem API nem Celery), medindo separadamente o tempo de FFmpeg, o tempo de carga do modelo (só na primeira vez) e o tempo de transcrição;
   - calcula o **WER** contra o `.txt` de referência, com normalização simples (minúsculas, sem pontuação, espaços colapsados);
   - calcula o **fator de tempo real** (RTF = tempo de transcrição ÷ duração do áudio);
   - grava um JSON em `samples/benchmark-<data>.json` e imprime uma tabela Markdown.
3. Rode-o **dentro do container do worker** (`docker compose run --rm -v ./samples:/samples worker python scripts/benchmark_transcription.py ...`). É o mesmo ambiente de produção (Linux, FFmpeg, int8), e não o Windows.
4. Rode a configuração atual de produção (`base`, beam 5, loudnorm, condition on) e a de desenvolvimento (`small`, mesmos parâmetros). Registre no `docs/16-registro-de-execucao.md` a tabela, os núcleos de CPU do Docker e a memória de pico (`docker stats`).

**Critérios de aceite**
- [ ] O script roda do começo ao fim com todas as amostras sem erro.
- [ ] Rodar duas vezes a mesma configuração dá o mesmo WER (determinístico) e um tempo com variação razoável (< 20%).
- [ ] A tabela da linha de base está no registro.
- [ ] Verificação base passando.

---

## Etapa 3 — Otimização do pipeline Whisper (T1–T6, T9)

**Objetivo:** mais qualidade com o mesmo custo de CPU ou menor, sem mudar a arquitetura.

**Passos**

1. Em `app/core/config.py`, crie configurações novas com valores padrão iguais ao comportamento **atual** (assim nada muda até a decisão):
   - `whisper_beam_size: int = 5` (1–10)
   - `whisper_batch_size: int = 0` (0 = desligado; > 0 usa `BatchedInferencePipeline`)
   - `whisper_condition_on_previous_text: bool = True`
   - `whisper_cpu_threads: int = 0` (0 = padrão da biblioteca)
   - `audio_loudnorm: bool = True`

   Propague as variáveis para `docker-compose.yml`, `compose.production.yml`, `.env.example` e `.env.production.example`.
2. `services/media.py::preprocess_audio`: só inclua `-af loudnorm=...` quando `settings.audio_loudnorm` for verdadeiro.
3. `providers/transcription.py`:
   - Passe `beam_size`, `condition_on_previous_text` e `cpu_threads` (este no construtor do `WhisperModel`) a partir das configurações.
   - Com `whisper_batch_size > 0`, crie um `BatchedInferencePipeline(model=modelo)` uma única vez (junto com o modelo, sob o mesmo lock) e chame `.transcribe(..., batch_size=settings.whisper_batch_size)`. Confira na documentação/código do faster-whisper 1.1.0 quais parâmetros o modo em lote aceita (ele usa o VAD por conta própria e não suporta todos os parâmetros do modo sequencial) e passe só os válidos.
   - Mantenha o formato de saída (`TranscriptionData`) idêntico.
4. Pré-carga do modelo (T9): em `workers/celery_app.py` (ou em um módulo importado por ele), conecte `celery.signals.worker_process_init` a uma função que chama `provider._get_model()` (renomeie para um método público `warm_up()`). Isso só deve rodar no worker, nunca na API nem nos testes. Proteja com a configuração `whisper_preload: bool = True` e desligue-a no `conftest.py`.
5. Use o benchmark da Etapa 2 para comparar pelo menos estas configurações, todas com `language="pt"`:
   - A: `base`, beam 5, loudnorm on, condition on (atual de produção)
   - B: `small`, beam 1, loudnorm off, condition off
   - C: `small`, beam 2, loudnorm off, condition off
   - D: `small`, beam 1, batch 4, loudnorm off, condition off
   - E: igual a D com batch 8
   - F (se a memória permitir até 4 GB): `large-v3-turbo` int8, beam 1, batch 4
   - G: `small`, beam 1, loudnorm **on**, condition off (para isolar o efeito do loudnorm)
6. **Regra de escolha:** a configuração de produção é a de **menor RTF entre as que têm WER ≤ ao da configuração A** e pico de memória do worker < 3,5 GB (o limite do compose de produção é 4 GB). Se F atender aos limites e tiver WER claramente menor (≥ 3 pontos percentuais) com RTF ≤ 0,5, **PARE e pergunte** ao usuário se prefere qualidade (F) ou velocidade. Registre a tabela e a escolha.
7. Aplique a configuração escolhida como padrão em `compose.production.yml` e `.env.production.example` (o `docker-compose.yml` de desenvolvimento pode seguir igual ou mais leve). O `loudnorm` só deve continuar ligado se a configuração G mostrar ganho de WER relevante.
8. Idioma padrão (T6): em `UploadCard.tsx`, o estado inicial passa de `"auto"` para `"pt"`, e o rótulo da opção vira "Português (Brasil)". "Detectar automaticamente" continua como opção.
9. Testes novos em `backend/tests/test_transcription_provider.py`, com um modelo falso (monkeypatch em `faster_whisper.WhisperModel` / `BatchedInferencePipeline`):
   - os parâmetros das configurações chegam à chamada `transcribe` (beam, condition, batch);
   - com batch 0 não se cria o pipeline em lote; com batch > 0 se cria uma única vez;
   - `preprocess_audio` monta o comando FFmpeg com e sem `loudnorm` (monkeypatch em `subprocess.run`, inspecionando os argumentos).

**Critérios de aceite**
- [ ] Testes novos passando, mais a verificação base.
- [ ] Tabela comparativa A–G no registro, com a escolha justificada pela regra do passo 6.
- [ ] Com a configuração escolhida, o smoke test no Compose passa e o log do worker mostra o modelo sendo carregado **na inicialização** (antes do primeiro job).
- [ ] `docker compose -f compose.production.yml --env-file .env.production.example config --quiet` sem erro (os placeholders bastam para validar a sintaxe).
- [ ] A home abre com "Português (Brasil)" selecionado (coberto por uma asserção nova no Playwright).

---

## Etapa 4 — Progresso real e "heartbeat" dos jobs (T8)

**Objetivo:** o usuário vê o avanço real e o sistema sabe quando um job parou de dar sinal de vida (usado na Etapa 5).

**Passos**

1. Modelo `TranscriptionJob`: adicione `updated_at` (timezone-aware, `default=utcnow`, `onupdate=utcnow`, indexado). Crie uma migration Alembic nova (`backend/alembic/versions/20261212_01_job_updated_at.py`), com `upgrade` que adiciona a coluna preenchendo as linhas existentes com `created_at`, e `downgrade` que a remove.
2. Mude o contrato do provider para aceitar um callback opcional: `transcribe(audio_path, language=None, on_progress: Callable[[float], None] | None = None)`. O provider chama `on_progress(segment.end)` enquanto consome o gerador de segmentos.
3. Em `workers/tasks.py`, o callback converte para porcentagem na faixa **45 → 89** (`45 + 44 * min(1, end / duration)`) e grava no banco **no máximo a cada 3 segundos ou a cada 2 pontos percentuais**, o que vier por último. Isso evita uma escrita por segmento. Cada escrita atualiza `updated_at`.
4. Na API, exponha um campo opcional `processed_seconds` em `JobOut` (calculado do progresso ou guardado numa coluna; escolha o mais simples e registre a escolha) para a interface mostrar "Transcrevendo 12:30 de 28:00".
5. `ProcessingPage` / `StatusProgress`: mostre o tempo processado / duração quando disponível, e uma estimativa de tempo restante calculada no navegador a partir da velocidade observada entre duas consultas (esconda se ainda não houver duas amostras).

**Critérios de aceite**
- [ ] `alembic upgrade head` seguido de `alembic downgrade -1` e `alembic upgrade head` funcionam **no Postgres do Compose** (rode dentro do container `backend`) sem erro.
- [ ] Teste unitário: provider falso que gera 10 segmentos ao longo de 100 s → o progresso gravado é monotônico, fica entre 45 e 89, e o número de escritas é bem menor que 10 quando os segmentos chegam rápido (simule o relógio com monkeypatch em `time.monotonic`).
- [ ] Teste Playwright com rota mockada: o status `transcribing` com progresso 60 mostra o texto de tempo processado.
- [ ] Smoke test: durante o processamento de uma amostra de 5–10 min, consultas manuais ao GET mostram o progresso aumentando em mais de dois valores diferentes entre 45 e 90 (registre os valores observados).
- [ ] Verificação base passando.

---

## Etapa 5 — Robustez do worker e limpeza (W1, W2)

**Objetivo:** nenhum job processado duas vezes, nenhum job "eterno", nenhum arquivo esquecido no disco.

**Passos**

1. `workers/celery_app.py`:
   - `broker_transport_options={"visibility_timeout": X}` com X = `max_duration_minutes * 60 * 3 + 1800` segundos, calculado das configurações (assume o pior caso de RTF 3);
   - `task_time_limit` e `task_soft_time_limit` **na task `transcribe_job`**, derivados da mesma base (soft = 0,9 × hard, e hard < visibility_timeout);
   - mantenha `task_acks_late=True` e `worker_prefetch_multiplier=1`.
2. Em `transcribe_job`, trate `SoftTimeLimitExceeded`: marque o job como `failed` com a mensagem "O processamento excedeu o tempo máximo." e garanta que o arquivo bruto e o diretório temporário sejam apagados (o `finally` atual já apaga o arquivo; confira o diretório).
3. **Idempotência:** no início de `transcribe_job`, se o job já estiver em `completed` ou `failed`, ou em estado ativo com `updated_at` recente (menos de 2 minutos), retorne sem fazer nada e registre um log `transcription_duplicate_skipped`. Isso protege contra reentrega.
4. Nova task `reconcile_jobs` no beat, **a cada 10 minutos**:
   - jobs em estado ativo (`pending`, `validating`, `preprocessing`, `transcribing`, `post_processing`) com `updated_at` mais antigo que `task_time_limit + 15 min` → `failed`, com a mensagem "O processamento foi interrompido. Envie o arquivo novamente.", e o arquivo bruto apagado;
   - arquivos soltos na raiz do storage com mais de 2 horas que não pertencem a nenhum job ativo → apagar;
   - diretórios `job-*` no storage com mais de 2 horas → apagar com `storage.delete_workdir`;
   - retorna um dicionário com as contagens e registra um log estruturado `reconcile_done`.
5. `cleanup_expired`: remova a linha que marca `expired` antes de apagar, porque não tem efeito (o registro é apagado no mesmo commit).
6. Atualize `docs/06-processamento-assincrono.md` e `docs/12-operacao-e-diagnostico.md` com os novos limites e a task.

**Critérios de aceite**
- [ ] Testes novos: (a) job ativo com `updated_at` velho vira `failed` e o arquivo some; (b) job ativo recente não é tocado; (c) arquivo órfão velho é apagado e arquivo de job ativo não; (d) `transcribe_job` chamado duas vezes para um job `completed` não chama o provider na segunda vez; (e) `SoftTimeLimitExceeded` lançado pelo provider falso resulta em `failed` com a mensagem correta e sem arquivos restantes.
- [ ] Teste de configuração: `celery_app.conf.broker_transport_options["visibility_timeout"]` > `task_time_limit` da task de transcrição.
- [ ] Teste manual no Compose, descrito no registro: enviar uma amostra longa, matar o worker no meio (`docker compose kill worker`), subir de novo e rodar `reconcile_jobs` manualmente (`docker compose exec worker celery -A app.workers.celery_app.celery_app call app.workers.tasks.reconcile_jobs` ou chamando a função) após ajustar temporariamente o limite. O job vira `failed` e o arquivo some de `/data/uploads`. Volte o limite ao valor normal depois.
- [ ] Verificação base passando.

---

## Etapa 6 — Segurança e validação da API (W5, W6, W7, W10)

**Passos**

1. **HMAC do IP (W5):** nova configuração `ip_hash_secret: str` (obrigatória em produção). Em `services/security.py`, crie `hash_ip(ip)` usando `hmac.new(secret, ip, sha256)`. Use-a em `api/transcriptions.py` no lugar de `hash_value(client_ip(...))`. `hash_value` continua sendo usado para tokens. Em `development`/`test`, use um segredo padrão fixo; em `production`, se estiver vazio, a aplicação **não sobe** (validador no `Settings`). Atualize `scripts/check_production_env.py`, `.env.production.example` (com instrução de gerar via `secrets.token_urlsafe(32)`), os dois compose e o texto da política de privacidade em `LegalPage.tsx` ("IP transformado em hash com chave secreta").
2. **Rate limit atômico (W6):** troque `INCR` + `EXPIRE` por um pipeline Redis: `SET key 0 EX 3600 NX` e depois `INCR`. Mantenha a falha aberta quando o Redis cair, mas registre um log `rate_limit_unavailable` (hoje o erro é engolido em silêncio).
3. **Idioma (W7):** o campo `language` do formulário passa a aceitar só `auto`, `pt`, `en`, `es`, `fr`, `de` e `it` (Literal). Qualquer outro valor resulta em 422, com a mensagem genérica que já existe.
4. **Health (W10):** com `environment == "production"`, `/health` não devolve `whisper_model`. O schema `HealthOut` passa a ter o campo como opcional.
5. **Validação de conteúdo:** em `sniff_media`, quando `filetype.guess` não reconhecer o arquivo, **não** confie no MIME declarado para formatos de contêiner de vídeo. Aceite o fallback só para `wav`, `mp3`, `aac` e `ogg` (formatos que às vezes não têm assinatura reconhecida); o restante é rejeitado. Confira os testes existentes de upload WAV.

**Critérios de aceite**
- [ ] Testes novos: hash de IP muda quando o segredo muda e é estável com o mesmo segredo; `Settings(environment="production", ip_hash_secret="")` lança erro; `language="xx"` → 422; `/health` em produção sem `whisper_model`; a chave do rate limit sempre tem TTL depois da primeira requisição (use um Redis real via Docker **ou** `fakeredis` como dependência de dev, e registre a escolha).
- [ ] `python scripts/check_production_env.py .env.production.example` acusa os placeholders, inclusive o novo segredo.
- [ ] Os testes antigos de rate limit e proxy continuam passando.
- [ ] Verificação base passando.

---

## Etapa 7 — Recursos de IA com Gemini (W3, W4)

**Objetivo:** a revisão por IA funciona em transcrições longas, não roda em dobro, e a resposta é validada.

**Passos**

1. **Estado na fila (W4):** no endpoint `POST /{job_id}/enhance`, antes de enfileirar, grave `result.ai_status = "queued"` e faça o commit. Se `ai_status` já for `queued` ou `processing`, responda **409** ("A revisão por IA já está em andamento."). Se o enfileiramento falhar, volte ao status anterior e responda 503. Inclua `"queued"` no tipo `Result.ai_status` do frontend.
2. **Schema de resposta (W3):** crie em `providers/gemini.py` modelos Pydantic: `ReviewChunk {reviewed_text: str}` e `Insights {summary: str | None, title: str | None, topics: list[str], tasks: list[str], decisions: list[str]}`, com limites de tamanho (título ≤ 200 caracteres, até 15 itens por lista, cada item ≤ 300). Envie o JSON Schema equivalente em `generationConfig.responseSchema` e valide a resposta com o Pydantic. Uma resposta inválida conta como falha.
3. **Revisão em blocos:** divida a transcrição em blocos de segmentos consecutivos de até ~8.000 caracteres, sem cortar segmento no meio. Envie um bloco por chamada, com `maxOutputTokens` proporcional ao tamanho do bloco. Concatene os `reviewed_text` com quebra de parágrafo. Em cada chamada, mantenha o prompt atual: texto não confiável, sem inventar, preservar nomes e números.
4. **Insights em chamada separada:** resumo, título, tópicos, tarefas e decisões vêm de uma chamada própria que recebe o texto original inteiro (cabe no contexto do modelo; se passar de ~400 mil caracteres, use os primeiros e últimos 200 mil e registre um log).
5. Faça só as chamadas das ações pedidas (`actions`): sem `review`, não há revisão em blocos; sem nenhuma ação de insight, não há a chamada de insights.
6. **Retry:** até 2 novas tentativas com espera exponencial (2 s, 4 s) para HTTP 429 e 5xx e para timeout. Erros 4xx, exceto 429, não são repetidos.
7. Simplifique o `ResultPage.tsx`: com `queued` vindo do servidor, a interface só precisa fazer polling enquanto `ai_status ∈ {queued, processing}`. Remova os `useRef` de controle (`observedAIProcessing` etc.) que existiam para compensar a corrida. Mostre "Na fila…" para `queued`. Ao chegar em `completed`, mude para a aba revisada **só se** o usuário disparou a ação nesta visita.

**Critérios de aceite**
- [ ] Testes com `httpx.post` simulado (monkeypatch): (a) texto de 30.000 caracteres gera 4 chamadas de revisão + 1 de insights, e o resultado concatenado está na ordem; (b) uma resposta com JSON inválido marca `ai_status="failed"`; (c) um 429 seguido de sucesso conclui com sucesso; (d) uma segunda chamada ao `/enhance` com status `queued` → 409; (e) só `actions=["summary"]` não gera chamada de revisão.
- [ ] Teste Playwright (rotas mockadas): clicar em "Revisar e resumir" → o status passa por `queued` → `processing` → `completed`, a aba revisada abre sozinha e o botão fica desabilitado enquanto processa.
- [ ] Teste manual **opcional**, só se o usuário fornecer uma `GEMINI_API_KEY` de teste: revisar a transcrição da amostra mais longa e registrar no registro que concluiu.
- [ ] Verificação base passando.

---

## Etapa 8 — Frontend: usabilidade básica (F1, F2, F4, F6)

**Passos**

1. **Menu mobile (F1):** em `Layout.tsx`, abaixo de `sm`, um botão com ícone `Menu` (lucide) e `aria-expanded`/`aria-controls` abre um painel com os mesmos links. O painel fecha ao trocar de rota, com `Esc` e ao clicar fora; o foco vai para o primeiro link ao abrir e volta ao botão ao fechar.
2. **Validação antes do upload (F2):** em `UploadCard.tsx`, ao escolher o arquivo:
   - extensão fora da lista → erro imediato;
   - `file.size` > `publicConfig.maxFileSizeMb` → erro imediato com o tamanho do arquivo e o limite;
   - duração: tente ler com um elemento `<audio>`/`<video>` invisível (`URL.createObjectURL` + evento `loadedmetadata`, timeout de 5 s, revogar a URL depois). Se a duração for maior que o limite → erro; se não for possível ler (AVI, MKV, arquivo inválido) → **não bloqueie** (o servidor valida) e não mostre erro;
   - mostre a duração ao lado do tamanho quando conhecida;
   - o botão "Iniciar transcrição" fica desabilitado enquanto há erro.
3. **404 (F4):** troque a rota `:page` por rotas explícitas para `privacidade`, `termos`, `cookies`, `precisao` e `contato`, mais uma rota `*` com página "Página não encontrada" e link para a home. O `RouteMetadata` marca o 404 com `noindex`.
4. **Fonte (F6):** adicione `@fontsource-variable/inter` e importe no `main.tsx`; ajuste o `font-family` para `"Inter Variable"`. Não use CDN externo.
5. **Arrastar na página toda:** no desktop, soltar um arquivo em qualquer lugar da home o seleciona (overlay "Solte para enviar"). O comportamento atual do cartão continua igual.

**Critérios de aceite**
- [ ] Playwright (projeto mobile): o botão de menu aparece, abre, navega para Guias e o menu fecha.
- [ ] Playwright: arquivo `.txt` → erro de formato; arquivo simulado de tamanho acima do limite → erro de tamanho, com o botão desabilitado. Use `setInputFiles` com um buffer grande só se for viável; senão, injete o limite via `VITE_MAX_FILE_SIZE_MB=1` no build de teste e registre como.
- [ ] Playwright: `/pagina-que-nao-existe` mostra "Página não encontrada"; `/privacidade` continua funcionando.
- [ ] Os testes existentes ("home renders…" e "mocked upload…") continuam passando **sem alteração de lógica**. O arquivo falso `RIFF-test` não tem duração legível e deve seguir sendo aceito.
- [ ] No build, a fonte é servida pelo próprio site (confira no `dist/assets` que há um `.woff2`).
- [ ] Verificação base passando.

---

## Etapa 9 — Frontend: recursos da página de resultado (itens 1, 2, 6 e F8 do relatório)

**Passos**

1. **Guardar o arquivo local:** crie um contexto React simples (`LocalMediaContext`) que guarda o `File` enviado, associado ao id do job, só em memória. A `HomePage` grava após o upload bem-sucedido. Recarregar a página perde o arquivo, e isso é esperado.
2. **Player sincronizado:** na `ResultPage`, se houver arquivo local para o job, mostre um player (`<audio>`, ou `<video>` quando o MIME for de vídeo). Clicar no timestamp de um segmento faz `currentTime = start` e toca. O segmento em reprodução fica destacado (via `timeupdate`, com busca binária nos segmentos) e é rolado para a vista só se o usuário não tiver rolado manualmente nos últimos 3 s. Sem arquivo local, mostre um aviso discreto: "O player só fica disponível na mesma aba em que o arquivo foi enviado".
3. **Busca:** campo "Buscar na transcrição" que destaca as ocorrências (sem diferenciar maiúsculas nem acentos), com contador e botões anterior/próximo.
4. **Copiar por segmento:** botão de copiar que aparece ao passar o mouse e ao focar cada segmento (acessível pelo teclado).
5. **Link de acesso (F8):** botão "Copiar link de acesso" que gera `https://<site>/resultado/<id>#t=<token>`. Ao abrir uma URL com `#t=`, a `ResultPage` grava o token no `sessionStorage` e **remove o fragmento** da URL com `history.replaceState`. Aviso ao lado do botão: "Quem tiver este link pode ver e excluir a transcrição até <data de expiração>".
6. **Legendas melhores:** em `services/export.py`, ao gerar SRT/VTT, divida segmentos longos em blocos de até 42 caracteres por linha e 2 linhas por bloco, quebrando em espaços. Distribua o tempo do segmento proporcionalmente ao número de caracteres de cada bloco. O TXT e o JSON não mudam.
7. Não implemente edição do texto nesta etapa (fica para uma decisão futura, porque exige persistência).

**Critérios de aceite**
- [ ] Teste unitário de export: um segmento de 200 caracteres e 10 s vira vários blocos, nenhuma linha passa de 42 caracteres, nenhum bloco tem mais de 2 linhas, os tempos são contínuos e crescentes, o primeiro começa no início do segmento e o último termina no fim. Os testes existentes de SRT/VTT continuam passando (ajuste-os só se o segmento deles for dividido e registre).
- [ ] Playwright: depois do upload mockado com um WAV **válido** gerado no próprio teste (cabeçalho WAV + 2 s de silêncio), o player aparece; clicar no segundo timestamp muda `currentTime` do elemento para o `start` correspondente.
- [ ] Playwright: abrir `/resultado/<id>#t=abc` → a URL final não tem `#t=` e o `sessionStorage` contém o token.
- [ ] Playwright: buscar uma palavra presente mostra o contador "1 de N".
- [ ] Verificação base passando.

---

## Etapa 10 — Segurança do site e SEO (F7, F3)

**Passos**

1. **CSP (F7):** em `nginx.production.conf` (e no `nginx.conf` de desenvolvimento, de forma equivalente), adicione `Content-Security-Policy` com `default-src 'self'`, `img-src 'self' data: blob:`, `media-src 'self' blob:` (para o player da Etapa 9), `style-src 'self' 'unsafe-inline'` (o React usa `style` inline em alguns elementos; confira se é necessário), `connect-src 'self'`, `frame-ancestors 'none'`, `base-uri 'self'` e `form-action 'self'`. O JSON-LD em `index.html` é inline: mova-o para um arquivo ou use o hash do conteúdo na CSP. Quando `VITE_ADSENSE_CLIENT` estiver definido, os domínios do Google Ads precisam entrar. Faça o nginx receber a CSP por template (`envsubst`, já suportado pela imagem nginx via `/etc/nginx/templates`) **ou** gere duas variantes e registre qual escolheu.
2. **Pré-renderização (F3):** gere HTML estático para as rotas públicas (`/`, `/guias`, as 6 páginas de guia e as 5 legais):
   - extraia as rotas para `src/routes.tsx`, compartilhado por `App.tsx` e por uma entrada de servidor `src/entry-server.tsx`, que usa `createStaticHandler` + `createStaticRouter` + `StaticRouterProvider` do `react-router` e `renderToString`;
   - script `scripts/prerender.mjs`, executado depois do `vite build` e de um `vite build --ssr src/entry-server.tsx --outDir dist-ssr`. Para cada rota, renderiza o HTML, injeta no `<div id="root">` de `dist/index.html`, ajusta `<title>`, `meta description`, `og:*` e `canonical` (mesma lógica do `RouteMetadata`; extraia essa lógica para uma função pura reutilizada nos dois lugares) e grava `dist/<rota>/index.html`;
   - o cliente continua usando `createRoot` (não `hydrateRoot`), para evitar erros de hidratação; o conteúdo pré-renderizado é substituído ao carregar;
   - `npm run build` passa a fazer as três coisas; `dist-ssr/` vai para o `.gitignore` e o `.dockerignore`;
   - confira no nginx que `/guias` e `/guias/` servem o HTML pré-renderizado, sem redirecionamento estranho; ajuste o `try_files` se precisar.
3. **Consentimento (F5):** **não** implemente agora. A escolha da plataforma de consentimento é do usuário: registre como pendência no relatório final da etapa.

**Critérios de aceite**
- [ ] `curl http://localhost:3000/guias/txt-srt-vtt` (Compose) devolve HTML que **já contém** o título do guia e um parágrafo dele, sem executar JavaScript, e `<title>` correto.
- [ ] `curl -I http://localhost:3000/` mostra o cabeçalho `Content-Security-Policy`.
- [ ] Playwright: nenhuma mensagem de violação de CSP no console em home, guia, processamento e resultado (rode os testes contra o nginx do Compose, ou registre como reproduziu os cabeçalhos no `vite preview`).
- [ ] As rotas `/processando/*` e `/resultado/*` **não** são pré-renderizadas.
- [ ] Verificação base passando.

---

## Etapa 11 — Extração de áudio no navegador (T7)

**Objetivo:** enviar só o áudio (Opus, mono, 16 kHz) em vez do vídeo inteiro, com fallback seguro.

**Passos**

1. Use a biblioteca **Mediabunny** (sucessora do `mp4-muxer`/`webm-muxer`; confira o nome do pacote, a licença e a API atual na documentação oficial antes de instalar). Ela lê MP4/MOV/WebM/MKV/MP3/WAV/OGG/FLAC e, com WebCodecs, converte para um WebM só de áudio em Opus. Se a API ou a licença não servirem, **PARE e pergunte** antes de trocar por outra (por exemplo, ffmpeg.wasm é bem mais pesado).
2. Crie `src/lib/extractAudio.ts`: recebe um `File` e devolve `Promise<File | null>` (WebM, Opus mono, 16 kHz, ~24 kbps, nome `<nome-original-sem-extensão>.webm`), com callback de progresso e `AbortSignal`. Devolve `null` (fallback para o arquivo original) quando: o navegador não tem `AudioEncoder` ou não suporta Opus; o formato não é suportado (AVI etc.); ocorre qualquer erro; ou o resultado não fica **pelo menos 30% menor** que o original.
3. Carregue esse código com `import()` dinâmico, só quando o usuário clica em "Iniciar transcrição", para não pesar a home.
4. Fluxo do `UploadCard`: "Preparando áudio… X%" → "Enviando… Y%". Botão "Cancelar" durante a preparação. Mostre ao usuário quanto foi economizado ("Enviando 9 MB em vez de 210 MB"). Para arquivos já pequenos (< 15 MB), pule a extração.
5. Backend: nada muda em regra, porque `webm` + `video/webm`/`audio/webm` já são aceitos. Confirme que `filetype` detecta o WebM só de áudio e que o FFmpeg do worker o processa. Inclua `audio/webm` em `ALLOWED_MIMES` se a detecção devolver esse tipo.
6. Atualize os textos dos guias "Como transformar vídeo em legenda" e "Formatos suportados", que hoje dizem para o usuário exportar o áudio manualmente, explicando que o site faz isso quando o navegador permite.

**Critérios de aceite**
- [ ] Teste no navegador real (Playwright, Chromium) com o MP4 das amostras **copiado para um fixture temporário fora do Git**: o arquivo enviado (capture o corpo do POST via `page.route`) é WebM, menor que o original, e tem duração aproximadamente igual (diferença < 1 s, verificada com `ffprobe` no teste ou no registro).
- [ ] Teste com o arquivo falso `RIFF-test` (não decodificável): o fallback envia o original e o fluxo mockado segue funcionando.
- [ ] Smoke test real no Compose com o MP4 pela interface (manual, registrado): a transcrição sai com WER no máximo 1 ponto percentual pior que o envio do original (use o script de benchmark sobre o WebM gerado).
- [ ] O bundle inicial da home **não** cresce mais que 5 KB gzip (compare o tamanho de `dist/assets/index-*.js` antes e depois; a biblioteca deve estar num chunk separado).
- [ ] Verificação base passando.

---

## Etapa 12 — Infraestrutura: imagens, CI, backup e monitoramento (I2–I5)

**Passos**

1. **Dockerfile do backend (I3):** multi-stage. Um estágio `builder` instala as dependências num venv (`/opt/venv`); o estágio final copia só o venv, `app/`, `alembic/` e `alembic.ini`, mais `ffmpeg` e `curl`. Mantenha o usuário não-root. Adicione `backend/.dockerignore` (testes, caches, `.venv`, `storage`). **Não** inclua o modelo na imagem por padrão; documente o aquecimento existente no `DEPLOYMENT.md`.
2. **Dockerfile do frontend:** use `npm ci` em vez de `npm install` e `node:26-alpine` (confira se a tag existe no Docker Hub; se não existir, use a LTS mais recente disponível e registre).
3. **CI (I2):** crie `.github/workflows/ci.yml`, disparado em push e pull request para `dev` e `master`, com três jobs:
   - backend: Python 3.11, FFmpeg via apt, `pip install -r requirements-dev.txt`, `ruff` e `pytest`;
   - frontend: Node 26, `npm ci`, `npm run lint`, `npm run build`, `npx playwright install --with-deps chromium` e `npx playwright test --project=desktop --project=mobile`;
   - docker: `docker compose build` e `docker compose -f compose.production.yml --env-file .env.production.example config --quiet`.

   Não use segredos. Valide a sintaxe localmente (`actionlint`, se estiver disponível; senão, revise com cuidado). **Não faça push** para testar: o primeiro run acontece quando o usuário autorizar o push.
4. **Backup externo (I4):** estenda `scripts/backup-postgres.sh` com envio opcional por `rclone` para um destino configurado por variáveis (`BACKUP_RCLONE_REMOTE`), mantendo os últimos N dumps locais (`BACKUP_KEEP=7`). Documente no `DEPLOYMENT.md` o agendamento por `cron` e a configuração do rclone para Hetzner Storage Box (SFTP) ou Backblaze B2. Sem credenciais no repositório.
5. **Monitoramento (I5):** documente no `DEPLOYMENT.md` a configuração do UptimeRobot (ou similar) para `/api/v1/health` e `/`. Adicione ao `reconcile_jobs` (Etapa 5) um log estruturado com o tamanho da fila (`LLEN celery` no Redis) e o uso de disco do storage, para que um `docker compose logs` mostre a saúde do sistema.

**Critérios de aceite**
- [ ] A imagem nova do backend é menor que a anterior (registre os dois tamanhos de `docker images`) e o smoke test passa com ela.
- [ ] `docker compose run --rm backend python -c "import app.main"` funciona e `whoami` dentro do container devolve `appuser`.
- [ ] O arquivo de CI existe; cada comando dele foi executado localmente nesta etapa e passou (registre).
- [ ] O script de backup, rodado contra o Compose local sem `BACKUP_RCLONE_REMOTE`, gera o dump e mantém só os N mais recentes (teste com N=2 e 3 execuções).
- [ ] Verificação base passando.

---

## Etapa 13 — (Opcional) Provider Groq — **PARE e pergunte antes de começar**

Esta etapa muda a promessa de privacidade do produto: o áudio passa a ir para um serviço externo. **Só comece se o usuário autorizar explicitamente**, depois de ver o resumo de custo e privacidade da seção 5 do relatório 14. Pergunte também se o Groq será o padrão com o Whisper local como reserva, ou o contrário.

**Passos (se autorizado)**

1. Configurações novas: `transcription_provider: Literal["local", "groq"] = "local"`, `transcription_fallback: Literal["none", "local"] = "none"`, `groq_api_key`, `groq_model = "whisper-large-v3-turbo"` e `groq_max_upload_mb = 100` (confira o limite atual na documentação do Groq).
2. `GroqProvider(TranscriptionProvider)` em `providers/groq.py`:
   - converte o WAV pré-processado para Ogg/Opus mono 16 kHz 32 kbps com FFmpeg (1 h ≈ 14 MB);
   - se passar de `groq_max_upload_mb`, divide em partes de até 20 minutos com FFmpeg (`-f segment`), transcreve cada uma e soma o deslocamento de tempo aos segmentos;
   - `POST https://api.groq.com/openai/v1/audio/transcriptions` (multipart) com `model`, `language` (quando diferente de auto), `response_format=verbose_json` e `timestamp_granularities[]=segment`. Confira os nomes exatos dos campos na documentação atual. Mapeie `segments[].start/end/text` e `language` para `TranscriptionData`;
   - faz retry com espera exponencial para 429/5xx (respeitando o `retry-after`); falha definitiva lança uma exceção própria;
   - aceita o callback `on_progress` (chamado por parte concluída).
3. A fábrica do `provider` escolhe pela configuração. Com `transcription_fallback="local"`, uma falha definitiva no Groq tenta o local, se houver memória (registre um log de aviso).
4. Ajuste o `compose.production.yml` para que, quando o provider for `groq` sem fallback, o worker possa ter `mem_limit` menor (documente; não mude o valor padrão).
5. **Textos obrigatórios:** quando o provider ativo não for `local`, a home, o FAQ ("O áudio vai para terceiros?"), a lista "Privacidade não é detalhe", a política de privacidade e o texto "Processamos localmente com tecnologia Whisper" precisam refletir o envio ao provedor externo. Para isso, crie `VITE_TRANSCRIPTION_PROVIDER` no build do frontend e textos condicionais. Lembre o usuário de ativar a retenção zero (Zero Data Retention) no painel do Groq.

**Critérios de aceite**
- [ ] Testes com HTTP simulado: mapeamento de segmentos; divisão em partes com deslocamento correto dos tempos (parte 2 começa em 1200 s); retry em 429; fallback local acionado em falha definitiva.
- [ ] Benchmark (Etapa 2) do Groq sobre as amostras, com a chave fornecida pelo usuário, registrado ao lado da configuração local escolhida (WER, tempo total e custo estimado = horas × preço).
- [ ] Com `VITE_TRANSCRIPTION_PROVIDER=groq`, os textos de privacidade mudam (teste Playwright procurando a frase nova); com `local`, ficam como hoje.
- [ ] Verificação base passando com os dois providers configurados.

---

## Etapa 14 — Verificação final integrada e documentação

**Passos**

1. Na branch `melhorias-2026-12` limpa (`git status` sem pendências), rode do zero: `docker compose down -v`, `docker compose build --no-cache`, `docker compose up -d` e a verificação base completa.
2. Rode o smoke test com **todas** as amostras (não só a curta) e o benchmark final da configuração de produção. Compare com a linha de base da Etapa 0 numa tabela no registro: WER, RTF, memória, tamanho das imagens e tamanho do bundle.
3. Teste manual guiado na interface (desktop e celular, via DevTools), registrando cada item: upload de MP3; upload de MP4 (extração no navegador); progresso real; player e busca; download TXT/SRT/VTT/JSON; IA (se houver chave); copiar link e abrir em outra aba; excluir; menu mobile; 404.
4. Atualize `README.md`, `DEPLOYMENT.md`, `docs/04-backend.md`, `docs/05-api.md` (`queued`, `processed_seconds`, novos 409/422), `docs/06`, `docs/08-seguranca-e-privacidade.md` (HMAC, CSP), `docs/09-infraestrutura-e-execucao.md` (novas variáveis) e `docs/13-riscos-e-evolucao.md` (marque o que foi resolvido, com a etapa correspondente).
5. Confira com `python scripts/check_production_env.py` que todas as variáveis novas estão em `.env.production.example`.
6. Escreva no fim do registro um resumo para o usuário: o que mudou, os números antes e depois, as pendências que dependem dele (plataforma de consentimento, decisão sobre o Groq, chave do Gemini, contratação da VPS, push/PR) e os comandos para ele mesmo verificar.

**Critérios de aceite**
- [ ] Tudo da verificação base passando a partir de um ambiente limpo.
- [ ] As tabelas antes/depois estão no registro, e a configuração de produção tem WER ≤ linha de base e RTF menor que a linha de base.
- [ ] O checklist manual está completo no registro, sem item falhando.
- [ ] Toda variável de ambiente usada no código aparece no `.env.example` e no `.env.production.example` (confira com uma busca pelos campos do `Settings`).
- [ ] Nenhum push foi feito; a branch está pronta para o usuário revisar.

---

## Fora do escopo deste plano (decisões do usuário)

- Contratar a VPS e configurar o DNS (Hetzner CX33 recomendada no relatório 14).
- Escolher e integrar a plataforma de consentimento (CMP) antes de ligar o AdSense.
- Edição persistente da transcrição no site.
- Identificação de locutores (diarização).
- Contas de usuário, histórico e pagamento.
