// Fails when a root config stops building on the kit (see README.md). Run from the repo root.
import { existsSync, readFileSync } from "node:fs"

const kit = (file: string): string => readFileSync(new URL(file, import.meta.url), "utf8")
const read = (file: string): string | undefined =>
  existsSync(file) ? readFileSync(file, "utf8") : undefined

// The overlay's kit-owned ignore patterns, which oxlint does not inherit through `extends`.
const lintIgnores = [...(/"ignorePatterns": \[(.*)\]/.exec(kit("oxlintrc.json"))?.[1] ?? "").matchAll(/"[^"]+"/g)]
  .map((match) => match[0])

const problems: Array<string> = []
const require = (ok: boolean, problem: string): void => {
  if (!ok) problems.push(problem)
}
const startsWithHead = (file: string, head: string, optional = false): void => {
  const text = read(file)
  if (text === undefined && optional) return
  require(text?.startsWith(kit(head)) === true, `${file} must start with tools/baseline/${head}`)
}
const mentions = (files: ReadonlyArray<string>, needles: ReadonlyArray<string>): void => {
  const texts = files.map(read).filter((text) => text !== undefined)
  for (const needle of needles)
    require(texts.some((text) => text.includes(needle)), `${files.join(" or ")} must contain ${needle}`)
}

startsWithHead("mise.toml", "mise.head.toml")
startsWithHead("pnpm-workspace.yaml", "pnpm-workspace.head.yaml")
// Single-package repos run their scripts without Turborepo.
startsWithHead("turbo.json", "turbo.head.jsonc", true)
mentions(["hk.pkl"], ['import "tools/baseline/hk.pkl" as baseline', "hooks = baseline.hooks("])
mentions([".oxlintrc.json"], ['"./tools/baseline/oxlintrc.json"', ...lintIgnores])
mentions(["tsconfig.json", "tsconfig.base.json"], ['"./tools/baseline/tsconfig.json"'])
mentions([".fallowrc.jsonc"], ['"extends": "./tools/baseline/fallow.jsonc"'])
mentions(["oxfmt.config.ts"], ['from "./tools/baseline/oxfmt.ts"'])
for (const file of [".node-version", ".nvmrc", ".oxfmtrc.json", ".oxfmtrc.jsonc", "knip.json", "prek.toml"])
  require(!existsSync(file), `${file} is replaced by the kit; delete it`)

if (problems.length > 0) {
  console.error(`Baseline drift (tools/baseline/README.md):\n- ${problems.join("\n- ")}`)
  process.exit(1)
}
