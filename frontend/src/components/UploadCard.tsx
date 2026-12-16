import { ChangeEvent, DragEvent, useEffect, useRef, useState } from "react";
import { FileAudio2, LockKeyhole, UploadCloud, X } from "lucide-react";
import { publicConfig } from "../lib/publicConfig";

const accept = ".mp3,.wav,.m4a,.aac,.ogg,.flac,.mp4,.mov,.avi,.mkv,.webm";

/** Abaixo disso o envio já é rápido: não vale a pena extrair o áudio. */
const EXTRACT_MIN_BYTES = 15 * 1024 * 1024;

function formatMb(bytes: number): string {
  return `${(bytes / 1024 / 1024).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} MB`;
}

interface Props {
  /** `file` é o que vai para o servidor; `original` é o arquivo escolhido (usado no player). */
  onSubmit: (file: File, language: string, original: File) => Promise<void>;
  uploading: boolean;
  uploadProgress: number;
  error: string | null;
  /** Arquivo solto fora do card (em qualquer lugar da página). */
  droppedFile?: File | null;
  /** Arquivo trocado ou removido: o erro do envio anterior não vale mais. */
  onFileChange?: () => void;
}

const ALLOWED_EXTENSIONS = ["mp3", "wav", "m4a", "aac", "ogg", "flac", "mp4", "mov", "avi", "mkv", "webm"];

