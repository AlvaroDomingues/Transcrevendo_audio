interface Props {
  /** Altura de cada barra, de 0 a 1. */
  levels: number[];
  /** Fração já percorrida, de 0 a 1; as barras seguintes ficam em cinza. */
  progress: number;
  className?: string;
}

/** Barras de volume ou de fala ao longo do tempo. Decorativa: quem usa descreve o conteúdo. */
export function Waveform({ levels, progress, className = "" }: Props) {
  return (
    <svg
      viewBox={`0 0 ${levels.length} 1`}
      preserveAspectRatio="none"
      aria-hidden="true"
      className={`block w-full ${className}`}
    >
      {levels.map((level, index) => {
        const height = Math.max(level * 0.9, 0.04);
        return (
          <rect
            key={index}
            x={index + 0.2}
            y={(1 - height) / 2}
            width={0.6}
            height={height}
            className={(index + 0.5) / levels.length <= progress ? "fill-cobalt" : "fill-slate-400"}
          />
        );
      })}
    </svg>
  );
}
