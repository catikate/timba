import { expect, test } from "@playwright/test";

test("home page is served in Rioplatense Spanish", async ({ page }) => {
  const response = await page.goto("/");

  expect(response?.status()).toBe(200);
  await expect(page.locator("html")).toHaveAttribute("lang", "es-AR");
  await expect(page.getByRole("heading", { level: 1, name: "TIMBA" })).toBeVisible();
});

test("API paths reach the Worker", async ({ request }) => {
  const response = await request.get("/api/nope");

  expect(response.status()).toBe(404);
  expect(await response.json()).toEqual({ error: "not_found" });
});
