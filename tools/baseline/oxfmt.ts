// Shared oxfmt options. A repo's oxfmt.config.ts spreads them and appends its own ignorePatterns.
export default {
  printWidth: 100,
  ignorePatterns: [
    "pnpm-lock.yaml",
    "**/node_modules/**",
    "**/dist/**",
    "**/.alchemy/**",
    "**/.turbo/**",
    // Vendored byte-identical; formatted where it is maintained.
    "tools/baseline/**",
    "tools/oxlint/anti-slop/**",
  ],
}
