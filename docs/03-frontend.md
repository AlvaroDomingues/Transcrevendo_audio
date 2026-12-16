# 03 — Frontend

## Inicialização, roteamento e layout

[`main.tsx`](../frontend/src/main.tsx) monta `App` em `#root` dentro de `React.StrictMode`. [`App.tsx`](../frontend/src/App.tsx) cria um `createBrowserRouter` com `Layout` e quatro destinos:

| Caminho | Elemento | Comportamento |
| --- | --- | --- |
| `/` | `HomePage` | Apresentação e upload |
| `/processando/:id` | `ProcessingPage` | Polling do processamento |
| `/resultado/:id` | `ResultPage` | Texto, IA, cópia, downloads e exclusão |
| `/:page` | `LegalPage` | Conteúdo institucional; chaves desconhecidas caem em privacidade |

`Layout` fornece cabeçalho, navegação, `<Outlet>` e rodapé. O fallback do Nginx em `location /` permite deep links da SPA. Estilos globais e componentes Tailwind estão em [`index.css`](../frontend/src/index.css); tokens visuais, em [`tailwind.config.js`](../frontend/tailwind.config.js).

## Diagramas do frontend

### Componentes e navegação

O diagrama mostra montagem, páginas, componentes de suporte e dependências persistentes no navegador.

```mermaid
flowchart TB
    Main["main.tsx"] --> App["App"]
    App --> Router["createBrowserRouter"]
    Router --> Layout["Layout"]
    Layout --> Home["HomePage"]
    Layout --> Processing["ProcessingPage"]
    Layout --> Result["ResultPage"]
    Layout --> Legal["LegalPage"]
    Home --> Upload["UploadCard"]
    Home --> Ad["AdSlot"]
    Processing --> Progress["StatusProgress"]
    Home --> Api["lib/api.ts"]
    Processing --> Api
    Result --> Api
    Api --> Types["lib/types.ts"]
    Api --> Session[("sessionStorage")]
    Home -->|navigate| Processing
    Processing -->|completed| Result
    Processing -->|delete| Home
    Result -->|delete| Home
```

#### Como interpretar

As páginas orquestram o estado e chamam a biblioteca HTTP. Os componentes visuais não acessam a API diretamente. O token é salvo antes da navegação para processamento e é necessário nas telas seguintes.

### Dependências internas

Este grafo reduz a visão a imports entre módulos de aplicação.

```mermaid
flowchart LR
    Main["main.tsx"] --> App["App.tsx"]
    Main --> CSS["index.css"]
    App --> Layout["components/Layout"]
    App --> Pages["pages"]
    Home["pages/HomePage"] --> Upload["components/UploadCard"]
    Home --> Ad["components/AdSlot"]
    Home --> API["lib/api"]
    Processing["pages/ProcessingPage"] --> Status["components/StatusProgress"]
    Processing --> API
    Result["pages/ResultPage"] --> API
    Result --> Types["lib/types"]
    Status --> Types
    API --> Types
```

#### Como interpretar

`lib/api` é o único módulo compartilhado que fala HTTP. `lib/types` define o contrato consumido por API, progresso e resultado; não há store global, hook de dados ou camada de domínio separada.

### Grafo de chamadas principais

Os nomes abaixo são os símbolos reais responsáveis por upload, token, polling, aprimoramento, download e exclusão.

```mermaid
flowchart TB
    Submit["HomePage.submit"] --> UploadFn["uploadTranscription"]
    UploadFn -->|CreatedJob| Save["saveToken"]
    Save --> NavProcessing["navigate processando"]
    Poll["ProcessingPage.poll"] --> Get["getJob"]
    Get --> Authorized["authorized"]
    Authorized --> Token["tokenFor"]
    Poll -->|completed| NavResult["navigate resultado"]
    Load["ResultPage.load"] --> Get
    Enhance["ResultPage.enhance"] --> EnhanceFn["enhanceJob"]
    EnhanceFn --> Authorized
    Enhance --> Load
    Download["downloadJob"] --> Authorized
    Download --> Blob["URL.createObjectURL e anchor.click"]
    Remove["removeJob"] --> Authorized
    Remove --> Clear["clearToken"]
    Cancel["ProcessingPage.cancel"] --> Remove
    Delete["ResultPage.remove"] --> Remove
```

#### Como interpretar

`authorized` centraliza o header e os erros de operações do job. O upload é a exceção: usa `XMLHttpRequest` para progresso e ainda não possui token. O polling chama `getJob`; downloads convertem a resposta em Blob e simulam clique em um link.

## Componentes e funções

| Componente ou função | Responsabilidade | Dependências | Eventos/ações |
| --- | --- | --- | --- |
| `App` | Entregar o router | React Router, páginas | Seleção por URL |
| `Layout` | Estrutura global e links | `Link`, `NavLink`, `Outlet` | Navegação |
| `HomePage` / `submit` | Estado do upload e transição | `UploadCard`, `uploadTranscription`, `saveToken` | Submit, sucesso, erro |
| `UploadCard` | Seleção, drag-and-drop, idioma e progresso | Estado React, file input | change, drag, drop, remove, submit |
| `ProcessingPage` / `poll` | Consultar job a cada 2 s e redirecionar | `getJob`, `StatusProgress` | timer, completed, failed, expired |
| `ProcessingPage.cancel` | Confirmar e excluir | `removeJob`, `navigate` | click/confirm |
| `StatusProgress` | Traduzir status e exibir barra | `JobStatus` | atualização de props |
| `ResultPage` / `load` | Buscar resultado e observar IA | `getJob` | mount e timer condicional |
| `ResultPage.copy` | Copiar texto da aba atual | Clipboard API | click |
| `ResultPage.enhance` | Pedir seis ações de IA | `enhanceJob`, `load` | click |
| `ResultPage.remove` | Excluir e voltar ao início | `removeJob` | click/confirm |
| `Segments` | Renderizar segmentos/timestamps | `Segment` | toggle de timestamps |
| `LegalPage` | Renderizar conteúdo estático | parâmetro `page` | mudança de rota |
| `uploadTranscription` | Multipart e progresso | XHR, `FormData` | progress, load, error |
| `authorized` | Token, fetch e erro comum | `tokenFor`, Fetch | resposta HTTP |
| `downloadJob` | Criar download original/revisado | `authorized`, Blob URL | clique sintético |

