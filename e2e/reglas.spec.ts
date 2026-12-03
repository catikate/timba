import { expect, test } from "@playwright/test";

test("explains every game and the room rules", async ({ page }) => {
  const response = await page.goto("/reglas");

  expect(response?.status()).toBe(200);
  expect(response?.request().redirectedFrom()).toBeNull();
  await expect(page.getByRole("heading", { level: 1, name: "Cómo se juega" })).toBeVisible();
  for (const id of ["truco", "ajedrez", "sudoku", "garabato", "sala"]) {
    await expect(page.locator(`a[href="#${id}"]`)).toBeVisible();
    await expect(page.locator(`section#${id} h2`)).toBeVisible();
    await expect(page.locator(`section#${id} li`).first()).toBeVisible();
  }
});

test("goes back to the lobby", async ({ page }) => {
  await page.goto("/reglas");
  await page.getByRole("link", { name: "Volver al lobby" }).click();

  await expect(page.getByRole("heading", { level: 1, name: "Timba" })).toBeVisible();
});

test("says when an empty room is deleted", async ({ page }) => {
  await page.goto("/reglas");

  // docs/architecture.md, "Room lifecycle": rooms expire after 30 minutes without connections.
  await expect(page.locator("#sala")).toContainText("La sala se borra si queda vacía 30 minutos.");
});
