import { defineConfig, loadEnv, Plugin } from "vite";
import react from "@vitejs/plugin-react";

const guidePaths = [
  "/guias",
  "/guias/transcrever-audio",
  "/guias/video-para-legenda",
  "/guias/txt-srt-vtt",
  "/guias/melhorar-transcricao",
  "/guias/limites-reconhecimento-voz",
  "/guias/formatos-suportados",
];

function escapeXml(value: string) {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

function siteMetadata(env: Record<string, string>): Plugin {
  const publicUrl = (env.VITE_PUBLIC_URL || "http://localhost:3000").replace(/\/+$/, "");
  const adsenseClient = /^ca-pub-\d+$/.test(env.VITE_ADSENSE_CLIENT || "")
    ? env.VITE_ADSENSE_CLIENT
    : "";
  const routes = [
    "/",
    "/privacidade",
    "/termos",
    "/cookies",
    "/precisao",
    "/contato",
    ...guidePaths,
  ];

  return {
    name: "site-metadata",
    transformIndexHtml(html) {
      const transformed = html.replaceAll("__PUBLIC_URL__", publicUrl);
      if (!adsenseClient) return transformed;
      return {
        html: transformed,
        tags: [
          {
            tag: "script",
            attrs: {
              async: true,
              crossorigin: "anonymous",
              src: `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${adsenseClient}`,
            },
            injectTo: "head",
          },
        ],
      };
    },
    generateBundle() {
      const sitemap = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
        ...routes.map(
          (route) =>
            `  <url><loc>${escapeXml(`${publicUrl}${route}`)}</loc>${route === "/" ? "<priority>1.0</priority>" : ""}</url>`,
        ),
        "</urlset>",
        "",
      ].join("\n");
      this.emitFile({ type: "asset", fileName: "sitemap.xml", source: sitemap });
      this.emitFile({
        type: "asset",
        fileName: "robots.txt",
        source: [
          "User-agent: *",
          "Allow: /",
          "Disallow: /processando/",
          "Disallow: /resultado/",
          `Sitemap: ${publicUrl}/sitemap.xml`,
          "",
        ].join("\n"),
      });
      if (adsenseClient) {
        this.emitFile({
          type: "asset",
          fileName: "ads.txt",
          source: `google.com, ${adsenseClient.replace("ca-", "")}, DIRECT, f08c47fec0942fa0\n`,
        });
      }
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  return {
    plugins: [react(), siteMetadata(env)],
    server: {
      port: 3000,
      proxy: { "/api": { target: "http://backend:8000", changeOrigin: true } },
    },
  };
});
