import { guides, guidesBySlug } from "./guides";
import { publicConfig } from "./publicConfig";

export const siteName = "Transcreve";
const homeTitle = "Transcreve — Transcrição de áudio e vídeo sem cadastro";
const homeDescription =
  "Transcreva áudio e vídeo em texto, sem cadastro e sem cartão. Exporte em TXT, SRT, VTT ou JSON.";

export const legalPages: Record<string, { title: string; description: string }> = {
  privacidade: {
    title: "Política de privacidade",
    description: "Quais dados o Transcreve coleta, por quanto tempo ficam guardados e como apagá-los.",
  },
  termos: {
    title: "Termos de uso",
    description: "Regras de uso do Transcreve, responsabilidades e limites do serviço gratuito.",
  },
  cookies: {
    title: "Política de cookies",
    description: "Quais cookies e armazenamentos locais o Transcreve usa e como controlá-los.",
  },
  precisao: {
    title: "Aviso sobre precisão",
    description: "Por que a transcrição automática pode errar e como revisar o texto antes de usar.",
  },
  contato: {
    title: "Contato",
    description: "Como falar com o responsável pelo Transcreve.",
  },
};

export const guidesIndexMeta = {
  title: "Guias de transcrição e legendas",
  description: "Guias práticos para transcrever áudio, gerar legendas e escolher o formato de exportação.",
};

export interface PageMeta {
  title: string;
  description: string;
  canonical: string;
  indexable: boolean;
}

/** Rotas públicas, sem parâmetros, que são pré-renderizadas e entram no sitemap. */
export const publicPaths = [
  "/",
  ...Object.keys(legalPages).map((page) => `/${page}`),
  "/guias",
  ...guides.map((guide) => `/guias/${guide.slug}`),
];

export function pageMeta(pathname: string): PageMeta {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  const canonical = `${publicConfig.publicUrl}${path === "/" ? "/" : path}`;
  const make = (title: string, description: string, indexable = true): PageMeta => ({
    title: `${title} | ${siteName}`,
    description,
    canonical,
    indexable,
  });

  if (path === "/") return { title: homeTitle, description: homeDescription, canonical, indexable: true };
  if (path === "/guias") return make(guidesIndexMeta.title, guidesIndexMeta.description);
  if (path.startsWith("/guias/")) {
    const guide = guidesBySlug[path.slice("/guias/".length)];
    if (guide) return make(guide.title, guide.description);
  }
  const legal = legalPages[path.slice(1)];
  if (legal) return make(legal.title, legal.description);
  if (path.startsWith("/processando/")) return make("Processando", homeDescription, false);
  if (path.startsWith("/resultado/")) return make("Resultado", homeDescription, false);
  return make("Página não encontrada", homeDescription, false);
}
