# 14 — Relatório de varredura (dezembro/2026)

Revisão completa do Transcreve após o período parado: código (backend, worker, frontend), infraestrutura, custo da transcrição e opções de hospedagem. Os preços foram pesquisados em dezembro/2026 e **devem ser conferidos na página oficial antes de contratar**.

---

## 1. Resumo executivo

| Pergunta | Resposta curta |
| --- | --- |
| O projeto está em bom estado? | **Sim.** Arquitetura limpa (FastAPI + Celery + Postgres + Redis + React), 18 testes de backend passando, `ruff` e `tsc` sem erros, deploy com Docker Compose + Caddy já pronto. |
| A transcrição tem o menor custo sem perder qualidade? | **Não totalmente.** A base é boa (faster-whisper int8, VAD, áudio 16 kHz mono), mas a produção usa o modelo `base` (qualidade fraca em português), `beam_size=5`, `loudnorm` caro, sem processamento em lote, e o vídeo inteiro é enviado ao servidor. Há ganhos de 2–4x de velocidade **e** melhora de qualidade sem trocar de arquitetura. |
| Alternativa mais barata? | Para até **~90 h de áudio/mês**, usar a API do **Groq (whisper-large-v3-turbo, US$ 0,04/h)** sai mais barato **e** com qualidade muito superior, porque permite um servidor menor. Mas quebra a promessa atual de "o áudio não vai para terceiros". |
| Onde hospedar? | **Hetzner Cloud CX33** (4 vCPU / 8 GB, ~€ 8,49/mês) para manter Whisper local. Com Groq, basta um **CX23** (~€ 5,49/mês). Alternativa com datacenter no Brasil: **Hostinger KVM 2**. |

---

## 2. O que foi verificado

- Todos os arquivos versionados: `backend/app/**`, `frontend/src/**`, Dockerfiles, `docker-compose.yml`, `compose.production.yml`, `Caddyfile`, nginx, scripts e `docs/`.
- Alterações não commitadas em `frontend/src/pages/ResultPage.tsx` e `frontend/tests/home.spec.ts` (melhoria do estado "IA processando").
- Execução local:
  - `pytest` (backend): **18 testes passando**.
  - `ruff check`: **sem problemas**.
  - `tsc --noEmit` (frontend): **sem erros**.
  - Não foi feito build do frontend nem subida do Compose completo (ver item 3.4 sobre a versão do Node local).
- O documento [13-riscos-e-evolucao.md](13-riscos-e-evolucao.md) já lista vários riscos; alguns foram resolvidos desde então (expiração verificada no request em `api/dependencies.py`, IP via `X-Forwarded-For` com `TRUST_PROXY_HEADERS`, Alembic). Este relatório foca no que **ainda** está aberto ou não estava lá.

---

## 3. Achados técnicos e estruturais

Prioridade: **Alta** = afeta custo, qualidade ou confiabilidade em produção; **Média** = deveria entrar antes de crescer; **Baixa** = acabamento.

### 3.1 Pipeline de transcrição (custo e qualidade)

