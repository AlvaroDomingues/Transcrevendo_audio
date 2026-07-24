# 01 — Visão geral

## Contexto, objetivo e público

O sistema resolve a conversão de arquivos de áudio e vídeo em texto sem cadastro. O fluxo principal mantém a mídia no ambiente da aplicação, executa reconhecimento de fala com Whisper local e oferece texto, timestamps e arquivos TXT, SRT, VTT e JSON. Após uma ação explícita, o texto — não a mídia — pode ser enviado ao Gemini para revisão e síntese. Evidências: [`HomePage`](../frontend/src/pages/HomePage.tsx), [`create_transcription`](../backend/app/api/transcriptions.py), [`transcribe_job`](../backend/app/workers/tasks.py) e [`GeminiProvider.enhance`](../backend/app/providers/gemini.py).

O público identificável é qualquer usuário com um arquivo compatível e um navegador moderno. Os casos de uso comprovados são: enviar mídia, acompanhar o trabalho, ler e copiar o resultado, exportar, solicitar aprimoramento e excluir o trabalho. Não há contas, cobrança, histórico pesquisável, compartilhamento entre sessões, edição manual nem diarização implementados.

## Funcionalidades e limites

- Upload multipart com progresso no navegador e leitura em blocos de 1 MiB na API.
- Extensões aceitas: MP3, WAV, M4A, AAC, OGG, FLAC, MP4, MOV, AVI, MKV e WEBM.
- Limites configuráveis no backend: 500 MB e 120 minutos por padrão; a interface exibe esses defaults de forma fixa.
- Processamento assíncrono com marcos de progresso fixos e polling a cada dois segundos.
- Detecção automática de idioma ou indicação de `pt`, `en`, `es`, `fr`, `de` e `it` pela interface.
- Resultado bruto e segmentos; revisão, resumo, título, tópicos, tarefas e decisões opcionais.
- Retenção padrão de 24 horas e exclusão manual. A mídia original é removida no `finally` do worker, tanto no sucesso como na falha alcançada pelo processo.

**Limite:** a aplicação depende de um único arquivo compartilhado entre API e worker e processa o áudio convertido localmente. Não existe storage de objetos, streaming de resultado, WebSocket, retry de tarefa, dead-letter queue (DLQ), migrations ou autenticação de usuário.

## Atores e sistemas externos

| Elemento | Papel | Evidência |
| --- | --- | --- |
| Usuário | Escolhe mídia, acompanha, copia, exporta, melhora e exclui | Páginas em [`frontend/src/pages`](../frontend/src/pages) |
| Navegador | Mantém o token em `sessionStorage`, faz upload, polling e download | [`frontend/src/lib/api.ts`](../frontend/src/lib/api.ts) |
| Nginx | Entrega o SPA e encaminha `/api/` | [`frontend/nginx.conf`](../frontend/nginx.conf) |
| API FastAPI | Valida upload, persiste trabalho e publica tarefas | [`backend/app/main.py`](../backend/app/main.py), [`transcriptions.py`](../backend/app/api/transcriptions.py) |
| Worker Celery | Valida mídia, converte, transcreve, melhora e limpa | [`backend/app/workers/tasks.py`](../backend/app/workers/tasks.py) |
| PostgreSQL | Persiste trabalhos e resultados em produção Compose | [`docker-compose.yml`](../docker-compose.yml), [`transcription.py`](../backend/app/models/transcription.py) |
| Redis | Broker/backend Celery e contador de upload | [`celery_app.py`](../backend/app/workers/celery_app.py), [`transcriptions.py`](../backend/app/api/transcriptions.py) |
| FFprobe/FFmpeg | Inspeção e conversão local de mídia | [`backend/app/services/media.py`](../backend/app/services/media.py) |
| faster-whisper | Reconhecimento local de fala | [`backend/app/providers/transcription.py`](../backend/app/providers/transcription.py) |
| Google Gemini | Processamento externo opcional do texto | [`backend/app/providers/gemini.py`](../backend/app/providers/gemini.py) |

## Diagrama de contexto

O diagrama delimita o produto percebido pelo usuário. Os recursos de mídia e Whisper executam no ambiente do sistema; Gemini é a única integração externa de conteúdo implementada.

```mermaid
flowchart LR
    User["Usuário"] -->|seleciona mídia e consulta resultado| Browser["Navegador"]
    Browser -->|HTTP| System["Sistema Transcreve"]
    System -->|texto sob solicitação| Gemini["Google Gemini API"]
    Gemini -->|JSON de aprimoramento| System
    System -->|processos locais| Media["FFprobe e FFmpeg"]
    System -->|inferência local| Whisper["faster-whisper"]
    System -->|HTML, status e arquivos| Browser
```

### Como interpretar

O upload e o resultado atravessam a interface HTTP. A seta para Gemini só existe no fluxo opcional de aprimoramento; áudio e vídeo percorrem FFprobe, FFmpeg e Whisper dentro da implantação.

## Requisitos funcionais derivados

