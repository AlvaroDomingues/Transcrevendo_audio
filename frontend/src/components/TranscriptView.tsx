import { Fragment, ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, ChevronUp, Copy, Search } from "lucide-react";
import type { Segment } from "../lib/types";

export function formatTime(value: number): string {
  const hours = Math.floor(value / 3600);
  const minutes = Math.floor((value % 3600) / 60);
  const seconds = Math.floor(value % 60);
  return `${hours ? `${hours}:` : ""}${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

/** Remove acentos e maiúsculas mantendo 1 caractere por caractere (as posições continuam valendo). */
function fold(text: string): string {
  let result = "";
  for (const char of text) {
    const folded = char.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
    result += folded.length === char.length ? folded : char.toLowerCase().slice(0, char.length) || char;
  }
  return result;
}

function findMatches(text: string, query: string): number[] {
  if (!query) return [];
  const haystack = fold(text);
  const needle = fold(query);
  const positions: number[] = [];
  let index = haystack.indexOf(needle);
  while (index !== -1) {
    positions.push(index);
    index = haystack.indexOf(needle, index + needle.length);
  }
  return positions;
}

/** Índice do segmento em reprodução (busca binária pelo início). */
export function segmentAt(segments: Segment[], time: number): number {
  let low = 0;
  let high = segments.length - 1;
  let found = -1;
  while (low <= high) {
    const middle = (low + high) >> 1;
    if (segments[middle].start <= time) {
      found = middle;
      low = middle + 1;
    } else {
      high = middle - 1;
    }
  }
  return found !== -1 && time <= segments[found].end + 0.5 ? found : -1;
}

interface Highlighted {
  nodes: ReactNode;
  count: number;
}

function highlight(text: string, query: string, firstIndex: number, current: number): Highlighted {
  const positions = findMatches(text, query);
  if (!positions.length) return { nodes: text, count: 0 };
  const length = query.length;
  const parts: ReactNode[] = [];
  let cursor = 0;
  positions.forEach((position, offset) => {
    const matchIndex = firstIndex + offset;
    parts.push(text.slice(cursor, position));
    parts.push(
      <mark
        key={position}
        data-match={matchIndex}
        className={`rounded-sm px-0.5 ${matchIndex === current ? "bg-ink text-white" : "bg-marker text-ink underline decoration-2 underline-offset-4"}`}
      >
        {text.slice(position, position + length)}
      </mark>,
    );
    cursor = position + length;
  });
  parts.push(text.slice(cursor));
  return { nodes: parts, count: positions.length };
}

interface Props {
  segments: Segment[] | null;
  text: string;
  media: HTMLMediaElement | null;
  /** Controles extras na linha da busca. */
  controls?: ReactNode;
  /** Há um player fixo no topo (telas largas): a busca fixa fica logo abaixo dele. */
  belowPlayer?: boolean;
}

/** Texto da transcrição com busca; com segmentos, mostra timestamps, cópia por trecho e sincroniza com o player. */
export function TranscriptView({ segments, text, media, controls, belowPlayer }: Props) {
  const [query, setQuery] = useState("");
  const [current, setCurrent] = useState(0);
  const [active, setActive] = useState(-1);
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const lastUserScroll = useRef(0);
  const trimmed = query.trim();

  // Total de ocorrências e onde começa a contagem de cada bloco.
  const { total, offsets } = useMemo(() => {
    const blocks = segments ? segments.map((segment) => segment.text) : [text];
    const starts: number[] = [];
    let sum = 0;
    for (const block of blocks) {
      starts.push(sum);
      sum += findMatches(block, trimmed).length;
    }
    return { total: sum, offsets: starts };
  }, [segments, text, trimmed]);

  useEffect(() => setCurrent(0), [trimmed]);

  useEffect(() => {
    if (!total) return;
    containerRef.current
      ?.querySelector(`[data-match="${current}"]`)
      ?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [current, total]);

  // Destaca o trecho em reprodução e acompanha a rolagem, a menos que o usuário tenha rolado há pouco.
  useEffect(() => {
    if (!media || !segments) return;
    const markScroll = () => {
      lastUserScroll.current = Date.now();
    };
    const onTime = () => setActive(segmentAt(segments, media.currentTime));
    media.addEventListener("timeupdate", onTime);
    window.addEventListener("wheel", markScroll, { passive: true });
    window.addEventListener("touchmove", markScroll, { passive: true });
    return () => {
      media.removeEventListener("timeupdate", onTime);
      window.removeEventListener("wheel", markScroll);
      window.removeEventListener("touchmove", markScroll);
    };
  }, [media, segments]);

  useEffect(() => {
    if (active < 0 || !media || media.paused || Date.now() - lastUserScroll.current < 3000) return;
    containerRef.current
      ?.querySelector(`[data-segment="${active}"]`)
      ?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [active, media]);

  const step = (direction: 1 | -1) => {
    if (total) setCurrent((value) => (value + direction + total) % total);
  };

  const seek = (start: number) => {
    if (!media) return;
    media.currentTime = start;
    void media.play().catch(() => undefined);
  };

  const copySegment = async (index: number, value: string) => {
    await navigator.clipboard.writeText(value);
    setCopiedIndex(index);
    window.setTimeout(() => setCopiedIndex((shown) => (shown === index ? null : shown)), 1500);
  };

  return (
    <div>
      {/* Buscar rola a página até a ocorrência: campo e setas precisam continuar à mão. Em telas estreitas
          só eles ficam fixos ("contents" tira o contêiner do caminho); nas largas, a linha inteira. */}
      <div
        className={`contents bg-white sm:sticky sm:top-0 sm:z-20 sm:mb-2 sm:flex sm:items-center sm:gap-3 sm:py-2 ${belowPlayer ? "lg:top-[70px]" : ""}`}
      >
        <div className="sticky top-0 z-20 flex min-w-0 items-center gap-2 bg-white py-2 sm:static sm:flex-1 sm:py-0">
          <label className="relative min-w-0 flex-1">
            <span className="sr-only">Buscar na transcrição</span>
            <Search
              className="pointer-events-none absolute left-3 top-3 text-slate-400"
              size={17}
              aria-hidden="true"
            />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  step(event.shiftKey ? -1 : 1);
                }
              }}
              placeholder="Buscar na transcrição"
              className="min-h-11 w-full rounded-lg border border-line bg-white pl-9 pr-3 text-sm"
            />
          </label>
          {trimmed ? (
            <div className="flex shrink-0 items-center gap-1 text-sm text-slate-600">
              <span aria-live="polite" className="min-w-14 text-center">
                {total ? `${current + 1} de ${total}` : "Nenhum resultado"}
              </span>
              <button
                type="button"
                className="secondary-button min-h-9 px-2"
                onClick={() => step(-1)}
                disabled={!total}
                aria-label="Ocorrência anterior"
              >
                <ChevronUp size={16} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="secondary-button min-h-9 px-2"
                onClick={() => step(1)}
                disabled={!total}
                aria-label="Próxima ocorrência"
              >
                <ChevronDown size={16} aria-hidden="true" />
              </button>
            </div>
          ) : null}
        </div>
        {controls}
      </div>
      <div ref={containerRef} className="min-h-96 max-w-[72ch]">
        {segments ? (
          <div className="space-y-1">
            {segments.map((segment, index) => {
              const { nodes } = highlight(segment.text, trimmed, offsets[index], current);
              const stamp = formatTime(segment.start);
              return (
                <div
                  key={`${segment.start}-${index}`}
                  data-segment={index}
                  className="group relative flex scroll-mb-44 scroll-mt-40 flex-col items-start py-1.5 pr-11 leading-7 sm:flex-row sm:gap-4"
                >
                  {media ? (
                    <button
                      type="button"
                      onClick={() => seek(segment.start)}
                      className="w-14 shrink-0 text-left text-sm font-semibold tabular-nums leading-7 text-cobalt underline-offset-2 hover:underline"
                      aria-label={`Tocar a partir de ${stamp}`}
                    >
                      {stamp}
                    </button>
                  ) : (
                    <span className="w-14 shrink-0 text-sm font-semibold tabular-nums leading-7 text-cobalt">
                      {stamp}
                    </span>
                  )}
                  <p className="text-slate-800">
                    <span
                      className={
                        index === active
                          ? "rounded-sm bg-marker box-decoration-clone py-0.5 text-ink"
                          : undefined
                      }
                    >
                      {nodes}
                    </span>
                  </p>
                  <button
                    type="button"
                    onClick={() => void copySegment(index, segment.text)}
                    className="absolute right-1 top-1 rounded-md p-1.5 text-slate-500 opacity-0 transition hover:bg-mist hover:text-cobalt focus:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100"
                    aria-label={`Copiar trecho de ${stamp}`}
                  >
                    {copiedIndex === index ? <Check size={16} /> : <Copy size={16} />}
                  </button>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="whitespace-pre-wrap leading-7 text-slate-700">
            {text.split("\n").map((line, index, lines) => {
              const before = lines
                .slice(0, index)
                .reduce((sum, item) => sum + findMatches(item, trimmed).length, 0);
              return (
                <Fragment key={index}>
                  {highlight(line, trimmed, before, current).nodes}
                  {index < lines.length - 1 ? "\n" : null}
                </Fragment>
              );
            })}
          </p>
        )}
      </div>
    </div>
  );
}
