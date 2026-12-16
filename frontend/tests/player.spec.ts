import { expect, Page, test } from "@playwright/test";

const jobId = "44444444-4444-4444-8444-444444444444";
const endpoint = `**/api/v1/transcriptions/${jobId}`;
const segments = Array.from({ length: 60 }, (_, index) => ({
  start: index * 6,
  end: index * 6 + 5,
  text: `Trecho número ${index + 1} da reunião de condomínio.`,
}));

function job(result: Record<string, unknown> = {}) {
  return JSON.stringify({
    id: jobId,
    original_filename: "reuniao.wav",
    mime_type: "audio/wav",
    size: 1024,
    duration: 360,
    language: "pt",
    status: "completed",
    progress: 100,
    error_message: null,
    processed_seconds: 360,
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
      ...result,
    },
  });
}

async function serve(page: Page, body = job()) {
  await page.addInitScript((id) => sessionStorage.setItem(`transcription:${id}`, "token"), jobId);
  await page.route(endpoint, (route) => route.fulfill({ contentType: "application/json", body }));
}

/** WAV PCM mono de 8 bits com silêncio. */
function silentWav(seconds: number): Buffer {
  const rate = 8000;
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + rate * seconds, 4);
  header.write("WAVEfmt ", 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(rate, 24);
  header.writeUInt32LE(rate, 28);
  header.writeUInt16LE(1, 32);
  header.writeUInt16LE(8, 34);
  header.write("data", 36);
  header.writeUInt32LE(rate * seconds, 40);
  return Buffer.concat([header, Buffer.alloc(rate * seconds, 128)]);
}

/** Passa pelo envio: o player só existe na aba que escolheu o arquivo. */
async function openWithPlayer(page: Page, buffer = silentWav(360)) {
  await page.route("**/api/v1/transcriptions", (route) =>
    route.fulfill({
      status: 202,
      contentType: "application/json",
      body: JSON.stringify({ id: jobId, access_token: "token", status: "pending", expires_at: "" }),
    }),
  );
  await serve(page);
  await page.goto("/");
  await page
    .getByLabel("Selecionar arquivo de áudio ou vídeo")
    .setInputFiles({ name: "reuniao.wav", mimeType: "audio/wav", buffer });
  await page.getByRole("button", { name: "Iniciar transcrição" }).click();
  await expect(page).toHaveURL(new RegExp(`/resultado/${jobId}$`));
}

test("player acompanha a rolagem, muda de posição e destaca o trecho", async ({ page }) => {
  await openWithPlayer(page);
  const player = page.getByRole("group", { name: "Player" });
  await expect(player).toBeVisible();
  await page.getByText("Trecho número 40 da reunião").scrollIntoViewIfNeeded();
  await expect(player).toBeInViewport({ ratio: 1 });

  await player.getByRole("slider").fill("60");
  await expect(player.getByText("01:00")).toBeVisible();
  await expect(page.getByText("Trecho número 11 da reunião de condomínio.")).toHaveCSS(
    "background-color",
    "rgb(255, 229, 102)",
  );

  await player.getByRole("button", { name: "Tocar", exact: true }).click();
  await player.getByRole("button", { name: "Pausar" }).click();
  await player.getByRole("button", { name: /Velocidade 1x/ }).click();
  await expect(player.getByRole("button", { name: /Velocidade 1,25x/ })).toBeVisible();
  expect(await page.locator("audio").evaluate((element: HTMLAudioElement) => element.playbackRate)).toBe(
    1.25,
  );
});

test("horário alinha com a primeira linha e os botões respeitam a margem", async ({ page }, info) => {
  const long = "Fala longa que ocupa várias linhas na tela. ".repeat(8).trim();
  await serve(page, job({ segments: [{ start: 0, end: 20, text: long }] }));
  await page.goto(`/resultado/${jobId}`);
  const stamp = await page.getByText("00:00", { exact: true }).boundingBox();
  const text = await page.getByText(long).boundingBox();
  if (!stamp || !text) throw new Error("trecho não renderizado");
  if (info.project.name === "desktop") expect(Math.abs(stamp.y - text.y)).toBeLessThan(8);
  else expect(stamp.y + stamp.height).toBeLessThanOrEqual(text.y + 4);
  const heading = await page.getByRole("heading", { level: 1 }).boundingBox();
  const more = await page.getByRole("button", { name: "Mais ações" }).boundingBox();
  if (!heading || !more) throw new Error("cabeçalho ou ações não renderizados");
  const viewport = page.viewportSize()?.width ?? 0;
  expect(more.x + more.width).toBeLessThanOrEqual(viewport - Math.min(heading.x, 20) + 1);
});

