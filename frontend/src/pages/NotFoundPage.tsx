import { Link } from "react-router-dom";

export function NotFoundPage() {
  return (
    <article className="prose-page shell max-w-3xl py-14">
      <h1>Página não encontrada</h1>
      <p>Não encontramos a página que você está procurando.</p>
      <p className="mt-4">
        <Link to="/" className="primary-button">
          Voltar para a página inicial
        </Link>
      </p>
    </article>
  );
}