| # | Prioridade | Onde | Problema | Recomendação |
| --- | --- | --- | --- | --- |
| T1 | Alta | `.env.production.example:19`, `compose.production.yml:10` | Produção usa `WHISPER_MODEL=base`. Em português, `base` erra bastante (nomes, concordância, pontuação). | Usar `small` int8 como padrão; avaliar `large-v3-turbo` int8 se a CPU aguentar. Medir WER com 3–5 áudios reais seus. |
| T2 | Alta | `providers/transcription.py:43` | `beam_size=5` custa ~1,5–2x mais CPU que `beam_size=1` com ganho pequeno de precisão. | Testar `beam_size=1` ou `2`. Combinado com `small`, a qualidade final fica **melhor** que `base` + beam 5, com custo parecido. |
| T3 | Alta | `providers/transcription.py:39` | Usa `WhisperModel.transcribe` sequencial. | Usar `BatchedInferencePipeline` do faster-whisper (já disponível na versão 1.1.0): processa vários trechos detectados pelo VAD em lote; costuma ser bem mais rápido em CPUs com vários núcleos. |
| T4 | Alta | `services/media.py:95` | `loudnorm` em passada única processa internamente a 192 kHz: gasta CPU e tempo proporcional à duração. O Whisper já é pouco sensível a volume. | Medir com e sem; a tendência é remover (ou usar só quando o volume detectado for muito baixo). |
| T5 | Média | `providers/transcription.py:44` | `condition_on_previous_text=True` aumenta o risco de "loops" e alucinações em áudios longos. | `condition_on_previous_text=False` e/ou `hallucination_silence_threshold`. |
| T6 | Média | `UploadCard.tsx:17` | Idioma padrão é "Detectar automaticamente"; o conceito visual (`docs/design`) usa "Português (Brasil)". A detecção gasta processamento e às vezes erra em áudios com ruído. | Padrão `pt`. |
| T7 | Alta | Upload inteiro | O usuário envia o **vídeo inteiro** (até 100 MB) para extrair só o áudio. Isso gasta upload do usuário, disco e FFmpeg no servidor. | Extrair o áudio **no navegador** antes do upload (Web Audio/`OfflineAudioContext` para 16 kHz mono + `AudioEncoder` Opus ~24 kbps → 1 h ≈ 11 MB). Se o navegador não suportar, envia o original. Permite aumentar o limite de duração sem aumentar custo. |
| T8 | Média | `workers/tasks.py:52-53` | O progresso salta de 45% para 90% e fica parado durante toda a transcrição — parece travado. | Como `segments` é um gerador, atualizar o progresso por `segment.end / duration` (a cada ~5 s) e mostrar tempo estimado. |
| T9 | Média | `providers/transcription.py:25` | O modelo é carregado no primeiro job (o primeiro usuário espera o download + carga). | Pré-carregar no `worker_process_init` do Celery e baixar o modelo no build da imagem ou no aquecimento do deploy. |

### 3.2 Worker, fila e dados

| # | Prioridade | Onde | Problema | Recomendação |
| --- | --- | --- | --- | --- |
| W1 | Alta | `workers/celery_app.py` | `task_acks_late=True` com Redis e `visibility_timeout` padrão (1 h): um job que demore mais de 1 h é **reentregue** e processado em dobro. Em desenvolvimento o limite é 120 min. | Definir `broker_transport_options={"visibility_timeout": ...}` maior que o pior caso e `task_time_limit`/`task_soft_time_limit`. |
| W2 | Alta | `workers/tasks.py:122` | Se o worker morrer (falta de memória, deploy), o job fica "transcrevendo" para sempre, o arquivo bruto fica no disco e o usuário fica bloqueado pelo limite de jobs simultâneos por IP. | Na limpeza periódica: marcar como `failed` jobs ativos há mais que X minutos e apagar arquivos órfãos de `/data/uploads`. |
| W3 | Alta | `providers/gemini.py` | A transcrição inteira vai em uma única chamada, e a resposta inclui o texto revisado inteiro. Para 2 h de fala (~25 mil palavras) a saída fica perto do limite de tokens: o JSON chega cortado, falha no `json.loads` e o usuário vê só "falhou". | Revisar em blocos (por grupos de segmentos) e gerar resumo/tópicos em uma chamada separada que recebe só o texto; validar a resposta com um schema Pydantic. |
| W4 | Média | `api/transcriptions.py:181` | O endpoint `/enhance` só enfileira; o `ai_status="processing"` é gravado depois, pelo worker. Daí a lógica complexa com `useRef` no `ResultPage.tsx` (as alterações não commitadas). | Gravar `ai_status="queued"` no próprio endpoint antes do `.delay()` e recusar uma nova chamada se já houver uma ativa. O frontend volta a ser um polling simples. |
| W5 | Média | `services/security.py:10` | O IP é guardado como SHA-256 sem segredo. Um IPv4 tem só ~4 bilhões de valores: dá para reverter por força bruta. A política de privacidade apresenta isso como proteção. | Usar HMAC-SHA256 com um segredo do servidor (`IP_HASH_SECRET`). |
| W6 | Média | `api/transcriptions.py:41-54` | O limite por hora "deixa passar" se o Redis falhar, e `INCR` + `EXPIRE` não são atômicos. | Usar `SET key 0 EX 3600 NX` + `INCR` em pipeline, e decidir conscientemente se falha aberta é aceitável. |
| W7 | Média | `api/transcriptions.py:113` | `language` é texto livre (já listado no doc 13). | `Literal["auto","pt","en","es","fr","de","it"]`. |
| W8 | Baixa | `workers/tasks.py:76` | `except (MediaValidationError, Exception)` é redundante. | `except Exception`, tratando `MediaValidationError` dentro. |
| W9 | Baixa | `requirements.txt:13` | `requests` não é usado em lugar nenhum do código. | Remover. |
| W10 | Baixa | `main.py:65` | `/health` expõe o nome do modelo Whisper. | Remover em produção ou deixar só no `/ready` interno. |

