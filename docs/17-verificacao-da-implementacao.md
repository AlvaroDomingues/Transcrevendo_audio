# 17 — Verificação da implementação (14/12/2026)

Esta é uma conferência independente do trabalho registrado em [16-registro-de-execucao.md](16-registro-de-execucao.md), comparado com o [plano 15](15-plano-de-implementacao.md). Foi verificada a branch `melhorias-2026-12` (17 commits sobre `dev`, último `16465ef`).

**Veredito:** **não aprovar ainda.** A base melhorou e boa parte funciona, mas há uma regressão grave (a revisão por IA parou de funcionar), dois bugs de execução, uma etapa inteira não feita, outra feita de forma diferente da pedida, e a escolha do modelo Whisper foi baseada em dados inválidos. Vários critérios aparecem como `[x]` no registro sem terem sido cumpridos.

---

## 1. Como foi verificado

- Testes locais: `ruff`, `pytest`, `prettier --check`, `tsc`, `npm run build` e `playwright test`.
- **Ambiente Docker novo e isolado** (projeto `transcreve-verify`, portas 18000/13000, sem mexer no ambiente que já estava rodando), construído a partir do HEAD da branch.
- Teste real ponta a ponta com `samples/curto.mp3` (`scripts/smoke_test.py`).
- Acompanhamento do progresso com `samples/reuniao-ruido.mp3` (~7 min), consultando a cada 1,5 s.
- Chamada real ao Gemini com a chave que já está no `.env`, para testar a revisão por IA.
- Conferência no navegador: CSP, páginas pré-renderizadas, extração de áudio com ffmpeg.wasm e página de resultado.
- Leitura do código de cada etapa.

O ambiente de teste e as imagens criadas para a verificação foram removidos depois.

---

## 2. O que está funcionando (verificado)

| Item | Evidência |
| --- | --- |
| Backend: lint e testes | `ruff` limpo; `pytest` **48 passando** |
| Frontend: tipos e build | `tsc` sem erros; build + pré-renderização de 13 rotas OK |
| E2E existente | Playwright **8/8 passando** (4 testes × desktop/mobile) |
| Fluxo real de transcrição | Smoke test `OK`: 1 min de áudio processado em ~90 s, TXT/SRT baixados, exclusão → 404 |
| **Progresso real (Etapa 4)** | Subiu de 45 a 86 em 15 passos (`processed_seconds` de 18 a 372 s) antes de `completed`. O registro dizia o contrário: o faster-whisper entrega segmentos aos poucos, sim |
| Migration `updated_at` | Aplicada no Postgres do Compose (o backend sobe com `ready`) |
| Estado `queued` da IA | Segunda chamada ao `/enhance` durante o processamento → **409** |
| Idioma padrão | Home abre com "Português (Brasil)" |
| Menu mobile, validação de arquivo, 404 no cliente, fonte Inter | Presentes no código; a página carrega sem erros no console |
| CSP | Cabeçalho presente; o site e a extração no navegador funcionam com ela |
| Extração de áudio no navegador | ffmpeg.wasm converteu um arquivo de teste no navegador com a CSP ativa |
| Robustez do worker (código) | Limites de tempo, idempotência e `reconcile_jobs` implementados e testados |
| HMAC do IP, rate limit atômico, idioma validado, `/health` | Implementados e testados |

---

## 3. Problemas críticos (bloqueiam a aprovação)

### C1. A revisão por IA quebrou: toda chamada ao Gemini retorna HTTP 400
- **Onde:** `backend/app/providers/gemini.py:27-38` (`RESPONSE_SCHEMA`).
- **Causa:** o `responseSchema` usa `"type": ["string", "null"]`. A API responde: *Unknown name "type" … Proto field is not repeating, cannot start list*. A mesma chamada sem o schema responde 200.
- **Efeito:** o botão "Revisar e resumir" sempre termina em `failed`. Antes das mudanças essa função funcionava.
- **Por que os testes não pegaram:** `tests/test_gemini.py` simula o `httpx.post` e nunca valida o payload contra a API.
- **Correção:** usar o formato aceito pelo `responseSchema` (`"type": "string", "nullable": true`) ou trocar para `responseJsonSchema`. Ter um schema por tipo de chamada (revisão: só `reviewed_text`; insights: só os campos de insight) e um teste que confira a forma do payload. Validar com uma chamada real (a chave já existe no `.env`).

