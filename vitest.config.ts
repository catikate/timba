import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

// Contract and room tests run inside workerd; unit and Gherkin tests run in Node.
const workerd = (name: string) => ({
  plugins: [
    cloudflareTest({
      wrangler: { configPath: "./wrangler.jsonc" },
      // A dummy value: the real secret never lives in the repository.
      miniflare: { bindings: { IP_SALT: "test-salt" } },
    }),
  ],
  test: { name, include: [`tests/${name}/**/*.test.ts`] },
});

export default defineConfig({
  test: {
    projects: [
      { test: { name: "unit", include: ["tests/unit/**/*.test.ts"] } },
      { test: { name: "gherkin", include: ["tests/gherkin/**/*.spec.ts"] } },
      workerd("contract"),
      workerd("room"),
    ],
  },
});
