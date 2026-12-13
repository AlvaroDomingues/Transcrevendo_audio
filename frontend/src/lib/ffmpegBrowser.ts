import { FFmpeg } from "@ffmpeg/ffmpeg";

const ffmpeg = new FFmpeg();

let coreLoaded = false;

export async function ensureFfmpeg() {
  if (coreLoaded) return ffmpeg;
  await ffmpeg.load();
  coreLoaded = true;
  return ffmpeg;
}


export async function extractAudioFromVideo(
  file: File,
  onProgress?: (progress: number) => void,
): Promise<File> {
  const ffmpegInstance = await ensureFfmpeg();
  const inputName = "input-video";
  const outputName = "output-audio.wav";

  ffmpegInstance.on("progress", ({ progress }) => {
    const pct = Math.round(progress * 100);
    onProgress?.(pct);
  });

  const arrayBuffer = await file.arrayBuffer();
  ffmpegInstance.writeFile(inputName, new Uint8Array(arrayBuffer));
  await ffmpegInstance.exec([
    "-i",
    inputName,
    "-vn",
    "-ac",
    "1",
    "-ar",
    "16000",
    "-c:a",
    "pcm_s16le",
    outputName,
  ]);
  const data = await ffmpegInstance.readFile(outputName);
  const blob = new Blob([data], { type: "audio/wav" });
  return new File([blob], file.name.replace(/\.[^/.]+$/, ".wav"), { type: "audio/wav" });
}
