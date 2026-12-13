# 08 — Segurança e privacidade

## 1. Controles existentes

### Propriedade e minimização

- Token aleatório com `secrets.token_urlsafe(32)`; somente SHA-256 é persistido.
- Comparação por `hmac.compare_digest` e resposta 404 uniforme para ID/token inválido.
- Token puro mantido em `sessionStorage`, não em cookie ou banco.
- Não há cadastro, nome ou e-mail no modelo.
- Serialização pública exclui hashes, `stored_filename` e IDs internos do resultado.
- Gemini só recebe `raw_text` após POST explícito; mídia não participa.
- Groq recebe áudio para transcrição quando `TRANSCRIPTION_PROVIDER=groq`; mídia sai do servidor (EUA). Ative retenção zero na conta do provedor.

### Upload e mídia

- Tamanho é contado durante streaming e o parcial é apagado se exceder.
- Arquivo vazio é rejeitado.
- Extensão e conjunto de MIME são allowlists.
- `filetype.guess` tenta assinatura; FFprobe/FFmpeg realizam inspeção/decodificação posterior.
- Nome de storage usa UUID; o nome original é sanitizado para exibição.
- `LocalStorageService.path_for` reduz a `Path.name` e verifica a raiz, mitigando path traversal.
- FFmpeg usa argumentos em lista, `-nostdin` e não passa pelo shell.
- Workdir é criado sob a raiz e `delete_workdir` verifica descendência.

### Abuso, rede e respostas

- Redis conta uploads por hash de IP por uma hora; PostgreSQL limita estados ativos.
- CORS permite uma origem exata e um conjunto explícito de métodos/headers.
- FastAPI e Nginx adicionam headers de conteúdo/frame/referrer/permissions; API adiciona CSP restritiva.
- Mensagens internas do worker são genéricas; logs de falha registram tipo, não texto/token/IP bruto.
- Retenção é configurável e beat tenta limpar a cada hora.

## 2. Limitações conhecidas

- SHA-256 de IP sem segredo/salt é suscetível a enumeração do espaço IPv4; é pseudonimização, não anonimização forte.
- Em desenvolvimento, `client_ip` usa a conexão direta. Em produção, lê o primeiro `X-Forwarded-For` porque `TRUST_PROXY_HEADERS=true` e a API não possui porta pública; essa opção seria insegura se o backend pudesse ser alcançado diretamente.
- `sniff_media` cai no MIME declarado pelo cliente quando `filetype` não identifica a assinatura. A validação real só acontece no worker, depois do 202.
- Idioma aceito pela API é string livre; valores longos/inválidos podem falhar no banco ou Whisper.
- A API revalida `expires_at` em `owned_job` e retorna 404 imediatamente após o vencimento; a remoção física continua dependendo do beat e de eventual backlog.
- `sessionStorage` protege contra persistência longa, mas qualquer XSS na mesma origem poderia ler o token. Não há CSP no HTML do SPA; os headers Nginx não incluem CSP.
- Dados em PostgreSQL, Redis e volumes não têm criptografia em repouso configurada no repositório.
- `compose.production.yml` inclui HTTPS/TLS e não publica a API. Firewall do host/provedor e cofre gerenciado de secrets continuam responsabilidades externas.
- O Compose de desenvolvimento publica a API em 8000 e não deve ser usado como configuração pública.

## 3. Riscos observados

| Risco | Evidência | Consequência |
| --- | --- | --- |
| Rate limit global atrás do proxy | `proxy_set_header X-Real-IP`; `client_ip` ignora header | Usuários podem bloquear uns aos outros |
| Senha padrão fraca | Compose default `change-me` | Comprometimento se portas/rede forem expostas |
| Original/workdir após crash | limpeza somente em `finally` | Retenção além do declarado |
| Job vencido acessível até limpeza | autorização não compara `expires_at` | Janela adicional variável, ampliada por backlog |
| Prompt/saída não confiável | transcript interpolado; JSON sem tipos validados | Conteúdo alterado ou formato que quebra frontend |
| Ações duplicadas de IA | endpoint sem idempotência/lock | Corrida, custo e último commit vence |
| DELETE não revoga tarefa | ausência de `celery.control.revoke` | Computação continua até próxima checagem |
| Ausência de CSRF explícito | token em header, CORS restrito e sem cookies mitigam | Risco atual baixo; muda se auth por cookie for adicionada |
| Mensagens/legal absolutos | UI afirma remoção/treinamento de terceiros | Pode divergir após crash ou políticas externas |

