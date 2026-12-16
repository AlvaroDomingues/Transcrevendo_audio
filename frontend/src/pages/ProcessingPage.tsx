import { useCallback, useEffect, useRef, useState } from "react";
import { FileAudio2, Trash2 } from "lucide-react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { StatusProgress } from "../components/StatusProgress";
import { getJob, isRetryable, removeJob } from "../lib/api";
import type { Job } from "../lib/types";

const POLL_MS = 2000;
const MAX_RETRY_MS = 15000;

type PollOutcome = "continue" | "stop" | "retry";

export function ProcessingPage() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const [job, setJob] = useState<Job | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reconnecting, setReconnecting] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [timeLeft, setTimeLeft] = useState<string | null>(null);
  const previous = useRef<{ processedSeconds: number; timestamp: number } | null>(null);
  const poll = useCallback(async (): Promise<PollOutcome> => {
    try {
      const next = await getJob(id);
      setJob(next);
      setReconnecting(false);
      if (next.status === "completed") {
        navigate(`/resultado/${id}`, { replace: true });
        return "stop";
      }
      if (next.status === "transcribing" && next.processed_seconds != null && next.duration) {
        const now = Date.now();
        if (previous.current) {
          const deltaProcessed = next.processed_seconds - previous.current.processedSeconds;
          const deltaTime = (now - previous.current.timestamp) / 1000;
          if (deltaProcessed > 0 && deltaTime > 0) {
            const speed = deltaProcessed / deltaTime;
            const remaining = (next.duration - next.processed_seconds) / speed;
            if (remaining > 0) {
              const minutes = Math.floor(remaining / 60);
              const secs = Math.round(remaining % 60);
              setTimeLeft(`${minutes}:${secs.toString().padStart(2, "0")} restantes`);
            }
          }
        }
        previous.current = { processedSeconds: next.processed_seconds, timestamp: now };
      }
      return ["failed", "expired"].includes(next.status) ? "stop" : "continue";
    } catch (cause) {
      // Queda passageira não encerra o acompanhamento: o servidor continua transcrevendo.
      if (isRetryable(cause)) {
        setReconnecting(true);
        return "retry";
      }
      setReconnecting(false);
      setError(cause instanceof Error ? cause.message : "Não foi possível consultar o trabalho.");
      return "stop";
    }
  }, [id, navigate]);
  useEffect(() => {
    let timer: number;
    let alive = true;
    let failures = 0;
    const run = async () => {
      const outcome = await poll();
      if (!alive || outcome === "stop") return;
      failures = outcome === "retry" ? failures + 1 : 0;
      timer = window.setTimeout(run, Math.min(POLL_MS * 2 ** failures, MAX_RETRY_MS));
    };
    void run();
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [poll, attempt]);
  const ended = job?.status === "failed" || job?.status === "expired";
  const title = ended
    ? job.status === "expired"
      ? "Esta transcrição expirou"
      : "Não foi possível transcrever"
    : error && !job
      ? "Transcrição indisponível"
      : "Transcrevendo seu arquivo";
  const cancel = async () => {
    const question = ended ? "Excluir este envio?" : "Excluir arquivo e cancelar este trabalho?";
    if (!window.confirm(question)) return;
    try {
      await removeJob(id);
      navigate("/");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Falha ao excluir.");
    }
  };
  return (
    <div className="shell py-16">
      <div className="mx-auto max-w-2xl rounded-2xl border border-line bg-white p-6 shadow-lift sm:p-10">
        <div className="mb-9 flex items-start gap-4">
          <div className="rounded-xl bg-blue-50 p-3 text-cobalt">
            <FileAudio2 aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h1 className="text-2xl font-extrabold">{title}</h1>
            <p className="mt-1 truncate text-sm text-slate-500">
              {job?.original_filename ?? (error ? "" : "Carregando…")}
            </p>
          </div>
        </div>
        {job && ended ? (
          <p role="alert" className="rounded-lg bg-red-50 p-4 text-sm text-red-700">
            {job.error_message ??
              (job.status === "expired"
                ? "O prazo de acesso terminou. Envie o arquivo novamente."
                : "O processamento falhou.")}
          </p>
        ) : null}
        {job && !ended ? (
          <>
            <StatusProgress
              status={job.status}
              progress={job.progress}
              processedSeconds={job.processed_seconds ?? null}
              duration={job.duration ?? null}
            />
            {timeLeft && !reconnecting ? (
              <p className="mt-2 text-sm text-slate-500">Estimado: {timeLeft}</p>
            ) : null}
            <p className="mt-6 text-sm leading-6 text-slate-500">
              Você pode manter esta página aberta. O status atualiza automaticamente. Arquivos longos exigem
              mais tempo em CPU.
            </p>
          </>
        ) : null}
        {reconnecting ? (
          <div
            role="status"
            className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-amber-50 p-4 text-sm text-amber-900"
          >
            <p>Sem conexão com o servidor. Tentando de novo automaticamente.</p>
            <button
              type="button"
              className="secondary-button"
              onClick={() => setAttempt((value) => value + 1)}
            >
              Tentar agora
            </button>
          </div>
        ) : null}
        {error ? (
          <p role="alert" className="mt-6 rounded-lg bg-red-50 p-4 text-red-700">
            {error}
          </p>
        ) : null}
        <div className="mt-8 flex flex-wrap gap-3">
          {ended || (error && !job) ? (
            <Link className="primary-button" to="/">
              Escolher outro arquivo
            </Link>
          ) : null}
          {job || !error ? (
            <button className="secondary-button text-red-700" onClick={cancel}>
              <Trash2 size={17} aria-hidden="true" /> {ended ? "Excluir envio" : "Cancelar e excluir"}
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
