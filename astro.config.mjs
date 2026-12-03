// @ts-check
import react from "@astrojs/react";
import { defineConfig } from "astro/config";

// Static output only: pages cost no Worker CPU (docs/architecture.md).
export default defineConfig({
  output: "static",
  // `/reglas` is served from reglas.html without a redirect.
  build: { format: "file", inlineStylesheets: "never" },
  trailingSlash: "never",
  // Used only by the room app (docs/adr/0005-lobby-without-react.md).
  integrations: [react()],
  vite: {
    // The CSP in public/_headers forbids data: URLs.
    build: { assetsInlineLimit: 0 },
    // `npm run dev` talks to `wrangler dev` on its default port.
    server: { proxy: { "/api": { target: "http://127.0.0.1:8787", ws: true } } },
  },
});