### 3.3 Frontend

| # | Prioridade | Onde | Problema | Recomendação |
| --- | --- | --- | --- | --- |
| F1 | Alta | `Layout.tsx:61` | O menu é `hidden sm:flex` e **não há menu mobile**: no celular não existe navegação no topo. | Botão de menu (hambúrguer) ou links essenciais sempre visíveis. |
| F2 | Alta | `UploadCard.tsx:19` | Nenhuma checagem antes do upload: o usuário pode enviar 400 MB só para receber "Arquivo maior que 100 MB" no fim. | Validar tamanho, extensão e duração (via `<audio>`/`<video>` `loadedmetadata`) ao escolher o arquivo. |
| F3 | Alta | SPA sem pré-renderização | Os guias e páginas legais só existem depois do JavaScript rodar. Isso prejudica SEO e aprovação no AdSense, que dependem desse conteúdo. | Pré-renderizar as rotas públicas no build (ex.: `vite-react-ssg` ou script com o próprio router), mantendo `/processando` e `/resultado` como SPA. |
| F4 | Média | `App.tsx:13` | Qualquer URL desconhecida (`/xyz`) mostra a política de privacidade (já listado no doc 13). | Rota 404 explícita. |
| F5 | Média | Ausente | Não há banner de consentimento (CMP), mas os textos prometem um e o AdSense exige em várias regiões. | Integrar uma CMP certificada **antes** de ligar anúncios. |
| F6 | Média | `index.css:6` | A fonte Inter é declarada, mas nunca carregada: cada sistema mostra uma fonte diferente. | Hospedar a Inter (woff2) junto com o site ou assumir a fonte do sistema. |
| F7 | Média | `nginx.production.conf` | O site não envia `Content-Security-Policy` (só a API). | CSP para o frontend, liberando apenas os domínios do AdSense quando ativo. |
| F8 | Média | `api.ts:10` | O token fica em `sessionStorage`: fechar a aba perde a transcrição. | Botão "Copiar link de acesso" com o token no fragmento (`#t=...`, não vai para o servidor) e aviso claro de expiração. |
| F9 | Baixa | `pages/*.tsx` | Componentes escritos em linhas únicas de 300+ caracteres: difícil de manter e revisar. | Configurar Prettier + ESLint e quebrar `ResultPage` em componentes (`TranscriptView`, `DownloadPanel`, `AIPanel`, `SummarySection`). |
| F10 | Baixa | `tests/home.spec.ts:12,19,54` | Os testes gravam screenshots em `C:/tmp/...` fixo; falha em Linux/CI. | Usar `testInfo.outputPath()`. |

