import { useEffect, useState } from "react";

/** Resolução guardada; cada tela reduz para o número de barras que cabe nela. */
export const WAVEFORM_POINTS = 240;

interface Entry {
  result: Promise<number[] | null>;
  controller: AbortController;
}

// Indexado pelo próprio File: a onda lida no envio é a mesma do processamento e do player.
const cache = new WeakMap<File, Entry>();

function waveformOf(file: File): Promise<number[] | null> {
  const known = cache.get(file);
  if (known) return known.result;
  const controller = new AbortController();
  const result = import("./readWaveform")
    .then(({ readWaveform }) => readWaveform(file, WAVEFORM_POINTS, controller.signal))
    .catch(() => null);
  cache.set(file, { result, controller });
  return result;
}

/** Interrompe a leitura de um arquivo que foi trocado ou removido. */
export function discardWaveform(file: File): void {
  cache.get(file)?.controller.abort();
  cache.delete(file);
}

/** Níveis de 0 a 1; `undefined` enquanto lê e `null` quando o navegador não consegue ler o arquivo. */
export function useWaveform(file: File | null): number[] | null | undefined {
  const [state, setState] = useState<{ file: File; levels: number[] | null } | null>(null);
  useEffect(() => {
    if (!file) return;
    let alive = true;
    void waveformOf(file).then((levels) => {
      if (alive) setState({ file, levels });
    });
    return () => {
      alive = false;
    };
  }, [file]);
  if (!file) return null;
  return state?.file === file ? state.levels : undefined;
}

/** Reduz a lista para `bars` valores, pela média de cada faixa. */
export function resample(levels: number[], bars: number): number[] {
  return Array.from({ length: bars }, (_, index) => {
    const from = Math.floor((index * levels.length) / bars);
    const to = Math.max(from + 1, Math.floor(((index + 1) * levels.length) / bars));
    const slice = levels.slice(from, to);
    return slice.reduce((sum, level) => sum + level, 0) / slice.length;
  });
}
