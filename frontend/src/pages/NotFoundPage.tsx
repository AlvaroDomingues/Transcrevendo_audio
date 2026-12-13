import { useEffect } from "react";
import { Link } from "react-router-dom";

export function NotFoundPage() {
  useEffect(() => {
    const robots = document.querySelector<HTMLMetaElement>('meta[name="robots"]');
    if (robots) robots.content = "noindex";
  }, []);
  return (
    <article className="prose-page shell max-w-3xl py-14">
      <h1>Página não encontrada</h1>
      <p className="mb-8 text-sm text-slate-500">Última atualização: 24 de julho de 2026</p>
      <p>Não encontramos a página que você está procurando.</p>
      <p className="mt-4">
        <Link to="/" className="primary-button">
          Voltar para a página inicial
        </Link>
      </p>
    </article>
  );
}
