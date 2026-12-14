// Arquivo enviado, guardado só em memória e só nesta aba, para o player da página de resultado.
// Recarregar a página perde o arquivo: isso é esperado (o servidor apaga o áudio original).
const files = new Map<string, File>();

export function rememberLocalMedia(jobId: string, file: File): void {
  files.set(jobId, file);
}

export function localMediaFor(jobId: string): File | null {
  return files.get(jobId) ?? null;
}

export function forgetLocalMedia(jobId: string): void {
  files.delete(jobId);
}
