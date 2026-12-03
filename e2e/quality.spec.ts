// Checks every static page against docs/frontend.md (layout, targets, contrast) and architecture.md (headers).
import { expect, test } from "@playwright/test";
import { smoke } from "../scripts/lib/smoke.ts";

function required(baseURL: string | undefined): string {
  if (!baseURL) throw new Error("baseURL is not configured");
  return baseURL;
}

test("pages answer with the security headers", async ({ baseURL }) => {
  expect(await smoke(required(baseURL), (url) => fetch(url))).toEqual([]);
});

for (const path of ["/", "/reglas"]) {
  test.describe(path, () => {
    test("loads only its own files, without errors", async ({ page, baseURL }) => {
      const origin = required(baseURL);
      const problems: string[] = [];
      page.on("console", (message) => message.type() === "error" && problems.push(message.text()));
      page.on("pageerror", (error) => problems.push(error.message));
      page.on("request", (request) => {
        if (!request.url().startsWith(origin)) problems.push(`third party: ${request.url()}`);
      });

      await page.goto(path, { waitUntil: "networkidle" });
      const failedFonts = await page.evaluate(async () => {
        await document.fonts.ready;
        return [...document.fonts].filter((font) => font.status === "error").map((font) => font.family);
      });

      expect(problems).toEqual([]);
      expect(failedFonts).toEqual([]);
      const loaded = await page.evaluate(() =>
        [...document.fonts].filter((font) => font.status === "loaded").map((font) => font.family.replaceAll('"', "")),
      );
      expect(loaded).toContain("Anton");
    });

    test("has no horizontal scroll at 360 px", async ({ page }) => {
      await page.setViewportSize({ width: 360, height: 740 });
      await page.goto(path);

      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
    });

    test("has targets of 44 px or more", async ({ page }) => {
      await page.goto(path);
      const small = await page.evaluate(() =>
        [...document.querySelectorAll("a, button, input:not([type=checkbox]), label:has([type=checkbox])")]
          .filter((element) => element.getBoundingClientRect().height < 44)
          .map((element) => element.outerHTML.slice(0, 80)),
      );

      expect(small).toEqual([]);
    });

    test("has AA contrast for its text", async ({ page }) => {
      await page.goto(path);
      const failures = await page.evaluate(() => {
        const luminance = (color: string) => {
          const [r = 0, g = 0, b = 0] = (color.match(/[\d.]+/g) ?? []).slice(0, 3).map((part) => {
            const channel = Number(part) / 255;
            return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
          });
          return 0.2126 * r + 0.7152 * g + 0.0722 * b;
        };
        const ratio = (a: string, b: string) => {
          const [low = 0, high = 0] = [luminance(a), luminance(b)].sort((x, y) => x - y);
          return (high + 0.05) / (low + 0.05);
        };
        const background = (element: Element | null): string => {
          if (!element) return "rgb(255, 255, 255)";
          const color = getComputedStyle(element).backgroundColor;
          return color === "rgba(0, 0, 0, 0)" ? background(element.parentElement) : color;
        };
        const found: string[] = [];
        for (const element of document.querySelectorAll<HTMLElement>("body *")) {
          const placeholder = element instanceof HTMLInputElement ? element.placeholder : "";
          const text = [...element.childNodes]
            .filter((node) => node.nodeType === Node.TEXT_NODE)
            .map((node) => node.textContent?.trim())
            .join("");
          if ((!text && !placeholder) || element.closest("[aria-hidden=true], script, style")) continue;
          const style = getComputedStyle(element, placeholder ? "::placeholder" : null);
          const size = parseFloat(style.fontSize);
          const needed = size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 700) ? 3 : 4.5;
          const behind = background(element);
          // An outline of 1px or more carries the letter shape, so either colour may give the contrast.
          const colors = [style.color];
          if (parseFloat(style.webkitTextStrokeWidth) >= 1) colors.push(style.webkitTextStrokeColor);
          const best = Math.max(...colors.map((color) => ratio(color, behind)));
          if (best < needed) found.push(`"${text || placeholder}" ${style.color} on ${behind}: ${best.toFixed(2)}`);
        }
        return found;
      });

      expect(failures).toEqual([]);
    });
  });
}
