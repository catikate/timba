// @ts-check
import { defineConfig } from "astro/config";

// Static output only: pages cost no Worker CPU (docs/architecture.md).
export default defineConfig({ output: "static" });
