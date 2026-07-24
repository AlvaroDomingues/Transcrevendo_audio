import { expect, test } from "@playwright/test";

const jobId = "11111111-1111-4111-8111-111111111111";

test("home renders and file selection enables transcription", async ({ page }, testInfo) => {
  const consoleErrors: string[] = [];
  page.on("console", message => { if (message.type() === "error") consoleErrors.push(message.text()); });
  await page.goto("/");
  await expect(page).toHaveTitle(/Transcreve/);
  await expect(page.getByRole("heading", { name: "Seu áudio vira texto. Simples assim." })).toBeVisible();
  await expect(page.getByRole("button", { name: "Iniciar transcrição" })).toBeDisabled();
  if (testInfo.project.name === "desktop") await page.screenshot({ path: "C:/tmp/transcreve-home-desktop.png" });
  await page.getByLabel("Selecionar arquivo de áudio ou vídeo").setInputFiles({
    name: "reuniao.wav", mimeType: "audio/wav", buffer: Buffer.from("RIFF-test"),
  });
  await expect(page.getByText("reuniao.wav")).toBeVisible();
  await expect(page.getByRole("button", { name: "Iniciar transcrição" })).toBeEnabled();
  expect(consoleErrors).toEqual([]);
  if (testInfo.project.name === "mobile") await page.screenshot({ path: "C:/tmp/transcreve-home-mobile.png", fullPage: true });
});

test("mocked upload reaches completed result", async ({ page }, testInfo) => {
  await page.route("**/api/v1/transcriptions", async route => {
    if (route.request().method() !== "POST") return route.fallback();
    await route.fulfill({ status: 202, contentType: "application/json", body: JSON.stringify({ id: jobId, access_token: "test-token", status: "pending", expires_at: new Date(Date.now() + 86_400_000).toISOString() }) });
  });
  await page.route(`**/api/v1/transcriptions/${jobId}`, async route => {
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({
      id: jobId, original_filename: "reuniao.wav", mime_type: "audio/wav", size: 1024,
      duration: 4.5, language: null, status: "completed", progress: 100, error_message: null,
      created_at: new Date().toISOString(), completed_at: new Date().toISOString(),
      expires_at: new Date(Date.now() + 86_400_000).toISOString(),
      result: { raw_text: "Olá, este é um teste.", reviewed_text: "Olá, este é um teste revisado.", summary: null, title: null,
        topics: null, tasks: null, decisions: null, detected_language: "pt",
        segments: [{ start: 0, end: 4.5, text: "Olá, este é um teste." }], ai_processed: false, ai_status: null },
    }) });
  });
  await page.route(`**/api/v1/transcriptions/${jobId}/download/txt?version=reviewed`, async route => {
    await route.fulfill({ status: 200, contentType: "text/plain", body: "Olá, este é um teste revisado." });
  });
  await page.goto("/");
  await page.getByLabel("Selecionar arquivo de áudio ou vídeo").setInputFiles({ name: "reuniao.wav", mimeType: "audio/wav", buffer: Buffer.from("RIFF-test") });
  await page.getByRole("button", { name: "Iniciar transcrição" }).click();
  await expect(page).toHaveURL(new RegExp(`/resultado/${jobId}$`));
  await expect(page.getByText("Olá, este é um teste.")).toBeVisible();
  await page.getByRole("tab", { name: "Revisada por IA" }).click();
  await expect(page.getByText("Olá, este é um teste revisado.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Baixar versão revisada" })).toBeVisible();
  await expect(page.getByRole("button", { name: "SRT" })).toHaveCount(0);
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "TXT" }).click();
  expect((await downloadPromise).suggestedFilename()).toBe("reuniao-revisada.txt");
  const suffix = testInfo.project.name === "desktop" ? "desktop" : "mobile";
  await page.screenshot({ path: `C:/tmp/transcreve-result-${suffix}.png` });
});
