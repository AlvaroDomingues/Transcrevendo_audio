// Servidor estático para os testes: segue a mesma regra do nginx de produção
// (try_files $uri $uri/index.html /spa.html), o que o `vite preview` não faz.
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join, normalize } from "node:path";

const dist = join(process.cwd(), "dist");
const port = Number(process.env.PORT || 4173);
const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".xml": "application/xml",
  ".txt": "text/plain; charset=utf-8",
  ".json": "application/json",
  ".wasm": "application/wasm",
};

async function isFile(path) {
  try {
    return (await stat(path)).isFile();
  } catch {
    return false;
  }
}

createServer(async (request, response) => {
  const pathname = decodeURIComponent(new URL(request.url, "http://localhost").pathname);
  const safe = normalize(pathname).replace(/^([/\\])+/, "");
  const candidates = [join(dist, safe), join(dist, safe, "index.html"), join(dist, "spa.html")];
  for (const candidate of candidates) {
    if (candidate.startsWith(dist) && (await isFile(candidate))) {
      response.writeHead(200, { "Content-Type": types[extname(candidate)] || "application/octet-stream" });
      createReadStream(candidate).pipe(response);
      return;
    }
  }
  response.writeHead(404).end();
}).listen(port, "127.0.0.1", () => console.log(`dist em http://127.0.0.1:${port}`));
