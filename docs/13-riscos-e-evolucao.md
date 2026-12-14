# 13 — Riscos e evolução

## Critério de prioridade

- **P0:** comprometimento ou perda ampla iminente; bloqueia produção até correção.
- **P1:** alta probabilidade/impacto em segurança, privacidade, consistência ou disponibilidade do fluxo principal.
- **P2:** impacto relevante, contornável ou de médio prazo em operação/manutenção/escala.
- **P3:** melhoria localizada, dívida ou qualidade sem impacto imediato alto.

Não foi identificado um P0 comprovadamente explorável no escopo atual isolado. Senha default e ausência de TLS tornam-se P0 se serviços forem publicados em produção sem controles externos; aqui são classificados conforme a configuração versionada e exigem decisão de deploy.

## Riscos priorizados

| Prioridade | Categoria | Evidência | Impacto | Recomendação |
| --- | --- | --- | --- | --- |
| P1 | Segurança/abuso | Nginx envia `X-Real-IP`; `client_ip` usa conexão direta | Rate limit/concurrency compartilhados por todos atrás do proxy | Configurar proxies confiáveis e teste de IP efetivo |
| P1 | Segurança/deploy | senha Compose `change-me`, API host 8000, sem TLS/secrets | Exposição de dados/serviços se usado como produção | Secrets, rede privada, TLS e portas mínimas |
| P1 | Privacidade | arquivos removidos só em `finally`; sem reconciliador | Crash pode reter mídia além do declarado | Reconciliar órfãos, monitorar volume, testar quedas |
| P1 | Consistência | resultado e completed em commits distintos; acks late | Stuck/duplicação pode terminar em failed após redelivery | Transação/idempotência e chave de execução |
| P1 | Disponibilidade | `max_retries=0`, sem DLQ ou watchdog | Falha transitória vira perda operacional/stuck | Retry classificado, backoff, DLQ e timeout |
| Mitigado | Dados | migrations Alembic e `create_all` restrito a desenvolvimento/testes | Migrations futuras ainda exigem revisão e backup | Validar upgrade/rollback em staging |
| P1 | Segurança/privacidade | expiração só no beat; `owned_job` não verifica data | Job vencido acessível na janela do scheduler | Bloquear no request e limpar assincronamente |
| P1 | Integração IA | JSON Gemini sem validação de tipos | JSON incompatível pode quebrar persistência/UI | Schema estrito e limites de saída |
| P2 | UX/confiabilidade | load imediato pode preceder `ai_status=processing` | UI para de consultar e permite duplicar ação | Marcar estado antes da publicação ou poll robusto |
| P2 | Operação | health só lê configuração | Orquestrador considera pipeline saudável indevidamente | Liveness/readiness separados com DB/Redis/storage |
| P2 | Escalabilidade | volume `uploads` compartilhado e paths locais | Impede workers sem filesystem comum | Storage de objetos/provider e arquivos locais temporários |
| P2 | Escalabilidade | worker e beat juntos; uma fila/concurrency 1 | Tarefa longa atrasa IA/cleanup; múltiplos beats ao escalar | Separar beat e filas/roteamento |
| P2 | Capacidade | Redis 256 MB `noeviction`, broker/backend/rate juntos | OOM rejeita fila/contadores | Instâncias/DBs separadas, TTL e monitoramento |
| P2 | Segurança | MIME cai no declarado quando assinatura não reconhecida | Conteúdo falso entra na fila/parser | Magic/container validation obrigatória |
| P2 | Entrada | idioma é string livre na API | Erro DB/Whisper e job failed | Literal/allowlist e tamanho no schema |
| P2 | Consistência | enhancement sem idempotência/lock | Chamadas concorrentes, custo e último write vence | Estado/constraint/idempotency key |
| P2 | Operação | DELETE não revoga task; cleanup pode apagar job ativo | CPU desperdiçada e corridas | Cancelamento cooperativo/lock e política de expiração ativa |
| P2 | Observabilidade | só falha tem evento de negócio | Difícil medir duração, fila e stuck | Métricas/traces/logs de transição |
| P2 | Testes | sem integração real Celery/Postgres/FFmpeg/Whisper | Regressões no pipeline não detectadas | Suite Compose e fixture curta |
| P2 | Configuração | UI/Nginx fixam 500 MB/120 min/24 h | Promessa visual diverge do backend | Configuração pública única/build-time |
| P2 | Desenvolvimento | Vite aponta para `backend:8000` | Fluxo local descrito no README falha fora do Docker | Proxy por env com default localhost |
| P3 | Frontend | copy/download/delete sem tratamento consistente | Rejeições não exibidas | Wrapper de ação e feedback |
| P3 | Frontend | erro transitório encerra polling | Usuário precisa recarregar | Retry limitado/backoff e botão tentar novamente |
| P3 | API | GET envia `Content-Type: application/json` | Preflight/semântica desnecessária | Header somente quando houver body JSON |
| P3 | Dados | índice separado por IP/status, não composto | Query de concorrência pode degradar | Medir e criar índice composto se necessário |
| P3 | Rotas | qualquer `/:page` cai em privacidade | URL inválida aparenta conteúdo válido | Rota 404 explícita |
| P3 | Testes | Playwright preview requer build prévio | Comando isolado pode falhar | Script `test:e2e` que faça build ou webServer dev |

