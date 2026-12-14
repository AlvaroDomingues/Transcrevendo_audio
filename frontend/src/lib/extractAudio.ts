// Extrai só o áudio (Opus mono em WebM) no próprio navegador antes do envio, com WebCodecs.
// Carregado sob demanda (import dinâmico) para não pesar a página inicial.
import {
  ALL_FORMATS,
  BlobSource,
  BufferTarget,
  canEncodeAudio,
  Conversion,
  Input,
  Output,
  Quality,
  WebMOutputFormat,
} from "mediabunny";

const BITRATE = 32_000;
/** Só vale a pena enviar o áudio extraído se ele for pelo menos 30% menor que o original. */
const MIN_SAVING = 0.3;

async function pickSampleRate(): Promise<number | null> {
  if (typeof AudioEncoder === "undefined") return null;
  // 16 kHz é o que o servidor usa; alguns navegadores só codificam Opus a 48 kHz.
  for (const sampleRate of [16_000, 48_000]) {
    if (
      await canEncodeAudio("opus", {
        numberOfChannels: 1,
        sampleRate,
        quality: new Quality({ bitrate: BITRATE }),
      })
    )
      return sampleRate;
  }
  return null;
}

/**
 * Devolve o áudio extraído, ou `null` quando é melhor enviar o arquivo original:
 * navegador sem suporte, formato que a biblioteca não lê, erro, ou economia menor que 30%.
 * Um `AbortSignal` cancelado interrompe a conversão e rejeita com `AbortError`.
 */
export async function extractAudio(
  file: File,
  onProgress?: (fraction: number) => void,
  signal?: AbortSignal,
): Promise<File | null> {
  let conversion: Conversion | null = null;
  const abort = () => void conversion?.cancel();
  signal?.addEventListener("abort", abort);
  try {
    const sampleRate = await pickSampleRate();
    if (!sampleRate) return null;
    const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
    if (!(await input.getPrimaryAudioTrack())) return null;
    const target = new BufferTarget();
    const output = new Output({ format: new WebMOutputFormat(), target });
    conversion = await Conversion.init({
      input,
      output,
      tracks: "primary",
      video: { discard: true },
      audio: {
        codec: "opus",
        numberOfChannels: 1,
        sampleRate,
        quality: new Quality({ bitrate: BITRATE }),
        forceTranscode: true,
      },
    });
    if (!conversion.isValid) return null;
    if (signal?.aborted) throw new DOMException("Cancelado", "AbortError");
    conversion.onProgress = (fraction) => onProgress?.(fraction);
    await conversion.execute();
    if (!target.buffer || target.buffer.byteLength > file.size * (1 - MIN_SAVING)) return null;
    const name = `${file.name.replace(/\.[^/.]+$/, "") || "audio"}.webm`;
    return new File([target.buffer], name, { type: "audio/webm" });
  } catch (error) {
    if (signal?.aborted) throw new DOMException("Cancelado", "AbortError");
    console.warn("Extração de áudio indisponível; enviando o arquivo original.", error);
    return null;
  } finally {
    signal?.removeEventListener("abort", abort);
  }
}
