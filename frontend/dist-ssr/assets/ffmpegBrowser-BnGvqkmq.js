import { FFmpeg } from "@ffmpeg/ffmpeg";
const ffmpeg = new FFmpeg();
let coreLoaded = false;
async function ensureFfmpeg() {
  if (coreLoaded) return ffmpeg;
  await ffmpeg.load();
  coreLoaded = true;
  return ffmpeg;
}
async function extractAudioFromVideo(file, onProgress) {
  const ffmpegInstance = await ensureFfmpeg();
  const inputName = "input-video";
  const outputName = "output-audio.wav";
  ffmpegInstance.on("progress", ({ progress }) => {
    const pct = Math.round(progress * 100);
    onProgress == null ? void 0 : onProgress(pct);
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
    outputName
  ]);
  const data = await ffmpegInstance.readFile(outputName);
  const blob = new Blob([data], { type: "audio/wav" });
  return new File([blob], file.name.replace(/\.[^/.]+$/, ".wav"), { type: "audio/wav" });
}
export {
  ensureFfmpeg,
  extractAudioFromVideo
};
