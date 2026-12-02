import { defineConfig, devices } from "@playwright/test";

const port = 8788;
const ci = Boolean(process.env["CI"]);

// Serves the built site and the Worker together, as in production. Run `npm run build` first.
export default defineConfig({
  testDir: "./e2e",
  forbidOnly: ci,
  reporter: ci ? [["list"], ["html", { open: "never" }]] : "list",
  use: { baseURL: `http://127.0.0.1:${port}` },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: `wrangler dev --ip 127.0.0.1 --port ${port}`,
    // A port check, so a broken home page fails its test instead of timing out the server.
    port,
    reuseExistingServer: false,
  },
});
