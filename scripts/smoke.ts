// `npm run smoke -- <url>`: post-deploy check against a live URL.
import { smoke } from "./lib/smoke.ts";

const url = process.argv[2] ?? process.env["SMOKE_URL"];

if (!url) {
  console.error("Usage: npm run smoke -- <url> (or set SMOKE_URL)");
  process.exitCode = 1;
} else {
  const problems = await smoke(url, (target) => fetch(target, { signal: AbortSignal.timeout(10_000) }));
  for (const problem of problems) console.error(problem);
  if (problems.length > 0) process.exitCode = 1;
  else console.log(`smoke ok: ${url}`);
}