### 3.4 Infraestrutura e ambiente

| # | Prioridade | Onde | Problema | Recomendação |
| --- | --- | --- | --- | --- |
| I1 | Alta | Máquina local | O Node local é **v14.17**; Vite 6 exige Node 18+ (recomendado 20/22). `npm run dev`/`build` fora do Docker não funcionam. | Instalar Node 22 LTS (ou `nvm-windows`) e fixar com `"engines"` + `.nvmrc`. |
| I2 | Média | Repositório | Não há CI. | GitHub Actions com `ruff`, `pytest`, `tsc`, `npm run build` e build das imagens Docker a cada push. |
| I3 | Média | `backend/Dockerfile` | A imagem final carrega o pip e as ferramentas de build; o modelo é baixado em tempo de execução. | Build em múltiplas etapas; opcionalmente já baixar o modelo escolhido na imagem do worker. |
| I4 | Média | `compose.production.yml` | Backups só no disco local (o `DEPLOYMENT.md` já avisa). | Enviar o dump diário para um storage externo barato (Hetzner Storage Box, Backblaze B2 ou Cloudflare R2). |
| I5 | Baixa | Observabilidade | Sem alertas nem métricas de fila e duração. | UptimeRobot/Better Stack no `/api/v1/health` (gratuito) e logs de duração por job (`duration`, tempo de processamento, modelo). |

---

## 4. Melhorias visuais e de experiência

Em ordem de impacto para o usuário:

1. **Player sincronizado com o texto.** O arquivo já está no navegador do usuário: guardar o `File` em memória e usar `URL.createObjectURL` para tocar o áudio **sem novo download**. Clicar em um trecho pula para aquele momento, e o trecho que está tocando fica destacado. É o recurso mais útil para revisar uma transcrição.
2. **Edição do texto na própria página** antes de exportar, com "desfazer" e busca (Ctrl+F dentro da transcrição).
3. **Progresso real + tempo estimado + posição na fila** (ver T8). Mostrar o que está acontecendo, por exemplo "Transcrevendo 12:30 de 28:00".
4. **Menu mobile** (F1) e área de arraste ocupando a página inteira no desktop.
5. **Seção "Por que escolher o Transcreve"** do conceito em `docs/design/transcreve-concept.png`, que ainda não foi implementada, e FAQ em duas colunas como no conceito.
6. **Copiar por trecho** e **baixar legenda com quebra de linha** (máx. ~42 caracteres por linha e 2 linhas, divididas nas pausas), o que melhora muito o SRT/VTT.
7. **Modo escuro** (as cores já estão centralizadas no `tailwind.config.js`; basta `darkMode: "media"` e variantes).
8. **Estados vazios e de erro com ação** ("Tentar de novo", "Enviar outro arquivo") em vez de só a mensagem vermelha.
9. **Identidade visual:** o ícone `FileAudio2` genérico pode virar um logotipo simples (onda + cursor de texto) e um favicon próprio, que ainda não existe.

---

## 5. Custo da transcrição: análise

### 5.1 Como está hoje

Arquivo enviado → `ffprobe` → `ffmpeg` (mono, 16 kHz, `loudnorm`, WAV) → faster-whisper (`base`, int8, CPU, VAD, beam 5) → texto e segmentos no Postgres. O Gemini só é chamado sob demanda e recebe apenas texto.

**Acertos:** CTranslate2 int8 é o jeito mais barato de rodar Whisper em CPU; VAD pula silêncios; áudio mono a 16 kHz é exatamente o que o modelo usa; worker com concurrency 1 evita estourar memória; o arquivo bruto é apagado.

**Desperdícios:** itens T1–T7 da seção 3.1. O principal ponto é que a configuração atual **economiza no lugar errado**: usa um modelo pequeno demais (perde qualidade) e gasta CPU com beam 5, `loudnorm` e processamento sem lote, que trazem pouco ganho.

