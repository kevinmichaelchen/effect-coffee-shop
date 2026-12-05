# Architecture diagrams

Mermaid sources (`*.mmd`) rendered to SVG by [Pele](https://github.com/obsidianmd/pele). An SVG is
committed only because a README embeds it.

```sh
mkdir -p .context/diagram-tools
printf '{"private":true,"type":"module"}\n' > .context/diagram-tools/package.json
npm install --prefix .context/diagram-tools --ignore-scripts --no-audit --no-fund pele@1.13.0 @lauriparonen/alembic-ornaments@0.1.0
node docs/architecture/render.mjs
```
