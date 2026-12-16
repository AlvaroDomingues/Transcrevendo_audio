import { expect, Locator, Page, test } from "@playwright/test";

const jobId = "55555555-5555-4555-8555-555555555555";

/** WAV PCM 16 bits mono: tom alto na primeira metade, silêncio na segunda. */
function halfToneWav(seconds: number): Buffer {
  const rate = 8000;
  const frames = rate * seconds;
  const buffer = Buffer.alloc(44 + frames * 2);
  buffer.write("RIFF", 0);
  buffer.writeUInt32LE(36 + frames * 2, 4);
  buffer.write("WAVEfmt ", 8);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(rate, 24);
  buffer.writeUInt32LE(rate * 2, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write("data", 36);
  buffer.writeUInt32LE(frames * 2, 40);
  for (let frame = 0; frame < frames / 2; frame += 1)
    buffer.writeInt16LE(Math.round(20_000 * Math.sin((frame * 2 * Math.PI * 440) / rate)), 44 + frame * 2);
  return buffer;
}

async function choose(page: Page, buffer: Buffer, name = "tom.wav") {
  await page
    .getByLabel("Selecionar arquivo de áudio ou vídeo")
    .setInputFiles({ name, mimeType: "audio/wav", buffer });
}

function heights(scope: Locator): Promise<number[]> {
  return scope
    .locator("svg[preserveAspectRatio=none] rect")
    .evaluateAll((bars) => bars.map((bar) => Number(bar.getAttribute("height"))));
}

/** A onda precisa refletir o arquivo: alta onde há som, rasa onde há silêncio. */
async function expectHalfTone(scope: Locator) {
  await expect.poll(async () => Math.max(...(await heights(scope)))).toBeGreaterThan(0.8);
  const bars = await heights(scope);
  const middle = bars.length / 2;
  expect(Math.min(...bars.slice(1, middle - 2))).toBeGreaterThan(0.8);
  expect(Math.max(...bars.slice(middle + 2))).toBeLessThan(0.1);
}

function job(status: string, processedSeconds: number, withResult: boolean) {
  return JSON.stringify({
    id: jobId,
    original_filename: "tom.wav",
    mime_type: "audio/wav",
    size: 1024,
    duration: 8,
    language: "pt",
    status,
    progress: 60,
    error_message: null,
    processed_seconds: processedSeconds,
    created_at: new Date().toISOString(),
    completed_at: null,
    expires_at: new Date(Date.now() + 86_400_000).toISOString(),
    result: withResult
      ? {
          raw_text: "Fala no fim.",
          reviewed_text: null,
          summary: null,
          title: null,
          topics: null,
          tasks: null,
          decisions: null,
          detected_language: "pt",
          // De propósito ao contrário do áudio: prova que o player usa o arquivo, e não os segmentos.
          segments: [{ start: 5, end: 8, text: "Fala no fim." }],
          ai_processed: false,
          ai_status: null,
        }
      : null,
  });
}

test("a onda do arquivo acompanha envio, processamento e player", async ({ page }) => {
  let done = false;
  await page.route("**/api/v1/transcriptions", (route) =>
    route.fulfill({
      status: 202,
      contentType: "application/json",
      body: JSON.stringify({ id: jobId, access_token: "token", status: "pending", expires_at: "" }),
    }),
  );
  await page.route(`**/api/v1/transcriptions/${jobId}`, (route) =>
    route.fulfill({
      contentType: "application/json",
      body: done ? job("completed", 8, true) : job("transcribing", 2, false),
    }),
  );
  await page.goto("/");
  await choose(page, halfToneWav(8));
  await expectHalfTone(page.getByRole("region", { name: "tom.wav" }));

  await page.getByRole("button", { name: "Iniciar transcrição" }).click();
  const progress = page.getByRole("progressbar");
  await expectHalfTone(progress);
  // 2 s de 8 s: um quarto da onda preenchido.
  const bars = await progress.locator("rect").count();
  await expect(progress.locator("rect.fill-cobalt")).toHaveCount(bars / 4);

  done = true;
  await expect(page).toHaveURL(new RegExp(`/resultado/${jobId}$`), { timeout: 10_000 });
  await expectHalfTone(page.getByRole("group", { name: "Player" }));
});

test("arquivo ilegível segue sem onda e continua podendo ser enviado", async ({ page }) => {
  await page.goto("/");
  await choose(page, Buffer.from("isto não é áudio"));
  const card = page.getByRole("region", { name: "tom.wav" });
  await expect(card).toBeVisible();
  await expect(card.locator("svg[preserveAspectRatio=none]")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Iniciar transcrição" })).toBeEnabled();
});

test("trocar de arquivo mostra a onda do novo, não a do anterior", async ({ page }) => {
  await page.goto("/");
  await choose(page, halfToneWav(8));
  await expectHalfTone(page.getByRole("region", { name: "tom.wav" }));
  await choose(page, Buffer.from("nada"), "outro.wav");
  const card = page.getByRole("region", { name: "outro.wav" });
  await expect(card.locator("svg[preserveAspectRatio=none]")).toHaveCount(0);
});

test("escolher e remover o arquivo mantém o foco do teclado no card", async ({ page }) => {
  await page.goto("/");
  await choose(page, halfToneWav(1));
  await expect(page.getByRole("heading", { name: "tom.wav" })).toBeFocused();
  await page.getByRole("button", { name: "Remover arquivo selecionado" }).click();
  await expect(page.getByRole("button", { name: "Selecionar arquivo", exact: true })).toBeFocused();
});