### 5.2 Comparação de abordagens (preços de dez/2026, em dólar, estimativas)

| Abordagem | Custo por hora de áudio | Qualidade em PT-BR | Privacidade | Observações |
| --- | --- | --- | --- | --- |
| **Atual**: faster-whisper `base`, CPU | custo fixo do servidor | Fraca/média | Áudio não sai do servidor | Precisa de 4 GB+ para o worker |
| **Otimizada**: `small` int8 + lote + beam 1–2, sem `loudnorm` | custo fixo do servidor | Boa | Igual | Mesmo servidor; estimativa de ~2–3x mais rápido que a configuração atual para a mesma qualidade, a confirmar com benchmark |
| **Groq** whisper-large-v3-turbo | **US$ 0,04** | Muito boa | Áudio vai para terceiros (EUA); Groq anuncia opção de retenção zero | Limite de 100 MB por arquivo (resolvido enviando Opus 16 kHz); cobra no mínimo 10 s por requisição |
| Gemini 3.1 Flash-Lite com áudio | ~US$ 0,07 (áudio a US$ 0,50/M tokens, ~32 tokens/s) | Boa | Terceiros | Timestamps pouco confiáveis para legenda: **não recomendado** como transcritor principal |
| OpenAI gpt-4o-mini-transcribe | ~US$ 0,18 | Muito boa | Terceiros | 4,5x mais caro que o Groq |

### 5.3 Ponto de equilíbrio

- **Whisper local** precisa de um servidor com ~8 GB (Hetzner CX33, ~€ 8,49/mês).
- **Com Groq**, o servidor não roda modelo: um CX23 (~€ 5,49/mês) basta.
- A diferença de ~€ 3/mês (~US$ 3,50) paga **~87 horas de áudio por mês** no Groq.

**Conclusão:** até ~90 h/mês de áudio, o Groq é mais barato **e** dá a melhor qualidade; acima disso, o Whisper local otimizado passa a ser mais barato por hora, mas com qualidade menor e com o usuário esperando na fila (um job por vez).

### 5.4 Recomendação

1. **Agora (custo zero):** aplicar T1–T6 (modelo `small`, lote, beam menor, sem `loudnorm`, idioma `pt` como padrão). É ganho direto, sem mudar a proposta do produto.
2. **Em seguida:** extração de áudio no navegador (T7), que reduz upload e disco e vale para qualquer motor.
3. **Decisão de produto:** implementar um `GroqProvider` ao lado do `FasterWhisperProvider` (a interface `TranscriptionProvider` já existe) e escolher por variável de ambiente. Se for usar Groq, **atualizar os textos** da home, do FAQ ("O áudio vai para terceiros? Não…") e da política de privacidade, e ativar a retenção zero nas configurações da conta. Uma opção intermediária: Groq por padrão e o Whisper local como reserva quando a API falhar ou o limite for atingido.

---

## 6. Hospedagem: recomendação

O sistema roda como **um único `docker compose`** (Caddy, nginx, API, worker, beat, Postgres, Redis). O mais barato e simples é **uma VPS com Docker**. Plataformas gerenciadas (Render, Railway, Fly.io, Heroku) cobram caro por RAM e exigiriam separar worker, banco e Redis em serviços pagos: para este perfil, não compensam.