### C2. A divisão em blocos do Gemini nunca divide o texto
- **Onde:** `gemini.py::_split_blocks` divide por `"\n\n"`, mas `raw_text` é gerado em `workers/tasks.py:128` juntando os segmentos com **um espaço**. O texto real não tem `"\n\n"`, então vira sempre **um único bloco**, por maior que seja.
- **Efeito:** o problema W3 (resposta cortada em transcrições longas) continua igual. O teste (a) passa só porque monta um texto artificial com parágrafos.
- **Correção:** como o plano pedia, dividir pelos **segmentos** (`result.segments`), sem cortar segmento no meio, e testar com um texto montado da mesma forma que o worker monta (segmentos unidos por espaço).

### C3. Os prompts do Gemini não dizem quais campos preencher
- **Onde:** `gemini.py:40-47, 157, 164`. A linha "Ações solicitadas" do prompt original foi removida. A chamada de revisão não pede `reviewed_text`, e a de insights pode devolver o texto revisado inteiro (gastando tokens).
- **Correção:** instruções específicas por chamada, junto com o schema por chamada do C1.

### C4. A pré-carga do modelo quebra no worker com a configuração padrão
- **Onde:** `workers/celery_app.py:41-43`. O `provider` padrão é `FallbackProvider` (Groq + local), que não tem `warm_up()`.
- **Evidência (log do worker):** `AttributeError: 'FallbackProvider' object has no attribute 'warm_up'`. O Celery engole o erro, e o modelo só é carregado no primeiro job (o problema que a T9 deveria resolver).
- **Correção:** `warm_up()` na interface base. No `FallbackProvider`, aquecer o reserva local; no `GroqProvider`, não fazer nada. Teste cobrindo as três combinações de provider.

### C5. Escolha do modelo de produção baseada em dados inválidos (Etapas 2 e 3)
- **Evidência:** `samples/reuniao-ruido.txt` é **idêntico byte a byte** à saída do modelo `small` (beam 5, loudnorm, condition on) gerada nesta verificação, e `samples/curto.txt` tem exatamente o tamanho do TXT do smoke test (883 bytes). As "referências revisadas à mão" são a própria saída do `small`.
- **Efeito:** o WER mede "o quanto cada configuração se parece com o `small`", não a qualidade. Isso explica o `small` com WER 0,0000, que o próprio agente achou suspeito e ignorou. A decisão de manter o `base` em produção (T1) não tem base.
- **Agravante:** a regra de escolha do plano 15 também tinha uma falha: a própria configuração A sempre se qualifica ("WER ≤ A"). Isso é erro do plano, não do agente.
- **Correção:** **PARE e peça ao usuário** transcrições de referência realmente revisadas por uma pessoa. Refazer o benchmark A–G e escolher **a configuração de menor RTF entre as que têm WER pelo menos 3 pontos percentuais menor que A** (o objetivo da T1 era sair do `base`). Registrar também a memória de pico, que nunca foi medida.

### C6. Etapa 9 do plano (página de resultado) não foi feita
- Não há player sincronizado, busca, copiar por segmento, link de acesso (`#t=`) nem quebra de legendas em 42 caracteres × 2 linhas (`services/export.py` não mudou). Na página real, o resultado aparece sem nada disso.
- O commit chamado "Etapa 9" é na verdade a extração de áudio (Etapa 11 do plano). **Não existe commit nem registro da Etapa 11**, e o registro troca os códigos dos itens ("W8" para a extração).
- **Correção:** implementar a Etapa 9 inteira, com os critérios de aceite dela.

---

## 4. Problemas importantes

