import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { AiPanel } from "../components/AiPanel";
import { PlayerBar } from "../components/PlayerBar";
import { Format, ResultActions } from "../components/ResultActions";
import { TranscriptView } from "../components/TranscriptView";
import {
  accessLink,
  consumeTokenFromHash,
  downloadJob,
  enhanceJob,
  getJob,
  isRetryable,
  removeJob,
} from "../lib/api";
import { forgetLocalMedia, localMediaFor } from "../lib/localMedia";
import type { Job } from "../lib/types";

const ORIGINAL_FORMATS: Format[] = ["txt", "srt", "vtt", "json"];
const REVIEWED_FORMATS: Format[] = ["txt", "json"];

function durationLabel(value: number | null): string | null {
  if (!value) return null;
  const total = Math.round(value);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  if (hours) return minutes ? `${hours} h ${minutes} min` : `${hours} h`;
  if (!minutes) return `${seconds} s`;
  return seconds ? `${minutes} min ${seconds} s` : `${minutes} min`;
}

function languageLabel(code: string | null): string | null {
  if (!code) return null;
  try {
    return new Intl.DisplayNames(["pt-BR"], { type: "language" }).of(code) ?? code;
  } catch {
    return code;
  }
}

/** "hoje, 15:16", "amanhã, 15:16" ou a data completa. */
function expiryLabel(iso: string): string {
  const date = new Date(iso);
  const time = date.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  const day = new Date();
  if (date.toDateString() === day.toDateString()) return `hoje, ${time}`;
  day.setDate(day.getDate() + 1);
  if (date.toDateString() === day.toDateString()) return `amanhã, ${time}`;
  return `${date.toLocaleDateString("pt-BR")}, ${time}`;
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
  const loadedRef = useRef(false);
  const load = useCallback(async () => {
    consumeTokenFromHash(id);
    try {
      const value = await getJob(id);
      loadedRef.current = true;
      setJob(value);
      return value;
    } catch (cause) {
      // Com a transcrição já na tela, uma queda durante a consulta da IA se resolve na próxima tentativa.
      if (loadedRef.current && isRetryable(cause)) return null;
      setError(cause instanceof Error ? cause.message : "Falha ao carregar transcrição.");
      return null;
    }
  }, [id]);
  useEffect(() => {
    void load();
  }, [load]);
  // Aberta antes da hora: quem acompanha o andamento (e mostra falhas) é a tela de processamento.
  const status = job?.status;
  const hasResult = Boolean(job?.result);
  useEffect(() => {
    if (!status || hasResult) return;
    if (status !== "completed") {
      navigate(`/processando/${id}`, { replace: true });
      return;
    }
    const timer = window.setInterval(() => void load(), 2000);
    return () => window.clearInterval(timer);
  }, [status, hasResult, id, load, navigate]);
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
  const attempt = async (action: () => Promise<void>, fallback: string) => {
    setError(null);
    try {
      await action();
    } catch (cause) {
      setError(isRetryable(cause) && cause instanceof Error ? cause.message : fallback);
    }
  };
  const copy = () =>
    attempt(async () => {
      await navigator.clipboard.writeText(shownText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    }, "Não foi possível copiar. Selecione o texto e copie manualmente.");
  const remove = () => {
    if (!window.confirm("Excluir permanentemente esta transcrição?")) return;
    void attempt(async () => {
      await removeJob(id);
      forgetLocalMedia(id);
      navigate("/");
    }, "Não foi possível excluir a transcrição. Tente de novo.");
  };
  const copyAccessLink = () =>
    attempt(async () => {
      const link = accessLink(id);
      if (!link) return;
      await navigator.clipboard.writeText(link);
      setLinkCopied(true);
      window.setTimeout(() => setLinkCopied(false), 1800);
    }, "Não foi possível copiar o link.");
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
        <div className="mt-5 flex flex-wrap gap-3">
          <button
            type="button"
            className="primary-button"
            onClick={() => {
              setError(null);
              void load();
            }}
          >
            Tentar de novo
          </button>
          <Link className="secondary-button" to="/">
            Nova transcrição
          </Link>
        </div>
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
  const isVideo = localFile?.type.startsWith("video/") ?? false;
  const segments = job.result.segments;
  const title = job.result.title || job.original_filename;
  const expiry = expiryLabel(job.expires_at);
  const facts = [durationLabel(job.duration), languageLabel(job.result.detected_language)]
    .filter(Boolean)
    .join(" em ");
  const actions = (direction: "down" | "up") => (
    <ResultActions
      formats={isReviewed ? REVIEWED_FORMATS : ORIGINAL_FORMATS}
      reviewed={isReviewed}
      copied={copied}
      linkCopied={linkCopied}
      expiry={expiry}
      direction={direction}
      onCopy={() => void copy()}
      onDownload={(format) =>
        void attempt(
          () => downloadJob(id, format, base, isReviewed ? "reviewed" : "original"),
          "Não foi possível baixar o arquivo. Tente de novo.",
        )
      }
      onCopyLink={() => void copyAccessLink()}
      onRemove={remove}
    />
  );
  const player = (bars: number) =>
    media ? (
      <PlayerBar media={media} segments={segments} fallbackDuration={job.duration} bars={bars} />
    ) : null;
  return (
    <div>
      <div className="shell flex items-end justify-between gap-8 pb-6 pt-10">
        <div className="min-w-0">
          <h1 className="break-words text-3xl font-extrabold tracking-tight sm:text-4xl">{title}</h1>
          <p className="mt-2 text-sm leading-6 text-slate-600">
            {facts ? `${facts}. ` : ""}Disponível até {expiry}.
          </p>
        </div>
        <div className="hidden shrink-0 lg:block">{actions("down")}</div>
      </div>
      {mediaUrl && !isVideo ? <audio ref={setMedia} src={mediaUrl} className="hidden" /> : null}
      {mediaUrl ? (
        <div className="sticky top-0 z-30 hidden border-y border-line bg-mist py-3 lg:block">
          <div className="shell">{player(160)}</div>
        </div>
      ) : null}
      {error ? (
        <div className="shell">
          <p role="alert" className="mt-5 rounded-lg bg-red-50 p-4 text-sm text-red-700">
            {error}
          </p>
        </div>
      ) : null}
      <div className="shell grid gap-8 pt-4 lg:grid-cols-[minmax(0,1fr)_300px] lg:gap-14 lg:pt-8">
        <aside
          aria-label="Resumo por IA"
          className={`lg:sticky lg:order-2 lg:self-start lg:overflow-y-auto lg:p-1 ${mediaUrl ? "lg:top-24 lg:max-h-[calc(100vh-7rem)]" : "lg:top-6 lg:max-h-[calc(100vh-3rem)]"}`}
        >
          <AiPanel result={job.result} processing={isAIProcessing} onEnhance={() => void enhance()} />
        </aside>
        <section aria-label="Transcrição" className="min-w-0">
          {mediaUrl && isVideo ? (
            <video
              ref={setMedia}
              src={mediaUrl}
              controls
              playsInline
              className="mb-5 max-h-80 w-full rounded-lg bg-black"
            />
          ) : null}
          {job.result.reviewed_text ? (
            <div className="mb-4 inline-flex rounded-lg bg-mist p-1" role="tablist" aria-label="Versão">
              {(
                [
                  ["raw", "Original"],
                  ["reviewed", "Revisada por IA"],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  className={`min-h-11 rounded-md px-4 text-sm font-semibold ${tab === value ? "bg-white shadow-sm" : "text-slate-600"}`}
                  onClick={() => setTab(value)}
                  role="tab"
                  aria-selected={tab === value}
                >
                  {label}
                </button>
              ))}
            </div>
          ) : null}
          {isReviewed ? (
            <p className="mb-4 max-w-[72ch] text-sm leading-6 text-amber-900">
              <strong>Versão processada por IA.</strong> Pode alterar nomes, números ou termos. Compare com o
              original.
            </p>
          ) : null}
          {mediaUrl ? null : (
            <p className="mb-4 text-sm text-slate-600">
              O player só fica disponível na mesma aba em que o arquivo foi enviado.
            </p>
          )}
          <TranscriptView
            segments={!isReviewed && timestamps ? segments : null}
            text={shownText}
            media={isReviewed ? null : media}
            controls={
              isReviewed ? null : (
                <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm font-medium">
                  <input
                    type="checkbox"
                    className="h-4 w-4 accent-cobalt"
                    checked={timestamps}
                    onChange={(event) => setTimestamps(event.target.checked)}
                  />
                  Mostrar timestamps
                </label>
              )
            }
          />
        </section>
      </div>
      {/* Em telas estreitas, player e ações acompanham a rolagem no rodapé, ao alcance do polegar. */}
      <div
        role="group"
        aria-label="Ações da transcrição"
        className="sticky bottom-0 z-30 mt-8 border-t border-line bg-mist pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 lg:hidden"
      >
        <div className="shell space-y-2">
          {player(56)}
          {actions("up")}
        </div>
      </div>
    </div>
  );
}
