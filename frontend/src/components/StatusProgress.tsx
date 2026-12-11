import type { JobStatus } from "../lib/types";

const messages: Record<JobStatus, string> = {
  pending: "Na fila para processamento",
  validating: "Validando integridade e duração",
  preprocessing: "Preparando o áudio",
  transcribing: "Transformando fala em texto",
  post_processing: "Organizando segmentos",
  completed: "Transcrição concluída",
  failed: "Não foi possível transcrever",
  expired: "Esta transcrição expirou",
};

export function StatusProgress({ status, progress }: { status: JobStatus; progress: number }) {
  const active = !["completed", "failed", "expired"].includes(status);
  return (
    <div aria-live="polite" aria-atomic="true">
      <div className="mb-3 flex items-center justify-between gap-4">
        <p className="font-bold">{messages[status]}</p>
        <span className="text-sm font-semibold text-cobalt">{progress}%</span>
      </div>
      <div
        className="h-3 overflow-hidden rounded-full bg-blue-100"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={progress}
        aria-label={messages[status]}
      >
        <div
          className={`h-full rounded-full bg-cobalt transition-all duration-500 ${active ? "animate-pulse" : ""}`}
          style={{ width: `${progress}%` }}
        />
      </div>
    </div>
  );
}