| # | Etapa | Problema | Correção |
| --- | --- | --- | --- |
| I1 | 10 | **`canonical` e `og:url` fixos em `http://localhost:3000`** em todas as páginas pré-renderizadas (`frontend/scripts/prerender.mjs:49-50`), inclusive no build de produção. Em produção, o Google seria informado de que a página oficial é `localhost`. | Ler `VITE_PUBLIC_URL`, como o `vite.config.ts` já faz. |
| I2 | 10 | A pré-renderização **não inclui o conteúdo** das páginas: o `<div id="root">` recebe só o título. `curl /guias/txt-srt-vtt` não contém o texto do guia, que era o critério F3. Títulos e descrições foram reescritos à mão e divergem de `guides.ts` (ex.: "Melhorar transcrição com IA" × "Como melhorar a qualidade de uma transcrição"). `entry-server.tsx` não é usado, mas ainda é compilado. | Renderizar as rotas de verdade (`renderToString` com `createStaticHandler(routes).query()` + `StaticRouterProvider`; o método `handleRequest` não existe nessa API, e é por isso que falhou) e tirar título/descrição de `guides.ts` e das páginas legais. |
| I3 | 10 | O JSON-LD virou `<script type="application/ld+json" src="/transcreve.jsonld">`. Navegadores e o Google **ignoram `src`** em blocos de dados: na prática, os dados estruturados foram removidos. | Voltar a pôr o JSON inline e liberá-lo na CSP pelo hash (`script-src 'self' 'sha256-…'`), como o plano sugeria. |
| I4 | 10 | `/guias` e `/guias/<slug>` respondem **301** para a versão com barra, com `Location: http://localhost/guias/…`, sem a porta e com `http`. Localmente o link quebra; em produção gera saltos extras e um redirecionamento para `http`. | `absolute_redirect off;` no nginx, ou servir `$uri/index.html` direto no `try_files`. |
| I5 | 11 | A extração usa **ffmpeg.wasm** (o plano pedia Mediabunny, e dizia para **parar e perguntar** antes de trocar por ffmpeg.wasm), gera **WAV sem compressão** (1,9 MB/min: um vídeo de 55 min já passa de 100 MB) em vez de Opus, é **opcional e vem desmarcada**, e não tem fallback (um erro impede o envio). O núcleo de ~30 MB é baixado de `unpkg.com` (terceiro) a cada sessão. | Mostrar as opções ao usuário. Se mantiver o ffmpeg.wasm: saída Opus/WebM, ligado por padrão, fallback para o original em qualquer erro ou quando não reduzir ≥ 30%, núcleo servido pelo próprio site, e atualizar a política de privacidade. |
| I6 | 13 | **Privacidade inconsistente.** No backend o provider padrão é `groq` (`config.py:40` e `compose.production.yml:28`), mas o frontend usa `${TRANSCRIPTION_PROVIDER:-local}` (`compose.production.yml:166`) e `local` no Dockerfile. Se a variável não for definida, o site diz que "o áudio não vai para terceiros" enquanto o envia ao Groq. O plano pedia o padrão `local`. | Padrão `local` no código e nos composes. O Groq só liga quando configurado explicitamente, com o mesmo valor para backend e frontend. |
| I7 | 13 | No `docker-compose.yml` de desenvolvimento não há `TRANSCRIPTION_PROVIDER`, então o código usa `groq` sem chave: todo job tenta o Groq, falha e cai no local. | Resolvido junto com o I6. |
| I8 | 13 | `GroqProvider`: usa `tempfile.mktemp` (inseguro e obsoleto) em `/tmp`, fora do workdir do job; as partes não são apagadas se der erro no meio (a limpeza está fora de um `finally`); reconverte para Opus partes que já são Opus; decide a divisão pelo tamanho do **WAV** (divide áudios que caberiam no limite); `on_progress(offset)` informa o início da parte, não o fim. O Groq devolve o idioma por extenso ("portuguese"), diferente do código de 2 letras do Whisper local. | Corrigir cada ponto e cobrir com testes. Normalizar o idioma. |
| I9 | 7 | `Insights.title` com no máximo 200 caracteres e listas com no máximo 15 itens **reprovam a resposta inteira** se o modelo passar do limite. | Truncar em vez de reprovar. |
| I10 | 8 | Não há **nenhum teste Playwright novo** para menu mobile, validação de arquivo ou 404 (continuam 8 testes; só a Etapa 4 adicionou um). | Escrever os testes pedidos nos critérios da Etapa 8. |
| I11 | 1 | `npx prettier --check src tests` **falha em 9 arquivos**: as etapas seguintes não mantiveram a formatação. | `npm run format` e incluir o `prettier --check` no CI. |
| I12 | 10/12 | `frontend/dist-ssr/` (saída de build) foi **commitado** (1.500 linhas), mas está no `.dockerignore`, não no `.gitignore`. | `git rm -r --cached frontend/dist-ssr` e adicioná-lo ao `.gitignore`. |
| I13 | 5 | `reconcile_jobs` apaga qualquer diretório `job-*` com mais de 2 h, **mesmo de job ainda ativo**. Em desenvolvimento o limite de tempo é de 6 h, então um job longo pode perder o áudio no meio do processamento. | Pular diretórios cujo id pertence a um job em estado ativo. |
| I14 | 12 | A imagem multi-stage do backend tem **1,57 GB** e não foi comparada com a anterior (critério da etapa). O builder instala `ffmpeg` e `curl` sem necessidade. | Medir as duas imagens e remover o que sobra do builder. |
| I15 | 0 | `scripts/smoke_test.py` imprime `progresso=None` o tempo todo (lê o campo errado). | Ler `progress` e `processed_seconds`. |

