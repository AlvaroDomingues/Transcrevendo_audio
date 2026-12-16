import { useState } from "react";
import { ChevronDown, LoaderCircle, Sparkles } from "lucide-react";
import type { Result } from "../lib/types";

interface Props {
  result: Result;
  processing: boolean;
  onEnhance: () => void;
}

/** Resumo, decisões e tarefas ao lado do texto; antes da revisão, o convite para gerá-los. */
export function AiPanel({ result, processing, onEnhance }: Props) {
  const [expanded, setExpanded] = useState(false);
  const lists = [
    { title: "Decisões", items: result.decisions },
    { title: "Tarefas", items: result.tasks },
    { title: "Tópicos", items: result.topics },
  ].filter((list) => list.items?.length);
  const hasContent = Boolean(result.summary) || lists.length > 0;

  return (
    <div>
      {hasContent ? (
        <>
          <button
            type="button"
            className="flex min-h-11 w-full items-center justify-between rounded-lg bg-mist px-4 text-left font-bold lg:hidden"
            aria-expanded={expanded}
            aria-controls="ai-content"
            onClick={() => setExpanded((value) => !value)}
          >
            Ver resumo por IA
            <ChevronDown
              size={18}
              aria-hidden="true"
              className={`transition-transform ${expanded ? "rotate-180" : ""}`}
            />
          </button>
          <div id="ai-content" className={`${expanded ? "mt-4" : "hidden"} space-y-6 lg:mt-0 lg:block`}>
            {result.summary ? (
              <section>
                <h2 className="text-lg font-bold">Resumo por IA</h2>
                <p className="mt-2 leading-7 text-slate-700">{result.summary}</p>
              </section>
            ) : null}
            {lists.map(({ title, items }) => (
              <section key={title}>
                <h2 className="text-lg font-bold">{title}</h2>
                <ul className="mt-2 list-disc space-y-1.5 pl-5 leading-6 text-slate-700">
                  {items?.map((item, index) => <li key={index}>{item}</li>)}
                </ul>
              </section>
            ))}
            <p className="text-sm leading-6 text-slate-600">
              A IA pode errar. Confira nomes e números no original.
            </p>
          </div>
        </>
      ) : (
        <>
          <h2 className="flex items-center gap-2 text-lg font-bold">
            <Sparkles size={18} className="text-cobalt" aria-hidden="true" /> Resumo e revisão por IA
          </h2>
          <p className="mt-1 text-sm leading-6 text-slate-600">
            Só o texto é enviado ao Gemini. O original não muda.
          </p>
        </>
      )}
      {processing ? (
        <div className="mt-4 flex items-start gap-3 text-cobalt" role="status" aria-live="polite">
          <LoaderCircle className="mt-0.5 shrink-0 animate-spin" size={18} aria-hidden="true" />
          <div>
            <p className="text-sm font-semibold">
              {result.ai_status === "queued" ? "Na fila…" : "IA revisando a transcrição"}
            </p>
            <p className="mt-1 text-sm text-slate-600">Isso pode levar alguns instantes.</p>
          </div>
        </div>
      ) : null}
      <button
        type="button"
        className={`secondary-button mt-4 w-full ${hasContent && !expanded ? "hidden lg:inline-flex" : ""}`}
        onClick={onEnhance}
        disabled={processing}
        aria-busy={processing}
      >
        {processing ? "Revisando transcrição…" : hasContent ? "Refazer com IA" : "Revisar e resumir"}
      </button>
    </div>
  );
}
