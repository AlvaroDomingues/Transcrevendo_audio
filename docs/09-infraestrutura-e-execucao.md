# 09 — Infraestrutura e execução

## Serviços Docker Compose

`docker-compose.yml` é voltado a desenvolvimento local e publica frontend/API. `compose.production.yml` adiciona Caddy, separa worker/beat, executa migrations, aplica limites/rotação de logs e mantém todos os serviços internos sem portas públicas.

| Serviço | Imagem/build | Porta | Dependências | Volumes | Responsabilidade |
| --- | --- | --- | --- | --- | --- |
| `db` | `postgres:16-alpine` | interna 5432 | nenhuma | `postgres_data` | Banco principal |
| `redis` | `redis:7-alpine` | interna 6379 | nenhuma | `redis_data` | Fila, result backend e rate limit |
| `backend` | build `./backend` Python 3.11 | host 8000 → 8000 | db/redis saudáveis | `uploads` | API FastAPI |
| `worker` | mesmo build backend | nenhuma | backend saudável | `uploads`, `whisper_cache` | Celery worker + beat, FFmpeg e Whisper |
| `frontend` | build Node 20, runtime Nginx 1.27 | host 3000 → 80 | backend saudável | nenhum | SPA e proxy `/api/` |

Compose cria rede default implícita. Não define profiles, secrets, configs, logging driver, GPU, replicas ou limites de CPU. O worker tem limite declarado de memória de 6 GiB em `deploy.resources`; a aplicação efetiva desse bloco depende do modo/implementação Compose em uso.

## Imagens e builds

O backend instala FFmpeg/curl, dependências Python fixadas, copia `app` e arquivos Alembic, cria `appuser` e executa sem root. A mesma imagem serve API, worker e beat. O cache Hugging Face só é persistido no worker.

O frontend executa `npm install`, TypeScript e Vite no estágio de build. `VITE_API_URL=/api/v1` é incorporada ao bundle. O runtime Nginx entrega `dist`, aplica cache de 7 dias a assets e fallback para `index.html`. `client_max_body_size 500m` é fixo.

## Health checks e inicialização

1. PostgreSQL aguarda `pg_isready` (5 s, 10 tentativas).
2. Redis aguarda `redis-cli ping` (5 s, 10 tentativas).
3. Em desenvolvimento, o backend inicia após ambos e pode criar tabelas; em produção, roda `alembic upgrade head` e o health usa `/ready`.
4. Worker inicia após health do backend.
5. Frontend inicia após health do backend.

`/health` confirma que a API responde. `/ready` verifica banco, Redis e escrita no storage, mas não carrega FFmpeg/Whisper nem prova que o worker conclui tarefas. O Compose de produção também usa um ping Celery no health do worker. O modelo Whisper é baixado somente no aquecimento ou na primeira transcrição.

## Variáveis de ambiente

| Variável | Default em `Settings` | Compose | Uso real |
| --- | --- | --- | --- |
| `APP_NAME` | `Transcreve` | não passa | disponível, não usado em resposta/app title |
| `API_PREFIX` | `/api/v1` | não passa | rotas e health |
| `DATABASE_URL` | SQLite local | PostgreSQL | engine SQLAlchemy |
| `REDIS_URL` | Redis localhost | `redis:6379/0` | Celery e rate limit |
| `STORAGE_PATH` | `./storage` | `/data/uploads` | original/workdirs |
| `FRONTEND_URL` | `http://localhost:3000` | configurável | CORS |
| `WHISPER_MODEL` | `small` | configurável | modelo e health |
| `WHISPER_DEVICE` | `cpu` | configurável | device Whisper |
| `WHISPER_COMPUTE_TYPE` | `int8` | configurável | compute Whisper |
| `WHISPER_VAD_FILTER` | `true` | backend/worker | VAD |
| `MAX_FILE_SIZE_MB` | `500` | backend e build frontend | limite da API e texto público; produção limita Nginx a no máximo 100 MB |
| `MAX_DURATION_MINUTES` | `120` | backend/worker e build frontend | FFprobe e texto público |
| `TRANSCRIPTION_RETENTION_HOURS` | `24` | backend/worker e build frontend | expiração e texto público |
| `MAX_UPLOADS_PER_HOUR` | `5` | backend | rate limit |
| `MAX_CONCURRENT_JOBS_PER_IP` | `2` | backend | consulta no banco |
| `GEMINI_API_KEY` | vazio | backend/worker | disponibilidade/chamada |
| `GEMINI_MODEL` | `gemini-3.1-flash-lite` | backend/worker | URL da API |
| `TRANSCRIPTION_PROVIDER` | `local` | backend/worker | `groq` ou `local` |
| `TRANSCRIPTION_FALLBACK` | `local` | backend/worker | `local` ou `none` |
| `GROQ_API_KEY` | vazio | backend/worker | chave da API Groq |
| `GROQ_MODEL` | `whisper-large-v3-turbo` | backend/worker | modelo de transcrição |
| `GROQ_MAX_UPLOAD_MB` | `100` | backend/worker | limite de arquivo Groq |
| `LOG_LEVEL` | `INFO` | não passa | logging; usa default |
| `VITE_TRANSCRIPTION_PROVIDER` | igual a `TRANSCRIPTION_PROVIDER` | build frontend | definido pelos composes a partir de `TRANSCRIPTION_PROVIDER` |

