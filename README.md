# Transcreve

Aplicação web pública para transformar áudio ou vídeo em texto. Sem conta, login, cartão ou API paga na função principal. Whisper roda localmente; Gemini melhora texto apenas quando usuário pede.

## Proposta

- Upload por clique ou arrastar/soltar, com progresso.
- Trabalho assíncrono: validação, FFmpeg, faster-whisper, resultado.
- Timestamps e download em TXT, SRT, VTT e JSON.
- Idioma automático ou manual.
- Original preservado; revisão, resumo, tópicos, decisões, tarefas e título via Gemini opcionais.
- Arquivo bruto apagado após processamento; retenção do texto é configurável (24 horas em desenvolvimento e 12 na configuração inicial de produção).
- Sem cadastro. Trabalho protegido por token aleatório guardado em `sessionStorage`.
- Slots visuais prontos para publicidade, sem IDs falsos.

## Arquitetura

```text
Navegador (React/Vite)
        │ upload + polling HTTPS
        ▼
Nginx ──► FastAPI ──► PostgreSQL
              │           ▲
              ▼           │ status/resultado
            Redis ──► Celery worker
                         │
                FFprobe → FFmpeg → TranscriptionProvider
                                      ├─ GroqProvider (padrão, áudio → Groq)
                                      └─ FasterWhisperProvider (fallback local)
                         │
                         └─ GeminiProvider (opcional, somente texto)
```

Fluxo: `POST /transcriptions` salva arquivo com nome aleatório → cria trabalho → publica tarefa → worker valida duração/integridade → converte para WAV mono 16 kHz → TranscriptionProvider (Groq padrão com Opus/segmentação, ou Whisper local como fallback) → salva texto/segmentos → remove mídia e temporários → frontend consulta status → copia ou exporta → usuário exclui ou limpeza expira trabalho.

Arquitetura é monólito modular com processos separados para API e worker. `TranscriptionProvider` e `StorageService` isolam Whisper e disco, permitindo API externa, GPU ou S3 depois.

## Stack

- Frontend: React 18, TypeScript estrito, Vite, Tailwind CSS, React Router.
- Backend: Python 3.11, FastAPI, SQLAlchemy 2, Pydantic.
- Processamento: Celery, Redis, FFmpeg/FFprobe, faster-whisper/CTranslate2.
- Dados: PostgreSQL 16; SQLite funciona em testes locais.
- Infra: Docker Compose e Nginx.

## Executar com Docker

Pré-requisito: Docker Desktop/Engine com Compose v2, 6 GB de RAM livre e cerca de 3 GB de disco para imagem + modelo.

```bash
docker compose up --build
```

Abra `http://localhost:3000`. API: `http://localhost:8000/api/docs`. Primeira transcrição baixa o modelo Whisper e demora mais. Compose funciona sem `.env`, usando defaults de desenvolvimento. Para personalizar:

```bash
cp .env.example .env
docker compose up --build
```

Em produção, troque obrigatoriamente `POSTGRES_PASSWORD`, limite portas internas e use HTTPS.

Comandos úteis:

```bash
docker compose logs -f backend worker
docker compose run --rm backend pytest
docker compose run --rm backend ruff check app tests
docker compose exec worker celery -A app.workers.celery_app.celery_app inspect active
docker compose down
```

## Deploy de produção

A configuração agnóstica de provedor está em [`compose.production.yml`](compose.production.yml), com Caddy/HTTPS, rede interna, migrations, health checks, limites menores, rotação de logs e serviços Celery worker/beat separados. Não use o Compose de desenvolvimento para publicar.

O passo a passo completo, incluindo preflight, DNS, backup, atualização, rollback, AdSense e itens que dependem do provedor, está em [`DEPLOYMENT.md`](DEPLOYMENT.md).

## Desenvolvimento sem Docker

Exige Python 3.11, Node 20+, PostgreSQL, Redis e FFmpeg no `PATH`.

```bash
python -m venv .venv
# Windows: .venv\Scripts\activate
pip install -r backend/requirements-dev.txt
cd frontend && npm install && npm run dev
```

