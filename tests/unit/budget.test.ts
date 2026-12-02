import { randomBytes } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { checkBudgets, type PageBudget } from "../../scripts/lib/budget.ts";

let dist: string;
beforeEach(() => {
  dist = mkdtempSync(join(tmpdir(), "timba-budget-"));
});
afterEach(() => {
  rmSync(dist, { recursive: true, force: true });
});

function write(path: string, content: string): void {
  mkdirSync(dirname(join(dist, path)), { recursive: true });
  writeFileSync(join(dist, path), content);
}

// Random data barely compresses, so the gzipped size stays close to `bytes`.
const noise = (bytes: number): string => `const x="${randomBytes(bytes).toString("base64").slice(0, bytes)}";`;

const lobby: PageBudget = { name: "lobby", html: "index.html", maxBytes: 2048, required: true };
const check = (budget: PageBudget = lobby) => {
  const [result] = checkBudgets(dist, [budget]);
  if (!result) throw new Error("no result");
  return result;
};

describe("bundle budget", () => {
  it("passes a page without JavaScript", () => {
    write("index.html", "<h1>TIMBA</h1>");
    expect(check()).toMatchObject({ status: "ok", bytes: 0 });
  });

  it("fails a page whose script is over the limit", () => {
    write("index.html", '<script type="module" src="/_astro/a.js"></script>');
    write("_astro/a.js", noise(8000));
    expect(check().status).toBe("over");
  });

  it("counts inline scripts", () => {
    write("index.html", `<script>${noise(8000)}</script>`);
    expect(check().status).toBe("over");
  });

  it("ignores JSON data scripts", () => {
    write("index.html", `<script type="application/ld+json">${noise(8000)}</script>`);
    expect(check()).toMatchObject({ status: "ok", bytes: 0 });
  });

  it("follows static and dynamic imports", () => {
    write("index.html", '<script type="module" src="/_astro/a.js"></script>');
    write("_astro/a.js", 'import{b}from"./b.js";import("./c.js");');
    write("_astro/b.js", 'export const b=1;import"./a.js";');
    write("_astro/c.js", noise(8000));
    expect(check().status).toBe("over");
  });

  it("counts the files of Astro islands and module preloads", () => {
    write(
      "index.html",
      '<link rel="modulepreload" href="/p.js"><astro-island component-url="/i.js" renderer-url="/r.js"></astro-island>',
    );
    for (const file of ["p.js", "i.js", "r.js"]) write(file, noise(900));
    expect(check().status).toBe("over");
  });

  it("counts a shared file once", () => {
    write("index.html", '<script src="/a.js"></script><script src="/a.js"></script>');
    write("a.js", noise(1500));
    expect(check().status).toBe("ok");
  });

  it("fails when a referenced script is missing", () => {
    write("index.html", '<script src="/gone.js"></script>');
    expect(() => check()).toThrow(/gone\.js/);
  });

  it("fails on third-party scripts", () => {
    write("index.html", '<script src="https://example.com/x.js"></script>');
    expect(() => check()).toThrow(/external/i);
  });

  it("reports a required page that was not built as missing", () => {
    expect(check().status).toBe("missing");
  });

  it("skips an optional page that was not built", () => {
    expect(check({ ...lobby, required: false }).status).toBe("skipped");
  });
});
