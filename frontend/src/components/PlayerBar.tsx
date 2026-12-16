import { useEffect, useMemo, useState } from "react";
import { Pause, Play } from "lucide-react";
import type { Segment } from "../lib/types";
import { formatTime } from "./TranscriptView";

const SPEEDS = [1, 1.25, 1.5, 2];
const MEDIA_EVENTS = [
  "timeupdate",
  "seeked",
  "play",
  "pause",
  "ended",
  "ratechange",
  "loadedmetadata",
  "durationchange",
  "error",
];

/** Altura de cada barra (0 a 1): quanto se falou naquele intervalo, medido em caracteres por segundo. */
function speechProfile(segments: Segment[], duration: number, bars: number): number[] {
  const slot = duration / bars;
  const totals = new Array<number>(bars).fill(0);
  if (!(slot > 0)) return totals;
  for (const { start, end, text } of segments) {
    const length = Math.max(end - start, 0.1);
    const first = Math.max(0, Math.floor(start / slot));
    const last = Math.min(bars - 1, Math.floor((start + length) / slot));
    for (let bar = first; bar <= last; bar += 1) {
      const overlap = Math.min(start + length, (bar + 1) * slot) - Math.max(start, bar * slot);
      if (overlap > 0) totals[bar] += (text.length / length) * overlap;
    }
  }
  const peak = Math.max(...totals);
  return totals.map((total) => (peak > 0 && total > 0 ? 0.2 + 0.8 * (total / peak) : 0));
}

interface Props {
  media: HTMLMediaElement;
  segments: Segment[];
  /** Duração informada pelo servidor: usada quando o navegador não sabe a do arquivo. */
  fallbackDuration: number | null;
  bars: number;
}

/** Controles do áudio/vídeo local sobre um mapa de falas e pausas da transcrição. */
export function PlayerBar({ media, segments, fallbackDuration, bars }: Props) {
  const [time, setTime] = useState(media.currentTime);
  const [playing, setPlaying] = useState(!media.paused);
  const [speed, setSpeed] = useState(media.playbackRate);
  const [mediaDuration, setMediaDuration] = useState(media.duration);
  const [failed, setFailed] = useState(media.error !== null);

  useEffect(() => {
    const sync = () => {
      setTime(media.currentTime);
      setPlaying(!media.paused);
      setSpeed(media.playbackRate);
      setMediaDuration(media.duration);
      setFailed(media.error !== null);
    };
    sync();
    MEDIA_EVENTS.forEach((event) => media.addEventListener(event, sync));
    return () => MEDIA_EVENTS.forEach((event) => media.removeEventListener(event, sync));
  }, [media]);

  const duration =
    Number.isFinite(mediaDuration) && mediaDuration > 0 ? mediaDuration : (fallbackDuration ?? 0);
  const profile = useMemo(() => speechProfile(segments, duration, bars), [segments, duration, bars]);

  if (failed) {
    return (
      <p className="text-sm text-slate-600">
        Este navegador não consegue tocar este formato. A transcrição continua disponível.
      </p>
    );
  }

  const toggle = () => {
    if (media.paused) void media.play().catch(() => undefined);
    else media.pause();
  };
  const played = duration > 0 ? time / duration : 0;
  const speedLabel = `${speed.toLocaleString("pt-BR")}x`;

  return (
    <div role="group" aria-label="Player" className="flex items-center gap-3 sm:gap-4">
      <button
        type="button"
        onClick={toggle}
        className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-cobalt text-white transition hover:bg-blue-700"
        aria-label={playing ? "Pausar" : "Tocar"}
      >
        {playing ? (
          <Pause size={18} fill="currentColor" aria-hidden="true" />
        ) : (
          <Play size={18} fill="currentColor" className="ml-0.5" aria-hidden="true" />
        )}
      </button>
      <span className="shrink-0 text-sm font-semibold tabular-nums">{formatTime(time)}</span>
      <div className="relative h-11 min-w-0 flex-1">
        <input
          type="range"
          min={0}
          max={duration || 1}
          step={1}
          value={Math.min(time, duration || 1)}
          onChange={(event) => {
            media.currentTime = Number(event.target.value);
            setTime(media.currentTime);
          }}
          aria-label="Posição no áudio"
          aria-valuetext={`${formatTime(time)} de ${formatTime(duration)}`}
          className="peer absolute inset-0 z-10 m-0 h-full w-full cursor-pointer opacity-0"
        />
        <svg
          viewBox={`0 0 ${bars} 1`}
          preserveAspectRatio="none"
          aria-hidden="true"
          className="h-full w-full rounded outline-offset-2 outline-cobalt peer-focus-visible:outline"
        >
          {profile.map((level, index) => {
            const height = Math.max(level * 0.86, 0.05);
            return (
              <rect
                key={index}
                x={index + 0.2}
                y={(1 - height) / 2}
                width={0.6}
                height={height}
                className={(index + 0.5) / bars <= played ? "fill-cobalt" : "fill-slate-400"}
              />
            );
          })}
        </svg>
      </div>
      <span className="hidden shrink-0 text-sm tabular-nums text-slate-600 sm:inline">
        {formatTime(duration)}
      </span>
      <button
        type="button"
        onClick={() => {
          media.playbackRate = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length];
        }}
        className="min-h-11 w-14 shrink-0 rounded-lg text-sm font-semibold tabular-nums text-slate-700 transition hover:bg-white"
        aria-label={`Velocidade ${speedLabel}. Alterar`}
      >
        {speedLabel}
      </button>
    </div>
  );
}
