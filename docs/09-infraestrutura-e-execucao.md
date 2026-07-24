# 09 — Infraestrutura e execução

## Serviços Docker Compose

| Serviço | Imagem/build | Porta | Dependências | Volumes | Responsabilidade |
| --- | --- | --- | --- | --- | --- |
| `db` | `postgres:16-alpine` | interna 5432 | nenhuma | `postgres_data` | Banco principal |
| `redis` | `redis:7-alpine` | interna 6379 | nenhuma | `redis_data` | Fila, result backend e rate limit |
| `backend` | build `./backend` Python 3.11 | host 8000 → 8000 | db/redis saudáveis | `uploads` | API FastAPI |
| `worker` | mesmo build backend | nenhuma | backend saudável | `uploads`, `whisper_cache` | Celery worker + beat, FFmpeg e Whisper |
| `frontend` | build Node 20, runtime Nginx 1.27 | host 3000 → 80 | backend saudável | nenhum | SPA e proxy `/api/` |

Compose cria rede default implícita. Não define profiles, secrets, configs, logging driver, GPU, replicas ou limites de CPU. O worker tem limite declarado de memória de 6 GiB em `deploy.resources`; a aplicação efetiva desse bloco depende do modo/implementação Compose em uso.

## Imagens e builds

O backend instala FFmpeg/curl, dependências Python fixadas, copia apenas `app`, cria `appuser` e executa sem root. A mesma imagem serve API e worker. O cache Hugging Face só é persistido no worker.

O frontend executa `npm install`, TypeScript e Vite no estágio de build. `VITE_API_URL=/api/v1` é incorporada ao bundle. O runtime Nginx entrega `dist`, aplica cache de 7 dias a assets e fallback para `index.html`. `client_max_body_size 500m` é fixo.

## Health checks e inicialização

1. PostgreSQL aguarda `pg_isready` (5 s, 10 tentativas).
2. Redis aguarda `redis-cli ping` (5 s, 10 tentativas).
3. Backend inicia após ambos e seu lifespan cria tabelas; health usa curl a cada 10 s.
4. Worker inicia após health do backend.
5. Frontend inicia após health do backend.

O health do backend não verifica Redis/DB/worker/FFmpeg/Whisper; assim a cadeia de `depends_on` comprova que o processo respondeu, não que o pipeline esteja pronto. O modelo Whisper é baixado somente na primeira transcrição.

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
| `WHISPER_VAD_FILTER` | `true` | não passa | VAD; usa default salvo se não houver env na imagem |
| `MAX_FILE_SIZE_MB` | `500` | backend configurável | limite da API; Nginx/UI continuam 500 |
| `MAX_DURATION_MINUTES` | `120` | backend/worker configurável | FFprobe; UI continua 120 |
| `TRANSCRIPTION_RETENTION_HOURS` | `24` | backend/worker configurável | expiração; UI continua 24 |
| `MAX_UPLOADS_PER_HOUR` | `5` | não passa | rate limit; usa default |
| `MAX_CONCURRENT_JOBS_PER_IP` | `2` | não passa | consulta no banco; usa default |
| `GEMINI_API_KEY` | vazio | backend/worker | disponibilidade/chamada |
| `GEMINI_MODEL` | `gemini-3.1-flash-lite` | backend/worker | URL da API |
| `LOG_LEVEL` | `INFO` | não passa | logging; usa default |
| `VITE_API_URL` | `/api/v1` no código | build arg `/api/v1` | cliente HTTP |

`.env.example` inclui `PUBLIC_API_URL`, mas nenhum arquivo do código a lê. Também inclui variáveis que o Compose não repassa explicitamente. O arquivo `.env` real é ignorado pelo Git e não foi usado como fonte desta documentação.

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
```

### Como interpretar

Somente 3000 e 8000 estão publicados. Banco/Redis ficam na rede default. `uploads` é o elo de arquivo entre backend e worker; `whisper_cache` pertence apenas ao worker.

## Preparação para produção e pontos de falha

**Não implementado:** HTTPS, gerenciamento de secrets, backup/restauração, migrations, monitoramento, alertas, autoscaling, storage distribuído, readiness integral e separação beat/worker. Pontos de falha centrais são PostgreSQL, Redis, volume compartilhado e o worker único. O Nginx não encaminha `X-Forwarded-Proto` e a API ignora `X-Real-IP`.

Antes de produção, recomenda-se: portas internas não publicadas, reverse proxy TLS, credenciais/secrets, migrations, backup testado, métricas de fila/duração/erros, quotas de disco, worker/beat separados e política para tarefas/arquivos órfãos.
