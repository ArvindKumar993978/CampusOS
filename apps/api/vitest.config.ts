import fs from "node:fs";
import { defineConfig } from "vitest/config";

export default defineConfig({
  root: fs.realpathSync(import.meta.dirname),
  server: {
    fs: {
      strict: false,
    },
  },
});