| ID | Requisito funcional | Evidência no código | Fluxo relacionado |
| --- | --- | --- | --- |
| RF-001 | Aceitar um arquivo e idioma e criar trabalho assíncrono | `UploadCard`, `uploadTranscription`, `create_transcription` | Upload |
| RF-002 | Rejeitar arquivo vazio, acima do limite, com extensão ou MIME não aceito | `create_transcription`, `sniff_media` | Validação |
| RF-003 | Restringir uploads por contador horário e trabalhos ativos por hash de IP | `enforce_rate_limit` | Upload |
| RF-004 | Proteger cada trabalho por token retornado uma vez | `new_access_token`, `owned_job`, `saveToken` | Todos os recursos privados |
| RF-005 | Inspecionar duração/integridade e converter mídia para WAV mono 16 kHz | `probe_media`, `preprocess_audio` | Processamento |
| RF-006 | Transcrever localmente e persistir texto, idioma e segmentos | `FasterWhisperProvider.transcribe`, `transcribe_job` | Transcrição |
| RF-007 | Expor status, progresso e resultado por consulta autenticada | `get_transcription`, `serialize_job`, `ProcessingPage.poll` | Polling |
| RF-008 | Copiar o texto exibido para a área de transferência | `ResultPage.copy` | Resultado |
| RF-009 | Exportar original em TXT, SRT, VTT e JSON | `download`, `to_srt`, `to_vtt`, `to_json` | Exportação |
| RF-010 | Exportar versão revisada em TXT e JSON, quando disponível | `download(version)`, `downloadJob` | Exportação |
| RF-011 | Enfileirar revisão e síntese opcionais via Gemini | `enhance`, `enhance_result`, `GeminiProvider.enhance` | IA |
| RF-012 | Excluir trabalho, resultado associado e mídia remanescente | `delete_transcription`, cascade ORM | Exclusão |
| RF-013 | Remover trabalhos vencidos periodicamente | `cleanup_expired`, `beat_schedule` | Expiração |
| RF-014 | Informar saúde básica, modelo Whisper e disponibilidade configurada do Gemini | `health` | Operação |

## Requisitos e atributos não funcionais observáveis

| ID | Categoria | Requisito ou característica | Evidência | Situação |
| --- | --- | --- | --- | --- |
| RNF-001 | Privacidade | Remover mídia após processamento | `transcribe_job.finally` | implementado |
| RNF-002 | Segurança | Armazenar somente SHA-256 do token | `hash_value`, `access_token_hash` | implementado |
| RNF-003 | Segurança | Isolar autorização sem revelar existência do ID | `owned_job` retorna 404 | implementado |
| RNF-004 | Segurança | Validar conteúdo em duas etapas | `sniff_media`, `probe_media` | parcialmente implementado; MIME pode cair no declarado |
| RNF-005 | Disponibilidade | Recuperar conexão inicial do broker | `broker_connection_retry_on_startup` | implementado |
| RNF-006 | Confiabilidade | Repetir tarefas que falharam | `max_retries=0`, ausência de retry no Gemini | não identificado |
| RNF-007 | Escalabilidade | Separar API e worker | Compose e Celery | implementado |
| RNF-008 | Escalabilidade | Remover dependência de disco compartilhado | volume `uploads` comum | recomendado |
| RNF-009 | Usabilidade | Informar progresso e erros | `StatusProgress`, páginas | implementado, com marcos discretos |
| RNF-010 | Acessibilidade | Labels, foco e regiões live | `UploadCard`, `StatusProgress`, `index.css` | parcialmente implementado |
| RNF-011 | Observabilidade | Logs estruturados e saúde de dependências | `configure_logging`, `health` | parcialmente implementado |
| RNF-012 | Testabilidade | Testes automatizados de API, mídia, exportação e UI | `backend/tests`, `frontend/tests` | parcialmente implementado |
| RNF-013 | Manutenibilidade | Contratos tipados e provider de transcrição abstrato | schemas, TypeScript, `TranscriptionProvider` | implementado |
| RNF-014 | Evolução de schema | Versionar banco com migrations | Alembic em produção; `create_all` apenas em desenvolvimento/testes | implementado |

## Glossário

| Termo | Significado no projeto |
| --- | --- |
| Trabalho ou job | Registro `TranscriptionJob` que acompanha uma solicitação |
| Resultado | Registro 1:1 `TranscriptionResult` com texto e segmentos |
| Token | Segredo URL-safe de 32 bytes, enviado no header `X-Transcription-Token` |
| Segmento | Objeto JSON com `start`, `end`, `text` e `speaker` opcional no schema |
| Provider | Adaptador para Whisper ou Gemini |
| Broker | Redis usado pelo Celery para transportar mensagens |
| Polling | Consultas HTTP repetidas pelo frontend a cada dois segundos |
| Workdir | Diretório temporário `job-<id>-...` criado sob o storage para `audio.wav` |

## Visão resumida da arquitetura

Trata-se de um monólito modular implantado em processos/containers separados: SPA React, API FastAPI e worker Celery compartilham contratos HTTP, PostgreSQL e um volume de arquivos. A API é síncrona durante o upload e assíncrona depois da publicação. Redis transporta tarefas; o frontend não consulta o Celery, apenas o estado persistido no banco por meio da API.
