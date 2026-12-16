# Deploy de produção

Esta configuração é independente de provedor. Ela funciona em qualquer VPS Linux x86_64 com IP público, Docker Engine e Docker Compose v2.

## O que já está preparado

- Caddy como única entrada pública nas portas 80 e 443, com certificado TLS automático.
- Frontend Nginx, API, worker, beat, Redis e PostgreSQL sem portas públicas.
- Rede interna isolada para API, fila e banco.
- Limites iniciais de 100 MB, 30 minutos, três uploads por hora e um trabalho simultâneo por IP.
- Whisper `small`, CPU, `int8`, beam 1 e sem loudnorm.
- Migrations Alembic executadas antes de iniciar a API.
- Health check simples em `/api/v1/health` e readiness de banco, Redis e storage em `/api/v1/ready`.
- Logs de containers com rotação, volumes persistentes e script de backup PostgreSQL.
- AdSense desativado até que IDs reais sejam configurados.

## Requisitos do servidor

Comece com:

- Ubuntu LTS x86_64;
- 4 vCPU;
- 8 GB RAM e swap apenas como proteção, não como memória normal do worker;
- 40 GB SSD ou mais;
- IP público fixo;
- portas TCP 80 e 443 abertas, UDP 443 opcional para HTTP/3;
- SSH restrito ao seu IP quando possível.

Não exponha 3000, 8000, 5432 ou 6379 no firewall. O volume do modelo, os uploads temporários e os backups precisam entrar no cálculo de disco.

## 1. Preparar a configuração

No servidor:

```bash
cp .env.production.example .env.production
python3 -c "import secrets; print(secrets.token_urlsafe(32))"
chmod 600 .env.production
```

Use a senha gerada tanto em `POSTGRES_PASSWORD` quanto, sem alteração, dentro de `DATABASE_URL`. Preencha:

- `APP_DOMAIN`: hostname sem `https://`;
- `ACME_EMAIL`: contato usado pelo emissor do certificado;
- `VITE_SUPPORT_EMAIL`: contato público real;
- `GEMINI_API_KEY`: opcional;
- IDs AdSense: deixe vazios até existir uma conta aprovada e uma CMP configurada;
- `TRANSCRIPTION_PROVIDER`: `local` (padrão; o áudio não sai do servidor) ou `groq` (ver seção 6.1);
- `TRANSCRIPTION_FALLBACK`: só vale com `groq`; `local` (recomendado) ou `none`;
- `GROQ_API_KEY`: obrigatório se `TRANSCRIPTION_PROVIDER=groq`;
- `GROQ_MODEL`: `whisper-large-v3-turbo`;
- `GROQ_MAX_UPLOAD_MB`: 100 (limite do Groq por arquivo).

Valide sem imprimir secrets:

```bash
python3 scripts/check_production_env.py .env.production
docker compose --env-file .env.production -f compose.production.yml config --quiet
```

## 2. Configurar DNS e firewall

Crie um registro `A` para `APP_DOMAIN` apontando ao IP da VPS. Se usar Cloudflare, mantenha o registro como “DNS only” no primeiro certificado; depois, se ativar o proxy, use SSL/TLS `Full (strict)`.

Libere 80/443 somente depois de confirmar que nenhuma porta interna está publicada:

```bash
docker compose --env-file .env.production -f compose.production.yml config
```

O domínio precisa resolver para a VPS e as duas portas TCP precisam estar acessíveis para o Caddy emitir o certificado.

## 3. Publicar

As imagens são geradas pelo GitHub Actions (`.github/workflows/images.yml`) a cada push na `master` e a cada tag `v*`, depois que a CI passa. O servidor só baixa.

Configuração única no GitHub (Settings → Secrets and variables → Actions → **Variables**), com os mesmos valores do `.env.production`, porque eles entram no bundle do frontend:

| Variável | Obrigatória | Padrão |
| --- | --- | --- |
| `APP_DOMAIN` | sim | — |
| `VITE_SUPPORT_EMAIL` | sim | — |
| `MAX_FILE_SIZE_MB`, `MAX_DURATION_MINUTES`, `TRANSCRIPTION_RETENTION_HOURS` | não | 100, 30, 12 |
| `TRANSCRIPTION_PROVIDER` | não | `local` |
| `VITE_ADSENSE_CLIENT`, `VITE_ADSENSE_HOME_SLOT`, `VITE_ADSENSE_FOOTER_SLOT` | não | vazio |

