import { ChangeEvent, DragEvent, useRef, useState } from "react";
import { FileAudio2, LockKeyhole, UploadCloud, X } from "lucide-react";
import { publicConfig } from "../lib/publicConfig";

const accept = ".mp3,.wav,.m4a,.aac,.ogg,.flac,.mp4,.mov,.avi,.mkv,.webm";

interface Props {
  onSubmit: (file: File, language: string) => Promise<void>;
  uploading: boolean;
  uploadProgress: number;
  error: string | null;
}

export function UploadCard({ onSubmit, uploading, uploadProgress, error }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [language, setLanguage] = useState("pt");
  const [dragging, setDragging] = useState(false);
  const choose = (selected?: File) => {
    if (selected) setFile(selected);
  };
  const onChange = (event: ChangeEvent<HTMLInputElement>) => choose(event.target.files?.[0]);
  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);
    choose(event.dataTransfer.files[0]);
  };

  return (
    <section
      className="relative z-10 mx-auto mt-9 max-w-4xl rounded-2xl border border-line bg-white p-4 shadow-lift sm:p-7"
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
          className="absolute inset-x-0 top-1/2 flex -translate-y-1/2 justify-between px-3 opacity-25 sm:px-9"
        >
          {[18, 34, 52, 28, 66, 40, 22].map((height, index) => (
            <span key={index} className="w-1 rounded bg-cobalt" style={{ height }} />
          ))}
          {[22, 48, 70, 34, 56, 38, 18].map((height, index) => (
            <span key={index + 10} className="w-1 rounded bg-cobalt" style={{ height }} />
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
            <p className="text-xs text-slate-500">{(file.size / 1024 / 1024).toFixed(1)} MB</p>
          </div>
          <button
            type="button"
            onClick={() => setFile(null)}
            disabled={uploading}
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
      {uploading ? (
        <div className="mt-5" aria-live="polite">
          <div className="mb-2 flex justify-between text-sm font-semibold">
            <span>Enviando arquivo…</span>
            <span>{uploadProgress}%</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-blue-100">
            <div className="h-full bg-cobalt transition-all" style={{ width: `${uploadProgress}%` }} />
          </div>
        </div>
      ) : null}
      {error ? (
        <p role="alert" className="mt-4 rounded-lg bg-red-50 p-3 text-sm font-medium text-red-700">
          {error}
        </p>
      ) : null}
      <button
        type="button"
        onClick={() => file && onSubmit(file, language)}
        disabled={!file || uploading}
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
