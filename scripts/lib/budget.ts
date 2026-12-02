import { existsSync, readFileSync } from "node:fs";
import { join, posix } from "node:path";
import { gzipSync } from "node:zlib";

export type PageBudget = { name: string; html: string; maxBytes: number; required: boolean };
export type BudgetResult = PageBudget & { status: "ok" | "over" | "missing" | "skipped"; bytes: number };

const SCRIPT_TAG = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
const PRELOAD_TAG = /<link\b[^>]*\brel=["']modulepreload["'][^>]*>/gi;
const ISLAND_URL = /\b(?:component-url|renderer-url|before-hydration-url)=["']([^"']+)["']/gi;
// Static and dynamic imports of relative or root files, as minifiers write them.
const IMPORT = /(?:\bfrom|\bimport)\s*\(?\s*["'`]((?:\.{1,2})?\/[^"'`\s]+\.m?js)["'`]/g;

const attribute = (tag: string, name: string): string | undefined =>
  new RegExp(`\\s${name}=["']([^"']*)["']`, "i").exec(tag)?.[1];

const isJavaScript = (type: string | undefined): boolean =>
  type === undefined || type === "" || type === "module" || type === "text/javascript";

function pageScripts(html: string): { urls: string[]; inline: string[] } {
  const urls: string[] = [];
  const inline: string[] = [];
  for (const [, attributes = "", body = ""] of html.matchAll(SCRIPT_TAG)) {
    if (!isJavaScript(attribute(attributes, "type"))) continue;
    const src = attribute(attributes, "src");
    if (src) urls.push(src);
    else if (body.trim()) inline.push(body);
  }
  for (const [tag] of html.matchAll(PRELOAD_TAG)) {
    const href = attribute(tag, "href");
    if (href) urls.push(href);
  }
  for (const [, url = ""] of html.matchAll(ISLAND_URL)) urls.push(url);
  return { urls, inline };
}

/** Gzipped bytes of all the JavaScript a built page can load, each file counted once. */
function pageBytes(dist: string, htmlFile: string): number {
  const { urls, inline } = pageScripts(readFileSync(join(dist, htmlFile), "utf8"));
  let bytes = inline.reduce((sum, code) => sum + gzipSync(code).length, 0);
  const queue = urls.map((url) => ({ url, from: "/" }));
  const seen = new Set<string>();

  for (let next = queue.pop(); next; next = queue.pop()) {
    if (/^(?:[a-z]+:)?\/\//i.test(next.url)) throw new Error(`external script in ${htmlFile}: ${next.url}`);
    const path = posix.resolve(next.from, next.url.split(/[?#]/)[0] ?? "");
    if (seen.has(path)) continue;
    seen.add(path);
    const file = join(dist, path);
    if (!existsSync(file)) throw new Error(`script referenced by ${htmlFile} not found: ${path}`);
    const code = readFileSync(file, "utf8");
    bytes += gzipSync(code).length;
    for (const [, url = ""] of code.matchAll(IMPORT)) queue.push({ url, from: posix.dirname(path) });
  }
  return bytes;
}

export function checkBudgets(dist: string, budgets: PageBudget[]): BudgetResult[] {
  return budgets.map((budget) => {
    if (!existsSync(join(dist, budget.html))) {
      return { ...budget, status: budget.required ? "missing" : "skipped", bytes: 0 };
    }
    const bytes = pageBytes(dist, budget.html);
    return { ...budget, status: bytes > budget.maxBytes ? "over" : "ok", bytes };
  });
}
