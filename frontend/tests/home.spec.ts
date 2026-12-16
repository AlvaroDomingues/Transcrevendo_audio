import { expect, test } from "@playwright/test";

const jobId = "11111111-1111-4111-8111-111111111111";

test("home renders and file selection enables transcription", async ({ page }, testInfo) => {
  const consoleErrors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") consoleErrors.push(message.text());
  });
  await page.goto("/");
  await expect(page).toHaveTitle(/Transcreve/);
  await expect(page.getByRole("heading", { name: "Seu áudio vira texto. Simples assim." })).toBeVisible();
  await expect(page.getByRole("button", { name: "Iniciar transcrição" })).toBeDisabled();
  if (testInfo.project.name === "desktop")
    await page.screenshot({ path: testInfo.outputPath("transcreve-home-desktop.png") });
  await page.getByLabel("Selecionar arquivo de áudio ou vídeo").setInputFiles({
    name: "reuniao.wav",
    mimeType: "audio/wav",
    buffer: Buffer.from("RIFF-test"),
  });
  await expect(page.getByText("reuniao.wav")).toBeVisible();
  await expect(page.getByRole("button", { name: "Iniciar transcrição" })).toBeEnabled();
  expect(consoleErrors).toEqual([]);
  if (testInfo.project.name === "mobile")
    await page.screenshot({ path: testInfo.outputPath("transcreve-home-mobile.png"), fullPage: true });
});

test("mocked upload reaches completed result", async ({ page }, testInfo) => {
  await page.route("**/api/v1/transcriptions", async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    await route.fulfill({
      status: 202,
      contentType: "application/json",
      body: JSON.stringify({
        id: jobId,
        access_token: "test-token",
        status: "pending",
        expires_at: new Date(Date.now() + 86_400_000).toISOString(),
      }),
    });
  });
  await page.route(`**/api/v1/transcriptions/${jobId}`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        id: jobId,
        original_filename: "reuniao.wav",
        mime_type: "audio/wav",
        size: 1024,
        duration: 4.5,
        language: null,
        status: "completed",
        progress: 100,
        error_message: null,
        created_at: new Date().toISOString(),
        completed_at: new Date().toISOString(),
        expires_at: new Date(Date.now() + 86_400_000).toISOString(),
        result: {
          raw_text: "Olá, este é um teste.",
          reviewed_text: "Olá, este é um teste revisado.",
          summary: null,
          title: null,
          topics: null,
          tasks: null,
          decisions: null,
          detected_language: "pt",
          segments: [{ start: 0, end: 4.5, text: "Olá, este é um teste." }],
          ai_processed: false,
          ai_status: null,
        },
      }),
    });
  });
  await page.route(`**/api/v1/transcriptions/${jobId}/download/txt?version=reviewed`, async (route) => {
    await route.fulfill({ status: 200, contentType: "text/plain", body: "Olá, este é um teste revisado." });
  });
  await page.goto("/");
  await page
    .getByLabel("Selecionar arquivo de áudio ou vídeo")
    .setInputFiles({ name: "reuniao.wav", mimeType: "audio/wav", buffer: Buffer.from("RIFF-test") });
  await page.getByRole("button", { name: "Iniciar transcrição" }).click();
  await expect(page).toHaveURL(new RegExp(`/resultado/${jobId}$`));
  await expect(page.getByText("Olá, este é um teste.")).toBeVisible();
  await page.getByRole("tab", { name: "Revisada por IA" }).click();
  await expect(page.getByText("Olá, este é um teste revisado.")).toBeVisible();
  await page.getByRole("button", { name: "Baixar", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Baixar versão revisada" })).toBeVisible();
  await expect(page.getByRole("button", { name: "SRT" })).toHaveCount(0);
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "TXT" }).click();
  expect((await downloadPromise).suggestedFilename()).toBe("reuniao-revisada.txt");
  const suffix = testInfo.project.name === "desktop" ? "desktop" : "mobile";
  await page.screenshot({ path: testInfo.outputPath(`transcreve-result-${suffix}.png`) });
});

test("AI review keeps visible loading feedback until the revised result arrives", async ({ page }) => {
  let enhancementRequested = false;
  let checksAfterEnhancement = 0;
  await page.addInitScript(
    ({ id }) => {
      window.sessionStorage.setItem(`transcription:${id}`, "test-token");
    },
    { id: jobId },
  );
  await page.route(`**/api/v1/transcriptions/${jobId}`, async (route) => {
    if (enhancementRequested) checksAfterEnhancement += 1;
    const processing = enhancementRequested && checksAfterEnhancement < 3;
    const completed = enhancementRequested && checksAfterEnhancement >= 3;
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        id: jobId,
        original_filename: "reuniao.wav",
        mime_type: "audio/wav",
        size: 1024,
        duration: 4.5,
        language: null,
        status: "completed",
        progress: 100,
        error_message: null,
        created_at: new Date().toISOString(),
        completed_at: new Date().toISOString(),
        expires_at: new Date(Date.now() + 86_400_000).toISOString(),
        result: {
          raw_text: "Olá, este é um teste.",
          reviewed_text: completed ? "Olá, este é um teste revisado." : null,
          summary: completed ? "Resumo revisado." : null,
          title: null,
          topics: null,
          tasks: null,
          decisions: null,
          detected_language: "pt",
          segments: [{ start: 0, end: 4.5, text: "Olá, este é um teste." }],
          ai_processed: completed,
          ai_status: completed ? "completed" : processing ? "processing" : null,
        },
      }),
    });
  });
  await page.route(`**/api/v1/transcriptions/${jobId}/enhance`, async (route) => {
    enhancementRequested = true;
    await route.fulfill({
      status: 202,
      contentType: "application/json",
      body: JSON.stringify({ status: "processing" }),
    });
  });

  await page.goto(`/resultado/${jobId}`);
  const reviewButton = page.getByRole("button", { name: "Revisar e resumir" });
  await expect(reviewButton).toBeEnabled();
  await reviewButton.click();

  await expect(page.getByRole("status")).toContainText("IA revisando a transcrição");
  await expect(page.getByRole("button", { name: "Revisando transcrição…" })).toBeDisabled();
  // O polling chega a completed; espera o texto revisado aparecer
  await expect(page.getByText("Olá, este é um teste revisado.")).toBeVisible({ timeout: 10000 });
  const reviewedTab = page.getByRole("tab", { name: "Revisada por IA" });
  await expect(reviewedTab).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("status")).toHaveCount(0);
});

test("processing page shows elapsed time and duration while transcribing", async ({ page }) => {
  await page.addInitScript(
    ({ id }) => {
      window.sessionStorage.setItem(`transcription:${id}`, "test-token");
    },
    { id: jobId },
  );
  await page.route(`**/api/v1/transcriptions/${jobId}`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        id: jobId,
        original_filename: "reuniao.wav",
        mime_type: "audio/wav",
        size: 1024,
        duration: 300,
        language: "pt",
        status: "transcribing",
        progress: 60,
        error_message: null,
        processed_seconds: 120,
        created_at: new Date().toISOString(),
        completed_at: null,
        expires_at: new Date(Date.now() + 86_400_000).toISOString(),
        result: null,
      }),
    });
  });

  await page.goto(`/processando/${jobId}`);
  await expect(page.getByText("Transformando fala em texto")).toBeVisible();
  await expect(page.getByText("Transcrevendo 2:00 de 5:00")).toBeVisible();
  await expect(page.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "60");
});
