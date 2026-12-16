# 18 — Plano de publicação

Data: 14/12/2026. Base: `master` em `257d8c3`.

## 1. Teste de produção feito antes deste plano

O `compose.production.yml` foi executado localmente com Caddy (HTTPS), usando `APP_DOMAIN=localhost` e as mesmas variáveis do `.env.production.example`.

| Verificação | Resultado |
| --- | --- |
| HTTP → HTTPS | 308 para `https://` |
| HSTS, CSP, `Cache-Control: no-cache` no HTML | presentes |
| Canonical | `https://<domínio>/...` correto |
| `/api/docs` | 404 (desligado em produção) |
| Segundo upload simultâneo do mesmo IP | 429 |
| **Transcrição** | **falhava**, ver abaixo; depois da correção: completa |
| IA (Gemini) | completa |

### Bug corrigido: o worker não tinha acesso à internet

Em produção, todos os serviços ficavam só na rede `internal` (`internal: true`, sem saída). O worker não conseguia baixar o modelo do Whisper (`Temporary failure in name resolution`) e todo job falhava em segundos. Também não alcançaria o Gemini nem o Groq. No compose de desenvolvimento isso não aparece porque a rede padrão tem saída.

Correção: rede `egress` usada **apenas pelo worker**. Banco, Redis e API continuam sem saída.

### Desempenho medido (modelo `small`, beam 1, áudio de 400 s)

| CPUs do worker | Tempo | Áudio de 30 min (limite atual) |
| --- | --- | --- |
| 4 | 120 s (0,30× o tempo real) | ~9 min |
| 2 | 226 s (0,57× o tempo real) | ~17 min |

Memória: worker com pico de ~1 GB; a pilha inteira usa ~1,2 GB. Esta máquina tem CPU de desktop; vCPU compartilhada de VPS costuma ser mais lenta, então conte com tempos **maiores** que os da tabela. Rode `scripts/smoke_test.py` no servidor escolhido antes de divulgar.

Com `--concurrency=1`, um job por vez: os outros esperam na fila.

## 2. Requisito mínimo de servidor

- **4 vCPU e 8 GB de RAM** (recomendado) ou 2 vCPU e 4–8 GB (funciona, filas maiores).
- 40 GB de disco no mínimo: imagem do backend ~1,5 GB, modelo ~0,5 GB, uploads temporários de até 100 MB cada.
- x86-64. Em ARM (Oracle), as imagens precisam ser construídas para `arm64`.
- Ubuntu 24.04 LTS + Docker.

## 3. Provedores

Preços pesquisados em dezembro de 2026 em sites de terceiros. **Confirme no site oficial antes de contratar.**

| Provedor / plano | Recursos | Preço aprox. | Local | Observação |
| --- | --- | --- | --- | --- |
| **Hetzner CX33** | 4 vCPU compart., 8 GB, 80 GB | ~€9/mês (com IPv4) | Alemanha/Finlândia | Melhor custo-benefício e estabilidade. Disponibilidade varia. Cobrança por hora, cartão em euro. |
| **Hostinger KVM 2** | 2 vCPU, 8 GB, 100 GB | R$ 35–44/mês (promo., 24 meses pagos adiantado); renova a R$ 77,99 | São Paulo | Paga em real (Pix/boleto). 2 vCPU: transcrições ~2× mais lentas. |
| **Contabo Cloud VPS 10** | 4 vCPU, 8 GB, 75 GB | ~US$ 5/mês | Europa/EUA (região Brasil não confirmada) | Mais barato, mas CPU conhecida por ser disputada; teste antes. |
| **Oracle Always Free** | 2 OCPU ARM, 12 GB | grátis | São Paulo/Vinhedo | Limite reduzido pela metade em 2026; cadastro e capacidade incertos; ARM exige build `arm64`. Bom para testar, arriscado para produção. |
| Magalu Cloud | 4 vCPU, 8 GB | R$ 160–220/mês | Brasil | Caro para o porte. |
| Vultr (São Paulo) | 4 vCPU, 8 GB | US$ 40–72/mês | São Paulo | Caro para o porte. |

