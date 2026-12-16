import { Check, ChevronDown, Copy, Download, FilePlus2, Link2, MoreHorizontal, Trash2 } from "lucide-react";
import { Link } from "react-router-dom";
import { ActionMenu } from "./ActionMenu";

const FORMAT_HINTS = {
  txt: "Só o texto",
  srt: "Legenda para vídeo",
  vtt: "Legenda para web",
  json: "Dados com horários",
} as const;
export type Format = keyof typeof FORMAT_HINTS;

const itemClass =
  "flex min-h-11 w-full items-center gap-3 rounded-md px-3 py-2 text-sm font-semibold transition hover:bg-mist";

interface Props {
  formats: readonly Format[];
  reviewed: boolean;
  copied: boolean;
  linkCopied: boolean;
  expiry: string;
  direction: "down" | "up";
  onCopy: () => void;
  onDownload: (format: Format) => void;
  onCopyLink: () => void;
  onRemove: () => void;
}

export function ResultActions({
  formats,
  reviewed,
  copied,
  linkCopied,
  expiry,
  direction,
  onCopy,
  onDownload,
  onCopyLink,
  onRemove,
}: Props) {
  return (
    <div className="flex gap-2 sm:gap-3">
      <button
        type="button"
        onClick={onCopy}
        className="primary-button flex-1 whitespace-nowrap px-3 sm:px-5 lg:flex-none"
      >
        {copied ? <Check size={17} aria-hidden="true" /> : <Copy size={17} aria-hidden="true" />}
        {copied ? "Copiado" : "Copiar texto"}
      </button>
      <ActionMenu
        direction={direction}
        className="flex-1 lg:flex-none"
        label={
          <>
            <Download size={17} aria-hidden="true" /> Baixar <ChevronDown size={15} aria-hidden="true" />
          </>
        }
      >
        {(close) => (
          <>
            <h2 className="px-3 pb-1 pt-2 text-sm font-bold">
              Baixar {reviewed ? "versão revisada" : "original"}
            </h2>
            {formats.map((format) => (
              <button
                key={format}
                type="button"
                className={itemClass}
                onClick={() => {
                  close();
                  onDownload(format);
                }}
              >
                <span className="w-11 text-left">{format.toUpperCase()}</span>
                <span className="font-normal text-slate-600">
                  {reviewed && format === "json" ? "Dados estruturados" : FORMAT_HINTS[format]}
                </span>
              </button>
            ))}
            {reviewed ? (
              <p className="px-3 py-2 text-xs leading-5 text-slate-600">
                Para legendas (SRT e VTT), use a versão original: ela guarda os horários.
              </p>
            ) : null}
          </>
        )}
      </ActionMenu>
      <ActionMenu
        direction={direction}
        ariaLabel="Mais ações"
        label={<MoreHorizontal size={19} aria-hidden="true" />}
      >
        {(close) => (
          <>
            <Link to="/" className={itemClass}>
              <FilePlus2 size={17} aria-hidden="true" /> Nova transcrição
            </Link>
            <button type="button" className={itemClass} onClick={onCopyLink}>
              {linkCopied ? <Check size={17} aria-hidden="true" /> : <Link2 size={17} aria-hidden="true" />}
              {linkCopied ? "Link copiado" : "Copiar link de acesso"}
            </button>
            <p className="px-3 pb-2 text-xs leading-5 text-slate-600">
              Quem tiver este link pode ver e excluir a transcrição até {expiry}.
            </p>
            <button
              type="button"
              className={`${itemClass} text-red-700`}
              onClick={() => {
                close();
                onRemove();
              }}
            >
              <Trash2 size={17} aria-hidden="true" /> Excluir transcrição
            </button>
          </>
        )}
      </ActionMenu>
    </div>
  );
}
