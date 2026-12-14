import { execFileSync } from "node:child_process";
import { existsSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, Page, Request, test } from "@playwright/test";

const sample = join(process.cwd(), "..", "samples", "malasia-3min.mp4");

/** Extrai o arquivo enviado do corpo multipart do POST. */
function uploadedFile(request: Request): { name: string; type: string; body: Buffer } {
  const body = request.postDataBuffer()!;
  const headerEnd = body.indexOf("\r\n\r\n", body.indexOf('name="file"'));
  const header = body.subarray(0, headerEnd).toString("latin1");
  const name = /filename="([^"]+)"/.exec(header)![1];
  const type = /Content-Type: ([^\r\n]+)/i.exec(header.slice(header.lastIndexOf('name="file"')))![1];
  const boundary = body.subarray(0, body.indexOf("\r\n")).toString("latin1");
  const end = body.indexOf(`\r\n${boundary}`, headerEnd);
  return { name, type, body: body.subarray(headerEnd + 4, end) };
}

async function captureUpload(page: Page): Promise<() => Request | null> {
  let captured: Request | null = null;
  await page.route("**/api/v1/transcriptions", async (route) => {
    captured = route.request();
    await route.fulfill({ status: 503, contentType: "application/json", body: '{"detail":"teste"}' });
  });
  return () => captured;
}

// A amostra tem áudio AAC: o Chromium do Playwright não traz esse decodificador; o Google Chrome traz.
// Sem a amostra (fora do Git, ex.: no CI) os testes são pulados antes de abrir o navegador.
test.use({ channel: "chrome" });
test.skip(!existsSync(sample), "amostra fora do Git não encontrada");
test.skip(({ isMobile }) => isMobile, "um navegador basta");

test("vídeo grande: envia só o áudio em WebM/Opus, menor e com a mesma duração", async ({
  page,
}, testInfo) => {
  test.setTimeout(120_000);
  const captured = await captureUpload(page);
  await page.goto("/");
  await page.getByLabel("Selecionar arquivo de áudio ou vídeo").setInputFiles(sample);
  await page.getByRole("button", { name: "Iniciar transcrição" }).click();
  await expect(page.getByText("Preparando áudio…")).toBeVisible();
  await expect.poll(() => captured(), { timeout: 100_000 }).not.toBeNull();

  const file = uploadedFile(captured()!);
  expect(file.name).toBe("malasia-3min.webm");
  expect(file.type).toBe("audio/webm");
  const original = statSync(sample).size;
  expect(file.body.length).toBeLessThan(original * 0.7);
  const output = testInfo.outputPath("extraido.webm");
  writeFileSync(output, file.body);
  const probe = JSON.parse(
    execFileSync("ffprobe", [
      "-v",
      "error",
      "-show_entries",
      "format=duration,format_name:stream=codec_name,channels",
      "-of",
      "json",
      output,
    ]).toString(),
  );
  const originalDuration = Number(
    JSON.parse(
      execFileSync("ffprobe", [
        "-v",
        "error",
        "-show_entries",
        "format=duration",
        "-of",
        "json",
        sample,
      ]).toString(),
    ).format.duration,
  );
  expect(probe.format.format_name).toContain("webm");
  expect(probe.streams).toHaveLength(1);
  expect(probe.streams[0].codec_name).toBe("opus");
  expect(probe.streams[0].channels).toBe(1);
  expect(Math.abs(Number(probe.format.duration) - originalDuration)).toBeLessThan(1);
  testInfo.annotations.push({
    type: "resultado",
    description: `${original} B → ${file.body.length} B; ${originalDuration}s → ${probe.format.duration}s`,
  });
  await expect(page.getByText(/em vez de/)).toBeHidden(); // upload falhou (503 simulado) e a tela voltou
});

test("cancelar a preparação volta para a seleção sem enviar", async ({ page }, testInfo) => {
  const captured = await captureUpload(page);
  await page.goto("/");
  await page.getByLabel("Selecionar arquivo de áudio ou vídeo").setInputFiles(sample);
  await page.getByRole("button", { name: "Iniciar transcrição" }).click();
  await page.getByRole("button", { name: "Cancelar" }).click();
  await expect(page.getByText("Preparando áudio…")).toBeHidden();
  await expect(page.getByRole("button", { name: "Iniciar transcrição" })).toBeEnabled();
  await page.waitForTimeout(1000);
  expect(captured()).toBeNull();
});