## 4. Recomendações futuras

1. Configurar proxy confiável e derivar IP apenas de headers inseridos por ele; usar HMAC com segredo rotacionável para pseudonimização.
2. Aplicar expiração na autorização e executar um reconciliador de arquivos/workdirs órfãos.
3. Não publicar PostgreSQL/Redis e considerar não publicar a API em produção; terminar TLS no proxy.
4. Usar secrets manager, credenciais únicas e criptografia de volumes/backups.
5. Validar idioma, magic bytes/containers, JSON Gemini e limites de campos antes de persistir.
6. Adicionar idempotência e controle de concorrência para enhancement e transcrição.
7. Definir CSP adequada para o frontend e revisar políticas legais com comportamento de falha real.
8. Considerar storage de objetos com lifecycle e criptografia quando houver escala horizontal.

## Dados sensíveis armazenados e logs

| Local | Dados | Retenção implementada |
| --- | --- | --- |
| `sessionStorage` | Token puro por ID | fim da sessão ou DELETE bem-sucedido |
| PostgreSQL | hashes, filename, MIME, tamanho, duração, texto e IA | `expires_at` + beat ou DELETE |
| Volume `uploads` | original e WAV temporário | `finally`, DELETE ou limpeza parcial |
| Redis | mensagens Celery, backend de resultados, contador de hash IP | política Celery/Redis não customizada; rate key 3600 s |
| Logs | job ID, tipo de erro e logs de infraestrutura | Não identificado |
| Gemini | prompt com texto bruto | Regido externamente; não controlado pelo repositório |

## Diagrama de fronteiras de confiança

O diagrama separa cliente/rede, proxy, serviços internos, dados e terceiro. Rótulos citam controles existentes, não garantias externas.

```mermaid
flowchart LR
    subgraph Client["Fronteira do cliente"]
        Browser["Navegador e sessionStorage"]
    end
    subgraph Public["Rede pública"]
        Network["HTTP ou HTTPS externo"]
    end
    subgraph Edge["Fronteira de borda"]
        Proxy["Nginx: limite 500m e headers"]
    end
    subgraph App["Fronteira da aplicação"]
        API["FastAPI: CORS, token, rate limit e validação"]
        Worker["Worker: FFprobe, FFmpeg e Whisper"]
    end
    subgraph Data["Fronteira de dados internos"]
        DB[("PostgreSQL: hashes e texto")]
        Redis[("Redis: fila e contadores")]
        Storage[("Volume: mídia temporária")]
    end
    subgraph External["Terceiro externo"]
        Gemini["Google Gemini API"]
        Groq["Groq API (áudio para transcrição)"]
    end
    Browser --> Network
    Network --> Proxy
    Proxy -->|X-Real-IP não consumido| API
    API --> DB
    API --> Redis
    API --> Storage
    Redis --> Worker
    Worker --> DB
    Worker --> Storage
    Worker -->|HTTPS e somente texto| Gemini
    Worker -->|HTTPS e áudio (quando provider=groq)| Groq
```

### Como interpretar

O token atravessa cliente, rede, proxy e API; TLS depende da implantação externa. Mídia atravessa até storage/worker, não Gemini. Banco, Redis e volume confiam na rede interna do Compose e não têm controles de autenticação/criptografia adicionais documentados além de suas configurações básicas.

## Fronteiras de confiança e privacidade operacional

O Nginx é uma fronteira incompleta: o Compose também expõe a API diretamente. API e worker são processos sem sandbox adicional além de usuário não-root do Dockerfile. O worker executa parsers complexos de mídia sobre entrada não confiável, mitigado por argumentos seguros e limites, mas não por isolamento dedicado/seccomp configurado no repositório.

**Não identificado:** base legal, controlador/processador, região de dados, contrato/DPA com Google, política de backup, resposta a incidentes, retenção de logs e processo de atendimento ao titular. O conteúdo em `LegalPage` é texto de produto, não evidência desses processos.
