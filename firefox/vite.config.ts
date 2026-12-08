import { defineConfig } from "vite";

// Relative asset URLs let the built page run from a chrome-extension:// origin.
export default defineConfig({
  base: "./",
  publicDir: "public",
});