Se mudar algum desses valores, rode o workflow de novo (Actions → Imagens → Run workflow).

Tags publicadas em `ghcr.io/<usuário>/transcreve-backend` e `transcreve-frontend`: `sha-<commit>` sempre, `latest` na `master` e `1.2.3` nas tags `v1.2.3`.

Os pacotes nascem **privados** no ghcr.io. Escolha uma opção:
- deixar públicos (GitHub → Packages → pacote → Package settings → Change visibility); as imagens não têm segredos; ou
- no servidor, `docker login ghcr.io` com um token clássico só com `read:packages`.

No servidor, fixe a versão em `.env.production` (`APP_VERSION=sha-1a2b3c4`) e:

```bash
docker compose --env-file .env.production -f compose.production.yml pull
docker compose --env-file .env.production -f compose.production.yml up -d
docker compose --env-file .env.production -f compose.production.yml ps
docker compose --env-file .env.production -f compose.production.yml logs --tail=100 backend worker caddy
```

A API executa `alembic upgrade head` antes de iniciar. Em um banco criado anteriormente com `create_all`, não execute a migration inicial às cegas: faça backup e marque o schema existente com `alembic stamp 20260724_01` somente depois de confirmar que ele corresponde à migration.

Valide externamente:

```bash
curl -fsS "https://SEU_DOMINIO/api/v1/health"
curl -fsS "https://SEU_DOMINIO/api/v1/ready"
curl -I "https://SEU_DOMINIO/"
```

Faça ainda um upload curto real, confira o worker, baixe TXT/SRT e exclua o trabalho.

## 4. Aquecer o modelo

O primeiro uso baixa o modelo Whisper. Para baixar antes de abrir ao público:

```bash
docker compose --env-file .env.production -f compose.production.yml run --rm worker \
  python -c "from app.providers.transcription import provider; provider._get_model()"
```

Se a implementação do provider mudar, faça uma transcrição curta de teste e acompanhe `docker compose logs -f worker`.

## 5. Backup e restauração

Crie e valide um dump:

```bash
sh scripts/backup-postgres.sh .env.production backups
```

Copie os dumps para outro servidor ou armazenamento de objetos. Um backup no mesmo disco da VPS não protege contra perda da máquina. Agende ao menos diariamente e teste restauração periodicamente.

Restauração é destrutiva e deve ser feita com a aplicação parada, em banco vazio e após conferir o arquivo:

```bash
docker compose --env-file .env.production -f compose.production.yml stop backend worker beat
docker compose --env-file .env.production -f compose.production.yml exec -T db \
  sh -c 'pg_restore --list' < backups/ARQUIVO.dump
docker compose --env-file .env.production -f compose.production.yml exec -T db \
  sh -c 'pg_restore --clean --if-exists --username="$POSTGRES_USER" --dbname="$POSTGRES_DB"' \
  < backups/ARQUIVO.dump
docker compose --env-file .env.production -f compose.production.yml up -d
```

Também preserve `.env.production` em um cofre de secrets. Não o coloque no Git nem dentro de um backup público.

## 5.1. Backup externo com rclone (opcional)

O script `scripts/backup-postgres.sh` aceita o envio opcional para storage externo via `rclone`. Defina `BACKUP_RCLONE_REMOTE` com um remoto do rclone já configurado (ex.: `hetzner-sftp:backups` ou `b2:transcreve-backups`) e as credenciais ficarão fora do repositório:

```bash
BACKUP_RCLONE_REMOTE=hetzner-sftp:backups sh scripts/backup-postgres.sh .env.production backups
```

O remoto pode ser configurado para Hetzner Storage Box (SFTP), Backblaze B2, S3 ou qualquer destino suportado pelo rclone. Nunca escreva chaves de acesso no script nem no repositório.

Agende pelo menos diariamente com `cron`:

```cron
0 3 * * * /caminho/para/transcrevendo_audio/scripts/backup-postgres.sh /caminho/para/.env.production /caminho/para/backups >> /var/log/transcreve-backup.log 2>&1
```

