// Lê o volume ao longo do arquivo no próprio navegador. Nada é enviado.
// Carregado sob demanda (import dinâmico) para não pesar a página inicial.
import { ALL_FORMATS, AudioSampleSink, BlobSource, Input } from "mediabunny";

/** Trechos curtos decodificados por ponto: o custo depende dos pontos, e não da duração do arquivo. */
const READS_PER_POINT = 4;
/** A onda é um extra: passou disso, a tela segue sem ela. */
const MAX_MS = 20_000;

/**
 * Devolve `points` níveis de 0 a 1 (volume relativo ao trecho mais alto), ou `null` quando o arquivo
 * não tem áudio legível neste navegador, é puro silêncio, demora demais ou a leitura foi cancelada.
 */
export async function readWaveform(
  file: File,
  points: number,
  signal: AbortSignal,
): Promise<number[] | null> {
  const deadline = performance.now() + MAX_MS;
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
  try {
    const track = await input.getPrimaryAudioTrack();
    if (!track || !(await track.canDecode())) return null;
    const start = await track.getFirstTimestamp();
    const end = await track.computeDuration();
    if (!(end > start)) return null;

    const reads = points * READS_PER_POINT;
    const timestamps = Array.from(
      { length: reads },
      (_, index) => start + ((index + 0.5) / reads) * (end - start),
    );
    const energy = new Array<number>(points).fill(0);
    let buffer = new Float32Array(0);
    let read = 0;
    for await (const sample of new AudioSampleSink(track).samplesAtTimestamps(timestamps)) {
      if (signal.aborted || performance.now() > deadline) {
        sample?.close();
        return null;
      }
      if (sample) {
        const options = { planeIndex: 0, format: "f32-planar" } as const;
        const length = sample.allocationSize(options) / Float32Array.BYTES_PER_ELEMENT;
        if (buffer.length < length) buffer = new Float32Array(length);
        sample.copyTo(buffer, options);
        sample.close();
        let sum = 0;
        for (let index = 0; index < length; index += 1) sum += buffer[index] * buffer[index];
        energy[Math.floor(read / READS_PER_POINT)] += length ? sum / length : 0;
      }
      read += 1;
    }

    const levels = energy.map((value) => Math.sqrt(value / READS_PER_POINT));
    const peak = Math.max(...levels);
    if (peak < 1e-4) return null;
    // A raiz aproxima a percepção de volume: sem ela, falas baixas somem ao lado de um pico.
    return levels.map((level) => Math.sqrt(level / peak));
  } finally {
    input.dispose();
  }
}
