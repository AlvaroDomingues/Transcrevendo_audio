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

test("arquivo grande que não decodifica: envia o original", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "um navegador basta");
  const captured = await captureUpload(page);
  await page.goto("/");
  await page
    .getByLabel("Selecionar arquivo de áudio ou vídeo")
    .setInputFiles({ name: "falso.mp4", mimeType: "video/mp4", buffer: Buffer.alloc(16 * 1024 * 1024, 7) });
  await page.getByRole("button", { name: "Iniciar transcrição" }).click();
  await expect.poll(() => captured(), { timeout: 30_000 }).not.toBeNull();
  const file = uploadedFile(captured()!);
  expect(file.name).toBe("falso.mp4");
  expect(file.body.length).toBe(16 * 1024 * 1024);
});
