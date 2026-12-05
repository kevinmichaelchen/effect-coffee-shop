# Coffee Server

The Coffee Worker: serves every backend path over the `coffee-domain` model. `src/CoffeeServer.ts`
names no provider; `src/Routes.ts` maps paths to surfaces; `src/hosts/` picks where it runs.

![Backend runtime surfaces: clients reach the Website Worker, which forwards to the Coffee Worker; MCP, REST, Domain Apis and Yielded Auth surfaces run over the CoffeeShop model and D1](../../../docs/architecture/backend-runtime-surfaces.svg)