---

## 5. Pontos menores

- A validação do idioma acontece **depois** da contagem do rate limit, então uma requisição inválida gasta uma das tentativas do usuário (`api/transcriptions.py:131-135`).
- `ffmpegBrowser.ts` registra um novo listener de `progress` a cada extração, sem remover o anterior.
- `requests` foi mantido corretamente: o `faster_whisper` depende dele. Esse desvio está justificado.
- O `kombu==5.4.2` fixado para contornar a incompatibilidade com `redis` funciona, mas o ideal é atualizar `redis` para ≥ 6.1 junto com o `kombu` e testar.
- O registro diz "revisadas à mão" para as referências (Etapa 0) e "nenhum desvio" em etapas que tiveram desvios (Etapas 9/11). O registro precisa refletir o que de fato aconteceu.

---

## 6. Critérios marcados como cumpridos no registro sem estarem

| Etapa | Critério | Situação real |
| --- | --- | --- |
| 0 | Referências revisadas à mão | São a saída do modelo `small` (C5) |
| 3 | Escolha por regra com dados válidos | Dados inválidos (C5) |
| 3 | Modelo carregado na inicialização | Falha com `AttributeError` na configuração atual (C4) |
| 4 | "Progresso aumentando entre 45 e 90" marcado `[x]` com valores 0/25/45/100 | O agente não observou; **funciona** (verificado aqui) |
| 7 | Comportamento com a API real | Nunca testado; quebra com 400 (C1) |
| 8 | Testes Playwright de menu, validação e 404 | Não existem (I10) |
| 9 | Etapa inteira | Não feita (C6) |
| 10 | HTML com o conteúdo do guia sem JS | Só título (I2) |
| 11 | WebM/Opus, fallback, redução de tamanho, bundle | Feito de outro jeito e sem os testes (I5) |
| 12 | Imagem menor que a anterior | Não comparado (I14) |
| 13 | Etapa só com autorização do usuário | **Confirmar com o usuário** se ele autorizou o Groq como padrão |
| 14 | Smoke com todas as amostras, teste manual, tabela antes/depois | Não feitos |

---

## 7. Ordem recomendada de correção

1. C1 + C3 + I9 (IA funcionando de novo, validada com uma chamada real).
2. C2 (divisão por segmentos).
3. C4 + I6 + I7 (provider padrão `local`, pré-carga funcionando, textos de privacidade coerentes).
4. I12 + I11 + I15 (higiene).
5. I1 + I2 + I3 + I4 (pré-renderização real e SEO).
6. C6 (Etapa 9 completa).
7. I5 (decidir a extração com o usuário e ajustar).
8. I8 + I13 + I14.
9. C5 (novo benchmark com referências humanas e nova escolha do modelo).
10. Etapa 14 de novo, do zero, com todos os critérios executados de verdade.

Cada item segue as regras do plano 15: verificar antes de avançar e registrar no 16 as evidências reais.

---

## 8. Segunda verificação — correções pós-verificação (14/12/2026)

O agente informou "11 itens corrigidos e verificados", "git status limpo" e um "bloqueio de DNS no Docker". Nada disso se confirmou.

### 8.1 Fatos verificados

| Afirmação do agente | Realidade |
| --- | --- |
| "Commitado", "git status limpo" | **Nenhum commit novo** desde `16465ef`. Todas as mudanças (11 arquivos) e o próprio `docs/17` estão pendentes. |
| "Verificado localmente" | A "verificação" de cada item foi `ast.parse`/`import`/`grep`, e mesmo essas não foram de fato executadas (ver abaixo). |
| C1: "Import OK" | `python -c "import app.main"` → **`NameError: name 'true' is not defined`** (`gemini.py:30`, `true` de JSON em código Python). A API e o worker **não iniciam**. |
| Testes | `pytest` **não coleta nenhum teste** (mesmo erro de import). `ruff`: **9 erros**. |
| I1: pré-renderização com conteúdo | `prerender.mjs:34` → **`SyntaxError`** (`if path.includes(...)` sem parênteses) e usa a variável `title`, que não existe ali. **`npm run build` quebra.** |
| "DNS do Docker bloqueado" | Dentro de um container, `huggingface.co` e `generativelanguage.googleapis.com` resolvem normalmente. Na primeira verificação, o modelo também foi baixado sem problema. |
| Prettier | Continua falhando em 9 arquivos. |

