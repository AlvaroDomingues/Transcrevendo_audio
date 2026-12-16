import type { JobStatus } from "../lib/types";
import { resample } from "../lib/waveform";
import { Waveform } from "./Waveform";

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

function formatTime(seconds: number | null): string {
  if (seconds == null || seconds < 0) return "–:–";
  const total = Math.max(0, Math.round(seconds));
  const minutes = Math.floor(total / 60);
  const secs = total % 60;
  return `${minutes}:${secs.toString().padStart(2, "0")}`;
}

export function StatusProgress({
  status,
  progress,
  processedSeconds,
  duration,
  waveform,
}: {
  status: JobStatus;
  progress: number;
  processedSeconds?: number | null;
  duration?: number | null;
  /** Volume real do arquivo: quando existe, a onda se preenche no lugar da barra. */
  waveform?: number[] | null;
}) {
  const active = !["completed", "failed", "expired"].includes(status);
  const showingTime =
    status === "transcribing" && processedSeconds != null && duration != null && duration > 0;
  // A onda anda no tempo do áudio: só se preenche quando a fala começa a virar texto.
  const heard =
    status === "transcribing"
      ? showingTime
        ? processedSeconds / duration
        : progress / 100
      : status === "post_processing" || status === "completed"
        ? 1
        : 0;
  return (
    <div aria-live="polite" aria-atomic="true">
      <div className="mb-3 flex items-center justify-between gap-4">
        <p className="font-bold">{messages[status]}</p>
        {waveform ? null : <span className="text-sm font-semibold text-cobalt">{progress}%</span>}
      </div>
      {showingTime && (
        <p className="mb-2 text-sm text-slate-500">
          Transcrevendo {formatTime(processedSeconds)} de {formatTime(duration)}
        </p>
      )}
      <div
        className={waveform ? "h-28" : "h-3 overflow-hidden rounded-full bg-blue-100"}
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={progress}
        aria-label={messages[status]}
      >
        {waveform ? (
          <Waveform levels={resample(waveform, 96)} progress={heard} className="h-full" />
        ) : (
          <div
            className={`h-full rounded-full bg-cobalt transition-all duration-500 ${active ? "animate-pulse" : ""}`}
            style={{ width: `${progress}%` }}
          />
        )}
      </div>
    </div>
  );
}
