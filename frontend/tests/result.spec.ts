import { expect, Page, test } from "@playwright/test";

const jobId = "22222222-2222-4222-8222-222222222222";

/** WAV PCM 16 kHz mono com `seconds` de silêncio: o navegador consegue tocar. */
function silentWav(seconds: number): Buffer {
  const sampleRate = 16000;
  const dataSize = sampleRate * seconds * 2;
  const buffer = Buffer.alloc(44 + dataSize);
  buffer.write("RIFF", 0);
  buffer.writeUInt32LE(36 + dataSize, 4);
  buffer.write("WAVE", 8);
  buffer.write("fmt ", 12);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * 2, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write("data", 36);
  buffer.writeUInt32LE(dataSize, 40);
  return buffer;
}

const segments = [
  { start: 0, end: 0.9, text: "Abertura da reunião de condomínio." },
  { start: 1.2, end: 2, text: "Votação do orçamento e da reunião seguinte." },
];

async function mockJob(page: Page) {
  await page.route("**/api/v1/transcriptions", async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    await route.fulfill({
      status: 202,
      contentType: "application/json",
      body: JSON.stringify({
        id: jobId,
        access_token: "token-123",
        status: "pending",
        expires_at: new Date(Date.now() + 86_400_000).toISOString(),
      }),
    });
  });
  await page.route(`**/api/v1/transcriptions/${jobId}`, async (route) => {
    const token = route.request().headers()["x-transcription-token"];
    if (!token) return route.fulfill({ status: 404, body: '{"detail":"não encontrado"}' });
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        id: jobId,
        original_filename: "reuniao.wav",
        mime_type: "audio/wav",
        size: 64044,
        duration: 2,
        language: "pt",
        status: "completed",
        progress: 100,
        error_message: null,
        processed_seconds: 2,
        created_at: new Date().toISOString(),
        completed_at: new Date().toISOString(),
        expires_at: new Date(Date.now() + 86_400_000).toISOString(),
        result: {
          raw_text: segments.map((segment) => segment.text).join(" "),
          reviewed_text: null,
          summary: null,
          title: null,
          topics: null,
          tasks: null,
          decisions: null,
          detected_language: "pt",
          segments,
          ai_processed: false,
          ai_status: null,
        },
      }),
    });
  });
}

test("player aparece após o upload e o timestamp leva ao trecho", async ({ page }) => {
  await mockJob(page);
  await page.goto("/");
  await page
    .getByLabel("Selecionar arquivo de áudio ou vídeo")
    .setInputFiles({ name: "reuniao.wav", mimeType: "audio/wav", buffer: silentWav(2) });
  await page.getByRole("button", { name: "Iniciar transcrição" }).click();
  await expect(page).toHaveURL(new RegExp(`/resultado/${jobId}$`));

  const audio = page.locator("audio");
  await expect(page.getByRole("button", { name: "Tocar", exact: true })).toBeVisible();
  await expect
    .poll(() => audio.evaluate((element: HTMLAudioElement) => element.readyState))
    .toBeGreaterThan(0);
  await page.getByRole("button", { name: "Tocar a partir de 00:01" }).click();
  await expect
    .poll(() => audio.evaluate((element: HTMLAudioElement) => element.currentTime))
    .toBeGreaterThanOrEqual(1.2);
});

test("sem o arquivo local, mostra aviso no lugar do player", async ({ page }) => {
  await mockJob(page);
  await page.goto(`/resultado/${jobId}#t=token-123`);
  await expect(page.getByText("O player só fica disponível na mesma aba")).toBeVisible();
  await expect(page.locator("audio")).toHaveCount(0);
});

test("link de acesso: token vai para a sessão e sai da URL", async ({ page }) => {
  await mockJob(page);
  await page.goto(`/resultado/${jobId}#t=abc`);
  await expect(page.getByText("Abertura da reunião de condomínio.")).toBeVisible();
  expect(new URL(page.url()).hash).toBe("");
  expect(await page.evaluate((id) => sessionStorage.getItem(`transcription:${id}`), jobId)).toBe("abc");
});

test("copiar link de acesso gera a URL com o token", async ({ page, context, browserName }) => {
  test.skip(browserName !== "chromium", "permissão de clipboard só no Chromium");
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await mockJob(page);
  await page.goto(`/resultado/${jobId}#t=token-123`);
  await page.getByRole("button", { name: "Mais ações" }).click();
  await page.getByRole("button", { name: "Copiar link de acesso" }).click();
  await expect(page.getByRole("button", { name: "Link copiado" })).toBeVisible();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toBe(`${new URL(page.url()).origin}/resultado/${jobId}#t=token-123`);
  await expect(page.getByText(/Quem tiver este link pode ver e excluir/)).toBeVisible();
});

test("busca ignora acentos e maiúsculas e navega entre ocorrências", async ({ page }) => {
  await mockJob(page);
  await page.goto(`/resultado/${jobId}#t=token-123`);
  const search = page.getByPlaceholder("Buscar na transcrição");
  await search.fill("REUNIAO");
  await expect(page.getByText("1 de 2")).toBeVisible();
  await expect(page.locator("mark")).toHaveCount(2);
  await page.getByRole("button", { name: "Próxima ocorrência" }).click();
  await expect(page.getByText("2 de 2")).toBeVisible();
  await search.fill("inexistente");
  await expect(page.getByText("Nenhum resultado")).toBeVisible();
});

test("botão de copiar trecho é alcançável pelo teclado", async ({ page }) => {
  await mockJob(page);
  await page.goto(`/resultado/${jobId}#t=token-123`);
  const copy = page.getByRole("button", { name: "Copiar trecho de 00:01" });
  await copy.focus();
  await expect(copy).toBeFocused();
  await expect(copy).toHaveCSS("opacity", "1");
});