## Divergências entre README/interface e implementação

| Afirmação/configuração | Evidência divergente | Comportamento efetivo |
| --- | --- | --- |
| Estado `expired` listado como retorno | `cleanup_expired` atribui e deleta no mesmo commit | GET posterior normalmente é 404; estado não persiste |
| “MIME por assinatura” | `sniff_media` usa MIME declarado se `filetype.guess` retorna nulo | Algumas entradas só são realmente rejeitadas no FFprobe worker |
| Limite por IP atrás de proxy | Produção confia no primeiro `X-Forwarded-For` somente com `TRUST_PROXY_HEADERS=true` | Seguro apenas enquanto a API continuar inacessível diretamente |
| Desenvolvimento sem Docker com Vite | proxy fixa `http://backend:8000` | hostname é próprio da rede Compose, não do host comum |
| Limites alterados sem rebuild do frontend | valores públicos entram no bundle Vite | backend aplica o novo valor, mas o texto público só muda após rebuild |
| “Arquivo bruto apagado após processamento” como garantia absoluta | limpeza depende de `finally` | queda abrupta pode deixar arquivo/workdir |
| Retenção expira antes da limpeza física | autorização testa `expires_at`, beat roda a cada hora | acesso encerra no prazo; registro pode permanecer até o próximo cleanup |
| API de download original no README | working tree adiciona `version=original|reviewed` | revisão TXT/JSON disponível; SRT/VTT revisado retorna 409 |
| Comando Compose `run frontend npm run build` no README | imagem final é Nginx sem toolchain Node | build confiável é `docker compose build frontend` |

## Limitações arquiteturais consolidadas

### CPU, memória e arquivos

O modelo é carregado por processo e o áudio inteiro é convertido para PCM local. Não há chunking, estimativa de tempo, prioridade por tamanho ou backpressure além da fila/concurrency. Escalar workers multiplica memória/cache e exige acesso ao mesmo volume.

### Polling e estado

Polling a cada dois segundos gera carga proporcional a usuários ativos, tem atraso e não sobrevive bem a erros transitórios. Não há histórico de transições, heartbeat da tarefa ou distinção entre “na fila” e “worker perdido”. Server-Sent Events ou WebSocket seriam evolução possível, mas só depois de medir; polling com backoff e `updated_at` é alternativa simples.

### Persistência e retenção

Sem Alembic, backup e reconciliação de arquivo, a evolução do schema e a garantia de expurgo são frágeis. O mesmo `expires_at` aplica-se a job ativo/concluído e não é recalculado ao concluir.

### Integrações

`TranscriptionProvider` facilita outro engine, mas filesystem e `Path` atravessam o contrato. Gemini não tem interface/schema de resposta. **Inferência:** providers parecem preparar evolução, porém a troca de storage remoto ainda exige mudança do pipeline.

## Sequência recomendada de evolução

1. Corrigir IP/proxy, secrets/TLS e autorização por expiração.
2. Introduzir migrations, idempotência/transações e reconciliação de arquivos.
3. Separar beat/filas e adicionar retry/DLQ/timeouts/monitoramento.
4. Cobrir pipeline real e falhas concorrentes em CI.
5. Validar contrato Gemini e robustecer polling/erros do frontend.
6. Medir CPU, memória, disco e consultas; então avaliar storage de objetos, múltiplos workers e streaming de estado.

## Pontos não determinados

**Não identificado:** ambiente de produção real, domínio/TLS, política de backup, volume de tráfego, SLO/SLA, hardware alvo, custo, região dos dados, configuração externa de firewall/proxy, versão de schema já implantada, política de logs, observabilidade externa e condições contratuais do Gemini e Groq. As estimativas/recomendações do README não comprovam que esses elementos estejam implantados.

### Decisão de produto: Groq como provedor de transcrição

A Etapa 13 implementou o `GroqProvider` como **opção**. O padrão é `TRANSCRIPTION_PROVIDER=local` (decisão do responsável pelo projeto em 14/12/2026). Ligar o Groq (`TRANSCRIPTION_PROVIDER=groq`, com `TRANSCRIPTION_FALLBACK=local`):

- Muda a promessa de privacidade: o áudio é enviado para um serviço externo nos EUA.
- Requer ativação de retenção zero (Zero Data Retention) na conta do Groq.
- Troca os textos de privacidade do site no build do frontend, que recebe o mesmo valor.
- Com fallback `local`, o worker continua carregando o Whisper; só com `none` a memória cai. Introduz dependência de rede externa e custo por hora de áudio (~US$ 0,04/hora).

Pendente: benchmark do Groq com chave de API real fornecida pelo usuário.
