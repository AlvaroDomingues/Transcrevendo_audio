// Gera o HTML estático das rotas públicas a partir das próprias páginas React.
// Roda depois de `vite build` (cliente em dist/) e `vite build --ssr` (dist-ssr/).
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const root = process.cwd();
const dist = join(root, "dist");
const { render, pageMeta, publicPaths, structuredData } = await import(
  pathToFileURL(join(root, "dist-ssr", "entry-server.js")).href
);

function escapeHtml(value) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function replaceOnce(html, pattern, replacement, label) {
  if (!pattern.test(html)) throw new Error(`Modelo dist/index.html sem ${label}.`);
  return html.replace(pattern, () => replacement);
}

const template = await readFile(join(dist, "index.html"), "utf-8");
// Casca sem conteúdo para as rotas que só existem no navegador (/processando, /resultado, 404).
await copyFile(join(dist, "index.html"), join(dist, "spa.html"));

for (const path of publicPaths) {
  const meta = pageMeta(path);
  const body = await render(path);
  let html = template;
  html = replaceOnce(html, /<title>[^<]*<\/title>/, `<title>${escapeHtml(meta.title)}</title>`, "<title>");
  html = replaceOnce(
    html,
    /<meta name="description" content="[^"]*" \/>/,
    `<meta name="description" content="${escapeHtml(meta.description)}" />\n    <meta name="robots" content="index,follow" />`,
    "description",
  );
  html = replaceOnce(
    html,
    /<meta property="og:title" content="[^"]*" \/>/,
    `<meta property="og:title" content="${escapeHtml(meta.title)}" />`,
    "og:title",
  );
  html = replaceOnce(
    html,
    /<meta property="og:description" content="[^"]*" \/>/,
    `<meta property="og:description" content="${escapeHtml(meta.description)}" />`,
    "og:description",
  );
  html = replaceOnce(
    html,
    /<meta property="og:url" content="[^"]*" \/>/,
    `<meta property="og:url" content="${escapeHtml(meta.canonical)}" />`,
    "og:url",
  );
  html = replaceOnce(
    html,
    /<link rel="canonical" href="[^"]*" \/>/,
    `<link rel="canonical" href="${escapeHtml(meta.canonical)}" />`,
    "canonical",
  );
  if (path === "/") {
    // Bloco de dados (não executável): a CSP não se aplica a ele.
    html = html.replace(
      "</head>",
      `  <script type="application/ld+json">${structuredData()}</script>\n  </head>`,
    );
  }
  html = replaceOnce(
    html,
    /<div id="root"><\/div>/,
    `<div id="root" data-prerendered="${escapeHtml(path)}">${body}</div>`,
    "#root",
  );

  const dir = path === "/" ? dist : join(dist, path.slice(1));
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, "index.html"), html);
  console.log(`Pré-renderizado: ${path} (${body.length} caracteres de conteúdo)`);
}
console.log("Pré-renderização concluída.");
