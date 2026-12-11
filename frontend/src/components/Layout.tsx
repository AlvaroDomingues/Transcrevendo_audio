import { useEffect } from "react";
import { FileAudio2 } from "lucide-react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import { guidesBySlug } from "../lib/guides";
import { publicConfig } from "../lib/publicConfig";

const navClass = ({ isActive }: { isActive: boolean }) =>
  `text-sm font-semibold transition hover:text-cobalt ${isActive ? "text-cobalt" : "text-slate-600"}`;

const legalTitles: Record<string, string> = {
  "/privacidade": "Política de privacidade",
  "/termos": "Termos de uso",
  "/cookies": "Política de cookies",
  "/precisao": "Aviso sobre precisão",
  "/contato": "Contato",
};

function RouteMetadata() {
  const { pathname } = useLocation();
  useEffect(() => {
    const guide = pathname.startsWith("/guias/") ? guidesBySlug[pathname.split("/").pop() || ""] : null;
    const privatePage = pathname.startsWith("/processando/") || pathname.startsWith("/resultado/");
    const pageTitle =
      guide?.title ||
      legalTitles[pathname] ||
      (pathname === "/guias" ? "Guias de transcrição e legendas" : "");
    const description =
      guide?.description ||
      "Transcreva áudio e vídeo em texto, sem cadastro. Exporte em TXT, SRT, VTT ou JSON.";
    const url = `${publicConfig.publicUrl}${pathname}`;

    document.title = pageTitle
      ? `${pageTitle} | Transcreve`
      : "Transcreve — Transcrição de áudio e vídeo sem cadastro";
    document.querySelector<HTMLMetaElement>('meta[name="description"]')?.setAttribute("content", description);
    document.querySelector<HTMLMetaElement>('meta[property="og:url"]')?.setAttribute("content", url);
    document
      .querySelector<HTMLMetaElement>('meta[property="og:title"]')
      ?.setAttribute("content", document.title);
    document
      .querySelector<HTMLMetaElement>('meta[property="og:description"]')
      ?.setAttribute("content", description);

    let canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!canonical) {
      canonical = document.createElement("link");
      canonical.rel = "canonical";
      document.head.append(canonical);
    }
    canonical.href = url;

    let robots = document.querySelector<HTMLMetaElement>('meta[name="robots"]');
    if (!robots) {
      robots = document.createElement("meta");
      robots.name = "robots";
      document.head.append(robots);
    }
    robots.content = privatePage ? "noindex,nofollow" : "index,follow";
  }, [pathname]);
  return null;
}

export function Layout() {
  return (
    <div className="flex min-h-screen flex-col bg-white">
      <RouteMetadata />
      <header className="border-b border-line bg-white">
        <div className="shell flex h-16 items-center justify-between">
          <Link
            to="/"
            className="flex items-center gap-2 text-xl font-extrabold tracking-tight text-cobalt"
            aria-label="Transcreve — início"
          >
            <FileAudio2 aria-hidden="true" size={25} strokeWidth={2.4} /> Transcreve
          </Link>
          <nav aria-label="Navegação principal" className="hidden items-center gap-7 sm:flex">
            <a href="/#como-funciona" className="text-sm font-semibold text-slate-600 hover:text-cobalt">
              Como funciona
            </a>
            <NavLink className={navClass} to="/guias">
              Guias
            </NavLink>
            <NavLink className={navClass} to="/privacidade">
              Privacidade
            </NavLink>
            <a href="/#faq" className="text-sm font-semibold text-slate-600 hover:text-cobalt">
              FAQ
            </a>
          </nav>
        </div>
      </header>
      <main className="flex-1">
        <Outlet />
      </main>
      <footer className="mt-20 border-t border-line py-10">
        <div className="shell grid gap-8 sm:grid-cols-[1fr_auto] sm:items-end">
          <div>
            <Link to="/" className="text-lg font-extrabold text-cobalt">
              Transcreve
            </Link>
            <p className="mt-1 text-sm text-slate-500">Seu áudio vira texto. Simples assim.</p>
          </div>
          <nav
            aria-label="Links institucionais"
            className="flex flex-wrap gap-x-5 gap-y-3 text-sm font-medium text-slate-600"
          >
            <Link to="/privacidade">Privacidade</Link>
            <Link to="/termos">Termos</Link>
            <Link to="/cookies">Cookies</Link>
            <Link to="/precisao">Precisão</Link>
            <Link to="/contato">Contato</Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