`.env.example` documenta desenvolvimento. `.env.production.example` contém os limites conservadores e variáveis públicas de build; o arquivo real `.env.production` é ignorado pelo Git e deve ter permissão restrita no servidor.

## Execução com Docker

Pré-requisitos confirmáveis: Docker com Compose, portas 3000/8000 livres e recursos suficientes para construir/carregar faster-whisper.

```bash
docker compose up --build
```

Interface: `http://localhost:3000`. Swagger: `http://localhost:8000/api/docs`. Para inicializar em segundo plano e verificar:

```bash
docker compose up --build -d
docker compose ps
docker compose logs backend worker
```

Use credenciais distintas das defaults e termine TLS antes de produção. Não use `docker compose down -v` em ambiente com dados a preservar, pois `-v` remove volumes.

## Desenvolvimento local

Backend requer Python 3.11, FFmpeg/FFprobe no PATH, PostgreSQL/Redis ou overrides locais. A partir de `backend/`:

```bash
python -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r requirements-dev.txt
uvicorn app.main:app --reload --port 8000
```

Em outro terminal no mesmo diretório:

```bash
celery -A app.workers.celery_app.celery_app worker --beat --loglevel=info --concurrency=1
```

Frontend, a partir de `frontend/`:

```bash
npm install
npm run dev
```

**Divergência operacional:** [`vite.config.ts`](../frontend/vite.config.ts) encaminha `/api` para `http://backend:8000`, nome resolvível na rede Compose, mas o serviço `frontend` do Compose usa Nginx e não Vite. Em desenvolvimento nativo conforme o README, esse hostname geralmente não resolve; seria necessário configurar um alvo local no Vite/código antes de esse modo funcionar. Esta documentação não altera a configuração.

## Persistência, volumes e recursos

- `postgres_data`: jobs/resultados sobrevivem a restart.
- `redis_data`: AOF habilitado; `maxmemory 256mb` e `noeviction` podem fazer comandos falharem quando cheio.
- `uploads`: obrigatório e compartilhado entre API/worker; também recebe workdirs.
- `whisper_cache`: evita baixar o modelo a cada recriação do worker.

Não há backup, quota/monitoramento de disco, lifecycle de volume ou procedimento de restauração no repositório. FFmpeg pode ocupar original + WAV; o worker processa um item por vez por container.

## Diagrama de implantação

O desenho reflete exatamente os serviços, portas publicadas, volumes e Gemini externo do Compose.

```mermaid
flowchart TB
    User["Navegador do usuário"] -->|host 3000| FE
    User -->|host 8000 opcional direto| API
    subgraph DockerHost["Host Docker e rede Compose"]
        FE["frontend Nginx porta 80"] -->|backend 8000| API["backend FastAPI porta 8000"]
        API --> DB["db PostgreSQL porta 5432"]
        API --> Redis["redis porta 6379"]
        Worker["worker Celery e beat"] --> DB
        Worker --> Redis
        API --> Uploads[("volume uploads")]
        Worker --> Uploads
        Worker --> Cache[("volume whisper_cache")]
        DB --> PgData[("volume postgres_data")]
        Redis --> RedisData[("volume redis_data")]
    end
    Worker -->|HTTPS| Gemini["Google Gemini API"]
    Worker -->|HTTPS e áudio (quando provider=groq)| Groq["Groq API"]
```

### Como interpretar

Somente 3000 e 8000 estão publicados. Banco/Redis ficam na rede default. `uploads` é o elo de arquivo entre backend e worker; `whisper_cache` pertence apenas ao worker.

## Preparação para produção e pontos de falha

**Produção implementada:** HTTPS automático com Caddy, `.env.production` fora do Git, backup/restauração documentados, migrations Alembic, readiness de banco/Redis/storage, logs rotacionados e beat/worker separados. **Ainda externo ou futuro:** cofre gerenciado de secrets, cópia remota automatizada dos backups, alertas, autoscaling e storage distribuído. PostgreSQL, Redis, volume compartilhado e worker único continuam pontos centrais de falha.

Antes de abrir ao público, ainda é necessário preencher credenciais/domínio/contato, testar backup e restauração, configurar cópia externa, monitoramento/alertas e executar um upload real de ponta a ponta.
