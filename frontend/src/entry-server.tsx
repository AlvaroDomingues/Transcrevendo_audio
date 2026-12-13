import { createStaticHandler } from "react-router-dom";
import { appRoutes } from "./routes";

const handler = (createStaticHandler(appRoutes) as any);

export default async function handleRequest(url: string) {
  const response = await handler.handleRequest(new Request(`http://localhost${url}`));
  const html = await response.text();
  return { html };
}