test("formato que o navegador não toca mostra aviso no lugar do player", async ({ page }) => {
  await openWithPlayer(page, Buffer.from("isto não é áudio"));
  await expect(
    page.getByText("Este navegador não consegue tocar este formato.").locator("visible=true"),
  ).toHaveCount(1);
  await expect(page.getByText("Trecho número 1 da reunião")).toBeVisible();
});

for (const withPlayer of [true, false]) {
  test(`busca continua à mão ao pular entre ocorrências, ${withPlayer ? "com" : "sem"} player`, async ({
    page,
  }) => {
    if (withPlayer) await openWithPlayer(page);
    else {
      await serve(page);
      await page.goto(`/resultado/${jobId}`);
    }
    const search = page.getByPlaceholder("Buscar na transcrição");
    // pressSequentially e click reais: falham se o campo ou as setas estiverem cobertos ou fora da tela.
    await search.pressSequentially("número 4");
    await expect(page.getByText("1 de 11")).toBeInViewport({ ratio: 1 });
    await page.getByRole("button", { name: "Ocorrência anterior" }).click();
    const last = page.locator('mark[data-match="10"]');
    await expect(last).toBeInViewport({ ratio: 1 });
    await expect(page.getByText("11 de 11")).toBeInViewport({ ratio: 1 });
    await expect(search).toBeInViewport({ ratio: 1 });

    // Nada por cima do campo nem da ocorrência.
    for (const target of [search, last]) {
      const uncovered = await target.evaluate((element) => {
        const box = element.getBoundingClientRect();
        const top = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
        return top !== null && (element.contains(top) || top.contains(element));
      });
      expect(uncovered).toBe(true);
    }
  });
}

test("resumo por IA aparece sem rolar a transcrição", async ({ page }, info) => {
  await serve(
    page,
    job({ reviewed_text: "Texto revisado.", summary: "Contas aprovadas.", tasks: ["Enviar ata"] }),
  );
  await page.goto(`/resultado/${jobId}`);
  if (info.project.name === "mobile") {
    await expect(page.getByText("Contas aprovadas.")).toBeHidden();
    await page.getByRole("button", { name: "Ver resumo por IA" }).click();
  }
  await expect(page.getByText("Contas aprovadas.")).toBeInViewport();
  await expect(page.getByText("Enviar ata")).toBeInViewport();
});

test("menu fecha com Esc devolvendo o foco e fecha ao clicar fora", async ({ page }) => {
  await serve(page);
  await page.goto(`/resultado/${jobId}`);
  const more = page.getByRole("button", { name: "Mais ações" });
  const remove = page.getByRole("button", { name: "Excluir transcrição" });
  await more.click();
  await expect(remove).toBeInViewport({ ratio: 1 });
  await page.keyboard.press("Escape");
  await expect(remove).toHaveCount(0);
  await expect(more).toBeFocused();
  await more.click();
  await page.getByRole("heading", { level: 1 }).click();
  await expect(remove).toHaveCount(0);
});

test("falha ao excluir aparece na tela e mantém a transcrição", async ({ page }) => {
  await serve(page);
  await page.route(endpoint, (route) =>
    route.request().method() === "DELETE" ? route.fulfill({ status: 403, body: "{}" }) : route.fallback(),
  );
  page.on("dialog", (dialog) => void dialog.accept());
  await page.goto(`/resultado/${jobId}`);
  await page.getByRole("button", { name: "Mais ações" }).click();
  await page.getByRole("button", { name: "Excluir transcrição" }).click();
  await expect(page.getByRole("alert")).toContainText("Não foi possível excluir a transcrição.");
  await expect(page.getByText("Trecho número 1 da reunião")).toBeVisible();
});
