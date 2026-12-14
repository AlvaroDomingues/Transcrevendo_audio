import { useCallback, useEffect, useMemo, useState } from "react";
import { Check, Clock3, Copy, Download, Link2, LoaderCircle, Sparkles, Trash2 } from "lucide-react";
import { useNavigate, useParams } from "react-router-dom";
import { TranscriptView } from "../components/TranscriptView";
import { accessLink, consumeTokenFromHash, downloadJob, enhanceJob, getJob, removeJob } from "../lib/api";
import { forgetLocalMedia, localMediaFor } from "../lib/localMedia";
import type { Job } from "../lib/types";

const ORIGINAL_FORMATS = ["txt", "srt", "vtt", "json"] as const;
const REVIEWED_FORMATS = ["txt", "json"] as const;

function duration(value: number | null): string {
  return value ? `${Math.floor(value / 60)}min ${Math.round(value % 60)}s` : "—";
}

export function ResultPage() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const [job, setJob] = useState<Job | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [timestamps, setTimestamps] = useState(true);
  const [tab, setTab] = useState<"raw" | "reviewed">("raw");
  const [copied, setCopied] = useState(false);
  const [enhancing, setEnhancing] = useState(false);
  const [userRequestedEnhancement, setUserRequestedEnhancement] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);
  const [media, setMedia] = useState<HTMLMediaElement | null>(null);
  const localFile = useMemo(() => localMediaFor(id), [id]);
  const mediaUrl = useMemo(() => (localFile ? URL.createObjectURL(localFile) : null), [localFile]);
  useEffect(() => () => void (mediaUrl && URL.revokeObjectURL(mediaUrl)), [mediaUrl]);
  const load = useCallback(async () => {
    consumeTokenFromHash(id);
    try {
      const value = await getJob(id);
      setJob(value);
      return value;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Falha ao carregar transcrição.");
      return null;
    }
  }, [id]);
  useEffect(() => {
    void load();
  }, [load]);
  const aiStatus = job?.result?.ai_status;
  const isAIProcessing = enhancing || aiStatus === "queued" || aiStatus === "processing";
  useEffect(() => {
    if (!isAIProcessing) return;
    const timer = window.setInterval(() => void load(), 2000);
    return () => window.clearInterval(timer);
  }, [isAIProcessing, load]);
  useEffect(() => {
    if (aiStatus === "failed" && userRequestedEnhancement) {
      setEnhancing(false);
      setUserRequestedEnhancement(false);
      setError("A IA não conseguiu concluir a revisão. Tente novamente.");
      return;
    }
    const reviewedText = job?.result?.reviewed_text ?? null;
    if (aiStatus === "completed" && reviewedText !== null && (userRequestedEnhancement || !enhancing)) {
      setEnhancing(false);
      setUserRequestedEnhancement(false);
      setTab("reviewed");
    }
  }, [aiStatus, enhancing, userRequestedEnhancement, job?.result?.reviewed_text]);
  const shownText = useMemo(
    () => (tab === "reviewed" ? (job?.result?.reviewed_text ?? "") : (job?.result?.raw_text ?? "")),
    [job, tab],
  );
  const copy = async () => {
    await navigator.clipboard.writeText(shownText);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };
  const remove = async () => {
    if (!window.confirm("Excluir permanentemente esta transcrição?")) return;
    await removeJob(id);
    forgetLocalMedia(id);
    navigate("/");
  };
  const copyAccessLink = async () => {
    const link = accessLink(id);
    if (!link) return;
    await navigator.clipboard.writeText(link);
    setLinkCopied(true);
    window.setTimeout(() => setLinkCopied(false), 1800);
  };
  const enhance = async () => {
    if (isAIProcessing) return;
    setUserRequestedEnhancement(true);
    setEnhancing(true);
    setError(null);
    try {
      await enhanceJob(id, ["review", "summary", "topics", "tasks", "decisions", "title"]);
      await load();
    } catch (cause) {
      setEnhancing(false);
      setUserRequestedEnhancement(false);
      setError(cause instanceof Error ? cause.message : "IA indisponível.");
    }
  };
  if (error && !job)
    return (
      <div className="shell py-16">
        <p role="alert" className="rounded-lg bg-red-50 p-4 text-red-700">
          {error}
        </p>
      </div>
    );
  if (!job?.result)
    return (
      <div className="shell py-16">
        <p className="text-slate-600">Carregando transcrição…</p>
      </div>
    );
  const base = job.original_filename.replace(/\.[^.]+$/, "") || "transcricao";
  const isReviewed = tab === "reviewed";
  const downloadVersion = isReviewed ? "reviewed" : "original";
  const downloadFormats = isReviewed ? REVIEWED_FORMATS : ORIGINAL_FORMATS;
  return (
    <div className="shell py-10">
      <div className="flex flex-col justify-between gap-5 border-b border-line pb-7 md:flex-row md:items-end">
        <div>
          <p className="text-sm font-semibold text-mint">Transcrição concluída</p>
          <h1 className="mt-1 break-words text-3xl font-extrabold tracking-tight">
            {job.result.title || job.original_filename}
          </h1>
          <p className="mt-2 flex flex-wrap gap-4 text-sm text-slate-500">
            <span>
              <Clock3 className="mr-1 inline" size={15} />
              {duration(job.duration)}
            </span>
            <span>Idioma: {job.result.detected_language?.toUpperCase() || "—"}</span>
            <span>Expira {new Date(job.expires_at).toLocaleString("pt-BR")}</span>
          </p>
        </div>
        <button onClick={remove} className="secondary-button text-red-700">
          <Trash2 size={17} /> Excluir
        </button>
      </div>
      {error ? (
        <p role="alert" className="mt-5 rounded-lg bg-red-50 p-4 text-sm text-red-700">
          {error}
        </p>
      ) : null}
      <div className="mt-7 grid gap-7 lg:grid-cols-[1fr_280px]">
        <section>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex rounded-lg bg-mist p-1" role="tablist">
              <button
                className={`rounded-md px-4 py-2 text-sm font-semibold ${tab === "raw" ? "bg-white shadow-sm" : "text-slate-500"}`}
                onClick={() => setTab("raw")}
                role="tab"
                aria-selected={tab === "raw"}
              >
                Original
              </button>
              {job.result.reviewed_text ? (
                <button
                  className={`rounded-md px-4 py-2 text-sm font-semibold ${tab === "reviewed" ? "bg-white shadow-sm" : "text-slate-500"}`}
                  onClick={() => setTab("reviewed")}
                  role="tab"
                  aria-selected={tab === "reviewed"}
                >
                  Revisada por IA
                </button>
              ) : null}
            </div>
            <label className="flex cursor-pointer items-center gap-2 text-sm font-medium">
              <input
                type="checkbox"
                checked={timestamps}
                onChange={(event) => setTimestamps(event.target.checked)}
              />{" "}
              Mostrar timestamps
            </label>
          </div>
          {tab === "reviewed" ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
              <strong>Versão processada por IA.</strong> Pode alterar nomes, números ou termos. Compare com o
              original.
            </div>
          ) : null}
          {mediaUrl ? (
            <div className="mt-4">
              {localFile?.type.startsWith("video/") ? (
                <video
                  ref={setMedia}
                  src={mediaUrl}
                  controls
                  playsInline
                  className="max-h-80 w-full rounded-xl bg-black"
                />
              ) : (
                <audio ref={setMedia} src={mediaUrl} controls className="w-full" />
              )}
            </div>
          ) : (
            <p className="mt-4 text-xs text-slate-500">
              O player só fica disponível na mesma aba em que o arquivo foi enviado.
            </p>
          )}
          <div className="mt-4">
            <TranscriptView
              segments={tab === "raw" && timestamps ? job.result.segments : null}
              text={shownText}
              media={tab === "raw" ? media : null}
            />
          </div>
        </section>
        <aside className="space-y-4">
          <button onClick={copy} className="primary-button w-full">
            {copied ? <Check size={17} /> : <Copy size={17} />}
            {copied ? "Copiado" : "Copiar texto"}
          </button>
          <div className="rounded-xl border border-line p-4">
            <button onClick={copyAccessLink} className="secondary-button w-full">
              {linkCopied ? <Check size={17} /> : <Link2 size={17} />}
              {linkCopied ? "Link copiado" : "Copiar link de acesso"}
            </button>
            <p className="mt-2 text-xs leading-5 text-slate-500">
              Quem tiver este link pode ver e excluir a transcrição até{" "}
              {new Date(job.expires_at).toLocaleString("pt-BR")}.
            </p>
          </div>
          <div className="rounded-xl border border-line p-4">
            <h2 className="font-bold">Baixar {isReviewed ? "versão revisada" : "original"}</h2>
            <div className="mt-3 grid grid-cols-2 gap-2">
              {downloadFormats.map((format) => (
                <button
                  key={format}
                  onClick={() => void downloadJob(id, format, base, downloadVersion)}
                  className="secondary-button px-3"
                >
                  <Download size={15} /> {format.toUpperCase()}
                </button>
              ))}
            </div>
            {isReviewed ? (
              <p className="mt-3 text-xs leading-5 text-slate-500">
                SRT e VTT permanecem na versão original para preservar timestamps.
              </p>
            ) : null}
          </div>
          <div
            className={`rounded-xl border p-4 transition-colors ${isAIProcessing ? "border-blue-200 bg-blue-50/60" : "border-line"}`}
          >
            <h2 className="flex items-center gap-2 font-bold">
              <Sparkles size={17} className="text-cobalt" /> Melhorar com IA
            </h2>
            <p className="mt-2 text-xs leading-5 text-slate-500">
              Gemini recebe somente texto. Original preservado.
            </p>
            {isAIProcessing ? (
              <div
                className="mt-3 flex items-start gap-3 rounded-lg border border-blue-200 bg-white p-3 text-cobalt"
                role="status"
                aria-live="polite"
              >
                <LoaderCircle className="mt-0.5 shrink-0 animate-spin" size={18} aria-hidden="true" />
                <div>
                  <p className="text-sm font-semibold">
                    {aiStatus === "queued" ? "Na fila…" : "IA revisando a transcrição"}
                  </p>
                  <p className="mt-1 text-xs leading-5 text-slate-600">
                    {aiStatus === "queued"
                      ? "Aguardando processamento. Isso pode levar alguns instantes."
                      : "Organizando o conteúdo. Isso pode levar alguns instantes."}
                  </p>
                </div>
              </div>
            ) : null}
            <button
              className="secondary-button mt-3 w-full"
              onClick={enhance}
              disabled={isAIProcessing}
              aria-busy={isAIProcessing}
            >
              {isAIProcessing ? (
                <>
                  <LoaderCircle className="animate-spin" size={17} aria-hidden="true" /> Revisando
                  transcrição…
                </>
              ) : (
                "Revisar e resumir"
              )}
            </button>
          </div>
        </aside>
      </div>
      {job.result.summary ? (
        <section className="mt-10 border-t border-line pt-8">
          <h2 className="text-2xl font-extrabold">Resumo por IA</h2>
          <p className="mt-4 max-w-4xl leading-7 text-slate-700">{job.result.summary}</p>
          <div className="mt-7 grid gap-6 md:grid-cols-3">
            {[
              ["Tópicos", job.result.topics],
              ["Decisões", job.result.decisions],
              ["Tarefas", job.result.tasks],
            ].map(([title, items]) => (
              <div key={title as string}>
                <h3 className="font-bold">{title as string}</h3>
                <ul className="mt-3 list-disc space-y-2 pl-5 text-sm text-slate-600">
                  {(items as string[] | null)?.map((item) => <li key={item}>{item}</li>)}
                </ul>
              </div>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}