Em outro terminal, a partir de `backend/`:

```bash
uvicorn app.main:app --reload --port 8000
celery -A app.workers.celery_app.celery_app worker --beat --loglevel=info --concurrency=1
```

## Variáveis

| Variável | Default | Função |
|---|---:|---|
| `DATABASE_URL` | PostgreSQL no Compose | Conexão SQLAlchemy |
| `REDIS_URL` | `redis://redis:6379/0` | Fila, resultado Celery e rate limit |
| `STORAGE_PATH` | `/data/uploads` | Arquivos temporários |
| `FRONTEND_URL` | `http://localhost:3000` | Origem CORS exata |
| `WHISPER_MODEL` | `small` | Modelo faster-whisper |
| `WHISPER_DEVICE` | `cpu` | `cpu` ou `cuda` |
| `WHISPER_COMPUTE_TYPE` | `int8` | Quantização; GPU costuma usar `float16` |
| `WHISPER_VAD_FILTER` | `true` | Filtra silêncio |
| `WHISPER_BEAM_SIZE` | `1` | 1 é mais rápido; 5 custa ~2x o tempo com ganho pequeno |
| `AUDIO_LOUDNORM` | `false` | Normaliza volume antes de transcrever (mais lento) |
| `MAX_FILE_SIZE_MB` | `500` | Limite de upload |
| `MAX_DURATION_MINUTES` | `120` | Limite validado por FFprobe |
| `TRANSCRIPTION_RETENTION_HOURS` | `24` | Expiração automática |
| `MAX_UPLOADS_PER_HOUR` | `5` | Limite por hash de IP |
| `MAX_CONCURRENT_JOBS_PER_IP` | `2` | Trabalhos ativos por IP |
| `GEMINI_API_KEY` | vazio | Habilita melhorias por IA |
| `GEMINI_MODEL` | `gemini-3.1-flash-lite` | Modelo Gemini estável |
| `TRANSCRIPTION_PROVIDER` | `local` | `local` (Whisper no servidor) ou `groq` (externo, EUA) |
| `TRANSCRIPTION_FALLBACK` | `local` | Só com `groq`: `local` (tenta Whisper se Groq falhar) ou `none` |
| `GROQ_API_KEY` | vazio | Chave do Groq para transcrição externa |
| `GROQ_MODEL` | `whisper-large-v3-turbo` | Modelo de transcrição do Groq |
| `GROQ_MAX_UPLOAD_MB` | `100` | Limite de arquivo por requisição ao Groq |
| `log_level` | `INFO` | Nível de log |

## Gemini opcional

Verificado em 11/07/2026 na documentação oficial. `gemini-3.1-flash-lite` é estável, aceita 1.048.576 tokens de entrada, 65.536 de saída e structured output. Nível gratuito oferece tokens sem cobrança, mas conteúdo pode ser usado pelo Google para melhorar produtos. No nível Standard pago: US$ 0,25/1M tokens de entrada de texto e US$ 1,50/1M tokens de saída. Limites RPM/TPM/RPD variam por projeto e modelo; consulte AI Studio, não congele números no código.

