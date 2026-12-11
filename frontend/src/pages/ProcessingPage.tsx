import { useCallback, useEffect, useRef, useState } from "react";
import { FileAudio2, Trash2 } from "lucide-react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { StatusProgress } from "../components/StatusProgress";
import { getJob, removeJob } from "../lib/api";
import type { Job } from "../lib/types";

export function ProcessingPage() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const [job, setJob] = useState<Job | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [timeLeft, setTimeLeft] = useState<string | null>(null);
  const previous = useRef<{ processedSeconds: number; timestamp: number } | null>(null);
  const poll = useCallback(async () => {
    try {
      const next = await getJob(id);
      setJob(next);
      if (next.status === "completed") {
        navigate(`/resultado/${id}`, { replace: true });
        return false;
      }
      if (
        next.status === "transcribing" &&
        next.processed_seconds != null &&
        next.duration
      ) {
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
      return !["failed", "expired"].includes(next.status);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível consultar o trabalho.");
      return false;
    }
  }, [id, navigate]);
  useEffect(() => {
    let timer: number;
    let alive = true;
    const run = async () => {
      if ((await poll()) && alive) timer = window.setTimeout(run, 2000);
    };
    void run();
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [poll]);
  const cancel = async () => {
    if (!window.confirm("Excluir arquivo e cancelar este trabalho?")) return;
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
            <h1 className="text-2xl font-extrabold">Transcrevendo seu arquivo</h1>
            <p className="mt-1 truncate text-sm text-slate-500">{job?.original_filename ?? "Carregando…"}</p>
          </div>
        </div>
        {job ? (
          <>
            <StatusProgress
              status={job.status}
              progress={job.progress}
              processedSeconds={job.processed_seconds ?? null}
              duration={job.duration ?? null}
            />
            {timeLeft && (
              <p className="mb-2 text-sm text-slate-500">Estimado: {timeLeft}</p>
            )}
            {job.status === "failed" ? (
              <p role="alert" className="mt-6 rounded-lg bg-red-50 p-4 text-sm text-red-700">
                {job.error_message ?? "O processamento falhou."}
              </p>
            ) : null}
            <p className="mt-6 text-sm leading-6 text-slate-500">
              Você pode manter esta página aberta. O status atualiza automaticamente. Arquivos longos exigem
              mais tempo em CPU.
            </p>
          </>
        ) : null}
        {error ? (
          <p role="alert" className="rounded-lg bg-red-50 p-4 text-red-700">
            {error}
          </p>
        ) : null}
        <div className="mt-8 flex flex-wrap gap-3">
          <button className="secondary-button text-red-700" onClick={cancel}>
            <Trash2 size={17} /> Cancelar e excluir
          </button>
          {job?.status === "failed" ? (
            <Link className="primary-button" to="/">
              Tentar outro arquivo
            </Link>
          ) : null}
        </div>
      </div>
    </div>
  );
}
