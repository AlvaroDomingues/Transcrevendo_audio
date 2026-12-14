import { renderToString } from "react-dom/server";
import { createStaticHandler, createStaticRouter, StaticRouterProvider } from "react-router-dom";
import { pageMeta, publicPaths } from "./lib/pageMeta";
import { structuredData } from "./lib/structuredData";
import { appRoutes } from "./routes";

export { pageMeta, publicPaths, structuredData };

/** Renderiza uma rota pública no build (usado por scripts/prerender.mjs). */
export async function render(path: string): Promise<string> {
  const handler = createStaticHandler(appRoutes);
  const context = await handler.query(new Request(`http://prerender.local${path}`));
  if (context instanceof Response) {
    throw new Error(`A rota ${path} respondeu com redirecionamento durante a pré-renderização.`);
  }
  const router = createStaticRouter(handler.dataRoutes, context);
  return renderToString(<StaticRouterProvider router={router} context={context} hydrate={false} />);
}
