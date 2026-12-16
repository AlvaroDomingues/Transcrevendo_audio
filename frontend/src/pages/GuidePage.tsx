import { ArrowRight } from "lucide-react";
import { Link, useParams } from "react-router-dom";
import { AdSlot } from "../components/AdSlot";
import { guides, guidesBySlug } from "../lib/guides";
import { publicConfig } from "../lib/publicConfig";

export function GuidesIndexPage() {
  return (
    <section className="shell py-14">
      <div className="max-w-3xl">
        <h1 className="text-4xl font-extrabold tracking-tight">Guias de transcrição e legendas</h1>
        <p className="mt-4 text-lg leading-8 text-slate-600">
          Conteúdo prático para preparar arquivos, melhorar o reconhecimento e escolher o formato de
          exportação.
        </p>
      </div>
      <div className="mt-10 grid gap-5 md:grid-cols-2">
        {guides.map((guide) => (
          <article key={guide.slug} className="rounded-xl border border-line p-6">
            <h2 className="text-xl font-bold">{guide.title}</h2>
            <p className="mt-3 text-sm leading-6 text-slate-600">{guide.description}</p>
            <Link
              className="mt-5 inline-flex items-center gap-2 font-semibold text-cobalt"
              to={`/guias/${guide.slug}`}
              aria-label={`Ler guia: ${guide.title}`}
            >
              Ler guia <ArrowRight size={17} aria-hidden="true" />
            </Link>
          </article>
        ))}
      </div>
    </section>
  );
}

export function GuidePage() {
  const { slug = "" } = useParams();
  const guide = guidesBySlug[slug];
  if (!guide) {
    return (
      <section className="shell py-14">
        <h1 className="text-3xl font-extrabold">Guia não encontrado</h1>
        <Link className="mt-5 inline-block font-semibold text-cobalt" to="/guias">
          Ver todos os guias
        </Link>
      </section>
    );
  }

  return (
    <>
      <article className="prose-page shell max-w-3xl py-14">
        <Link className="text-sm font-semibold text-cobalt" to="/guias">
          ← Todos os guias
        </Link>
        <h1>{guide.title}</h1>
        <p className="lead">{guide.description}</p>
        {guide.sections.map((section) => (
          <section key={section.heading}>
            <h2>{section.heading}</h2>
            {section.paragraphs.map((paragraph) => (
              <p key={paragraph}>{paragraph}</p>
            ))}
            {section.bullets ? (
              <ul>
                {section.bullets.map((bullet) => (
                  <li key={bullet}>{bullet}</li>
                ))}
              </ul>
            ) : null}
          </section>
        ))}
      </article>
      <AdSlot client={publicConfig.adsenseClient} slot={publicConfig.adsenseFooterSlot} />
    </>
  );
}