| Opção | Configuração | Preço aproximado | Prós | Contras |
| --- | --- | --- | --- | --- |
| **Hetzner CX33** ⭐ | 4 vCPU / 8 GB / 80 GB, 20 TB de tráfego | ~€ 8,49/mês (+IPv4, sem impostos) | Melhor custo por vCPU/RAM; cobrança por hora; snapshots e backups baratos; Storage Box para dumps | Datacenter na Alemanha/Finlândia (~200 ms do Brasil, irrelevante para upload + fila); estoque de CX às vezes esgotado; os preços subiram em 2026 |
| **Hetzner CX23** (se usar Groq) | 2 vCPU / 4 GB | ~€ 5,49/mês | Mais barato possível com qualidade alta | Depende da API externa |
| **Hostinger KVM 2** | 2 vCPU / 8 GB, **São Paulo** | ~R$ 35–43/mês no plano de 24 meses; renova ~R$ 70 | Datacenter no Brasil, Pix/boleto, suporte em português | Só 2 vCPU (Whisper `small` fica lento); preço de renovação alto; exige pagar 2 anos adiantado |
| Oracle Cloud Always Free | ARM Ampere (relatos de 2026: reduzido para 2 OCPU / 12 GB) | Grátis | Bom para testar | Difícil conseguir capacidade, risco de a conta ser recuperada, regras mudaram em 2026: não confiar para produção |

**Recomendação final:** **Hetzner Cloud CX33** com o `compose.production.yml` atual, domínio próprio apontando para a VPS, Caddy emitindo o certificado e backup diário para uma Hetzner Storage Box. Se decidir usar Groq, comece com o **CX23** e suba de plano com um clique se precisar. Se ter o servidor no Brasil for requisito (LGPD, nota fiscal, latência), a **Hostinger KVM 2** é a alternativa, aceitando a transcrição mais lenta. Como a Hetzner fica na UE, mencione na política de privacidade a transferência internacional de dados.

Extras de baixo custo:
- **Cloudflare** (gratuito) na frente para DNS e proteção básica. Atenção ao limite de 100 MB por upload no plano gratuito: coincide com o `MAX_FILE_SIZE_MB=100` atual, mas impede aumentar esse limite sem a extração no navegador (T7).
- **UptimeRobot** (gratuito) monitorando `/api/v1/health`.

---

## 7. Plano sugerido

**Fase 1 — antes do deploy (1–2 dias)**
- Node 22 local (I1); commitar ou descartar as alterações pendentes do `ResultPage`.
- T1, T2, T4, T5, T6 (configuração do Whisper) + benchmark com áudios reais.
- W1, W2 (visibility timeout e limpeza de jobs travados/órfãos).
- F1, F2, F4 (menu mobile, validação no cliente, 404).
- Deploy na Hetzner seguindo o `DEPLOYMENT.md`.

**Fase 2 — primeiras semanas**
- T3 (lote), T8 (progresso real), T9 (pré-carregar modelo).
- W3, W4 (Gemini em blocos e estado `queued`), W5 (HMAC do IP).
- CI (I2), backup externo (I4), monitoramento (I5).

**Fase 3 — crescimento**
- T7 (extração de áudio no navegador).
- `GroqProvider` opcional + revisão dos textos de privacidade.
- Player sincronizado e edição na página (seção 4).
- Pré-renderização dos guias (F3) e CMP (F5) antes do AdSense.

---

## Fontes de preço consultadas (dez/2026)

- Groq — modelos e preços: https://console.groq.com/docs/models · dados/retenção: https://console.groq.com/docs/your-data
- OpenAI gpt-4o-mini-transcribe: https://developers.openai.com/api/docs/models/gpt-4o-mini-transcribe
- Gemini 3.1 Flash-Lite: https://ai.google.dev/pricing
- Hetzner (aumentos de 2026 e tabela atual): https://costgoat.com/pricing/hetzner · https://trackvps.com/hetzner-cloud-pricing · https://northflank.com/blog/hetzner-cloud-server-price-increases
- Hostinger VPS Brasil: https://www.hostinger.com/br/servidor-vps · https://hackceleration.com/pt/labs/funcionalidades/vps-com-datacenter-no-brasil
- Oracle Always Free (mudança de 2026): https://docs.oracle.com/iaas/Content/FreeTier/resourceref.htm · https://infoq.com/news/2026/07/oracle-cloud-free-tier-limits/