Mantenha também uma cópia local dos últimos 7 dumps (`BACKUP_KEEP=7`, padrão) antes de enviar para o destino externo.

## 6. Monitoramento

Configure um serviço externo de monitoramento (UptimeRobot ou similar) apontando para:

- `https://SEU_DOMINIO/` — disponibilidade da home (frontend)
- `https://SEU_DOMINIO/api/v1/health` — health da API

O `docker compose logs` também expõe saúde do sistema via `reconcile_jobs`, que loga a cada 10 minutos o tamanho da fila Redis (`LLEN celery`) e o uso de disco do storage (`storage_used_bytes` / `storage_free_bytes`). Acompanhe com:

```bash
docker compose --env-file .env.production -f compose.production.yml logs worker
```

## 6.1. Groq como provedor de transcrição (opcional)

Quando `TRANSCRIPTION_PROVIDER=groq`, o áudio é enviado para o Groq (serviço externo nos EUA) para transcrição. Isso muda a promessa de privacidade do produto:

- Ative a **retenção zero (Zero Data Retention)** na conta do Groq para que o áudio não seja armazenado pelo provedor.
- Os textos de privacidade do site (início, FAQ, política) mudam sozinhos: o build do frontend recebe o mesmo `TRANSCRIPTION_PROVIDER` do backend. Reconstrua o frontend ao trocar o valor.
- Com `TRANSCRIPTION_FALLBACK=local`, uma falha definitiva no Groq recorre ao Whisper local (registre um log de aviso).
- Com `TRANSCRIPTION_FALLBACK=local`, o worker continua carregando o Whisper (reserva). Só com `TRANSCRIPTION_FALLBACK=none` ele deixa de carregar o modelo, e o `mem_limit` pode ser reduzido depois de testado.

## 7. Atualização e rollback

Antes de atualizar:

```bash
sh scripts/backup-postgres.sh .env.production backups
git pull   # compose e Caddyfile também mudam
# edite APP_VERSION em .env.production para a nova versão
docker compose --env-file .env.production -f compose.production.yml pull
docker compose --env-file .env.production -f compose.production.yml up -d
```

Rollback de código: volte `APP_VERSION` para a versão anterior e repita `pull` + `up -d`. Sem o GitHub Actions, ainda dá para construir no servidor com `up -d --build` (lento num VPS pequeno).

Revise migrations antes do `up`. O rollback de banco depende de migration reversível ou restauração validada. Nunca presuma que trocar apenas o código desfaz uma alteração de schema.

## 7. Operação mínima

Monitore:

- indisponibilidade da home e de `/api/v1/ready`;
- espaço em disco dos volumes Docker e diretório de backups;
- RAM, swap, load average e reinícios do worker;
- fila Redis e duração média das transcrições;
- erros 429, 413 e 5xx;
- validade do último backup fora da VPS.

O Compose já limita e rotaciona logs, mas não envia alertas. O provedor escolhido deve oferecer monitoramento externo ou você deve conectar uma ferramenta própria.

## 8. AdSense e domínio

O build gera `sitemap.xml`, `robots.txt` e, quando `VITE_ADSENSE_CLIENT` é válido, `ads.txt`. O script do AdSense também só entra no `<head>` quando existe um publisher ID real; slots inválidos não aparecem na página.

Antes de ativar anúncios:

1. publique contato real e revise textos jurídicos para sua jurisdição;
2. configure uma CMP certificada quando exigido;
3. crie a conta e obtenha publisher/slot IDs;
4. preencha as variáveis e reconstrua o frontend;
5. confirme `/ads.txt` e o script no HTML;
6. mantenha anúncios apenas após “Como funciona”, após conteúdo ou nos guias — nunca em upload, processamento, resultado ou downloads.

As páginas educativas incluídas são uma base útil, mas devem ser revisadas com sua voz, exemplos e conhecimento antes do pedido de aprovação. Não há quantidade mínima garantida nem aprovação automática.

## Decisões que ficam para depois

Somente estes itens dependem da sua escolha:

- provedor/VPS e região;
- IP e regras de firewall do provedor;
- domínio e DNS;
- destino externo dos backups;
- serviço de monitoramento/alertas;
- conta Gemini, AdSense e CMP.

O restante da topologia permanece igual ao trocar de VPS.
