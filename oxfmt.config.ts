import { defineConfig } from "oxfmt";

import baseline from "./tools/baseline/oxfmt.ts";

export default defineConfig({
  ...baseline,
  ignorePatterns: [
    ...baseline.ignorePatterns,
    "**/coverage/**",
    "**/.wrangler/**",
    // Written by `fallow --save-baseline`.
    "fallow-baselines/**",
  ],
});