**Recomendação:** Hetzner CX33. Se preferir pagar em real e ter servidor no Brasil, Hostinger KVM 2 (reduzir `MAX_DURATION_MINUTES` para 20 deixa a fila mais curta).

A latência maior da Europa não pesa aqui: o tempo de transcrição domina. Para a LGPD, servidor no exterior é transferência internacional; a política de privacidade deve informar o país.

Domínio `.com.br`: Registro.br, ~R$ 40/ano.

## 4. O que fazer no código antes de publicar

### Obrigatório
1. **[Feito nesta branch]** Rede `egress` para o worker.
2. **Política de privacidade (LGPD):** identificar o controlador (nome ou razão social e CPF/CNPJ) e o canal do encarregado; informar o país do servidor e os provedores (Google Gemini; Groq, se ativado). Hoje só há o e-mail de suporte. Precisa dos seus dados.
3. **AdSense:** a CSP do `nginx.production.conf` bloqueia os scripts do Google. Se for ativar anúncios: liberar os domínios do AdSense na CSP e adicionar um banner de consentimento de cookies. Sem `VITE_ADSENSE_CLIENT`, nada muda.

### Recomendado
4. **[Feito]** **Construir as imagens no GitHub Actions e publicar no GHCR**, com o servidor só baixando (`APP_VERSION`). Construir num VPS de 2–4 vCPU leva vários minutos e ocupa disco; também facilita o rollback.
5. **Monitoramento externo:** checagem de `https://<domínio>/api/v1/ready` (UptimeRobot ou Healthchecks.io, planos grátis) e alerta por e-mail.
6. **Backup externo agendado:** `scripts/backup-postgres.sh` no cron diário, com `BACKUP_RCLONE_REMOTE` (Backblaze B2 ou Hetzner Storage Box). O banco é pequeno; uploads não precisam de backup (são temporários).
7. **Swap de 2–4 GB** no servidor, como reserva para picos.
8. **Cloudflare (opcional):** se o domínio passar pelo proxy da Cloudflare, o IP real chega em `CF-Connecting-IP`. Seria preciso configurar `trusted_proxies` no Caddy; senão o limite de uploads por IP valeria para a Cloudflare inteira. Mais simples: usar a Cloudflare só como DNS (nuvem cinza).

### Depois do lançamento
9. Teste do Groq com uma chave real, se for usá-lo.
10. Referências humanas para `samples/` e o benchmark de modelos.
11. Aumentar `--concurrency` só se o servidor tiver CPU sobrando (cada job a mais usa ~1 GB).

## 5. Passo a passo da publicação

1. Comprar o domínio e contratar o servidor (Ubuntu 24.04).
2. No servidor: criar usuário sem root com chave SSH, desativar login por senha, `ufw allow 22,80,443`, instalar Docker, criar swap.
3. Apontar o DNS (registro A, e AAAA se houver IPv6) para o IP do servidor.
4. `git clone`, copiar `.env.production.example` para `.env.production` e preencher (senhas geradas, `APP_DOMAIN`, `ACME_EMAIL`, `VITE_SUPPORT_EMAIL`, `GEMINI_API_KEY`).
5. No GitHub, definir as variáveis `APP_DOMAIN` e `VITE_SUPPORT_EMAIL` e esperar o workflow "Imagens" publicar; deixar os pacotes públicos ou fazer `docker login ghcr.io` no servidor. Depois: `docker compose --env-file .env.production -f compose.production.yml pull` e `up -d`.
6. Conferir: `https://<domínio>` com certificado válido; `python3 scripts/smoke_test.py https://<domínio> samples/curto.mp3`.
7. Agendar backup e monitoramento.
8. Google Search Console: verificar o domínio e enviar `/sitemap.xml`.

Detalhes de cada comando em `DEPLOYMENT.md`.
