import { useLocation, Link, NavLink, Outlet, useNavigate, useParams, createStaticHandler } from "react-router-dom";
import { jsxs, jsx, Fragment } from "react/jsx-runtime";
import { useState, useRef, useEffect, useCallback, useMemo } from "react";
import { FileAudio2, X, Menu, UploadCloud, LockKeyhole, FileUp, Waves, Download, CheckCircle2, Sparkles, ArrowRight, Trash2, Clock3, Check, Copy, LoaderCircle } from "lucide-react";
const guides = [
  {
    slug: "transcrever-audio",
    title: "Como transcrever áudio para texto",
    description: "Um fluxo prático para preparar o arquivo, revisar o resultado e exportar uma transcrição confiável.",
    sections: [
      {
        heading: "Prepare o áudio antes do envio",
        paragraphs: [
          "A qualidade da transcrição começa na gravação. Voz próxima ao microfone, volume estável e pouco ruído ajudam mais do que converter o arquivo para um formato sofisticado. Fones com microfone costumam funcionar melhor do que um celular distante no centro da sala.",
          "Se a gravação tiver longos períodos de silêncio ou trechos que não serão usados, corte-os antes do envio. Isso reduz tempo de fila e torna a revisão mais rápida."
        ],
        bullets: [
          "Evite música de fundo e eco.",
          "Não aumente artificialmente um áudio já distorcido.",
          "Escolha o idioma quando souber; use detecção automática apenas quando necessário."
        ]
      },
      {
        heading: "Transcreva e acompanhe o processamento",
        paragraphs: [
          "Selecione o arquivo na página inicial e inicie a transcrição. O upload e o processamento são etapas diferentes: depois do envio, o servidor valida o conteúdo, converte o áudio e executa o reconhecimento de voz.",
          "Arquivos longos levam mais tempo e podem aguardar outros trabalhos. Mantenha a aba aberta para acompanhar o progresso; o token de acesso fica somente na sessão atual do navegador."
        ]
      },
      {
        heading: "Revise antes de publicar",
        paragraphs: [
          "Confira nomes próprios, números, datas, siglas e termos técnicos ouvindo o trecho original. Falas simultâneas e mudanças rápidas de locutor são fontes comuns de erro.",
          "Use TXT para texto corrido, SRT ou VTT para legendas e JSON quando outro sistema precisar de timestamps estruturados. A revisão automática por IA é opcional e também exige conferência humana."
        ]
      }
    ]
  },
  {
    slug: "video-para-legenda",
    title: "Como transformar vídeo em legenda",
    description: "Entenda como gerar SRT ou VTT, revisar tempos e escolher o formato para cada plataforma.",
    sections: [
      {
        heading: "O áudio do vídeo é o que importa",
        paragraphs: [
          "Para criar legendas, o sistema extrai a faixa de áudio do vídeo. Resolução e qualidade visual não melhoram o reconhecimento; clareza das vozes, volume e ruído são os fatores decisivos.",
          "Vídeos muito grandes podem ser recomprimidos ou ter apenas o áudio exportado antes do envio. Isso economiza banda sem perder informação relevante para a transcrição."
        ]
      },
      {
        heading: "Escolha SRT ou VTT",
        paragraphs: [
          "SRT é amplamente aceito por editores, players e redes sociais. VTT é comum em players web e permite recursos próprios do padrão WebVTT. Ambos guardam blocos de texto associados a horários de início e fim.",
          "Importe o arquivo no editor de vídeo e confira se o primeiro bloco começa junto da fala. Uma diferença constante pode ser corrigida deslocando toda a faixa; diferenças que crescem ao longo do vídeo exigem revisar o material ou a taxa de reprodução."
        ]
      },
      {
        heading: "Quebre e revise as linhas",
        paragraphs: [
          "Legendas automáticas podem produzir blocos longos. Para leitura confortável, prefira frases curtas, duas linhas no máximo e quebras em pausas naturais. Evite separar artigo e substantivo ou nome e sobrenome.",
          "A versão revisada por IA não substitui timestamps. Para preservar sincronização, SRT e VTT continuam ligados ao texto original segmentado."
        ]
      }
    ]
  },
  {
    slug: "txt-srt-vtt",
    title: "Diferença entre TXT, SRT, VTT e JSON",
    description: "Compare os quatro formatos de exportação e escolha o mais adequado para texto, legenda ou integração.",
    sections: [
      {
        heading: "TXT: simples e universal",
        paragraphs: [
          "TXT contém apenas texto e abre em praticamente qualquer editor. É a melhor escolha para copiar uma entrevista, preparar uma ata ou iniciar uma revisão editorial.",
          "O formato não preserva estilo complexo. Se você precisa relacionar cada trecho ao momento do áudio, use um formato com timestamps."
        ]
      },
      {
        heading: "SRT e VTT: legendas sincronizadas",
        paragraphs: [
          "SRT organiza cada legenda por número, horário inicial, horário final e texto. VTT usa uma estrutura semelhante, começa com o cabeçalho WEBVTT e é especialmente adequado a players HTML.",
          "A plataforma de destino normalmente informa qual extensão aceita. Quando ambas são aceitas, SRT tende a ser a opção mais portátil; VTT integra melhor com aplicações web."
        ]
      },
      {
        heading: "JSON: dados para sistemas",
        paragraphs: [
          "JSON inclui o texto e os segmentos em uma estrutura legível por programas. Ele é útil para indexação, busca, análise ou importação em outro produto.",
          "Para leitura humana comum, JSON adiciona detalhes desnecessários. Guarde-o quando pretende automatizar etapas ou precisa preservar os tempos de forma estruturada."
        ]
      }
    ]
  },
  {
    slug: "melhorar-transcricao",
    title: "Como melhorar a qualidade de uma transcrição",
    description: "Ações concretas na gravação e na revisão que reduzem erros de reconhecimento de voz.",
    sections: [
      {
        heading: "Melhore a captação",
        paragraphs: [
          "A maior melhoria acontece antes de gravar. Aproxime o microfone, reduza superfícies que causam eco e peça para uma pessoa falar de cada vez. Faça um teste curto e escute com fones.",
          "Em reuniões, um microfone central pode deixar todas as vozes distantes. Dois microfones ou uma fonte individual por participante produzem resultados melhores quando a ferramenta de gravação permite."
        ]
      },
      {
        heading: "Evite conversões desnecessárias",
        paragraphs: [
          "Converter MP3 para WAV não recupera detalhes perdidos. Use o arquivo original sempre que possível. Uma conversão só ajuda quando corrige incompatibilidade, volume extremamente baixo ou canais configurados de forma incorreta.",
          "Não aplique redução de ruído agressiva sem comparar o resultado: filtros fortes podem apagar consoantes e deixar a voz menos inteligível para pessoas e modelos."
        ]
      },
      {
        heading: "Revise com prioridades",
        paragraphs: [
          "Comece por nomes, valores, datas, endereços e decisões. Depois confira trechos marcados por pausas estranhas ou frases sem sentido. Um glossário com nomes e termos recorrentes torna a revisão consistente.",
          "Resumo e revisão por IA ajudam a organizar, mas podem introduzir informação ou alterar o sentido. Compare sempre com a transcrição original e, em conteúdo crítico, com o áudio."
        ]
      }
    ]
  },
  {
    slug: "limites-reconhecimento-voz",
    title: "Limitações do reconhecimento de voz",
    description: "Saiba onde a transcrição automática costuma falhar e quando a revisão humana é indispensável.",
    sections: [
      {
        heading: "O modelo não entende como uma pessoa",
        paragraphs: [
          "Reconhecimento de voz estima palavras a partir do som e do contexto estatístico. Uma frase plausível pode ser produzida mesmo quando o áudio está ambíguo. Isso explica erros convincentes em nomes, números e termos pouco frequentes.",
          "Sotaques não são um problema por si só, mas combinações pouco representadas, fala muito rápida ou dicção reduzida podem aumentar a taxa de erro."
        ]
      },
      {
        heading: "Falas sobrepostas e identificação de pessoas",
        paragraphs: [
          "Quando duas pessoas falam ao mesmo tempo, partes de ambas podem desaparecer ou se misturar. O Transcreve não promete identificar automaticamente cada locutor.",
          "Para atas formais, entrevistas e pesquisas, marque os participantes durante a revisão. Se a identificação for essencial, use uma ferramenta de diarização e confira manualmente cada troca."
        ]
      },
      {
        heading: "Conteúdo crítico exige conferência",
        paragraphs: [
          "Não use uma transcrição automática sem revisão como prova única ou base de decisão médica, jurídica, financeira ou de segurança. Preserve o áudio original fora do serviço pelo período necessário ao seu processo.",
          "A transcrição é uma ferramenta de produtividade. A responsabilidade pela interpretação, publicação e correção final continua sendo humana."
        ]
      }
    ]
  },
  {
    slug: "formatos-suportados",
    title: "Formatos de áudio e vídeo suportados",
    description: "Veja os contêineres aceitos, por que extensão não garante validade e como preparar arquivos menores.",
    sections: [
      {
        heading: "Áudio e vídeo aceitos",
        paragraphs: [
          "O upload aceita MP3, WAV, M4A, AAC, OGG, FLAC, MP4, MOV, AVI, MKV e WEBM. Esses nomes descrevem formatos ou contêineres; o conteúdo interno ainda precisa ser decodificável pelo FFmpeg.",
          "Renomear a extensão não converte um arquivo. O servidor verifica assinatura e tenta ler a mídia de verdade, rejeitando conteúdo vazio, corrompido ou incompatível."
        ]
      },
      {
        heading: "Qual formato escolher",
        paragraphs: [
          "Para voz, MP3 ou M4A em qualidade moderada normalmente equilibram tamanho e clareza. WAV preserva áudio sem compressão, mas produz arquivos muito maiores. FLAC comprime sem perda e pode ser útil para arquivo de alta qualidade.",
          "Ao enviar vídeo, a imagem não participa da transcrição. Se o limite de tamanho for um problema, exporte apenas a faixa de áudio em vez de reduzir a resolução várias vezes."
        ]
      },
      {
        heading: "Duração, tamanho e privacidade",
        paragraphs: [
          "Tamanho e duração têm limites independentes. Um arquivo pequeno ainda pode ser longo, e um vídeo curto em alta resolução pode exceder o tamanho permitido.",
          "O arquivo bruto é apagado depois do processamento. Ainda assim, não envie material para o qual você não tenha autorização e evite dados sensíveis quando não forem necessários."
        ]
      }
    ]
  }
];
const guidesBySlug = Object.fromEntries(guides.map((guide) => [guide.slug, guide]));
function positiveInteger(value, fallback) {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}
const publicConfig = {
  publicUrl: "http://localhost:3000".replace(/\/+$/, ""),
  maxFileSizeMb: positiveInteger(void 0, 500),
  maxDurationMinutes: positiveInteger(void 0, 120),
  retentionHours: positiveInteger(void 0, 24),
  adsenseClient: "",
  adsenseHomeSlot: "",
  adsenseFooterSlot: ""
};
const navClass = ({ isActive }) => `text-sm font-semibold transition hover:text-cobalt ${isActive ? "text-cobalt" : "text-slate-600"}`;
const legalTitles = {
  "/privacidade": "Política de privacidade",
  "/termos": "Termos de uso",
  "/cookies": "Política de cookies",
  "/precisao": "Aviso sobre precisão",
  "/contato": "Contato"
};
function RouteMetadata() {
  const { pathname } = useLocation();
  useEffect(() => {
    var _a, _b, _c, _d;
    const guide = pathname.startsWith("/guias/") ? guidesBySlug[pathname.split("/").pop() || ""] : null;
    const privatePage = pathname.startsWith("/processando/") || pathname.startsWith("/resultado/");
    const pageTitle = (guide == null ? void 0 : guide.title) || legalTitles[pathname] || (pathname === "/guias" ? "Guias de transcrição e legendas" : "");
    const description = (guide == null ? void 0 : guide.description) || "Transcreva áudio e vídeo em texto, sem cadastro. Exporte em TXT, SRT, VTT ou JSON.";
    const url = `${publicConfig.publicUrl}${pathname}`;
    document.title = pageTitle ? `${pageTitle} | Transcreve` : "Transcreve — Transcrição de áudio e vídeo sem cadastro";
    (_a = document.querySelector('meta[name="description"]')) == null ? void 0 : _a.setAttribute("content", description);
    (_b = document.querySelector('meta[property="og:url"]')) == null ? void 0 : _b.setAttribute("content", url);
    (_c = document.querySelector('meta[property="og:title"]')) == null ? void 0 : _c.setAttribute("content", document.title);
    (_d = document.querySelector('meta[property="og:description"]')) == null ? void 0 : _d.setAttribute("content", description);
    let canonical = document.querySelector('link[rel="canonical"]');
    if (!canonical) {
      canonical = document.createElement("link");
      canonical.rel = "canonical";
      document.head.append(canonical);
    }
    canonical.href = url;
    let robots = document.querySelector('meta[name="robots"]');
    if (!robots) {
      robots = document.createElement("meta");
      robots.name = "robots";
      document.head.append(robots);
    }
    robots.content = privatePage ? "noindex,nofollow" : "index,follow";
  }, [pathname]);
  return null;
}
function Layout() {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButtonRef = useRef(null);
  const { pathname } = useLocation();
  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);
  useEffect(() => {
    if (!menuOpen) return;
    const handleKey = (event) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    const handleClick = (event) => {
      if (menuButtonRef.current && !menuButtonRef.current.contains(event.target)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener("keydown", handleKey);
    document.addEventListener("mousedown", handleClick);
    return () => {
      document.removeEventListener("keydown", handleKey);
      document.removeEventListener("mousedown", handleClick);
    };
  }, [menuOpen]);
  const navLinks = /* @__PURE__ */ jsxs(Fragment, { children: [
    /* @__PURE__ */ jsx(
      "a",
      {
        href: "/#como-funciona",
        className: "block py-2 text-sm font-semibold text-slate-600 hover:text-cobalt",
        onClick: () => setMenuOpen(false),
        children: "Como funciona"
      }
    ),
    /* @__PURE__ */ jsx(
      NavLink,
      {
        className: ({ isActive }) => `block py-2 text-sm font-semibold transition ${isActive ? "text-cobalt" : "text-slate-600"}`,
        to: "/guias",
        onClick: () => setMenuOpen(false),
        children: "Guias"
      }
    ),
    /* @__PURE__ */ jsx(
      NavLink,
      {
        className: ({ isActive }) => `block py-2 text-sm font-semibold transition ${isActive ? "text-cobalt" : "text-slate-600"}`,
        to: "/privacidade",
        onClick: () => setMenuOpen(false),
        children: "Privacidade"
      }
    ),
    /* @__PURE__ */ jsx(
      "a",
      {
        href: "/#faq",
        className: "block py-2 text-sm font-semibold text-slate-600 hover:text-cobalt",
        onClick: () => setMenuOpen(false),
        children: "FAQ"
      }
    )
  ] });
  return /* @__PURE__ */ jsxs("div", { className: "flex min-h-screen flex-col bg-white", children: [
    /* @__PURE__ */ jsx(RouteMetadata, {}),
    /* @__PURE__ */ jsxs("header", { className: "border-b border-line bg-white", children: [
      /* @__PURE__ */ jsxs("div", { className: "shell flex h-16 items-center justify-between", children: [
        /* @__PURE__ */ jsxs(
          Link,
          {
            to: "/",
            className: "flex items-center gap-2 text-xl font-extrabold tracking-tight text-cobalt",
            "aria-label": "Transcreve — início",
            children: [
              /* @__PURE__ */ jsx(FileAudio2, { "aria-hidden": "true", size: 25, strokeWidth: 2.4 }),
              " Transcreve"
            ]
          }
        ),
        /* @__PURE__ */ jsxs("nav", { "aria-label": "Navegação principal", className: "hidden items-center gap-7 sm:flex", children: [
          /* @__PURE__ */ jsx("a", { href: "/#como-funciona", className: "text-sm font-semibold text-slate-600 hover:text-cobalt", children: "Como funciona" }),
          /* @__PURE__ */ jsx(NavLink, { className: navClass, to: "/guias", children: "Guias" }),
          /* @__PURE__ */ jsx(NavLink, { className: navClass, to: "/privacidade", children: "Privacidade" }),
          /* @__PURE__ */ jsx("a", { href: "/#faq", className: "text-sm font-semibold text-slate-600 hover:text-cobalt", children: "FAQ" })
        ] }),
        /* @__PURE__ */ jsx(
          "button",
          {
            ref: menuButtonRef,
            className: "sm:hidden inline-flex items-center justify-center rounded-lg border border-line bg-white px-3 text-slate-600 hover:bg-blue-50",
            "aria-label": "Abrir menu",
            "aria-expanded": menuOpen,
            "aria-controls": "mobile-menu",
            onClick: () => setMenuOpen((prev) => {
              var _a;
              const next = !prev;
              if (next) (_a = menuButtonRef.current) == null ? void 0 : _a.focus();
              return next;
            }),
            children: menuOpen ? /* @__PURE__ */ jsx(X, { size: 20, "aria-hidden": "true" }) : /* @__PURE__ */ jsx(Menu, { size: 20, "aria-hidden": "true" })
          }
        )
      ] }),
      menuOpen && /* @__PURE__ */ jsx(
        "div",
        {
          id: "mobile-menu",
          className: "sm:hidden border-b border-line bg-white",
          role: "navigation",
          "aria-label": "Menu mobile",
          children: /* @__PURE__ */ jsx("div", { className: "shell px-4 py-4 space-y-1", children: navLinks })
        }
      )
    ] }),
    /* @__PURE__ */ jsx("main", { className: "flex-1", children: /* @__PURE__ */ jsx(Outlet, {}) }),
    /* @__PURE__ */ jsx("footer", { className: "mt-20 border-t border-line py-10", children: /* @__PURE__ */ jsxs("div", { className: "shell grid gap-8 sm:grid-cols-[1fr_auto] sm:items-end", children: [
      /* @__PURE__ */ jsxs("div", { children: [
        /* @__PURE__ */ jsx(Link, { to: "/", className: "text-lg font-extrabold text-cobalt", children: "Transcreve" }),
        /* @__PURE__ */ jsx("p", { className: "mt-1 text-sm text-slate-500", children: "Seu áudio vira texto. Simples assim." })
      ] }),
      /* @__PURE__ */ jsxs(
        "nav",
        {
          "aria-label": "Links institucionais",
          className: "flex flex-wrap gap-x-5 gap-y-3 text-sm font-medium text-slate-600",
          children: [
            /* @__PURE__ */ jsx(Link, { to: "/privacidade", children: "Privacidade" }),
            /* @__PURE__ */ jsx(Link, { to: "/termos", children: "Termos" }),
            /* @__PURE__ */ jsx(Link, { to: "/cookies", children: "Cookies" }),
            /* @__PURE__ */ jsx(Link, { to: "/precisao", children: "Precisão" }),
            /* @__PURE__ */ jsx(Link, { to: "/contato", children: "Contato" })
          ]
        }
      )
    ] }) })
  ] });
}
function AdSlot({ client, slot }) {
  const enabled = /^ca-pub-\d+$/.test(client) && /^\d+$/.test(slot);
  useEffect(() => {
    if (!enabled) return;
    try {
      window.adsbygoogle = window.adsbygoogle || [];
      window.adsbygoogle.push({});
    } catch {
    }
  }, [enabled]);
  if (!enabled) return null;
  return /* @__PURE__ */ jsxs("aside", { "aria-label": "Publicidade", className: "shell my-12 min-h-[120px]", children: [
    /* @__PURE__ */ jsx("p", { className: "mb-2 text-center text-xs text-slate-400", children: "Publicidade" }),
    /* @__PURE__ */ jsx(
      "ins",
      {
        className: "adsbygoogle",
        style: { display: "block" },
        "data-ad-client": client,
        "data-ad-slot": slot,
        "data-ad-format": "auto",
        "data-full-width-responsive": "true"
      }
    )
  ] });
}
const accept = ".mp3,.wav,.m4a,.aac,.ogg,.flac,.mp4,.mov,.avi,.mkv,.webm";
const VIDEO_EXTENSIONS = /* @__PURE__ */ new Set(["mp4", "mov", "avi", "mkv", "webm"]);
const ALLOWED_EXTENSIONS = [
  "mp3",
  "wav",
  "m4a",
  "aac",
  "ogg",
  "flac",
  "mp4",
  "mov",
  "avi",
  "mkv",
  "webm"
];
function UploadCard({ onSubmit, uploading, uploadProgress, error }) {
  var _a;
  const inputRef = useRef(null);
  const [file, setFile] = useState(null);
  const [language, setLanguage] = useState("pt");
  const [dragging, setDragging] = useState(false);
  const [validationError, setValidationError] = useState(null);
  const [duration2, setDuration] = useState(null);
  const [extractAudio, setExtractAudio] = useState(false);
  const [extracting, setExtracting] = useState(false);
  const [extractProgress, setExtractProgress] = useState(0);
  const isVideo = file ? VIDEO_EXTENSIONS.has(((_a = file.name.split(".").pop()) == null ? void 0 : _a.toLowerCase()) ?? "") : false;
  const choose = async (selected) => {
    if (!selected) return;
    setFile(selected);
    setValidationError(null);
    setDuration(null);
    setExtracting(false);
    setExtractProgress(0);
    validateFile(selected);
  };
  const onChange = (event) => {
    var _a2;
    return choose((_a2 = event.target.files) == null ? void 0 : _a2[0]);
  };
  const onDrop = (event) => {
    event.preventDefault();
    setDragging(false);
    choose(event.dataTransfer.files[0]);
  };
  useEffect(() => {
    return () => {
    };
  }, []);
  function validateFile(selected) {
    var _a2;
    const extension = ((_a2 = selected.name.split(".").pop()) == null ? void 0 : _a2.toLowerCase()) ?? "";
    if (!ALLOWED_EXTENSIONS.includes(extension)) {
      setValidationError("Formato de arquivo não suportado.");
      return;
    }
    if (selected.size > publicConfig.maxFileSizeMb * 1024 * 1024) {
      setValidationError(
        `Arquivo muito grande (${(selected.size / 1024 / 1024).toFixed(1)} MB). Limite: ${publicConfig.maxFileSizeMb} MB.`
      );
      return;
    }
    const media = document.createElement(
      /^(mp4|mov|avi|mkv|webm)$/i.test(extension) ? "video" : "audio"
    );
    media.preload = "metadata";
    media.style.display = "none";
    document.body.append(media);
    let timer = null;
    const cleanup = () => {
      if (timer !== null) window.clearTimeout(timer);
      media.remove();
      URL.revokeObjectURL(media.src);
    };
    media.onloadedmetadata = () => {
      setDuration(media.duration);
      cleanup();
      if (media.duration > publicConfig.maxDurationMinutes * 60) {
        setValidationError(
          `Duração excede o limite de ${publicConfig.maxDurationMinutes} minutos.`
        );
      }
    };
    media.onerror = () => {
      cleanup();
    };
    media.src = URL.createObjectURL(selected);
    timer = window.setTimeout(() => {
      cleanup();
    }, 5e3);
  }
  async function resolveFileForUpload(selected) {
    var _a2;
    if (!extractAudio || !VIDEO_EXTENSIONS.has(((_a2 = selected.name.split(".").pop()) == null ? void 0 : _a2.toLowerCase()) ?? "")) {
      return selected;
    }
    setExtracting(true);
    setExtractProgress(0);
    try {
      const { extractAudioFromVideo } = await import("./assets/ffmpegBrowser-BnGvqkmq.js");
      const extracted = await extractAudioFromVideo(selected, (pct) => setExtractProgress(pct));
      return extracted;
    } finally {
      setExtracting(false);
      setExtractProgress(0);
    }
  }
  return /* @__PURE__ */ jsxs(
    "section",
    {
      className: "relative z-10 mx-auto mt-9 max-w-4xl rounded-2xl border border-line bg-white p-4 shadow-lift sm:p-7",
      "aria-labelledby": "upload-title",
      children: [
        /* @__PURE__ */ jsxs(
          "div",
          {
            className: `relative flex min-h-60 flex-col items-center justify-center overflow-hidden rounded-xl border-2 border-dashed px-5 py-9 text-center transition ${dragging ? "border-cobalt bg-blue-50" : "border-blue-200 bg-white"}`,
            onDragEnter: (event) => {
              event.preventDefault();
              setDragging(true);
            },
            onDragOver: (event) => event.preventDefault(),
            onDragLeave: (event) => {
              if (!event.currentTarget.contains(event.relatedTarget)) setDragging(false);
            },
            onDrop,
            children: [
              /* @__PURE__ */ jsxs(
                "div",
                {
                  "aria-hidden": "true",
                  className: "absolute inset-x-0 top-1/2 flex -translate-y-1/2 justify-between px-3 opacity-25 sm:px-9",
                  children: [
                    [18, 34, 52, 28, 66, 40, 22].map((height, index) => /* @__PURE__ */ jsx("span", { className: "w-1 rounded bg-cobalt", style: { height } }, index)),
                    [22, 48, 70, 34, 56, 38, 18].map((height, index) => /* @__PURE__ */ jsx("span", { className: "w-1 rounded bg-cobalt", style: { height } }, index + 10))
                  ]
                }
              ),
              /* @__PURE__ */ jsxs("div", { className: "relative flex flex-col items-center", children: [
                /* @__PURE__ */ jsx(UploadCloud, { className: "mb-3 text-cobalt", size: 42, strokeWidth: 1.8, "aria-hidden": "true" }),
                /* @__PURE__ */ jsx("h2", { id: "upload-title", className: "text-xl font-extrabold", children: "Arraste seu arquivo aqui" }),
                /* @__PURE__ */ jsx("p", { className: "my-2 text-sm text-slate-500", children: "ou" }),
                /* @__PURE__ */ jsx(
                  "input",
                  {
                    ref: inputRef,
                    type: "file",
                    accept,
                    onChange,
                    className: "sr-only",
                    "aria-label": "Selecionar arquivo de áudio ou vídeo"
                  }
                ),
                /* @__PURE__ */ jsxs(
                  "button",
                  {
                    type: "button",
                    className: "primary-button",
                    onClick: () => {
                      var _a2;
                      return (_a2 = inputRef.current) == null ? void 0 : _a2.click();
                    },
                    disabled: uploading,
                    children: [
                      /* @__PURE__ */ jsx(FileAudio2, { size: 18, "aria-hidden": "true" }),
                      " Selecionar arquivo"
                    ]
                  }
                ),
                /* @__PURE__ */ jsxs("p", { className: "mt-4 max-w-md text-xs leading-5 text-slate-500", children: [
                  "MP3, WAV, M4A, AAC, OGG, FLAC, MP4, MOV, AVI, MKV ou WEBM · Até ",
                  publicConfig.maxFileSizeMb,
                  " MB e",
                  " ",
                  publicConfig.maxDurationMinutes,
                  " minutos"
                ] })
              ] })
            ]
          }
        ),
        file ? /* @__PURE__ */ jsxs("div", { className: "mt-4 flex items-center justify-between rounded-lg bg-mist p-3 text-sm", children: [
          /* @__PURE__ */ jsxs("div", { className: "min-w-0", children: [
            /* @__PURE__ */ jsx("p", { className: "truncate font-semibold", children: file.name }),
            /* @__PURE__ */ jsxs("p", { className: "text-xs text-slate-500", children: [
              (file.size / 1024 / 1024).toFixed(1),
              " MB",
              duration2 != null ? ` · ${Math.floor(duration2 / 60)}min ${Math.round(duration2 % 60)}s` : "",
              isVideo && extractAudio ? " · áudio será extraído antes do envio" : ""
            ] })
          ] }),
          /* @__PURE__ */ jsx(
            "button",
            {
              type: "button",
              onClick: () => setFile(null),
              disabled: uploading,
              className: "rounded p-2 text-slate-500 hover:bg-white",
              "aria-label": "Remover arquivo selecionado",
              children: /* @__PURE__ */ jsx(X, { size: 18 })
            }
          )
        ] }) : null,
        /* @__PURE__ */ jsxs("div", { className: "mt-5 grid gap-5 sm:grid-cols-2 sm:items-end", children: [
          /* @__PURE__ */ jsxs("label", { className: "block text-sm font-semibold text-slate-700", children: [
            "Idioma da transcrição",
            /* @__PURE__ */ jsxs(
              "select",
              {
                value: language,
                onChange: (event) => setLanguage(event.target.value),
                disabled: uploading,
                className: "mt-2 min-h-11 w-full rounded-lg border border-line bg-white px-3 text-sm",
                children: [
                  /* @__PURE__ */ jsx("option", { value: "auto", children: "Detectar automaticamente" }),
                  /* @__PURE__ */ jsx("option", { value: "pt", children: "Português (Brasil)" }),
                  /* @__PURE__ */ jsx("option", { value: "en", children: "Inglês" }),
                  /* @__PURE__ */ jsx("option", { value: "es", children: "Espanhol" }),
                  /* @__PURE__ */ jsx("option", { value: "fr", children: "Francês" }),
                  /* @__PURE__ */ jsx("option", { value: "de", children: "Alemão" }),
                  /* @__PURE__ */ jsx("option", { value: "it", children: "Italiano" })
                ]
              }
            )
          ] }),
          /* @__PURE__ */ jsxs("label", { className: "flex items-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed", children: [
            /* @__PURE__ */ jsx(
              "input",
              {
                type: "checkbox",
                checked: extractAudio,
                onChange: (event) => setExtractAudio(event.target.checked),
                disabled: !isVideo || uploading,
                className: "rounded border border-line text-cobalt focus:ring-cobalt"
              }
            ),
            /* @__PURE__ */ jsx("span", { className: "text-sm text-slate-600", children: "Extrair áudio do vídeo antes de enviar" })
          ] }),
          /* @__PURE__ */ jsxs("div", { className: "flex gap-3 text-sm text-slate-600", children: [
            /* @__PURE__ */ jsx(LockKeyhole, { className: "mt-0.5 shrink-0 text-mint", size: 21, "aria-hidden": "true" }),
            /* @__PURE__ */ jsxs("p", { children: [
              /* @__PURE__ */ jsx("strong", { className: "block text-mint", children: "Privacidade primeiro" }),
              "Áudio apagado após processamento. Texto expira em ",
              publicConfig.retentionHours,
              " horas."
            ] })
          ] })
        ] }),
        extracting ? /* @__PURE__ */ jsxs("div", { className: "mt-5", "aria-live": "polite", children: [
          /* @__PURE__ */ jsxs("div", { className: "mb-2 flex justify-between text-sm font-semibold", children: [
            /* @__PURE__ */ jsx("span", { children: "Extraindo áudio…" }),
            /* @__PURE__ */ jsxs("span", { children: [
              extractProgress,
              "%"
            ] })
          ] }),
          /* @__PURE__ */ jsx("div", { className: "h-2 overflow-hidden rounded-full bg-blue-100", children: /* @__PURE__ */ jsx("div", { className: "h-full bg-cobalt transition-all", style: { width: `${extractProgress}%` } }) })
        ] }) : null,
        uploading ? /* @__PURE__ */ jsxs("div", { className: "mt-5", "aria-live": "polite", children: [
          /* @__PURE__ */ jsxs("div", { className: "mb-2 flex justify-between text-sm font-semibold", children: [
            /* @__PURE__ */ jsx("span", { children: "Enviando arquivo…" }),
            /* @__PURE__ */ jsxs("span", { children: [
              uploadProgress,
              "%"
            ] })
          ] }),
          /* @__PURE__ */ jsx("div", { className: "h-2 overflow-hidden rounded-full bg-blue-100", children: /* @__PURE__ */ jsx("div", { className: "h-full bg-cobalt transition-all", style: { width: `${uploadProgress}%` } }) })
        ] }) : null,
        error || validationError ? /* @__PURE__ */ jsx("p", { role: "alert", className: "mt-4 rounded-lg bg-red-50 p-3 text-sm font-medium text-red-700", children: validationError || error }) : null,
        /* @__PURE__ */ jsx(
          "button",
          {
            type: "button",
            onClick: async () => {
              if (!file) return;
              const fileToUpload = await resolveFileForUpload(file);
              await onSubmit(fileToUpload, language);
            },
            disabled: !file || uploading || !!validationError || extracting,
            className: "primary-button mt-5 w-full",
            children: "Iniciar transcrição"
          }
        ),
        /* @__PURE__ */ jsx("p", { className: "mt-3 text-center text-xs text-slate-500", children: "Sem cadastro. Sem cartão. Seus arquivos não são usados para treinar modelos." })
      ]
    }
  );
}
const API_URL = "/api/v1";
function detailFrom(body) {
  try {
    return JSON.parse(body).detail ?? "Não foi possível concluir a operação.";
  } catch {
    return "Não foi possível concluir a operação.";
  }
}
function tokenFor(id) {
  return sessionStorage.getItem(`transcription:${id}`);
}
function saveToken(id, token) {
  sessionStorage.setItem(`transcription:${id}`, token);
}
function clearToken(id) {
  sessionStorage.removeItem(`transcription:${id}`);
}
function uploadTranscription(file, language, onProgress) {
  return new Promise((resolve, reject) => {
    const form = new FormData();
    form.append("file", file);
    form.append("language", language);
    const request = new XMLHttpRequest();
    request.open("POST", `${API_URL}/transcriptions`);
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(Math.round(event.loaded / event.total * 100));
    };
    request.onerror = () => reject(new Error("Falha de conexão durante o upload."));
    request.onload = () => {
      if (request.status >= 200 && request.status < 300)
        resolve(JSON.parse(request.responseText));
      else reject(new Error(detailFrom(request.responseText)));
    };
    request.send(form);
  });
}
async function authorized(id, path = "", init = {}) {
  const token = tokenFor(id);
  if (!token) throw new Error("Esta transcrição não está disponível nesta sessão.");
  const response = await fetch(`${API_URL}/transcriptions/${id}${path}`, {
    ...init,
    headers: { "X-Transcription-Token": token, "Content-Type": "application/json", ...init.headers }
  });
  if (!response.ok) throw new Error(detailFrom(await response.text()));
  return response;
}
async function getJob(id) {
  return (await authorized(id)).json();
}
async function removeJob(id) {
  await authorized(id, "", { method: "DELETE" });
  clearToken(id);
}
async function enhanceJob(id, actions) {
  await authorized(id, "/enhance", { method: "POST", body: JSON.stringify({ actions }) });
}
async function downloadJob(id, format, filename, version = "original") {
  const response = await authorized(id, `/download/${format}?version=${version}`);
  const url = URL.createObjectURL(await response.blob());
  const suffix = version === "reviewed" ? "-revisada" : "";
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `${filename}${suffix}.${format}`;
  anchor.click();
  URL.revokeObjectURL(url);
}
const steps = [
  { icon: FileUp, title: "1. Envie seu arquivo", text: "Arraste e solte ou selecione seu áudio ou vídeo." },
  {
    icon: Waves,
    title: "2. A gente transcreve",
    text: "Processamos localmente com tecnologia Whisper."
  },
  { icon: Download, title: "3. Receba seu texto", text: "Copie ou exporte em quatro formatos." }
];
const faqs = [
  ["Quais formatos são suportados?", "MP3, WAV, M4A, AAC, OGG, FLAC, MP4, MOV, AVI, MKV e WEBM."],
  [
    "Meus arquivos ficam salvos?",
    `O arquivo bruto é apagado ao fim do processamento. Texto e metadados expiram em ${publicConfig.retentionHours} horas.`
  ],
  [
    "Quanto tempo leva?",
    "Depende da duração e do servidor. Em CPU, um áudio longo pode levar tempo próximo ou superior à duração original."
  ],
  [
    "A transcrição é perfeita?",
    "Não. Ruído, sotaques, sobreposição de vozes e termos técnicos podem causar erros. Sempre revise informações importantes."
  ],
  ["Posso exportar?", "Sim. Baixe TXT, SRT, VTT ou JSON sem cadastro."],
  [
    "O áudio vai para terceiros?",
    "Não para transcrever. Somente o texto é enviado ao Gemini se você pedir explicitamente uma melhoria por IA."
  ]
];
function HomePage() {
  const navigate = useNavigate();
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState(null);
  const [pageDragging, setPageDragging] = useState(false);
  const submit = async (file, language) => {
    setUploading(true);
    setError(null);
    try {
      const job = await uploadTranscription(file, language, setProgress);
      saveToken(job.id, job.access_token);
      navigate(`/processando/${job.id}`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Falha ao enviar arquivo.");
      setUploading(false);
    }
  };
  return /* @__PURE__ */ jsxs(
    "div",
    {
      className: "relative",
      onDragEnter: (event) => {
        event.preventDefault();
        setPageDragging(true);
      },
      onDragOver: (event) => event.preventDefault(),
      onDragLeave: (event) => {
        event.preventDefault();
        setPageDragging(false);
      },
      onDrop: (event) => {
        event.preventDefault();
        setPageDragging(false);
        const file = event.dataTransfer.files[0];
        if (file) {
          setError(null);
          void submit(file, "pt");
        }
      },
      children: [
        pageDragging && /* @__PURE__ */ jsx("div", { className: "fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm", children: /* @__PURE__ */ jsxs("div", { className: "rounded-xl border-2 border-dashed border-cobalt bg-white p-8 text-center", children: [
          /* @__PURE__ */ jsx("span", { className: "text-xl font-extrabold text-cobalt", children: "Solte para enviar" }),
          /* @__PURE__ */ jsx("p", { className: "mt-2 text-sm text-slate-600", children: "Solte o arquivo aqui para iniciar a transcrição" })
        ] }) }),
        /* @__PURE__ */ jsxs(Fragment, { children: [
          /* @__PURE__ */ jsx("section", { className: "relative overflow-hidden pb-4 pt-14 sm:pt-20", children: /* @__PURE__ */ jsxs("div", { className: "shell text-center", children: [
            /* @__PURE__ */ jsx("h1", { className: "text-4xl font-black tracking-[-0.035em] text-ink sm:text-5xl", children: "Seu áudio vira texto. Simples assim." }),
            /* @__PURE__ */ jsx("p", { className: "mx-auto mt-4 max-w-2xl text-lg leading-8 text-slate-600", children: "Envie seu áudio ou vídeo e receba a transcrição em poucos minutos. Sem cadastro e sem cartão." }),
            /* @__PURE__ */ jsx(UploadCard, { onSubmit: submit, uploading, uploadProgress: progress, error })
          ] }) }),
          /* @__PURE__ */ jsxs("section", { id: "como-funciona", className: "shell scroll-mt-20 py-14", children: [
            /* @__PURE__ */ jsx("h2", { className: "text-center text-3xl font-extrabold tracking-tight", children: "Como funciona" }),
            /* @__PURE__ */ jsx("div", { className: "mt-10 grid gap-8 md:grid-cols-3", children: steps.map(({ icon: Icon, title, text }) => /* @__PURE__ */ jsxs("article", { className: "flex gap-4 md:block md:text-center", children: [
              /* @__PURE__ */ jsx("div", { className: "mb-4 inline-flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-blue-50 text-cobalt", children: /* @__PURE__ */ jsx(Icon, { "aria-hidden": "true" }) }),
              /* @__PURE__ */ jsxs("div", { children: [
                /* @__PURE__ */ jsx("h3", { className: "font-bold", children: title }),
                /* @__PURE__ */ jsx("p", { className: "mt-2 text-sm leading-6 text-slate-600", children: text })
              ] })
            ] }, title)) })
          ] }),
          /* @__PURE__ */ jsx(AdSlot, { client: publicConfig.adsenseClient, slot: publicConfig.adsenseHomeSlot }),
          /* @__PURE__ */ jsx("section", { className: "border-y border-line bg-mist py-16", children: /* @__PURE__ */ jsxs("div", { className: "shell grid items-center gap-10 md:grid-cols-[1fr_1.1fr]", children: [
            /* @__PURE__ */ jsx(LockKeyhole, { className: "mx-auto text-mint", size: 110, strokeWidth: 1.2, "aria-hidden": "true" }),
            /* @__PURE__ */ jsxs("div", { children: [
              /* @__PURE__ */ jsx("h2", { className: "text-3xl font-extrabold tracking-tight", children: "Privacidade não é detalhe" }),
              /* @__PURE__ */ jsx("p", { className: "mt-4 leading-7 text-slate-600", children: "Transcrição principal acontece no servidor com Whisper open source. Arquivo bruto é removido depois do processamento. Resultado expira automaticamente. Você também pode apagar tudo imediatamente." }),
              /* @__PURE__ */ jsx("ul", { className: "mt-5 space-y-3 text-sm text-slate-700", children: [
                "Nenhum arquivo usado para treinamento",
                "Gemini somente após sua escolha",
                "Acesso protegido por token da sessão"
              ].map((item) => /* @__PURE__ */ jsxs("li", { className: "flex gap-2", children: [
                /* @__PURE__ */ jsx(CheckCircle2, { className: "text-mint", size: 19, "aria-hidden": "true" }),
                item
              ] }, item)) })
            ] })
          ] }) }),
          /* @__PURE__ */ jsx("section", { className: "shell py-16", children: /* @__PURE__ */ jsxs("div", { className: "grid gap-10 md:grid-cols-2", children: [
            /* @__PURE__ */ jsxs("div", { children: [
              /* @__PURE__ */ jsx(Sparkles, { className: "text-cobalt", "aria-hidden": "true" }),
              /* @__PURE__ */ jsx("h2", { className: "mt-4 text-3xl font-extrabold tracking-tight", children: "Texto pronto para usar" }),
              /* @__PURE__ */ jsx("p", { className: "mt-4 leading-7 text-slate-600", children: "Timestamps, idioma detectado e legendas incluídos. Revisão, resumo, tópicos e tarefas por IA ficam opcionais; original nunca é substituído." })
            ] }),
            /* @__PURE__ */ jsxs("div", { id: "faq", className: "scroll-mt-20", children: [
              /* @__PURE__ */ jsx("h2", { className: "text-2xl font-extrabold", children: "Perguntas frequentes" }),
              /* @__PURE__ */ jsx("div", { className: "mt-5 divide-y divide-line border-y border-line", children: faqs.map(([question, answer]) => /* @__PURE__ */ jsxs("details", { className: "group py-4", children: [
                /* @__PURE__ */ jsxs("summary", { className: "cursor-pointer list-none pr-6 font-semibold marker:hidden", children: [
                  question,
                  /* @__PURE__ */ jsx("span", { className: "float-right text-cobalt group-open:rotate-45", children: "+" })
                ] }),
                /* @__PURE__ */ jsx("p", { className: "mt-3 pr-8 text-sm leading-6 text-slate-600", children: answer })
              ] }, question)) })
            ] })
          ] }) }),
          /* @__PURE__ */ jsx(AdSlot, { client: publicConfig.adsenseClient, slot: publicConfig.adsenseFooterSlot })
        ] })
      ]
    }
  );
}
function GuidesIndexPage() {
  return /* @__PURE__ */ jsxs("section", { className: "shell py-14", children: [
    /* @__PURE__ */ jsxs("div", { className: "max-w-3xl", children: [
      /* @__PURE__ */ jsx("h1", { className: "text-4xl font-black tracking-tight", children: "Guias de transcrição e legendas" }),
      /* @__PURE__ */ jsx("p", { className: "mt-4 text-lg leading-8 text-slate-600", children: "Conteúdo prático para preparar arquivos, melhorar o reconhecimento e escolher o formato de exportação." })
    ] }),
    /* @__PURE__ */ jsx("div", { className: "mt-10 grid gap-5 md:grid-cols-2", children: guides.map((guide) => /* @__PURE__ */ jsxs("article", { className: "rounded-xl border border-line p-6", children: [
      /* @__PURE__ */ jsx("h2", { className: "text-xl font-bold", children: guide.title }),
      /* @__PURE__ */ jsx("p", { className: "mt-3 text-sm leading-6 text-slate-600", children: guide.description }),
      /* @__PURE__ */ jsxs(
        Link,
        {
          className: "mt-5 inline-flex items-center gap-2 font-semibold text-cobalt",
          to: `/guias/${guide.slug}`,
          children: [
            "Ler guia ",
            /* @__PURE__ */ jsx(ArrowRight, { size: 17, "aria-hidden": "true" })
          ]
        }
      )
    ] }, guide.slug)) })
  ] });
}
function GuidePage() {
  const { slug = "" } = useParams();
  const guide = guidesBySlug[slug];
  if (!guide) {
    return /* @__PURE__ */ jsxs("section", { className: "shell py-14", children: [
      /* @__PURE__ */ jsx("h1", { className: "text-3xl font-extrabold", children: "Guia não encontrado" }),
      /* @__PURE__ */ jsx(Link, { className: "mt-5 inline-block font-semibold text-cobalt", to: "/guias", children: "Ver todos os guias" })
    ] });
  }
  return /* @__PURE__ */ jsxs(Fragment, { children: [
    /* @__PURE__ */ jsxs("article", { className: "prose-page shell max-w-3xl py-14", children: [
      /* @__PURE__ */ jsx(Link, { className: "text-sm font-semibold text-cobalt", to: "/guias", children: "← Todos os guias" }),
      /* @__PURE__ */ jsx("h1", { children: guide.title }),
      /* @__PURE__ */ jsx("p", { className: "lead", children: guide.description }),
      guide.sections.map((section) => /* @__PURE__ */ jsxs("section", { children: [
        /* @__PURE__ */ jsx("h2", { children: section.heading }),
        section.paragraphs.map((paragraph) => /* @__PURE__ */ jsx("p", { children: paragraph }, paragraph)),
        section.bullets ? /* @__PURE__ */ jsx("ul", { children: section.bullets.map((bullet) => /* @__PURE__ */ jsx("li", { children: bullet }, bullet)) }) : null
      ] }, section.heading))
    ] }),
    /* @__PURE__ */ jsx(AdSlot, { client: publicConfig.adsenseClient, slot: publicConfig.adsenseFooterSlot })
  ] });
}
const pages = {
  privacidade: {
    title: "Política de privacidade",
    body: /* @__PURE__ */ jsxs(Fragment, { children: [
      /* @__PURE__ */ jsx("p", { children: "Coletamos apenas o arquivo enviado, metadados técnicos, IP transformado em hash com chave secreta para proteção contra abuso e o texto produzido. Não exigimos nome, conta ou cadastro." }),
      /* @__PURE__ */ jsx("h2", { children: "Retenção e exclusão" }),
      /* @__PURE__ */ jsxs("p", { children: [
        "O arquivo bruto é removido depois da transcrição. Texto e metadados expiram em até",
        " ",
        publicConfig.retentionHours,
        " horas ou quando você solicita a exclusão manual."
      ] }),
      /* @__PURE__ */ jsx("h2", { children: "Processamento por terceiros" }),
      /* @__PURE__ */ jsx("p", { children: "Whisper roda no servidor da aplicação. O texto só é enviado ao Google Gemini quando você solicita explicitamente um recurso de IA. Evite enviar dados sensíveis e consulte também os termos e a política de privacidade do provedor." }),
      /* @__PURE__ */ jsx("h2", { children: "Publicidade" }),
      /* @__PURE__ */ jsx("p", { children: "Quando a publicidade estiver habilitada, Google e fornecedores autorizados poderão processar cookies, endereço IP e identificadores para exibir, medir e proteger anúncios. Anúncios personalizados dependem do consentimento e das opções disponíveis na sua região." }),
      /* @__PURE__ */ jsx("h2", { children: "Treinamento" }),
      /* @__PURE__ */ jsx("p", { children: "Não usamos arquivos ou textos enviados ao Transcreve para treinar nossos próprios modelos." })
    ] })
  },
  termos: {
    title: "Termos de uso",
    body: /* @__PURE__ */ jsxs(Fragment, { children: [
      /* @__PURE__ */ jsx("p", { children: "Use o serviço apenas com conteúdo que você tem direito de processar. Não envie material ilegal, malicioso ou que viole direitos de terceiros." }),
      /* @__PURE__ */ jsx("h2", { children: "Disponibilidade e limites" }),
      /* @__PURE__ */ jsx("p", { children: "O serviço é oferecido sem garantia de disponibilidade contínua. Tamanho, duração, frequência de uploads e retenção podem ser ajustados para controlar abuso e custo operacional." }),
      /* @__PURE__ */ jsx("h2", { children: "Responsabilidade" }),
      /* @__PURE__ */ jsx("p", { children: "Revise toda transcrição antes de decisões jurídicas, médicas, financeiras ou profissionais. O reconhecimento automático pode errar nomes, números e contexto." })
    ] })
  },
  cookies: {
    title: "Política de cookies",
    body: /* @__PURE__ */ jsxs(Fragment, { children: [
      /* @__PURE__ */ jsx("p", { children: "O acesso à transcrição é guardado no armazenamento de sessão do navegador, e não em um cookie de conta. Esse dado é removido quando a sessão termina." }),
      /* @__PURE__ */ jsx("h2", { children: "Cookies de publicidade" }),
      /* @__PURE__ */ jsx("p", { children: "Quando o Google AdSense estiver ativo, Google e outros fornecedores poderão usar cookies, endereço IP e identificadores para entrega, medição, limitação de frequência e prevenção de fraude em anúncios." }),
      /* @__PURE__ */ jsx("p", { children: "Com seu consentimento, anúncios poderão ser personalizados com base em visitas anteriores a este e a outros sites. Quando exigido, uma plataforma de gestão de consentimento certificada será exibida antes do processamento para publicidade personalizada." }),
      /* @__PURE__ */ jsx("h2", { children: "Suas escolhas" }),
      /* @__PURE__ */ jsx("p", { children: "Você poderá recusar finalidades não essenciais na mensagem de consentimento. Também é possível controlar a personalização de anúncios nas configurações de anúncios do Google e no navegador." })
    ] })
  },
  precisao: {
    title: "Aviso sobre precisão",
    body: /* @__PURE__ */ jsxs(Fragment, { children: [
      /* @__PURE__ */ jsx("p", { children: "Transcrição automática pode errar nomes, números, datas, siglas, idiomas e falas sobrepostas. Áudio com ruído, eco, microfone distante ou baixa qualidade aumenta erros." }),
      /* @__PURE__ */ jsx("h2", { children: "Revisão por IA" }),
      /* @__PURE__ */ jsx("p", { children: "Gemini pode modificar fatos ou termos. O original permanece disponível para comparação. Nunca trate uma versão revisada como registro oficial sem conferência humana." })
    ] })
  },
  contato: {
    title: "Contato",
    body: /* @__PURE__ */ jsxs(Fragment, { children: [
      /* @__PURE__ */ jsx("p", { children: "O canal de suporte ainda não foi configurado neste ambiente de desenvolvimento." }),
      /* @__PURE__ */ jsx("h2", { children: "Exclusão" }),
      /* @__PURE__ */ jsx("p", { children: "A exclusão é imediata pelo botão presente na tela de resultado. Sem o token da sessão, o resultado não pode ser recuperado." })
    ] })
  }
};
function LegalPage() {
  const { page = "privacidade" } = useParams();
  const content = pages[page] ?? pages.privacidade;
  return /* @__PURE__ */ jsxs("article", { className: "prose-page shell max-w-3xl py-14", children: [
    /* @__PURE__ */ jsx("h1", { children: content.title }),
    /* @__PURE__ */ jsx("p", { className: "mb-8 text-sm text-slate-500", children: "Última atualização: 24 de julho de 2026" }),
    content.body
  ] });
}
const messages = {
  pending: "Na fila para processamento",
  validating: "Validando integridade e duração",
  preprocessing: "Preparando o áudio",
  transcribing: "Transformando fala em texto",
  post_processing: "Organizando segmentos",
  completed: "Transcrição concluída",
  failed: "Não foi possível transcrever",
  expired: "Esta transcrição expirou"
};
function formatTime(seconds) {
  if (seconds == null || seconds < 0) return "–:–";
  const total = Math.max(0, Math.round(seconds));
  const minutes = Math.floor(total / 60);
  const secs = total % 60;
  return `${minutes}:${secs.toString().padStart(2, "0")}`;
}
function StatusProgress({
  status,
  progress,
  processedSeconds,
  duration: duration2
}) {
  const active = !["completed", "failed", "expired"].includes(status);
  const showingTime = status === "transcribing" && processedSeconds != null && duration2 != null && duration2 > 0;
  return /* @__PURE__ */ jsxs("div", { "aria-live": "polite", "aria-atomic": "true", children: [
    /* @__PURE__ */ jsxs("div", { className: "mb-3 flex items-center justify-between gap-4", children: [
      /* @__PURE__ */ jsx("p", { className: "font-bold", children: messages[status] }),
      /* @__PURE__ */ jsxs("span", { className: "text-sm font-semibold text-cobalt", children: [
        progress,
        "%"
      ] })
    ] }),
    showingTime && /* @__PURE__ */ jsxs("p", { className: "mb-2 text-sm text-slate-500", children: [
      "Transcrevendo ",
      formatTime(processedSeconds),
      " de ",
      formatTime(duration2)
    ] }),
    /* @__PURE__ */ jsx(
      "div",
      {
        className: "h-3 overflow-hidden rounded-full bg-blue-100",
        role: "progressbar",
        "aria-valuemin": 0,
        "aria-valuemax": 100,
        "aria-valuenow": progress,
        "aria-label": messages[status],
        children: /* @__PURE__ */ jsx(
          "div",
          {
            className: `h-full rounded-full bg-cobalt transition-all duration-500 ${active ? "animate-pulse" : ""}`,
            style: { width: `${progress}%` }
          }
        )
      }
    )
  ] });
}
function ProcessingPage() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const [job, setJob] = useState(null);
  const [error, setError] = useState(null);
  const [timeLeft, setTimeLeft] = useState(null);
  const previous = useRef(null);
  const poll = useCallback(async () => {
    try {
      const next = await getJob(id);
      setJob(next);
      if (next.status === "completed") {
        navigate(`/resultado/${id}`, { replace: true });
        return false;
      }
      if (next.status === "transcribing" && next.processed_seconds != null && next.duration) {
        const now = Date.now();
        if (previous.current) {
          const deltaProcessed = next.processed_seconds - previous.current.processedSeconds;
          const deltaTime = (now - previous.current.timestamp) / 1e3;
          if (deltaProcessed > 0 && deltaTime > 0) {
            const speed = deltaProcessed / deltaTime;
            const remaining = (next.duration - next.processed_seconds) / speed;
            if (remaining > 0) {
              const minutes = Math.floor(remaining / 60);
              const secs = Math.round(remaining % 60);
              setTimeLeft(`${minutes}:${secs.toString().padStart(2, "0")} restantes`);
            }
          }
        }
        previous.current = { processedSeconds: next.processed_seconds, timestamp: now };
      }
      return !["failed", "expired"].includes(next.status);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível consultar o trabalho.");
      return false;
    }
  }, [id, navigate]);
  useEffect(() => {
    let timer;
    let alive = true;
    const run = async () => {
      if (await poll() && alive) timer = window.setTimeout(run, 2e3);
    };
    void run();
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [poll]);
  const cancel = async () => {
    if (!window.confirm("Excluir arquivo e cancelar este trabalho?")) return;
    try {
      await removeJob(id);
      navigate("/");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Falha ao excluir.");
    }
  };
  return /* @__PURE__ */ jsx("div", { className: "shell py-16", children: /* @__PURE__ */ jsxs("div", { className: "mx-auto max-w-2xl rounded-2xl border border-line bg-white p-6 shadow-lift sm:p-10", children: [
    /* @__PURE__ */ jsxs("div", { className: "mb-9 flex items-start gap-4", children: [
      /* @__PURE__ */ jsx("div", { className: "rounded-xl bg-blue-50 p-3 text-cobalt", children: /* @__PURE__ */ jsx(FileAudio2, { "aria-hidden": "true" }) }),
      /* @__PURE__ */ jsxs("div", { className: "min-w-0", children: [
        /* @__PURE__ */ jsx("h1", { className: "text-2xl font-extrabold", children: "Transcrevendo seu arquivo" }),
        /* @__PURE__ */ jsx("p", { className: "mt-1 truncate text-sm text-slate-500", children: (job == null ? void 0 : job.original_filename) ?? "Carregando…" })
      ] })
    ] }),
    job ? /* @__PURE__ */ jsxs(Fragment, { children: [
      /* @__PURE__ */ jsx(
        StatusProgress,
        {
          status: job.status,
          progress: job.progress,
          processedSeconds: job.processed_seconds ?? null,
          duration: job.duration ?? null
        }
      ),
      timeLeft && /* @__PURE__ */ jsxs("p", { className: "mb-2 text-sm text-slate-500", children: [
        "Estimado: ",
        timeLeft
      ] }),
      job.status === "failed" ? /* @__PURE__ */ jsx("p", { role: "alert", className: "mt-6 rounded-lg bg-red-50 p-4 text-sm text-red-700", children: job.error_message ?? "O processamento falhou." }) : null,
      /* @__PURE__ */ jsx("p", { className: "mt-6 text-sm leading-6 text-slate-500", children: "Você pode manter esta página aberta. O status atualiza automaticamente. Arquivos longos exigem mais tempo em CPU." })
    ] }) : null,
    error ? /* @__PURE__ */ jsx("p", { role: "alert", className: "rounded-lg bg-red-50 p-4 text-red-700", children: error }) : null,
    /* @__PURE__ */ jsxs("div", { className: "mt-8 flex flex-wrap gap-3", children: [
      /* @__PURE__ */ jsxs("button", { className: "secondary-button text-red-700", onClick: cancel, children: [
        /* @__PURE__ */ jsx(Trash2, { size: 17 }),
        " Cancelar e excluir"
      ] }),
      (job == null ? void 0 : job.status) === "failed" ? /* @__PURE__ */ jsx(Link, { className: "primary-button", to: "/", children: "Tentar outro arquivo" }) : null
    ] })
  ] }) });
}
const ORIGINAL_FORMATS = ["txt", "srt", "vtt", "json"];
const REVIEWED_FORMATS = ["txt", "json"];
function time(value) {
  const hours = Math.floor(value / 3600);
  const minutes = Math.floor(value % 3600 / 60);
  const seconds = Math.floor(value % 60);
  return `${hours ? `${hours}:` : ""}${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}
function duration(value) {
  return value ? `${Math.floor(value / 60)}min ${Math.round(value % 60)}s` : "—";
}
function Segments({ segments, timestamps }) {
  return /* @__PURE__ */ jsx("div", { className: "space-y-3", children: segments.map((segment, index) => /* @__PURE__ */ jsxs("p", { className: "leading-7 text-slate-700", children: [
    timestamps ? /* @__PURE__ */ jsx("span", { className: "mr-3 inline-block min-w-14 font-mono text-xs font-semibold text-cobalt", children: time(segment.start) }) : null,
    segment.text
  ] }, `${segment.start}-${index}`)) });
}
function ResultPage() {
  var _a, _b, _c;
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const [job, setJob] = useState(null);
  const [error, setError] = useState(null);
  const [timestamps, setTimestamps] = useState(true);
  const [tab, setTab] = useState("raw");
  const [copied, setCopied] = useState(false);
  const [enhancing, setEnhancing] = useState(false);
  const [userRequestedEnhancement, setUserRequestedEnhancement] = useState(false);
  const load = useCallback(async () => {
    try {
      const value = await getJob(id);
      setJob(value);
      return value;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Falha ao carregar transcrição.");
      return null;
    }
  }, [id]);
  useEffect(() => {
    void load();
  }, [load]);
  const aiStatus = (_a = job == null ? void 0 : job.result) == null ? void 0 : _a.ai_status;
  const isAIProcessing = enhancing || aiStatus === "queued" || aiStatus === "processing";
  useEffect(() => {
    if (!isAIProcessing) return;
    const timer = window.setInterval(() => void load(), 2e3);
    return () => window.clearInterval(timer);
  }, [isAIProcessing, load]);
  useEffect(() => {
    var _a2;
    if (aiStatus === "failed" && userRequestedEnhancement) {
      setEnhancing(false);
      setUserRequestedEnhancement(false);
      setError("A IA não conseguiu concluir a revisão. Tente novamente.");
      return;
    }
    const reviewedText = ((_a2 = job == null ? void 0 : job.result) == null ? void 0 : _a2.reviewed_text) ?? null;
    if (aiStatus === "completed" && reviewedText !== null && (userRequestedEnhancement || !enhancing)) {
      setEnhancing(false);
      setUserRequestedEnhancement(false);
      setTab("reviewed");
    }
  }, [aiStatus, enhancing, userRequestedEnhancement, (_b = job == null ? void 0 : job.result) == null ? void 0 : _b.reviewed_text]);
  const shownText = useMemo(
    () => {
      var _a2, _b2;
      return tab === "reviewed" ? ((_a2 = job == null ? void 0 : job.result) == null ? void 0 : _a2.reviewed_text) ?? "" : ((_b2 = job == null ? void 0 : job.result) == null ? void 0 : _b2.raw_text) ?? "";
    },
    [job, tab]
  );
  const copy = async () => {
    await navigator.clipboard.writeText(shownText);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };
  const remove = async () => {
    if (!window.confirm("Excluir permanentemente esta transcrição?")) return;
    await removeJob(id);
    navigate("/");
  };
  const enhance = async () => {
    if (isAIProcessing) return;
    setUserRequestedEnhancement(true);
    setEnhancing(true);
    setError(null);
    try {
      await enhanceJob(id, ["review", "summary", "topics", "tasks", "decisions", "title"]);
      await load();
    } catch (cause) {
      setEnhancing(false);
      setUserRequestedEnhancement(false);
      setError(cause instanceof Error ? cause.message : "IA indisponível.");
    }
  };
  if (error && !job)
    return /* @__PURE__ */ jsx("div", { className: "shell py-16", children: /* @__PURE__ */ jsx("p", { role: "alert", className: "rounded-lg bg-red-50 p-4 text-red-700", children: error }) });
  if (!(job == null ? void 0 : job.result))
    return /* @__PURE__ */ jsx("div", { className: "shell py-16", children: /* @__PURE__ */ jsx("p", { className: "text-slate-600", children: "Carregando transcrição…" }) });
  const base = job.original_filename.replace(/\.[^.]+$/, "") || "transcricao";
  const isReviewed = tab === "reviewed";
  const downloadVersion = isReviewed ? "reviewed" : "original";
  const downloadFormats = isReviewed ? REVIEWED_FORMATS : ORIGINAL_FORMATS;
  return /* @__PURE__ */ jsxs("div", { className: "shell py-10", children: [
    /* @__PURE__ */ jsxs("div", { className: "flex flex-col justify-between gap-5 border-b border-line pb-7 md:flex-row md:items-end", children: [
      /* @__PURE__ */ jsxs("div", { children: [
        /* @__PURE__ */ jsx("p", { className: "text-sm font-semibold text-mint", children: "Transcrição concluída" }),
        /* @__PURE__ */ jsx("h1", { className: "mt-1 break-words text-3xl font-extrabold tracking-tight", children: job.result.title || job.original_filename }),
        /* @__PURE__ */ jsxs("p", { className: "mt-2 flex flex-wrap gap-4 text-sm text-slate-500", children: [
          /* @__PURE__ */ jsxs("span", { children: [
            /* @__PURE__ */ jsx(Clock3, { className: "mr-1 inline", size: 15 }),
            duration(job.duration)
          ] }),
          /* @__PURE__ */ jsxs("span", { children: [
            "Idioma: ",
            ((_c = job.result.detected_language) == null ? void 0 : _c.toUpperCase()) || "—"
          ] }),
          /* @__PURE__ */ jsxs("span", { children: [
            "Expira ",
            new Date(job.expires_at).toLocaleString("pt-BR")
          ] })
        ] })
      ] }),
      /* @__PURE__ */ jsxs("button", { onClick: remove, className: "secondary-button text-red-700", children: [
        /* @__PURE__ */ jsx(Trash2, { size: 17 }),
        " Excluir"
      ] })
    ] }),
    error ? /* @__PURE__ */ jsx("p", { role: "alert", className: "mt-5 rounded-lg bg-red-50 p-4 text-sm text-red-700", children: error }) : null,
    /* @__PURE__ */ jsxs("div", { className: "mt-7 grid gap-7 lg:grid-cols-[1fr_280px]", children: [
      /* @__PURE__ */ jsxs("section", { children: [
        /* @__PURE__ */ jsxs("div", { className: "mb-4 flex flex-wrap items-center justify-between gap-3", children: [
          /* @__PURE__ */ jsxs("div", { className: "flex rounded-lg bg-mist p-1", role: "tablist", children: [
            /* @__PURE__ */ jsx(
              "button",
              {
                className: `rounded-md px-4 py-2 text-sm font-semibold ${tab === "raw" ? "bg-white shadow-sm" : "text-slate-500"}`,
                onClick: () => setTab("raw"),
                role: "tab",
                "aria-selected": tab === "raw",
                children: "Original"
              }
            ),
            job.result.reviewed_text ? /* @__PURE__ */ jsx(
              "button",
              {
                className: `rounded-md px-4 py-2 text-sm font-semibold ${tab === "reviewed" ? "bg-white shadow-sm" : "text-slate-500"}`,
                onClick: () => setTab("reviewed"),
                role: "tab",
                "aria-selected": tab === "reviewed",
                children: "Revisada por IA"
              }
            ) : null
          ] }),
          /* @__PURE__ */ jsxs("label", { className: "flex cursor-pointer items-center gap-2 text-sm font-medium", children: [
            /* @__PURE__ */ jsx(
              "input",
              {
                type: "checkbox",
                checked: timestamps,
                onChange: (event) => setTimestamps(event.target.checked)
              }
            ),
            " ",
            "Mostrar timestamps"
          ] })
        ] }),
        tab === "reviewed" ? /* @__PURE__ */ jsxs("div", { className: "rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900", children: [
          /* @__PURE__ */ jsx("strong", { children: "Versão processada por IA." }),
          " Pode alterar nomes, números ou termos. Compare com o original."
        ] }) : null,
        /* @__PURE__ */ jsx("div", { className: "mt-4 min-h-96 rounded-xl border border-line bg-white p-5 sm:p-7", children: tab === "raw" && timestamps ? /* @__PURE__ */ jsx(Segments, { segments: job.result.segments, timestamps: true }) : /* @__PURE__ */ jsx("p", { className: "whitespace-pre-wrap leading-7 text-slate-700", children: shownText }) })
      ] }),
      /* @__PURE__ */ jsxs("aside", { className: "space-y-4", children: [
        /* @__PURE__ */ jsxs("button", { onClick: copy, className: "primary-button w-full", children: [
          copied ? /* @__PURE__ */ jsx(Check, { size: 17 }) : /* @__PURE__ */ jsx(Copy, { size: 17 }),
          copied ? "Copiado" : "Copiar texto"
        ] }),
        /* @__PURE__ */ jsxs("div", { className: "rounded-xl border border-line p-4", children: [
          /* @__PURE__ */ jsxs("h2", { className: "font-bold", children: [
            "Baixar ",
            isReviewed ? "versão revisada" : "original"
          ] }),
          /* @__PURE__ */ jsx("div", { className: "mt-3 grid grid-cols-2 gap-2", children: downloadFormats.map((format) => /* @__PURE__ */ jsxs(
            "button",
            {
              onClick: () => void downloadJob(id, format, base, downloadVersion),
              className: "secondary-button px-3",
              children: [
                /* @__PURE__ */ jsx(Download, { size: 15 }),
                " ",
                format.toUpperCase()
              ]
            },
            format
          )) }),
          isReviewed ? /* @__PURE__ */ jsx("p", { className: "mt-3 text-xs leading-5 text-slate-500", children: "SRT e VTT permanecem na versão original para preservar timestamps." }) : null
        ] }),
        /* @__PURE__ */ jsxs(
          "div",
          {
            className: `rounded-xl border p-4 transition-colors ${isAIProcessing ? "border-blue-200 bg-blue-50/60" : "border-line"}`,
            children: [
              /* @__PURE__ */ jsxs("h2", { className: "flex items-center gap-2 font-bold", children: [
                /* @__PURE__ */ jsx(Sparkles, { size: 17, className: "text-cobalt" }),
                " Melhorar com IA"
              ] }),
              /* @__PURE__ */ jsx("p", { className: "mt-2 text-xs leading-5 text-slate-500", children: "Gemini recebe somente texto. Original preservado." }),
              isAIProcessing ? /* @__PURE__ */ jsxs(
                "div",
                {
                  className: "mt-3 flex items-start gap-3 rounded-lg border border-blue-200 bg-white p-3 text-cobalt",
                  role: "status",
                  "aria-live": "polite",
                  children: [
                    /* @__PURE__ */ jsx(LoaderCircle, { className: "mt-0.5 shrink-0 animate-spin", size: 18, "aria-hidden": "true" }),
                    /* @__PURE__ */ jsxs("div", { children: [
                      /* @__PURE__ */ jsx("p", { className: "text-sm font-semibold", children: aiStatus === "queued" ? "Na fila…" : "IA revisando a transcrição" }),
                      /* @__PURE__ */ jsx("p", { className: "mt-1 text-xs leading-5 text-slate-600", children: aiStatus === "queued" ? "Aguardando processamento. Isso pode levar alguns instantes." : "Organizando o conteúdo. Isso pode levar alguns instantes." })
                    ] })
                  ]
                }
              ) : null,
              /* @__PURE__ */ jsx(
                "button",
                {
                  className: "secondary-button mt-3 w-full",
                  onClick: enhance,
                  disabled: isAIProcessing,
                  "aria-busy": isAIProcessing,
                  children: isAIProcessing ? /* @__PURE__ */ jsxs(Fragment, { children: [
                    /* @__PURE__ */ jsx(LoaderCircle, { className: "animate-spin", size: 17, "aria-hidden": "true" }),
                    " Revisando transcrição…"
                  ] }) : "Revisar e resumir"
                }
              )
            ]
          }
        )
      ] })
    ] }),
    job.result.summary ? /* @__PURE__ */ jsxs("section", { className: "mt-10 border-t border-line pt-8", children: [
      /* @__PURE__ */ jsx("h2", { className: "text-2xl font-extrabold", children: "Resumo por IA" }),
      /* @__PURE__ */ jsx("p", { className: "mt-4 max-w-4xl leading-7 text-slate-700", children: job.result.summary }),
      /* @__PURE__ */ jsx("div", { className: "mt-7 grid gap-6 md:grid-cols-3", children: [
        ["Tópicos", job.result.topics],
        ["Decisões", job.result.decisions],
        ["Tarefas", job.result.tasks]
      ].map(([title, items]) => /* @__PURE__ */ jsxs("div", { children: [
        /* @__PURE__ */ jsx("h3", { className: "font-bold", children: title }),
        /* @__PURE__ */ jsx("ul", { className: "mt-3 list-disc space-y-2 pl-5 text-sm text-slate-600", children: items == null ? void 0 : items.map((item) => /* @__PURE__ */ jsx("li", { children: item }, item)) })
      ] }, title)) })
    ] }) : null
  ] });
}
function NotFoundPage() {
  useEffect(() => {
    const robots = document.querySelector('meta[name="robots"]');
    if (robots) robots.content = "noindex";
  }, []);
  return /* @__PURE__ */ jsxs("article", { className: "prose-page shell max-w-3xl py-14", children: [
    /* @__PURE__ */ jsx("h1", { children: "Página não encontrada" }),
    /* @__PURE__ */ jsx("p", { className: "mb-8 text-sm text-slate-500", children: "Última atualização: 24 de julho de 2026" }),
    /* @__PURE__ */ jsx("p", { children: "Não encontramos a página que você está procurando." }),
    /* @__PURE__ */ jsx("p", { className: "mt-4", children: /* @__PURE__ */ jsx(Link, { to: "/", className: "primary-button", children: "Voltar para a página inicial" }) })
  ] });
}
const appRoutes = [
  {
    path: "/",
    element: /* @__PURE__ */ jsx(Layout, {}),
    children: [
      { index: true, element: /* @__PURE__ */ jsx(HomePage, {}) },
      { path: "processando/:id", element: /* @__PURE__ */ jsx(ProcessingPage, {}) },
      { path: "resultado/:id", element: /* @__PURE__ */ jsx(ResultPage, {}) },
      { path: "guias", element: /* @__PURE__ */ jsx(GuidesIndexPage, {}) },
      { path: "guias/:slug", element: /* @__PURE__ */ jsx(GuidePage, {}) },
      { path: "privacidade", element: /* @__PURE__ */ jsx(LegalPage, {}) },
      { path: "termos", element: /* @__PURE__ */ jsx(LegalPage, {}) },
      { path: "cookies", element: /* @__PURE__ */ jsx(LegalPage, {}) },
      { path: "precisao", element: /* @__PURE__ */ jsx(LegalPage, {}) },
      { path: "contato", element: /* @__PURE__ */ jsx(LegalPage, {}) },
      { path: "*", element: /* @__PURE__ */ jsx(NotFoundPage, {}) }
    ]
  }
];
const handler = createStaticHandler(appRoutes);
async function handleRequest(url) {
  const response = await handler.handleRequest(new Request(`http://localhost${url}`));
  const html = await response.text();
  return { html };
}
export {
  handleRequest as default
};