Fontes: [modelo](https://ai.google.dev/gemini-api/docs/models/gemini-3.1-flash-lite), [preços](https://ai.google.dev/gemini-api/docs/pricing), [limites](https://ai.google.dev/gemini-api/docs/rate-limits), [chaves](https://ai.google.dev/gemini-api/docs/api-key), [geração de texto](https://ai.google.dev/gemini-api/docs/text-generation).

1. Crie chave no [Google AI Studio](https://aistudio.google.com/apikey).
2. Restrinja chave à Gemini API. Google migra chaves para authorization keys; confira instrução atual.
3. Defina `GEMINI_API_KEY` em `.env`; nunca envie ao Git.
4. Reinicie API e worker.

Sem chave, transcrição/exportações continuam funcionando. Endpoint de melhoria responde `503` com mensagem clara. Somente texto original vai ao Gemini após clique explícito; mídia nunca vai. Versão revisada é separada e marcada como IA.

## Groq opcional (provedor de transcrição)

O `GroqProvider` transcreve áudio via API externa (whisper-large-v3-turbo, ~US$ 0,04/hora de áudio). Quando `TRANSCRIPTION_PROVIDER=groq`, o áudio é enviado ao Groq (EUA); o Whisper local fica como fallback se `TRANSCRIPTION_FALLBACK=local`. Limite de 100 MB por arquivo; arquivos maiores são divididos em segmentos de até 20 min com deslocamento de tempo corrigido.

1. Crie chave no [Console Groq](https://console.groq.com/).
2. Ative a **retenção zero (Zero Data Retention)** na conta do Groq para que o áudio não seja armazenado pelo provedor.
3. Defina `GROQ_API_KEY` em `.env.production`; nunca envie ao Git.
4. Defina `TRANSCRIPTION_PROVIDER=groq`. Os textos de privacidade do site mudam no próximo build do frontend, que recebe o mesmo valor.
5. Reconstrua o frontend e reinicie API e worker.

O padrão é `local`: o Groq só é usado se `TRANSCRIPTION_PROVIDER=groq`. Sem `GROQ_API_KEY`, cada job falha no Groq e recorre ao Whisper local (se `TRANSCRIPTION_FALLBACK=local`); o worker registra `groq_selected_without_api_key` ao iniciar.

## API

| Método | Endpoint | Resultado |
|---|---|---|
| `GET` | `/api/v1/health` | Saúde, modelo e disponibilidade Gemini |
| `POST` | `/api/v1/transcriptions` | Multipart `file`, `language`; retorna ID + token |
| `GET` | `/api/v1/transcriptions/{id}` | Status, progresso e resultado |
| `POST` | `/api/v1/transcriptions/{id}/enhance` | Enfileira ações Gemini |
| `GET` | `/api/v1/transcriptions/{id}/download/{txt|srt|vtt|json}` | Exporta arquivo |
| `DELETE` | `/api/v1/transcriptions/{id}` | Exclui trabalho, texto e mídia |

Todos endpoints do trabalho exigem `X-Transcription-Token`. Estados: `pending`, `validating`, `preprocessing`, `transcribing`, `post_processing`, `completed`, `failed`, `expired`.

## Modelo de dados

`TranscriptionJob`: ID UUID, hash do token, hash do IP, nomes original/armazenado, MIME, tamanho, duração, idioma, status, progresso, erro, datas de criação/conclusão/expiração.

`TranscriptionResult`: ID, job FK 1:1, texto bruto/revisado, resumo, título, tópicos, tarefas, decisões, idioma detectado, segmentos JSON, estado IA e data. Segmento: `start`, `end`, `text`, `speaker` opcional. JSON foi escolhido porque segmentos são gravados e lidos juntos; tabela separada pode vir com busca/edição/diarização.

## Segurança e privacidade

- Extensão, MIME por assinatura e decodificação real via FFprobe/FFmpeg.
- Limites de bytes e duração; arquivos vazios rejeitados.
- Nome original nunca vira caminho; UUID e `Path.name` impedem traversal.
- Worker não executa conteúdo. FFmpeg usa `-nostdin`; temporários isolados e apagados.
- Token de 256 bits armazenado apenas como SHA-256 no banco.
- Rate limit Redis + limite concorrente no PostgreSQL.
- CORS explícito, headers de segurança e erros sem detalhes internos.
- Logs estruturados sem texto, token, IP bruto ou nome de arquivo.
- Limpeza Celery horária. Para garantia operacional, também agende `cleanup_expired` externamente.
- CAPTCHA não incluído; adicione somente após evidência de abuso.

Em desenvolvimento, o IP vem da conexão direta. A configuração de produção habilita `TRUST_PROXY_HEADERS` somente porque a API não possui porta pública e recebe tráfego pela cadeia Caddy/Nginx; não habilite essa opção se clientes puderem alcançar a API diretamente.

## Testes

Cobertura incluída: upload válido/inválido/acima do limite, token incorreto, criação/status/exclusão, TXT/JSON/SRT/VTT, FFprobe/FFmpeg falhando e Gemini ausente. Worker Whisper real é teste pesado e deve rodar em CI noturno com fixture curta.

```bash
docker compose run --rm backend pytest --cov=app --cov-report=term-missing
docker compose run --rm backend ruff check app tests
docker compose run --rm frontend npm run build
```

Testes adicionais recomendados: concorrência real Redis/Celery/Postgres, arquivos para cada contêiner, duração excedida, corrupção parcial, falha/retentativa do worker, limpeza concorrente, modelo GPU e carga.

## Deploy

- VPS: opção inicial mais barata e previsível. 4 vCPU, 8 GB RAM, 30 GB SSD; Docker Compose, HTTPS/Caddy ou load balancer, backups PostgreSQL, firewall. Worker separado se crescer.
- Google Cloud/AWS: API/frontend em serviço gerenciado; worker em VM CPU/GPU; Cloud SQL/RDS; Memorystore/ElastiCache; armazenamento S3/GCS após implementar provider. Evite Cloud Run/Lambda para Whisper longo por timeout, disco efêmero e custo.
- Railway/Render/Fly.io: web/API cabem; Whisper CPU pode exceder RAM, timeout ou cota. Use volume persistente para cache do modelo e worker dedicado pago. Camadas gratuitas raramente suportam `small` com estabilidade.
- GPU: `WHISPER_DEVICE=cuda`, compute `float16`, imagem CUDA compatível e worker exclusivo. API continua CPU.

Escala simples: vários workers por fila/modelo, limite de concorrência por memória, S3, CDN só para assets, PostgreSQL gerenciado. Não escale API junto com Whisper sem medir.

## Consumo estimado

- Modelo `small`: download ~460 MB; memória típica 1,5–3 GB com CTranslate2 int8, além de FFmpeg/Python. Reserve 4–6 GB por worker.
- CPU 4 vCPU: velocidade varia por hardware, idioma e áudio; aproximadamente 0,3x–1,5x duração real. Áudio de 60 min pode levar ~18–90 min. Meça no servidor alvo.
- Disco temporário: até upload original + WAV PCM. 120 min mono 16 kHz PCM ocupa ~230 MB, além do arquivo original.
- API/frontend/Redis/Postgres ociosos: normalmente <1 GB; worker domina custo.

## AdSense

Slots e script ficam desativados sem publisher/slot IDs reais. Quando configurado, o build também gera `ads.txt`. Antes de ativar:

- publicar domínio, contato real, conteúdo institucional final e políticas revisadas juridicamente;
- criar conta AdSense e inserir IDs reais via configuração, nunca hardcode de exemplo;
- aplicar consentimento CMP/cookies quando exigido por região;
- manter anúncio longe de upload, progresso, downloads e exclusão;
- reservar altura para evitar CLS; identificar publicidade claramente;
- conferir políticas para conteúdo enviado por usuário e páginas com pouco conteúdo;
- não mostrar anúncios em resultado privado se isso aumentar exposição de dados ou risco de clique acidental.
- definir `VITE_PUBLIC_URL`; canonical, Open Graph, `robots.txt` e `sitemap.xml` são gerados/atualizados a partir desse domínio.

## Próximos passos

1. S3/GCS com criptografia e lifecycle.
2. Retry controlado/dead-letter queue, métricas Prometheus e alertas.
3. Split/chunk de arquivos muito longos e estimativa de espera.
4. Diarização opcional com `pyannote.audio`, consentimento e custo medidos.
5. Edição de segmentos, detecção de PII e criptografia em repouso.
6. Teste de carga e fila por tamanho/modelo.

Conceito visual usado: [`docs/design/transcreve-concept.png`](docs/design/transcreve-concept.png).

## Documentação técnica

A engenharia reversa da arquitetura, API, fluxos, dados, segurança, infraestrutura, testes e operação está em [`docs/README.md`](docs/README.md).
