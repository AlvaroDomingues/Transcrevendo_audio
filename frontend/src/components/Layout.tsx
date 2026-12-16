import { useEffect, useRef, useState } from "react";
import { FileAudio2, Menu, X } from "lucide-react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import { pageMeta } from "../lib/pageMeta";

const navClass = ({ isActive }: { isActive: boolean }) =>
  `text-sm font-semibold transition hover:text-cobalt ${isActive ? "text-cobalt" : "text-slate-600"}`;

function setMeta(selector: string, attribute: string, value: string) {
  let element = document.head.querySelector<HTMLElement>(selector);
  if (!element) {
    const match = /^(meta|link)\[(\w+(?::\w+)?)="([^"]+)"\]$/.exec(selector);
    if (!match) return;
    element = document.createElement(match[1]);
    element.setAttribute(match[2], match[3]);
    document.head.append(element);
  }
  element.setAttribute(attribute, value);
}

/** Mantém título, descrição, canonical e robots iguais aos da página pré-renderizada. */
function RouteMetadata() {
  const { pathname } = useLocation();
  useEffect(() => {
    const meta = pageMeta(pathname);
    document.title = meta.title;
    setMeta('meta[name="description"]', "content", meta.description);
    setMeta('meta[property="og:title"]', "content", meta.title);
    setMeta('meta[property="og:description"]', "content", meta.description);
    setMeta('meta[property="og:url"]', "content", meta.canonical);
    setMeta('link[rel="canonical"]', "href", meta.canonical);
    setMeta('meta[name="robots"]', "content", meta.indexable ? "index,follow" : "noindex,nofollow");
  }, [pathname]);
  return null;
}

export function Layout() {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const { pathname } = useLocation();

  // Fecha o menu ao trocar de rota
  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);

  // Fecha com Esc e clique fora
  useEffect(() => {
    if (!menuOpen) return;
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    const handleClick = (event: MouseEvent) => {
      // Cliques no botão ou dentro do menu não contam como "fora": senão o menu some antes do link navegar.
      const target = event.target as Node;
      if (menuButtonRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      setMenuOpen(false);
    };
    document.addEventListener("keydown", handleKey);
    document.addEventListener("mousedown", handleClick);
    return () => {
      document.removeEventListener("keydown", handleKey);
      document.removeEventListener("mousedown", handleClick);
    };
  }, [menuOpen]);

  const navLinks = (
    <>
      <a
        href="/#como-funciona"
        className="block py-2 text-sm font-semibold text-slate-600 hover:text-cobalt"
        onClick={() => setMenuOpen(false)}
      >
        Como funciona
      </a>
      <NavLink
        className={({ isActive }) =>
          `block py-2 text-sm font-semibold transition ${isActive ? "text-cobalt" : "text-slate-600"}`
        }
        to="/guias"
        onClick={() => setMenuOpen(false)}
      >
        Guias
      </NavLink>
      <NavLink
        className={({ isActive }) =>
          `block py-2 text-sm font-semibold transition ${isActive ? "text-cobalt" : "text-slate-600"}`
        }
        to="/privacidade"
        onClick={() => setMenuOpen(false)}
      >
        Privacidade
      </NavLink>
      <a
        href="/#faq"
        className="block py-2 text-sm font-semibold text-slate-600 hover:text-cobalt"
        onClick={() => setMenuOpen(false)}
      >
        FAQ
      </a>
    </>
  );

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
          <button
            ref={menuButtonRef}
            className="sm:hidden inline-flex h-11 w-11 items-center justify-center rounded-lg border border-line bg-white text-slate-600 hover:bg-blue-50"
            aria-label={menuOpen ? "Fechar menu" : "Abrir menu"}
            aria-expanded={menuOpen}
            aria-controls="mobile-menu"
            onClick={() =>
              setMenuOpen((prev) => {
                const next = !prev;
                if (next) menuButtonRef.current?.focus();
                return next;
              })
            }
          >
            {menuOpen ? <X size={20} aria-hidden="true" /> : <Menu size={20} aria-hidden="true" />}
          </button>
        </div>
        {menuOpen && (
          <div
            ref={menuRef}
            id="mobile-menu"
            className="sm:hidden border-b border-line bg-white"
            role="navigation"
            aria-label="Menu mobile"
          >
            <div className="shell px-4 py-4 space-y-1">{navLinks}</div>
          </div>
        )}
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
