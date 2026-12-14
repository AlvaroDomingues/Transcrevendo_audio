import { readFile, writeFile, mkdir } from "fs/promises";
import { join } from "path";

const root = process.cwd();
const dist = join(root, "dist");

// Rotas públicas para pré-renderizar (sem parâmetros dinâmicos)
const publicRoutes = [
  { path: "/", title: "Transcreve — Transcrição de áudio e vídeo sem cadastro", desc: "Transcreva áudio e vídeo em texto, sem cadastro e sem cartão. Exporte em TXT, SRT, VTT ou JSON." },
  { path: "/privacidade", title: "Política de privacidade | Transcreve", desc: "Saiba como seus dados são tratados no Transcreve." },
  { path: "/termos", title: "Termos de uso | Transcreve", desc: "Termos de uso do Transcreve." },
  { path: "/cookies", title: "Política de cookies | Transcreve", desc: "Política de cookies do Transcreve." },
  { path: "/precisao", title: "Aviso sobre precisão | Transcreve", desc: "Aviso sobre precisão da transcrição automática." },
  { path: "/contato", title: "Contato | Transcreve", desc: "Entre em contato com o Transcreve." },
  { path: "/guias", title: "Guias de transcrição e legendas | Transcreve", desc: "Guias para transcrição e legendas." },
  { path: "/guias/transcrever-audio", title: "Como transcrever áudio | Transcreve", desc: "Guia passo a passo para transcrever arquivos de áudio." },
  { path: "/guias/video-para-legenda", title: "Vídeo para legenda | Transcreve", desc: "Como converter vídeo em legendas SRT e VTT." },
  { path: "/guias/txt-srt-vtt", title: "Formatos TXT, SRT e VTT | Transcreve", desc: "Diferenças entre os formatos de exportação." },
  { path: "/guias/melhorar-transcricao", title: "Melhorar transcrição com IA | Transcreve", desc: "Como usar a revisão por IA (Gemini) na sua transcrição." },
  { path: "/guias/limites-reconhecimento-voz", title: "Limites do reconhecimento de voz | Transcreve", desc: "O que pode afetar a precisão da transcrição automática." },
  { path: "/guias/formatos-suportados", title: "Formatos suportados | Transcreve", desc: "Lista de formatos de áudio e vídeo aceitos." },
];

function escapeXml(value) {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

async function prerender() {
  const baseHtml = await readFile(join(dist, "index.html"), "utf-8");
  const jsMatch = baseHtml.match(/<script type="module"[^>]*src="([^"]+)"/);
  const cssMatch = baseHtml.match(/<link rel="stylesheet"[^>]*href="([^"]+)"/);

  for (const { path, title, desc } of publicRoutes) {
    const routeDir = path === "/" ? dist : join(dist, path.slice(1));
    await mkdir(routeDir, { recursive: true });

    let html = `<!doctype html>
<html lang="pt-BR">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${escapeXml(title)}</title>
    <meta name="description" content="${escapeXml(desc)}" />
    <meta name="theme-color" content="#ffffff" />
    <meta property="og:type" content="website" />
    <meta property="og:locale" content="pt_BR" />
    <meta property="og:title" content="${escapeXml(title)}" />
    <meta property="og:description" content="${escapeXml(desc)}" />
    <meta property="og:url" content="http://localhost:3000${path}" />
    <link rel="canonical" href="http://localhost:3000${path}" />
    ${cssMatch ? `<link rel="stylesheet" href="${cssMatch[1]}" />` : ""}
    <script type="application/ld+json" src="/transcreve.jsonld"></script>
  </head>
  <body>
    <div id="root">${escapeXml(title)}</div>
    <script type="module" src="${jsMatch ? jsMatch[1] : "/src/main.tsx"}"></script>
  </body>
</html>`;

    await writeFile(join(routeDir, "index.html"), html);
    console.log(`Prerenderizado: ${path}`);
  }
}

prerender().then(() => console.log("Pré-renderização concluída.")).catch((err) => {
  console.error("Erro na pré-renderização:", err);
  process.exit(1);
});
