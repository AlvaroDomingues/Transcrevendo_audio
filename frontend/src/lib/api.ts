import type { CreatedJob, Job } from "./types";

const API_URL = import.meta.env.VITE_API_URL ?? "/api/v1";

/** `retryable`: falha passageira (rede, servidor fora do ar, limite de requisições); vale tentar de novo. */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly retryable: boolean,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export function isRetryable(cause: unknown): boolean {
  return cause instanceof ApiError && cause.retryable;
}

function detailFrom(body: string): string {
  try {
    return (JSON.parse(body) as { detail?: string }).detail ?? "Não foi possível concluir a operação.";
  } catch {
    return "Não foi possível concluir a operação.";
  }
}

export function tokenFor(id: string): string | null {
  return sessionStorage.getItem(`transcription:${id}`);
}
export function saveToken(id: string, token: string): void {
  sessionStorage.setItem(`transcription:${id}`, token);
}
export function clearToken(id: string): void {
  sessionStorage.removeItem(`transcription:${id}`);
}

/** Link de acesso (#t=<token>): guarda o token na sessão e tira o fragmento da URL. */
export function consumeTokenFromHash(id: string): void {
  const match = /^#t=([^&]+)/.exec(window.location.hash);
  if (!match) return;
  saveToken(id, decodeURIComponent(match[1]));
  window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
}

export function accessLink(id: string): string | null {
  const token = tokenFor(id);
  return token ? `${window.location.origin}/resultado/${id}#t=${encodeURIComponent(token)}` : null;
}

export function uploadTranscription(
  file: File,
  language: string,
  onProgress: (value: number) => void,
): Promise<CreatedJob> {
  return new Promise((resolve, reject) => {
    const form = new FormData();
    form.append("file", file);
    form.append("language", language);
    const request = new XMLHttpRequest();
    request.open("POST", `${API_URL}/transcriptions`);
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(Math.round((event.loaded / event.total) * 100));
    };
    request.onerror = () => reject(new Error("Falha de conexão durante o upload."));
    request.onload = () => {
      if (request.status >= 200 && request.status < 300)
        resolve(JSON.parse(request.responseText) as CreatedJob);
      else reject(new Error(detailFrom(request.responseText)));
    };
    request.send(form);
  });
}

async function authorized(id: string, path = "", init: RequestInit = {}): Promise<Response> {
  const token = tokenFor(id);
  if (!token) throw new Error("Esta transcrição não está disponível nesta sessão.");
  let response: Response;
  try {
    response = await fetch(`${API_URL}/transcriptions/${id}${path}`, {
      ...init,
      headers: { "X-Transcription-Token": token, "Content-Type": "application/json", ...init.headers },
    });
  } catch {
    throw new ApiError("Sem conexão com o servidor. Verifique sua internet e tente de novo.", true);
  }
  if (!response.ok) {
    const retryable = response.status >= 500 || response.status === 429;
    throw new ApiError(detailFrom(await response.text()), retryable);
  }
  return response;
}

export async function getJob(id: string): Promise<Job> {
  return (await authorized(id)).json() as Promise<Job>;
}
export async function removeJob(id: string): Promise<void> {
  await authorized(id, "", { method: "DELETE" });
  clearToken(id);
}
export async function enhanceJob(id: string, actions: string[]): Promise<void> {
  await authorized(id, "/enhance", { method: "POST", body: JSON.stringify({ actions }) });
}
export type DownloadVersion = "original" | "reviewed";

export async function downloadJob(
  id: string,
  format: string,
  filename: string,
  version: DownloadVersion = "original",
): Promise<void> {
  const response = await authorized(id, `/download/${format}?version=${version}`);
  const url = URL.createObjectURL(await response.blob());
  const suffix = version === "reviewed" ? "-revisada" : "";
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `${filename}${suffix}.${format}`;
  anchor.click();
  URL.revokeObjectURL(url);
}