export function UploadCard({ onSubmit, uploading, uploadProgress, error, droppedFile, onFileChange }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [language, setLanguage] = useState("pt");
  const [dragging, setDragging] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [duration, setDuration] = useState<number | null>(null);
  const [extracting, setExtracting] = useState(false);
  const [extractProgress, setExtractProgress] = useState(0);
  const [saving, setSaving] = useState<{ sent: number; original: number } | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const selectedRef = useRef<File | null>(null);

  const select = (selected: File | null) => {
    selectedRef.current = selected;
    setFile(selected);
    setValidationError(null);
    setDuration(null);
    setExtracting(false);
    setExtractProgress(0);
    setSaving(null);
    onFileChange?.();
  };
  const choose = (selected?: File) => {
    if (!selected) return;
    select(selected);
    validateFile(selected);
  };
  const onChange = (event: ChangeEvent<HTMLInputElement>) => {
    const selected = event.target.files?.[0];
    // Sem limpar, escolher de novo o mesmo arquivo não dispara "change".
    event.target.value = "";
    choose(selected);
  };
  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);
    choose(event.dataTransfer.files[0]);
  };

  useEffect(() => {
    if (droppedFile) choose(droppedFile);
  }, [droppedFile]);

  function validateFile(selected: File) {
    const extension = selected.name.split(".").pop()?.toLowerCase() ?? "";
    if (!ALLOWED_EXTENSIONS.includes(extension)) {
      setValidationError("Formato de arquivo não suportado.");
      return;
    }
    if (selected.size > publicConfig.maxFileSizeMb * 1024 * 1024) {
      setValidationError(
        `Arquivo muito grande (${(selected.size / 1024 / 1024).toFixed(1)} MB). Limite: ${publicConfig.maxFileSizeMb} MB.`,
      );
      return;
    }
    // Tenta ler a duração com <audio>/<video> invisível
    const media = document.createElement(/^(mp4|mov|avi|mkv|webm)$/i.test(extension) ? "video" : "audio");
    media.preload = "metadata";
    media.style.display = "none";
    document.body.append(media);
    let timer: number | null = null;
    const cleanup = () => {
      if (timer !== null) window.clearTimeout(timer);
      media.remove();
      URL.revokeObjectURL(media.src);
    };
    media.onloadedmetadata = () => {
      cleanup();
      // O arquivo pode ter sido trocado ou removido enquanto a duração era lida.
      if (selectedRef.current !== selected) return;
      setDuration(media.duration);
      if (media.duration > publicConfig.maxDurationMinutes * 60) {
        setValidationError(`Duração excede o limite de ${publicConfig.maxDurationMinutes} minutos.`);
      }
    };
    media.onerror = () => {
      cleanup();
      // Não bloqueia: o servidor valida
    };
    media.src = URL.createObjectURL(selected);
    timer = window.setTimeout(() => {
      cleanup();
      // Não bloqueia se não conseguir ler a duração
    }, 5000);
  }

  /** Vídeos e áudios grandes: tenta mandar só o áudio comprimido; em qualquer falha, manda o original. */
  async function resolveFileForUpload(selected: File): Promise<File | null> {
    if (selected.size < EXTRACT_MIN_BYTES) return selected;
    const controller = new AbortController();
    abortRef.current = controller;
    setExtracting(true);
    setExtractProgress(0);
    try {
      const { extractAudio } = await import("../lib/extractAudio");
      const extracted = await extractAudio(
        selected,
        (fraction) => setExtractProgress(Math.round(fraction * 100)),
        controller.signal,
      );
      if (extracted) setSaving({ sent: extracted.size, original: selected.size });
      return extracted ?? selected;
    } catch (cause) {
      if (cause instanceof DOMException && cause.name === "AbortError") return null;
      return selected;
    } finally {
      abortRef.current = null;
      setExtracting(false);
    }
  }

  return (
    <section
      className="relative z-10 mx-auto mt-9 max-w-4xl rounded-2xl border border-line bg-white p-4 text-left shadow-lift sm:p-7"
      aria-labelledby="upload-title"
    >
      <div
        className={`relative flex min-h-60 flex-col items-center justify-center overflow-hidden rounded-xl border-2 border-dashed px-5 py-9 text-center transition ${dragging ? "border-cobalt bg-blue-50" : "border-blue-200 bg-white"}`}
        onDragEnter={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragOver={(event) => event.preventDefault()}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node)) setDragging(false);
        }}
        onDrop={onDrop}
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-1/2 hidden -translate-y-1/2 justify-between px-9 opacity-25 md:flex"
        >
          {[
            [18, 34, 52, 28, 66, 40, 22],
            [22, 48, 70, 34, 56, 38, 18],
          ].map((heights, side) => (
            <div key={side} className="flex items-center gap-4">
              {heights.map((height, index) => (
                <span key={index} className="w-1 rounded bg-cobalt" style={{ height }} />
              ))}
            </div>
          ))}
        </div>
        <div className="relative flex flex-col items-center">
          <UploadCloud className="mb-3 text-cobalt" size={42} strokeWidth={1.8} aria-hidden="true" />
          <h2 id="upload-title" className="text-xl font-extrabold">
            Arraste seu arquivo aqui
          </h2>
          <p className="my-2 text-sm text-slate-500">ou</p>
          <input
            ref={inputRef}
            type="file"
            accept={accept}
            onChange={onChange}
            className="sr-only"
            aria-label="Selecionar arquivo de áudio ou vídeo"
          />
          <button
            type="button"
            className="primary-button"
            onClick={() => inputRef.current?.click()}
            disabled={uploading}
          >
            <FileAudio2 size={18} aria-hidden="true" /> Selecionar arquivo
          </button>
          <p className="mt-4 max-w-md text-xs leading-5 text-slate-500">
            MP3, WAV, M4A, AAC, OGG, FLAC, MP4, MOV, AVI, MKV ou WEBM · Até {publicConfig.maxFileSizeMb} MB e{" "}
            {publicConfig.maxDurationMinutes} minutos
          </p>
        </div>
      </div>

      {file ? (
        <div className="mt-4 flex items-center justify-between rounded-lg bg-mist p-3 text-sm">
          <div className="min-w-0">
            <p className="truncate font-semibold">{file.name}</p>
            <p className="text-xs text-slate-500">
              {(file.size / 1024 / 1024).toFixed(1)} MB
              {duration != null ? ` · ${Math.floor(duration / 60)}min ${Math.round(duration % 60)}s` : ""}
            </p>
          </div>
          <button
            type="button"
            onClick={() => select(null)}
            disabled={uploading || extracting}
            className="rounded p-2 text-slate-500 hover:bg-white"
            aria-label="Remover arquivo selecionado"
          >
            <X size={18} />
          </button>
        </div>
      ) : null}

      <div className="mt-5 grid gap-5 sm:grid-cols-2 sm:items-end">
        <label className="block text-sm font-semibold text-slate-700">
          Idioma da transcrição
          <select
            value={language}
            onChange={(event) => setLanguage(event.target.value)}
            disabled={uploading}
            className="mt-2 min-h-11 w-full rounded-lg border border-line bg-white px-3 text-sm"
          >
            <option value="auto">Detectar automaticamente</option>
            <option value="pt">Português (Brasil)</option>
            <option value="en">Inglês</option>
            <option value="es">Espanhol</option>
            <option value="fr">Francês</option>
            <option value="de">Alemão</option>
            <option value="it">Italiano</option>
          </select>
        </label>
        <div className="flex gap-3 text-sm text-slate-600">
          <LockKeyhole className="mt-0.5 shrink-0 text-mint" size={21} aria-hidden="true" />
          <p>
            <strong className="block text-mint">Privacidade primeiro</strong>Áudio apagado após processamento.
            Texto expira em {publicConfig.retentionHours} horas.
          </p>
        </div>
      </div>
      {extracting ? (
        <div className="mt-5" aria-live="polite">
          <div className="mb-2 flex justify-between text-sm font-semibold">
            <span>Preparando áudio…</span>
            <span>{extractProgress}%</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-blue-100">
            <div className="h-full bg-cobalt transition-all" style={{ width: `${extractProgress}%` }} />
          </div>
          <div className="mt-2 flex items-center justify-between gap-3 text-xs text-slate-500">
            <span>Separando só o áudio no seu navegador para enviar menos dados.</span>
            <button
              type="button"
              className="font-semibold text-cobalt hover:underline"
              onClick={() => abortRef.current?.abort()}
            >
              Cancelar
            </button>
          </div>
        </div>
      ) : null}
      {uploading ? (
        <div className="mt-5" aria-live="polite">
          <div className="mb-2 flex justify-between text-sm font-semibold">
            <span>Enviando arquivo…</span>
            <span>{uploadProgress}%</span>
          </div>
          {saving ? (
            <p className="mb-2 text-xs text-mint">
              Enviando {formatMb(saving.sent)} em vez de {formatMb(saving.original)}.
            </p>
          ) : null}
          <div className="h-2 overflow-hidden rounded-full bg-blue-100">
            <div className="h-full bg-cobalt transition-all" style={{ width: `${uploadProgress}%` }} />
          </div>
        </div>
      ) : null}
      {error || validationError ? (
        <p role="alert" className="mt-4 rounded-lg bg-red-50 p-3 text-sm font-medium text-red-700">
          {validationError || error}
        </p>
      ) : null}
      <button
        type="button"
        onClick={async () => {
          if (!file) return;
          const fileToUpload = await resolveFileForUpload(file);
          if (fileToUpload) await onSubmit(fileToUpload, language, file);
        }}
        disabled={!file || uploading || !!validationError || extracting}
        className="primary-button mt-5 w-full"
      >
        Iniciar transcrição
      </button>
      <p className="mt-3 text-center text-xs text-slate-500">
        Sem cadastro. Sem cartão. Seus arquivos não são usados para treinar modelos.
      </p>
    </section>
  );
}
