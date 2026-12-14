import { expect, test } from "@playwright/test";

function collectConsoleErrors(page: import("@playwright/test").Page) {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  page.on("pageerror", (error) => errors.push(error.message));
  return errors;
}

test.describe("sem JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("pré-renderização entrega o conteúdo", async ({ page }) => {
    await page.goto("/guias/txt-srt-vtt");
    await expect(page).toHaveTitle("Diferença entre TXT, SRT, VTT e JSON | Transcreve");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Diferença entre TXT, SRT, VTT e JSON");
    await expect(page.locator("main")).toContainText("SRT");
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", /\/guias\/txt-srt-vtt$/);
    await expect(page.locator('script[type="application/ld+json"]')).toHaveCount(0);
  });

  test("início traz os dados estruturados inline", async ({ page }) => {
    await page.goto("/");
    const data = JSON.parse((await page.locator('script[type="application/ld+json"]').textContent()) || "{}");
    expect(data["@type"]).toBe("WebApplication");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Seu áudio vira texto. Simples assim.");
  });
});

for (const [path, heading] of [
  ["/privacidade", "Política de privacidade"],
  ["/termos", "Termos de uso"],
  ["/cookies", "Política de cookies"],
  ["/precisao", "Aviso sobre precisão"],
  ["/contato", "Contato"],
]) {
  test(`página legal ${path} mostra o próprio conteúdo e hidrata sem erros`, async ({ page }) => {
    const errors = collectConsoleErrors(page);
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(heading);
    await expect(page).toHaveTitle(`${heading} | Transcreve`);
    expect(errors).toEqual([]);
  });
}

test("rota inexistente mostra 404 e não é indexada", async ({ page }) => {
  await page.goto("/nao-existe");
  await expect(page.getByRole("heading", { name: "Página não encontrada" })).toBeVisible();
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex,nofollow");
  await expect(page).toHaveTitle("Página não encontrada | Transcreve");
});

test("navegar entre páginas atualiza título e canonical", async ({ page }) => {
  await page.goto("/guias");
  await page
    .getByRole("link", { name: /Diferença entre TXT, SRT, VTT e JSON/ })
    .first()
    .click();
  await expect(page).toHaveTitle("Diferença entre TXT, SRT, VTT e JSON | Transcreve");
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", /\/guias\/txt-srt-vtt$/);
});

test("validação recusa formato não suportado e arquivo grande demais", async ({ page }) => {
  await page.goto("/");
  const input = page.getByLabel("Selecionar arquivo de áudio ou vídeo");
  await input.setInputFiles({
    name: "planilha.xlsx",
    mimeType: "application/vnd.ms-excel",
    buffer: Buffer.from("x"),
  });
  await expect(page.getByText("Formato de arquivo não suportado.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Iniciar transcrição" })).toBeDisabled();

  // O Playwright não envia arquivos acima de 50 MB: o tamanho é simulado no próprio navegador.
  await input.evaluate((element: HTMLInputElement) => {
    const file = new File(["x"], "enorme.wav", { type: "audio/wav" });
    Object.defineProperty(file, "size", { value: 501 * 1024 * 1024 });
    const transfer = new DataTransfer();
    transfer.items.add(file);
    Object.defineProperty(element, "files", { value: [file], configurable: true });
    element.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await expect(page.getByText(/Arquivo muito grande/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Iniciar transcrição" })).toBeDisabled();
});

test("menu mobile abre, fecha com Esc e fecha ao navegar", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "mobile", "menu só existe em telas pequenas");
  await page.goto("/");
  const button = page.getByRole("button", { name: "Abrir menu" });
  await button.click();
  const menu = page.getByRole("navigation", { name: "Menu mobile" });
  await expect(menu).toBeVisible();
  await expect(page.getByRole("button", { name: "Fechar menu" })).toHaveAttribute("aria-expanded", "true");
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();

  await page.getByRole("button", { name: "Abrir menu" }).click();
  await menu.getByRole("link", { name: "Guias" }).click();
  await expect(page).toHaveURL(/\/guias$/);
  await expect(menu).toBeHidden();
});

test("soltar arquivo fora do card só seleciona, não envia", async ({ page }) => {
  let uploads = 0;
  await page.route("**/api/v1/transcriptions", (route) => {
    uploads += 1;
    return route.abort();
  });
  await page.goto("/");
  await page
    .locator("h1")
    .first()
    .evaluate((element) => {
      const transfer = new DataTransfer();
      transfer.items.add(new File(["RIFF"], "solto.mp3", { type: "audio/mpeg" }));
      element.dispatchEvent(
        new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: transfer }),
      );
    });
  await expect(page.getByText("solto.mp3")).toBeVisible();
  await expect(page.getByRole("button", { name: "Iniciar transcrição" })).toBeEnabled();
  expect(uploads).toBe(0);
});
