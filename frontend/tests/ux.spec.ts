import { expect, Page, test } from "@playwright/test";

const jobId = "33333333-3333-4333-8333-333333333333";
const endpoint = `**/api/v1/transcriptions/${jobId}`;
const segments = Array.from({ length: 60 }, (_, index) => ({
  start: index * 6,
  end: index * 6 + 5,
  text: `Trecho número ${index + 1} da reunião de condomínio.`,
}));

function job(overrides: Record<string, unknown> = {}, result: Record<string, unknown> | null = {}) {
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
    result: result && {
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
    ...overrides,
  });
}
const transcribing = () => job({ status: "transcribing", progress: 40, processed_seconds: 120 }, null);

async function signIn(page: Page) {
  await page.addInitScript((id) => sessionStorage.setItem(`transcription:${id}`, "token"), jobId);
}
async function serve(page: Page, body: () => string) {
  await signIn(page);
  await page.route(endpoint, (route) => route.fulfill({ contentType: "application/json", body: body() }));
}

test("queda de rede não encerra o acompanhamento", async ({ page }) => {
  await signIn(page);
  let online = false;
  await page.route(endpoint, (route) =>
    online ? route.fulfill({ contentType: "application/json", body: transcribing() }) : route.abort(),
  );
  await page.goto(`/processando/${jobId}`);
  await expect(page.getByText("Sem conexão com o servidor.")).toBeVisible();
  await expect(page.getByText("Failed to fetch")).toHaveCount(0);
  online = true;
  // Sem clicar em nada: volta sozinho.
  await expect(page.getByText("Transcrevendo 2:00 de 6:00")).toBeVisible({ timeout: 10000 });
  await expect(page.getByText("Sem conexão com o servidor.")).toHaveCount(0);
});

test("transcrição inexistente para de consultar e oferece saída", async ({ page }) => {
  await signIn(page);
  let calls = 0;
  await page.route(endpoint, (route) => {
    calls += 1;
    return route.fulfill({ status: 404, body: '{"detail":"Transcrição não encontrada."}' });
  });
  await page.goto(`/processando/${jobId}`);
  await expect(page.getByRole("heading", { name: "Transcrição indisponível" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Escolher outro arquivo" })).toBeVisible();
  await page.waitForTimeout(2500);
  expect(calls).toBe(1);
});

test("falha troca o título e some com a barra de progresso", async ({ page }) => {
  await serve(page, () =>
    job({ status: "failed", progress: 30, error_message: "Não foi possível ler o áudio." }, null),
  );
  await page.goto(`/processando/${jobId}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Não foi possível transcrever");
  await expect(page.getByRole("alert")).toHaveText("Não foi possível ler o áudio.");
  await expect(page.getByRole("progressbar")).toHaveCount(0);
});

test("resultado aberto antes da hora vai para o acompanhamento e volta pronto", async ({ page }) => {
  let ready = false;
  await serve(page, () => (ready ? job() : transcribing()));
  await page.goto(`/resultado/${jobId}`);
  await expect(page).toHaveURL(new RegExp(`/processando/${jobId}$`));
  await expect(page.getByRole("progressbar")).toBeVisible();
  ready = true;
  await expect(page.getByText("Trecho número 1 da reunião")).toBeVisible({ timeout: 10000 });
  await expect(page).toHaveURL(new RegExp(`/resultado/${jobId}$`));
});

test("concluída sem resultado gravado continua consultando", async ({ page }) => {
  let calls = 0;
  await serve(page, () => (++calls < 3 ? job({}, null) : job()));
  await page.goto(`/resultado/${jobId}`);
  await expect(page.getByText("Trecho número 1 da reunião")).toBeVisible({ timeout: 10000 });
});

test("erro de conexão no resultado permite tentar de novo", async ({ page }) => {
  await signIn(page);
  let online = false;
  await page.route(endpoint, (route) =>
    online ? route.fulfill({ contentType: "application/json", body: job() }) : route.abort(),
  );
  await page.goto(`/resultado/${jobId}`);
  await expect(page.getByRole("alert")).toContainText("Sem conexão com o servidor.");
  online = true;
  await page.getByRole("button", { name: "Tentar de novo" }).click();
  await expect(page.getByText("Trecho número 1 da reunião")).toBeVisible();
});

test("remover o arquivo limpa o erro e permite escolher o mesmo de novo", async ({ page }) => {
  await page.goto("/");
  const input = page.getByLabel("Selecionar arquivo de áudio ou vídeo");
  const alert = page.getByText("Formato de arquivo não suportado.");
  await input.setInputFiles({ name: "notas.pdf", mimeType: "application/pdf", buffer: Buffer.from("x") });
  await expect(alert).toBeVisible();
  await page.getByRole("button", { name: "Remover arquivo selecionado" }).click();
  await expect(alert).toHaveCount(0);
  expect(await input.evaluate((element: HTMLInputElement) => element.files?.length)).toBe(0);
});

test("timestamps só aparecem como opção na versão original", async ({ page }) => {
  await serve(page, () => job({}, { reviewed_text: "Texto revisado.", ai_status: "completed" }));
  await page.goto(`/resultado/${jobId}`);
  await expect(page.getByText("Texto revisado.")).toBeVisible();
  await expect(page.getByLabel("Mostrar timestamps")).toHaveCount(0);
  await page.getByRole("tab", { name: "Original" }).click();
  await expect(page.getByLabel("Mostrar timestamps")).toBeVisible();
});

test("copiar e baixar ficam visíveis no celular sem rolar", async ({ page }, info) => {
  test.skip(info.project.name !== "mobile", "barra só existe em telas estreitas");
  await serve(page, () => job());
  await page.route(`${endpoint}/download/srt**`, (route) => route.fulfill({ body: "1" }));
  await page.goto(`/resultado/${jobId}`);
  const bar = page.getByRole("group", { name: "Ações da transcrição" });
  await expect(bar.getByRole("button", { name: "Copiar texto" })).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole("button", { name: "Excluir transcrição" })).toHaveCount(0);
  const download = page.waitForEvent("download");
  await bar.getByRole("button", { name: "Baixar", exact: true }).click();
  await bar.getByRole("button", { name: "SRT" }).click();
  expect((await download).suggestedFilename()).toBe("reuniao.srt");
  await expect(bar.getByRole("button", { name: "SRT" })).toHaveCount(0);
});

test("no toque, copiar trecho fica visível e o menu tem área adequada", async ({ page }, info) => {
  test.skip(info.project.name !== "mobile", "depende de tela sem mouse");
  await serve(page, () => job());
  await page.goto(`/resultado/${jobId}`);
  await expect(page.getByRole("button", { name: "Copiar trecho de 00:00" })).toHaveCSS("opacity", "1");
  const box = await page.getByRole("button", { name: "Abrir menu" }).boundingBox();
  expect(box?.height).toBeGreaterThanOrEqual(44);
});