## Cliente HTTP e tipos

`API_URL` lê `VITE_API_URL` ou usa `/api/v1`. Upload usa `XMLHttpRequest`; as demais operações usam Fetch. `detailFrom` tenta extrair `{detail}` e usa uma mensagem genérica se o corpo não for JSON. Todo request autorizado inclui `X-Transcription-Token` e `Content-Type: application/json`, inclusive GET e download.

[`types.ts`](../frontend/src/lib/types.ts) replica `JobStatus`, `Job`, `Result`, `Segment` e `CreatedJob`. Não há validação runtime das respostas nem geração a partir do OpenAPI; mudanças no Pydantic precisam ser refletidas manualmente.

## Upload e token

`UploadCard` aceita uma mídia, mas o atributo `accept` é apenas orientação do navegador. Ele não valida localmente bytes, duração ou limite. `HomePage.submit` ativa loading, recebe `CreatedJob`, chama `saveToken(job.id, job.access_token)` e navega. A chave é `transcription:<id>` em `sessionStorage`; ela dura a sessão da aba/origem, não é enviada no upload e só é removida explicitamente por `removeJob` após DELETE bem-sucedido.

Se o usuário perde o token, `authorized` falha antes da rede. Não há recuperação, importação ou compartilhamento do token.

## Processamento, polling e resultado

`ProcessingPage` consulta imediatamente e agenda a próxima execução dois segundos após a anterior. `completed` redireciona; `failed`, `expired` e erros definitivos (como 404) encerram o polling; falhas transitórias só aumentam o intervalo. O timer é cancelado no unmount.

`ResultPage` carrega uma vez. Se `result.ai_status === "processing"`, agenda novo `load` em dois segundos. Aberta antes da conclusão, redireciona para `/processando/:id`. O player (`PlayerBar`) e as ações (`ResultActions`) ficam fixos durante a rolagem: no topo em telas largas (o player) e no rodapé em telas estreitas (ambos). A onda do player é a do arquivo local (ver "Onda do áudio"); sem ela, as barras mostram a densidade de fala calculada dos segmentos. `AiPanel` mostra resumo, decisões, tarefas e tópicos ao lado do texto. A aba inicial usa segmentos com timestamps; a revisada usa texto corrido. Cópia usa o texto da aba ativa. Original oferece TXT/SRT/VTT/JSON; revisão oferece TXT/JSON e acrescenta `-revisada` ao nome.

O botão de IA solicita sempre `review`, `summary`, `topics`, `tasks`, `decisions` e `title`. O resumo e as três listas aparecem quando há resumo ou alguma lista; título revisado substitui visualmente o filename no cabeçalho, mas o original continua persistido.

## Estados locais e tratamento de erro

| Tela | Estados relevantes | Erros exibidos |
| --- | --- | --- |
| `HomePage` | `uploading`, `progress`, `error` | upload/conexão/API |
| `UploadCard` | `file`, `language`, `dragging` | recebe erro da página |
| `ProcessingPage` | `job`, `error` | polling, status `failed`, delete |
| `ResultPage` | `job`, `error`, `timestamps`, `tab`, `copied`, `enhancing` | carga e enhancement |

Erros de cópia, download e exclusão aparecem na tela de resultado, e falhas transitórias (rede, 5xx, 429) mantêm o polling de processamento com espera crescente de até 15 segundos. Lacuna observada: há uma corrida após `enhanceJob`: o primeiro `load` pode ocorrer antes de o worker persistir `ai_status="processing"`, impedindo novos polls automáticos. Esse ponto é um risco, não um comportamento desejado.

## Onda do áudio

`lib/readWaveform` (carregado sob demanda) lê o volume do arquivo no próprio navegador com `mediabunny`, sem enviar nada. Ele decodifica 960 trechos curtos espalhados pelo arquivo, e não o áudio inteiro; por isso a onda é uma amostragem, e o uso de memória não cresce com a duração. `lib/waveform` guarda o resultado por `File`, para a mesma onda aparecer no envio, no processamento e no player.

A onda é um extra: se o navegador não lê o formato, o áudio é só silêncio ou a leitura passa de 20 segundos, o envio segue sem ela, o processamento usa a barra comum e o player usa os segmentos.

## Acessibilidade e responsividade

Há labels no input/select, `role="alert"`, `aria-live`, `progressbar`, foco visível, navegação semântica e redução de movimento. Layouts usam breakpoints Tailwind. Limitações: não há anúncio explícito após cópia, o diálogo nativo de confirmação não é customizável e não foi localizado teste automatizado de teclado ou leitor de tela.
