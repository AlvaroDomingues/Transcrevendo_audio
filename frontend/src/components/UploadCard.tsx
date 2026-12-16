import { ChangeEvent, useEffect, useRef, useState } from "react";
import { FileAudio2, X } from "lucide-react";
import { durationLabel, formatMb } from "../lib/format";
import { publicConfig } from "../lib/publicConfig";
import { discardWaveform, resample, useWaveform } from "../lib/waveform";
import { Waveform } from "./Waveform";

const EMPTY_WAVE = new Array<number>(96).fill(0);

const accept = ".mp3,.wav,.m4a,.aac,.ogg,.flac,.mp4,.mov,.avi,.mkv,.webm";

/** Abaixo disso o envio já é rápido: não vale a pena extrair o áudio. */
const EXTRACT_MIN_BYTES = 15 * 1024 * 1024;

interface Props {
  /** `file` é o que vai para o servidor; `original` é o arquivo escolhido (usado no player). */
  onSubmit: (file: File, language: string, original: File) => Promise<void>;
  uploading: boolean;
  uploadProgress: number;
  error: string | null;
  /** Arquivo solto em qualquer lugar da página. */
  droppedFile?: File | null;
  /** Arquivo trocado ou removido: o erro do envio anterior não vale mais. */
  onFileChange?: () => void;
}

const ALLOWED_EXTENSIONS = ["mp3", "wav", "m4a", "aac", "ogg", "flac", "mp4", "mov", "avi", "mkv", "webm"];

export function UploadCard({ onSubmit, uploading, uploadProgress, error, droppedFile, onFileChange }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [language, setLanguage] = useState("pt");
  const [validationError, setValidationError] = useState<string | null>(null);
  const [duration, setDuration] = useState<number | null>(null);
  const [extracting, setExtracting] = useState(false);
  const [extractProgress, setExtractProgress] = useState(0);
  const [saving, setSaving] = useState<{ sent: number; original: number } | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const selectedRef = useRef<File | null>(null);

  const headingRef = useRef<HTMLHeadingElement>(null);
  const pickRef = useRef<HTMLButtonElement>(null);
  const shownFile = useRef<File | null>(null);
  const waveform = useWaveform(validationError ? null : file);
  const busy = uploading || extracting;

  // O botão usado some ao trocar de estado: sem isto, quem navega pelo teclado volta ao topo da página.
  useEffect(() => {
    if (shownFile.current === file) return;
    shownFile.current = file;
    (file ? headingRef : pickRef).current?.focus({ preventScroll: true });
  }, [file]);

  const select = (selected: File | null) => {
    if (selectedRef.current && selectedRef.current !== selected) discardWaveform(selectedRef.current);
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
  useEffect(() => {
    if (droppedFile && !busy) choose(droppedFile);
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
    <section className="min-w-0 rounded-2xl bg-mist p-5 sm:p-7" aria-labelledby="upload-title">
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        onChange={onChange}
        disabled={busy}
        tabIndex={-1}
        className="sr-only"
        aria-label="Selecionar arquivo de áudio ou vídeo"
      />
      {file ? (
        <>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2
                ref={headingRef}
                id="upload-title"
                tabIndex={-1}
                className="truncate text-lg font-bold outline-none"
              >
                {file.name}
              </h2>
              <p className="text-sm text-slate-600">
                {[durationLabel(duration), formatMb(file.size)].filter(Boolean).join(", ")}
              </p>
            </div>
            <div className="flex shrink-0 items-center">
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                disabled={busy}
                className="min-h-11 rounded-lg px-3 text-sm font-semibold text-slate-700 transition hover:bg-white disabled:opacity-50"
              >
                Trocar
                <span className="sr-only"> arquivo</span>
              </button>
              <button
                type="button"
                onClick={() => select(null)}
                disabled={busy}
                className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-slate-700 transition hover:bg-white disabled:opacity-50"
                aria-label="Remover arquivo selecionado"
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>
          </div>
          {waveform !== null ? (
            <Waveform
              levels={waveform ? resample(waveform, 96) : EMPTY_WAVE}
              progress={waveform ? 1 : 0}
              className={`mt-5 h-28 ${waveform ? "" : "animate-pulse"}`}
            />
          ) : null}
        </>
      ) : (
        <div className="flex min-h-56 flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-400 bg-white px-5 py-8 text-center">
          <h2 id="upload-title" className="text-xl font-bold">
            Arraste seu arquivo aqui
          </h2>
          <p className="my-2 text-sm text-slate-600">ou</p>
          <button
            ref={pickRef}
            type="button"
            className="primary-button"
            onClick={() => inputRef.current?.click()}
          >
            <FileAudio2 size={18} aria-hidden="true" /> Selecionar arquivo
          </button>
          <p className="mt-5 max-w-md text-sm leading-6 text-slate-600">
            Áudio ou vídeo de até {publicConfig.maxFileSizeMb} MB e {publicConfig.maxDurationMinutes} minutos.
            MP3, WAV, M4A, MP4, MOV e outros formatos comuns.
          </p>
        </div>
      )}

      <div className="mt-5 grid gap-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
        <label className="block text-sm font-semibold text-slate-700">
          Idioma da transcrição
          <select
            value={language}
            onChange={(event) => setLanguage(event.target.value)}
            disabled={busy}
            className="mt-2 min-h-11 w-full rounded-lg border border-slate-400 bg-white px-3 text-base"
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
        <button
          type="button"
          onClick={async () => {
            if (!file) return;
            const fileToUpload = await resolveFileForUpload(file);
            if (fileToUpload) await onSubmit(fileToUpload, language, file);
          }}
          disabled={!file || busy || !!validationError}
          className="primary-button"
        >
          Iniciar transcrição
        </button>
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
          <div className="mt-2 flex items-center justify-between gap-3 text-sm text-slate-600">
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
      <p className="mt-4 text-sm leading-6 text-slate-600">
        O áudio é apagado depois do processamento e o texto expira em {publicConfig.retentionHours} horas. Não
        usamos seus arquivos para treinar modelos.
      </p>
    </section>
  );
}