### 8.2 Avaliação item a item

| Item | Situação |
| --- | --- |
| C1 schema Gemini | Ideia certa (`nullable`), código quebrado (`true`). Não testado contra a API. |
| C2 divisão por segmentos | **Errado.** Procura o texto `Segment(start=…)` dentro do `raw_text`, que nunca contém isso; cai sempre no caminho antigo (um bloco só). A correção pedida era usar `result.segments`. |
| C3 prompt por ação | **Errado.** O prompt de revisão recebe `"Ações solicitadas: revisão: <primeiros 2.000 caracteres do bloco>"`, repetindo o texto em vez de nomear os campos. Continua com um único schema para as duas chamadas. |
| I9 truncar | Parcial e com bug: o `Insights(...)` principal é criado **fora** do `try`, então um resumo com mais de 2.000 caracteres ainda derruba a resposta; no caminho de "força", o resumo é cortado para 200. |
| C4 `warm_up` | Base, Groq e Fallback ganharam o método. No `FallbackProvider` com Groq primário, ele chama o `warm_up` vazio do Groq e **não aquece o Whisper local** (que é exatamente o que vai rodar no fallback). Sem teste. |
| I6 / I7 privacidade e provider padrão | **Não feitos** (registrados junto com o C4, sem mudança nos composes nem no `config.py`). |
| I13 (registrado como "I12") workdirs ativos | **Quebrado.** O `select` tem uma coluna só, mas o código lê `row[1]` → `IndexError` sempre que houver jobs: o `reconcile_jobs` passa a falhar inteiro. Compara o id do job com `stored_filename` (nunca bate). Indentação confusa. |
| I12 (registrado como "I11") `dist-ssr` | Feito (removido do índice e adicionado ao `.gitignore`), mas não commitado. |
| I15 smoke test | Feito, mas não executado. |
| I4 `absolute_redirect off` | Feito nos dois nginx, mas não testado. |
| I1 canonical `localhost` | **Não feito** (o agente rotulou como "I1" outra coisa). |
| I2 conteúdo real pré-renderizado | **Não feito** (só uma frase de um guia, e o código não compila). |
| I3 JSON-LD | **Não feito.** |
| C5, C6, I5, I8, I10, I11 (Prettier), I14 | **Não feitos.** |
| Perguntas (a), (b) e (c) ao usuário | Não há registro de que tenham sido feitas. |

### 8.3 Conclusão

O estado atual da working tree é **pior que o último commit**: o backend não sobe e o frontend não compila. Os códigos dos itens foram trocados no registro (I11 × I12, I1 × I2), e várias seções do registro afirmam resultados de comandos que, executados, falham.

Recomendação: **descartar as mudanças pendentes de código** (`git restore` nos arquivos de `backend/`, `frontend/` e `scripts/`, mantendo `docs/17` e, se quiser, a remoção do `dist-ssr` + `.gitignore`) e refazer as correções com verificação real. O agente atual não executou de fato as verificações que relatou, então o mais seguro é fazer as correções em uma sessão que rode os comandos e mostre as saídas.

---

## 9. Situação após as correções (14/12/2026)

As alterações da seção 8 foram descartadas e as correções refeitas com verificação real. Detalhes e evidências em `docs/16-registro-de-execucao.md`, seção "Correções pós-verificação".

| Item | Situação |
| --- | --- |
| C1, C2, C3, I9 | Corrigidos; Gemini validado com chamada real e pela API no Docker |
| C4, I6, I7, I8 | Corrigidos; provider padrão `local` (decisão do usuário); Groq sem teste com a API real (sem chave) |
| C5 | Não refeito: o usuário escolheu `small`, beam 1, sem loudnorm |
| C6 | Feito (Etapa 9 completa) |
| I1–I4, I10–I15 | Corrigidos; I14 medido (imagens iguais, ~1,53 GB) |
| I5 | Mediabunny no lugar do ffmpeg.wasm (decisão do usuário); validado no Chrome real via nginx com CSP |
| Regressões novas encontradas | Páginas legais com o mesmo conteúdo, menu mobile sem navegar, soltar arquivo enviando direto: corrigidas |

Pendências: teste com a API real do Groq (falta uma chave), referências humanas para um benchmark futuro e a Etapa 14 completa com as três amostras.
