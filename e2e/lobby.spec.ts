import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.goto("/");
});

test("shows the four games, each with its button", async ({ page }) => {
  const games = [
    ["Truco en vivo", "Sala truco"],
    ["Ajedrez", "Jaque ya"],
    ["Sudoku caliente", "Número 81"],
    ["Garabato", "Pintar"],
  ] as const;

  for (const [title, button] of games) {
    const card = page.getByRole("article").filter({ has: page.getByRole("heading", { level: 2, name: title }) });
    await expect(card.getByRole("button", { name: button })).toBeVisible();
  }
});

test("shows six decorative ads without links or buttons", async ({ page }) => {
  const ads = page.getByRole("complementary", { name: "Anuncios" });

  await expect(ads.getByRole("article")).toHaveCount(6);
  await expect(ads.getByRole("link")).toHaveCount(0);
  await expect(ads.getByRole("button")).toHaveCount(0);
  await expect(ads.getByRole("heading", { name: "Travos campeones" })).toBeVisible();
});

test("shows the entry coupon and no chat", async ({ page }) => {
  await expect(page.getByLabel("Alias")).toHaveAttribute("maxlength", "20");
  await expect(page.getByLabel("Pronombres")).toHaveAttribute("maxlength", "20");
  await expect(page.getByLabel("Código de sala")).toHaveAttribute("maxlength", "6");
  await expect(page.getByRole("checkbox", { name: /Acepto las reglas.*18 años/ })).not.toBeChecked();
  await expect(page.getByRole("button", { name: "Enviar cupón" })).toBeVisible();
  await expect(page.getByLabel("Tu mensaje")).toHaveCount(0);
});

test("does not send what is typed anywhere before rooms exist", async ({ page }) => {
  await page.getByLabel("Alias").fill("Luli");
  await page.getByLabel("Alias").press("Enter");
  await page.getByRole("button", { name: "Enviar cupón" }).click();

  expect(new URL(page.url()).pathname + new URL(page.url()).search).toBe("/");
});

test("links to the rules", async ({ page }) => {
  await page.getByRole("link", { name: "Cómo se juega y reglas" }).click();

  await expect(page).toHaveURL(/\/reglas$/);
});
