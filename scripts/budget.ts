// `npm run budget`: fails when a page ships more JavaScript than docs/frontend.md allows.
import { checkBudgets } from "./lib/budget.ts";

const KB = 1024;
const results = checkBudgets("dist", [
  { name: "lobby", html: "index.html", maxBytes: 15 * KB, required: true },
  // Make this required once /sala exists (phase 2).
  { name: "room", html: "sala/index.html", maxBytes: 140 * KB, required: false },
]);

for (const { name, status, bytes, maxBytes } of results) {
  console.log(`${name}: ${status} (${(bytes / KB).toFixed(1)} KB gzipped, limit ${maxBytes / KB} KB)`);
}
if (results.some((r) => r.status === "over" || r.status === "missing")) process.exitCode = 1;
