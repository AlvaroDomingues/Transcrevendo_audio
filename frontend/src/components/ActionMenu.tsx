import { ReactNode, useEffect, useId, useRef, useState } from "react";

interface Props {
  label: ReactNode;
  /** Nome para leitores de tela quando o rótulo visível não basta. */
  ariaLabel?: string;
  /** Para onde o painel abre: "up" na barra do rodapé. */
  direction: "down" | "up";
  className?: string;
  children: (close: () => void) => ReactNode;
}

/** Botão que revela um painel de ações; fecha com Esc, clique fora ou saída do foco. */
export function ActionMenu({ label, ariaLabel, direction, className = "", children }: Props) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onPointer);
    return () => document.removeEventListener("pointerdown", onPointer);
  }, [open]);

  const close = () => {
    setOpen(false);
    buttonRef.current?.focus();
  };

  return (
    <div
      ref={rootRef}
      className={`relative ${className}`}
      onKeyDown={(event) => {
        if (event.key === "Escape" && open) close();
      }}
      onBlur={(event) => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      <button
        ref={buttonRef}
        type="button"
        className="secondary-button w-full"
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={ariaLabel}
        onClick={() => setOpen((value) => !value)}
      >
        {label}
      </button>
      {open ? (
        <div
          id={panelId}
          className={`absolute right-0 z-40 w-72 max-w-[calc(100vw-2.5rem)] rounded-lg border border-line bg-white p-2 text-left shadow-lift ${direction === "up" ? "bottom-full mb-2" : "top-full mt-2"}`}
        >
          {children(close)}
        </div>
      ) : null}
    </div>
  );
}
